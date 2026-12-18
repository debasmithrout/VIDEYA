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
  sizes?: string;
  transforms?: CloudinaryTransformOptions;
  fallbackSpec: GarmentPlaceholderSpec;
  loading?: 'eager' | 'lazy';
}

export function CloudinaryImage({
  publicId,
  alt,
  className = '',
  transforms,
  sizes,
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
    // If Cloudinary cloud name is unset, buildCloudinaryUrl produces a generic SVG;
    // prefer the product-specific placeholder spec when running in local fixture mode.
    if (built.startsWith('data:image/svg+xml')) {
      return fallbackUri;
    }
    return built;
  }, [hasFailed, publicId, transforms, fallbackUri]);

  // Transform only public IDs. Direct/signed URLs, local files and illustrations stay intact.
  const responsive = sizes && transforms?.width && resolvedSrc !== fallbackUri &&
    resolvedSrc !== publicId && resolvedSrc.startsWith('https://res.cloudinary.com/');
  const srcSet = responsive
    ? [320, 480, 640, 900, 1200].map(width =>
        buildCloudinaryUrl(publicId, { ...transforms, width }) + ' ' + width + 'w'
      ).join(', ')
    : undefined;

  return (
    <img
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      data-fixture={resolvedSrc === '/images/prod-01-front.jpg' || undefined}
      data-illustration={resolvedSrc === fallbackUri || undefined}
      src={resolvedSrc}
      alt={resolvedSrc === fallbackUri ? fallbackSpec.title + ' (illustration)' : alt}
      loading={loading}
      onError={() => setHasFailed(true)}
      className={className}
    />
  );
}
