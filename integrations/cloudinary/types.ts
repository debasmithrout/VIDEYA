/**
 * Type contracts matching `MediaStorageProviderPort` in `backend/src/modules/admin-catalog/ports.ts`
 * plus server-side review media verification for Stage 6.
 */

export type MediaFolder = 'products' | 'collections' | 'drops' | 'homepage' | 'reviews';
export type MediaResourceType = 'image' | 'video' | 'raw';
export type AllowedReviewImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface MediaUploadSignatureInput {
  folder: MediaFolder;
  publicIdPrefix?: string;
  resourceType: MediaResourceType;
}

export interface MediaUploadSignatureResult {
  provider: 'cloudinary';
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  resourceType: MediaResourceType;
  signature: string;
  uploadUrl: string;
}

export interface MediaStorageProviderPort {
  isConfigured(): boolean;
  getCloudName?(): string | undefined;
  createUploadSignature(input: MediaUploadSignatureInput): Promise<MediaUploadSignatureResult>;
}

export interface VerifyReviewMediaAssetInput {
  publicId: string;
  secureUrl?: string;
  existingReviewImagesCount?: number;
}

export interface VerifiedReviewMediaAsset {
  publicId: string;
  secureUrl: string;
  mimeType: AllowedReviewImageMimeType;
  sizeBytes: number;
  width?: number;
  height?: number;
  verifiedAt: string;
}

export interface CloudinaryLogger {
  info?(meta: Record<string, unknown>, message: string): void;
  warn?(meta: Record<string, unknown>, message: string): void;
  error?(meta: Record<string, unknown>, message: string): void;
}

export interface CloudinaryConfig {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  uploadBaseUrl?: string;
  adminBaseUrl?: string;
  timeoutMs?: number;
}

export interface CloudinaryAdapterOptions {
  fetchImpl?: typeof fetch;
  logger?: CloudinaryLogger;
  now?: () => number;
  randomHex?: (bytes: number) => string;
}
