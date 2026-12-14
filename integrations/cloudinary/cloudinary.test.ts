import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  CloudinaryConfigurationError,
  CloudinaryMediaAdapter,
  CloudinaryProviderError,
  CloudinaryTimeoutError,
  CloudinaryValidationError,
  MAX_REVIEW_IMAGES_PER_REVIEW,
  MAX_REVIEW_MEDIA_BYTES,
  REVIEW_MEDIA_FOLDER,
  createCloudinaryAdapterFromEnv,
} from './index.ts';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('integrations/cloudinary (mocked upload signatures & Admin API verification)', () => {
  it('treats placeholders as unconfigured and fails closed without leaking secrets', async () => {
    const adapter = createCloudinaryAdapterFromEnv({
      CLOUDINARY_CLOUD_NAME: 'your-cloudinary-cloud-name',
      CLOUDINARY_API_KEY: 'your-cloudinary-api-key',
      CLOUDINARY_API_SECRET: 'your-cloudinary-api-secret',
    });

    assert.equal(adapter.isConfigured(), false);
    assert.equal(adapter.getCloudName(), undefined);

    await assert.rejects(
      () =>
        adapter.createUploadSignature({
          folder: 'reviews',
          publicIdPrefix: 'review-1234',
          resourceType: 'image',
        }),
      (err: unknown) =>
        err instanceof CloudinaryConfigurationError &&
        err.statusCode === 503 &&
        err.code === 'MEDIA_STORAGE_UNCONFIGURED'
    );
  });

  it('signs videya/reviews upload parameters with canonical SHA-1 and excludes API secret from outputs/logs', async () => {
    const logs: Array<{ meta: Record<string, unknown>; msg: string }> = [];
    const adapter = new CloudinaryMediaAdapter(
      {
        cloudName: 'videya-atelier',
        apiKey: 'cld_key_123',
        apiSecret: 'cld_super_secret_987',
      },
      {
        now: () => 1_765_000_000_000,
        randomHex: () => 'abcdef123456',
        logger: {
          info: (meta, msg) => logs.push({ meta, msg }),
        },
      }
    );

    const signed = await adapter.createUploadSignature({
      folder: 'reviews',
      publicIdPrefix: 'review-ord1',
      resourceType: 'image',
    });

    const expectedSha1 = createHash('sha1')
      .update(
        'folder=videya/reviews&public_id=review-ord1-abcdef123456&timestamp=1765000000cld_super_secret_987',
        'utf8'
      )
      .digest('hex');

    assert.equal(signed.provider, 'cloudinary');
    assert.equal(signed.cloudName, 'videya-atelier');
    assert.equal(signed.apiKey, 'cld_key_123');
    assert.equal(signed.folder, REVIEW_MEDIA_FOLDER);
    assert.equal(signed.publicId, 'review-ord1-abcdef123456');
    assert.equal(signed.timestamp, 1765000000);
    assert.equal(signed.signature, expectedSha1);
    assert.equal(signed.uploadUrl, 'https://api.cloudinary.com/v1_1/videya-atelier/image/upload');

    assert.equal(JSON.stringify(signed).includes('cld_super_secret_987'), false);
    assert.equal(JSON.stringify(logs).includes('cld_super_secret_987'), false);

    // Reject video resourceType for customer reviews
    await assert.rejects(
      () =>
        adapter.createUploadSignature({
          folder: 'reviews',
          resourceType: 'video',
        }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );
  });

  it('verifies uploaded review media via authenticated Cloudinary Admin API and ignores untrusted client metadata', async () => {
    let seenAuthHeader: string | null = null;
    let seenUrl = '';

    const adapter = new CloudinaryMediaAdapter(
      {
        cloudName: 'videya-atelier',
        apiKey: 'cld_key_123',
        apiSecret: 'cld_sec_456',
      },
      {
        now: () => 1_765_000_000_000,
        fetchImpl: async (input, init) => {
          seenUrl = String(input);
          seenAuthHeader = new Headers(init?.headers).get('Authorization');

          if (seenUrl.endsWith('/videya/reviews/missing')) {
            return jsonResponse(404, { error: { message: 'Resource not found' } });
          }
          if (seenUrl.endsWith('/videya/reviews/bad-format')) {
            return jsonResponse(200, {
              public_id: 'videya/reviews/bad-format',
              resource_type: 'image',
              type: 'upload',
              format: 'svg',
              bytes: 12000,
              secure_url:
                'https://res.cloudinary.com/videya-atelier/image/upload/v1/videya/reviews/bad-format.svg',
            });
          }
          if (seenUrl.endsWith('/videya/reviews/oversized')) {
            return jsonResponse(200, {
              public_id: 'videya/reviews/oversized',
              resource_type: 'image',
              type: 'upload',
              format: 'png',
              bytes: MAX_REVIEW_MEDIA_BYTES + 1,
              secure_url:
                'https://res.cloudinary.com/videya-atelier/image/upload/v1/videya/reviews/oversized.png',
            });
          }
          if (seenUrl.endsWith('/videya/reviews/wrong-folder-spoof')) {
            return jsonResponse(200, {
              public_id: 'videya/products/hijacked',
              resource_type: 'image',
              type: 'upload',
              format: 'jpeg',
              bytes: 2048,
              secure_url:
                'https://res.cloudinary.com/videya-atelier/image/upload/v1/videya/products/hijacked.jpg',
            });
          }

          return jsonResponse(200, {
            public_id: 'videya/reviews/rev-img-1',
            asset_folder: 'videya/reviews',
            resource_type: 'image',
            type: 'upload',
            format: 'webp',
            bytes: 342100,
            width: 1200,
            height: 1500,
            secure_url:
              'https://res.cloudinary.com/videya-atelier/image/upload/v1765000000/videya/reviews/rev-img-1.webp',
          });
        },
      }
    );

    const verified = await adapter.verifyReviewMediaAsset({
      publicId: 'videya/reviews/rev-img-1',
      secureUrl:
        'https://res.cloudinary.com/videya-atelier/image/upload/v1765000000/videya/reviews/rev-img-1.webp',
      existingReviewImagesCount: 0,
    });

    const expectedBasic = `Basic ${Buffer.from('cld_key_123:cld_sec_456', 'utf8').toString('base64')}`;
    assert.equal(seenAuthHeader, expectedBasic);
    assert.equal(
      seenUrl,
      'https://api.cloudinary.com/v1_1/videya-atelier/resources/image/upload/videya/reviews/rev-img-1'
    );
    assert.equal(verified.mimeType, 'image/webp');
    assert.equal(verified.sizeBytes, 342100);
    assert.equal(verified.publicId, 'videya/reviews/rev-img-1');

    // Enforce max 4 images per review
    await assert.rejects(
      () =>
        adapter.verifyReviewMediaAsset({
          publicId: 'videya/reviews/rev-img-1',
          existingReviewImagesCount: MAX_REVIEW_IMAGES_PER_REVIEW,
        }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );

    // Reject path outside videya/reviews
    await assert.rejects(
      () => adapter.verifyReviewMediaAsset({ publicId: 'videya/products/item-1' }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );

    // Reject missing Cloudinary asset
    await assert.rejects(
      () => adapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/missing' }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );

    // Reject unsupported server format (SVG)
    await assert.rejects(
      () => adapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/bad-format' }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );

    // Reject server-reported bytes > 5 MB
    await assert.rejects(
      () => adapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/oversized' }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );

    // Reject spoofed public_id returned from server
    await assert.rejects(
      () => adapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/wrong-folder-spoof' }),
      (err: unknown) => err instanceof CloudinaryValidationError && err.statusCode === 400
    );
  });

  it('maps Cloudinary Admin API timeout to 504 and 5xx to 502', async () => {
    const timeoutAdapter = new CloudinaryMediaAdapter(
      { cloudName: 'c', apiKey: 'k', apiSecret: 's' },
      {
        fetchImpl: async () => {
          const e = new Error('Timeout');
          e.name = 'TimeoutError';
          throw e;
        },
      }
    );

    await assert.rejects(
      () => timeoutAdapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/abc' }),
      (err: unknown) => err instanceof CloudinaryTimeoutError && err.statusCode === 504
    );

    const errAdapter = new CloudinaryMediaAdapter(
      { cloudName: 'c', apiKey: 'k', apiSecret: 's' },
      {
        fetchImpl: async () => jsonResponse(502, { error: { message: 'Bad Gateway' } }),
      }
    );

    await assert.rejects(
      () => errAdapter.verifyReviewMediaAsset({ publicId: 'videya/reviews/abc' }),
      (err: unknown) => err instanceof CloudinaryProviderError && err.statusCode === 502
    );
  });
});
