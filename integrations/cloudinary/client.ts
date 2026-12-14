import { createHash, randomBytes } from 'node:crypto';
import {
  CloudinaryConfigurationError,
  CloudinaryProviderError,
  CloudinaryTimeoutError,
  CloudinaryValidationError,
} from './errors.ts';
import type {
  AllowedReviewImageMimeType,
  CloudinaryAdapterOptions,
  CloudinaryConfig,
  CloudinaryLogger,
  MediaFolder,
  MediaResourceType,
  MediaStorageProviderPort,
  MediaUploadSignatureInput,
  MediaUploadSignatureResult,
  VerifiedReviewMediaAsset,
  VerifyReviewMediaAssetInput,
} from './types.ts';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;
const ALLOWED_FOLDERS = new Set<MediaFolder>([
  'products',
  'collections',
  'drops',
  'homepage',
  'reviews',
]);
const ALLOWED_RESOURCE_TYPES = new Set<MediaResourceType>(['image', 'video', 'raw']);
const CLOUDINARY_FORMAT_TO_MIME: Record<string, AllowedReviewImageMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const REVIEW_MEDIA_FOLDER = 'videya/reviews';
export const MAX_REVIEW_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB (matches review_media.size_bytes CHECK)
export const MAX_REVIEW_IMAGES_PER_REVIEW = 4;

const DEFAULT_UPLOAD_BASE_URL = 'https://api.cloudinary.com/v1_1';
const DEFAULT_TIMEOUT_MS = 8000;

interface CloudinaryAdminResourceResponse {
  public_id?: string;
  format?: string;
  resource_type?: string;
  type?: string;
  bytes?: number;
  secure_url?: string;
  width?: number;
  height?: number;
  folder?: string;
  asset_folder?: string;
  error?: { message?: string };
}

function cleanValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizePrefix(prefix: string | undefined, fallback: string): string {
  const cleaned = prefix?.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned && cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}

function assertValidReviewPublicId(rawPublicId: string): string {
  const publicId = rawPublicId.trim().replace(/^\/+|\/+$/g, '');
  if (
    !publicId ||
    !publicId.startsWith(`${REVIEW_MEDIA_FOLDER}/`) ||
    publicId.includes('..') ||
    /[\s?#\\]/.test(publicId)
  ) {
    throw new CloudinaryValidationError(
      `Review media publicId must reside under "${REVIEW_MEDIA_FOLDER}/".`,
      { field: 'publicId' }
    );
  }
  const trailing = publicId.slice(`${REVIEW_MEDIA_FOLDER}/`.length);
  if (!trailing || !/^[a-zA-Z0-9/_-]+$/.test(trailing)) {
    throw new CloudinaryValidationError('Review media publicId contains invalid characters.', {
      field: 'publicId',
    });
  }
  return publicId;
}

function assertValidSecureCloudinaryUrl(rawUrl: string, cloudName: string, publicId: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new CloudinaryValidationError('Cloudinary asset URL is invalid.', { field: 'secureUrl' });
  }

  if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
    throw new CloudinaryValidationError(
      'Cloudinary secureUrl must use https://res.cloudinary.com.',
      { field: 'secureUrl' }
    );
  }
  if (!parsed.pathname.startsWith(`/${cloudName}/`)) {
    throw new CloudinaryValidationError(
      'Cloudinary secureUrl cloudName does not match configured account.',
      { field: 'secureUrl' }
    );
  }
  if (!parsed.pathname.includes(`/${REVIEW_MEDIA_FOLDER}/`) || !parsed.pathname.includes(publicId)) {
    throw new CloudinaryValidationError(
      `Cloudinary secureUrl path must belong to "${REVIEW_MEDIA_FOLDER}/" and match publicId.`,
      { field: 'secureUrl' }
    );
  }
}

/**
 * Computes Cloudinary's canonical SHA-1 upload signature:
 * parameters sorted lexicographically, joined by `&`, followed by raw `apiSecret`.
 */
