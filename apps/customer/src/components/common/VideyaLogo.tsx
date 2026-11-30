export type VideyaLogoVariant = 'header' | 'footer' | 'mark';
export type VideyaLogoSurface = 'light' | 'dark';

interface VideyaLogoProps {
  variant?: VideyaLogoVariant;
  surface?: VideyaLogoSurface;
  className?: string;
}

/**
 * Official VIDEYA brand mark component rendering the feather-and-V emblem,
 * flared serif wordmark, and LONDON • PARIS • MUMBAI mark across light and dark surfaces.
 */
export function VideyaLogo({
  variant = 'header',
  surface = 'light',
  className = '',
}: VideyaLogoProps) {
  const isDark = surface === 'dark';

  if (variant === 'mark') {
    const markSrc = isDark ? '/videya-mark-ivory.png' : '/videya-mark.png';
    return (
      <img
        src={markSrc}
        alt="VIDEYA emblem"
        className={`block object-contain select-none ${className || 'w-8 h-8'}`}
        decoding="async"
      />
    );
  }

  if (variant === 'footer') {
    const fullLogoSrc = isDark ? '/videya-logo-ivory.png' : '/videya-logo.png';
    return (
      <div className={`inline-flex flex-col items-start ${className}`}>
        <img
          src={fullLogoSrc}
          alt="VIDEYA — London • Paris • Mumbai"
          className="block w-36 sm:w-44 h-auto object-contain select-none"
          decoding="async"
        />
      </div>
    );
  }

  // Header horizontal architectural lockup: official feather-V mark + official VIDEYA & cities wordmark
  const markSrc = isDark ? '/videya-mark-ivory.png' : '/videya-mark.png';
  const wordmarkSrc = isDark ? '/videya-wordmark-ivory.png' : '/videya-wordmark.png';

  return (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 ${className}`}>
      <img
        src={markSrc}
        alt=""
        aria-hidden="true"
        className="block w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0 select-none transition-transform duration-300 group-hover:scale-105"
        decoding="async"
      />
      <img
        src={wordmarkSrc}
        alt="VIDEYA — London • Paris • Mumbai"
        className="block h-7 sm:h-8 w-auto object-contain shrink-0 select-none"
        decoding="async"
      />
    </div>
  );
}
