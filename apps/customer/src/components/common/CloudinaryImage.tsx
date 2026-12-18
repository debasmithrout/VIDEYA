import { useEffect, useMemo, useState } from 'react';
import {
  buildCloudinaryUrl,
  createEditorialGarmentPlaceholder,
  type CloudinaryTransformOptions,
  type GarmentPlaceholderSpec,
} from '@/lib/cloudinary';

interface CloudinaryImageProps {
  publicId: string;
  alt: string;
  className?: string;
  transforms?: CloudinaryTransformOptions;
  fallbackSpec: GarmentPlaceholderSpec;
  loading?: 'eager' | 'lazy';
}

export function CloudinaryImage({
  publicId,
  alt,
  className = '',
  transforms,
  fallbackSpec,
  loading = 'lazy',
}: CloudinaryImageProps) {
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    setHasFailed(false);
  }, [publicId]);

  const fallbackUri = useMemo(
    () => createEditorialGarmentPlaceholder(fallbackSpec),
    [
      fallbackSpec.title,
      fallbackSpec.code,
      fallbackSpec.tone,
      fallbackSpec.silhouette,
      fallbackSpec.variant,
    ]
  );

  const resolvedSrc = useMemo(() => {
    if (hasFailed) {
      return fallbackUri;
    }
    const built = buildCloudinaryUrl(publicId, {
      format: 'auto',
      quality: 'auto',
      ...transforms,
    });
    // Some bundled catalog slots show an unrelated product. Keep the
    // known blazer photos and use the garment study for unverified fixtures.
    if (/^\/images\/prod-(?!01-)\d+-(front|alt)\.jpg$/.test(built) && publicId.startsWith('videya/catalog/')) {
      return fallbackUri;
    }
    // If Cloudinary cloud name is unset, buildCloudinaryUrl produces a generic SVG;
    // prefer the product-specific placeholder spec when running in local fixture mode.
    if (built.startsWith('data:image/svg+xml')) {
      return fallbackUri;
    }
    return built;
  }, [hasFailed, publicId, transforms, fallbackUri]);

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      onError={() => setHasFailed(true)}
      className={className}
    />
  );
}