export function computeCloudinaryUploadSignature(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${serialized}${apiSecret}`, 'utf8').digest('hex');
}

/**
 * Cloudinary media adapter implementing `MediaStorageProviderPort` + server-side asset inspection.
 * Never exposes `CLOUDINARY_API_SECRET` outside server memory and verifies uploaded review assets
 * against Cloudinary's authenticated Admin API instead of trusting client-supplied MIME or byte size.
 */
export class CloudinaryMediaAdapter implements MediaStorageProviderPort {
  private readonly cloudName?: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;
  private readonly uploadBaseUrl: string;
  private readonly adminBaseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: CloudinaryLogger;
  private readonly now: () => number;
  private readonly randomHex: (bytes: number) => string;

  constructor(config: CloudinaryConfig, options: CloudinaryAdapterOptions = {}) {
    this.cloudName = cleanValue(config.cloudName);
    this.apiKey = cleanValue(config.apiKey);
    this.apiSecret = cleanValue(config.apiSecret);
    this.uploadBaseUrl = (config.uploadBaseUrl?.trim() || DEFAULT_UPLOAD_BASE_URL).replace(/\/+$/, '');
    this.adminBaseUrl = (config.adminBaseUrl?.trim() || this.uploadBaseUrl).replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
    this.now = options.now ?? Date.now;
    this.randomHex = options.randomHex ?? ((bytes) => randomBytes(bytes).toString('hex'));
  }

  public isConfigured(): boolean {
    return Boolean(this.cloudName && this.apiKey && this.apiSecret);
  }

  public getCloudName(): string | undefined {
    return this.cloudName;
  }

  private requireCredentials(): { cloudName: string; apiKey: string; apiSecret: string } {
    if (!this.cloudName || !this.apiKey || !this.apiSecret) {
      throw new CloudinaryConfigurationError();
    }
    return {
      cloudName: this.cloudName,
      apiKey: this.apiKey,
      apiSecret: this.apiSecret,
    };
  }

  public async createUploadSignature(
    input: MediaUploadSignatureInput
  ): Promise<MediaUploadSignatureResult> {
    const creds = this.requireCredentials();

    if (!ALLOWED_FOLDERS.has(input.folder)) {
      throw new CloudinaryValidationError(`Unsupported Cloudinary folder "${String(input.folder)}".`, {
        field: 'folder',
      });
    }
    if (!ALLOWED_RESOURCE_TYPES.has(input.resourceType)) {
      throw new CloudinaryValidationError(
        `Unsupported Cloudinary resourceType "${String(input.resourceType)}".`,
        { field: 'resourceType' }
      );
    }
    if (input.folder === 'reviews' && input.resourceType !== 'image') {
      throw new CloudinaryValidationError('Review media uploads support image resources only.', {
        field: 'resourceType',
      });
    }

    const timestamp = Math.floor(this.now() / 1000);
    const folder = `videya/${input.folder}`;
    const suffix = this.randomHex(6);
    const baseName = sanitizePrefix(input.publicIdPrefix, input.folder);
    const publicId = `${baseName}-${suffix}`;

    const signature = computeCloudinaryUploadSignature(
      { folder, public_id: publicId, timestamp },
      creds.apiSecret
    );

    this.logger?.info?.(
      { provider: 'cloudinary', folder, resourceType: input.resourceType },
      'Generated Cloudinary signed upload parameters'
    );

    return {
      provider: 'cloudinary',
      cloudName: creds.cloudName,
      apiKey: creds.apiKey,
      timestamp,
      folder,
      publicId,
      resourceType: input.resourceType,
      signature,
      uploadUrl: `${this.uploadBaseUrl}/${encodeURIComponent(creds.cloudName)}/${input.resourceType}/upload`,
    };
  }

  /**
   * Authenticates directly with Cloudinary Admin API (`GET /resources/image/upload/<public_id>`)
   * to verify the uploaded review asset's existence, folder (`videya/reviews`), MIME format
   * (JPEG/PNG/WebP), and size (<= 5 MB), ignoring any untrusted client claims.
   */
  public async verifyReviewMediaAsset(
    input: VerifyReviewMediaAssetInput
  ): Promise<VerifiedReviewMediaAsset> {
    const creds = this.requireCredentials();

    if (
      input.existingReviewImagesCount !== undefined &&
      (!Number.isInteger(input.existingReviewImagesCount) ||
        input.existingReviewImagesCount < 0 ||
        input.existingReviewImagesCount >= MAX_REVIEW_IMAGES_PER_REVIEW)
    ) {
      throw new CloudinaryValidationError(
        `Up to ${MAX_REVIEW_IMAGES_PER_REVIEW} images allowed per review.`,
        { field: 'existingReviewImagesCount' }
      );
    }

    const publicId = assertValidReviewPublicId(input.publicId);
    if (input.secureUrl) {
      assertValidSecureCloudinaryUrl(input.secureUrl, creds.cloudName, publicId);
    }

    const encodedPublicIdPath = publicId
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const url = `${this.adminBaseUrl}/${encodeURIComponent(creds.cloudName)}/resources/image/upload/${encodedPublicIdPath}`;
    const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`, 'utf8').toString('base64');
    const startedAt = this.now();

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${basicAuth}`,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      this.logger?.warn?.(
        { provider: 'cloudinary', isTimeout, durationMs: this.now() - startedAt },
        'Cloudinary asset verification request failed'
      );
      if (isTimeout) {
        throw new CloudinaryTimeoutError('Cloudinary asset verification request timed out.');
      }
      throw new CloudinaryProviderError(
        'Unable to reach Cloudinary Admin API for asset verification.',
        'MEDIA_PROVIDER_UNAVAILABLE'
      );
    }

    if (response.status === 404) {
      throw new CloudinaryValidationError(
        'Uploaded review asset was not found on Cloudinary.',
        { field: 'publicId' }
      );
    }

    if (!response.ok) {
      this.logger?.error?.(
        { provider: 'cloudinary', statusCode: response.status, durationMs: this.now() - startedAt },
        'Cloudinary Admin API returned error'
      );
      throw new CloudinaryProviderError(
        `Cloudinary Admin API returned HTTP ${response.status}.`,
        'MEDIA_PROVIDER_ERROR',
        { statusCode: response.status }
      );
    }

    const asset = (await response.json()) as CloudinaryAdminResourceResponse;
    const serverPublicId = asset.public_id?.trim() ?? '';
    if (
      serverPublicId !== publicId ||
      !serverPublicId.startsWith(`${REVIEW_MEDIA_FOLDER}/`) ||
      (asset.asset_folder && asset.asset_folder !== REVIEW_MEDIA_FOLDER)
    ) {
      throw new CloudinaryValidationError(
        'Verified Cloudinary asset does not match requested videya/reviews publicId.',
        { field: 'publicId' }
      );
    }

    if (asset.resource_type !== 'image' || (asset.type && asset.type !== 'upload')) {
      throw new CloudinaryValidationError(
        'Verified Cloudinary asset is not an uploaded image resource.',
        { field: 'resourceType' }
      );
    }

    const format = (asset.format ?? '').toLowerCase();
    const mimeType = CLOUDINARY_FORMAT_TO_MIME[format];
    if (!mimeType) {
      throw new CloudinaryValidationError(
        `Verified image format "${format || 'unknown'}" is unsupported. Allowed: JPEG, PNG, WebP.`,
        { field: 'mimeType' }
      );
    }

    const bytes = Number(asset.bytes ?? -1);
    if (!Number.isInteger(bytes) || bytes <= 0 || bytes > MAX_REVIEW_MEDIA_BYTES) {
      throw new CloudinaryValidationError(
        `Verified review image size (${bytes} bytes) exceeds 5 MB limit or is empty.`,
        { field: 'sizeBytes' }
      );
    }

    const secureUrl = asset.secure_url?.trim() ?? '';
    assertValidSecureCloudinaryUrl(secureUrl, creds.cloudName, publicId);

    this.logger?.info?.(
      {
        provider: 'cloudinary',
        publicId,
        mimeType,
        sizeBytes: bytes,
        durationMs: this.now() - startedAt,
      },
      'Verified uploaded review media asset with Cloudinary'
    );

    return {
      publicId,
      secureUrl,
      mimeType,
      sizeBytes: bytes,
      ...(typeof asset.width === 'number' ? { width: asset.width } : {}),
      ...(typeof asset.height === 'number' ? { height: asset.height } : {}),
      verifiedAt: new Date(this.now()).toISOString(),
    };
  }
}

export function createCloudinaryAdapterFromEnv(
  env: Record<string, string | undefined>,
  options: CloudinaryAdapterOptions = {}
): CloudinaryMediaAdapter {
  return new CloudinaryMediaAdapter(
    {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      uploadBaseUrl: env.CLOUDINARY_UPLOAD_BASE_URL,
      adminBaseUrl: env.CLOUDINARY_ADMIN_BASE_URL,
      timeoutMs: env.CLOUDINARY_TIMEOUT_MS ? Number(env.CLOUDINARY_TIMEOUT_MS) : undefined,
    },
    options
  );
}
