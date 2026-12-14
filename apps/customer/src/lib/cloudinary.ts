export interface CloudinaryTransformOptions {
  width?: number;
  height?: number;
  aspectRatio?: string;
  crop?: 'fill' | 'limit' | 'fit' | 'scale';
  gravity?: 'auto' | 'center' | 'face';
  quality?: 'auto' | number;
  format?: 'auto' | 'webp' | 'avif';
}

const PLACEHOLDER_CLOUD_NAMES = new Set([
  '',
  'your-cloudinary-cloud-name',
  'demo-placeholder',
  'undefined',
  'null',
]);

/**
 * Curated high-resolution editorial fashion photography registry.
 * Maps catalog, campaign, category, deals, and drop window public IDs
 * directly to verified local studio photography assets.
 */
export const EDITORIAL_PHOTO_REGISTRY: Record<string, string> = {
  // Campaign & Hero
  'videya/hero/vdy-01-kuro-editorial': '/images/hero-blazer.jpg',
  'videya/hero/vdy-04-cobalt-overshirt': '/images/hero-overshirt.jpg',
  'videya/hero/campaign-main': '/images/hero-campaign-main.jpg',

  // Categories
  'videya/categories/vdy-overshirts-shirts': '/images/cat-streetwear.jpg',
  'videya/categories/vdy-heavyweight-knits': '/images/cat-knitwear.jpg',
  'videya/categories/vdy-trousers-cargos': '/images/cat-trousers.jpg',
  'videya/categories/vdy-jackets-outerwear': '/images/cat-winterwear.jpg',
  'videya/categories/vdy-accessories-footwear': '/images/cat-accessories.jpg',
  'videya/categories/vdy-archive-capsules': '/images/cat-tailoring.jpg',

  // 3D Winterwear & Deals Pedestal
  'videya/deals/vdy-winterwear-all': '/images/cat-winterwear.jpg',
  'videya/deals/vdy-winterwear-jackets': '/images/prod-15-front.jpg',
  'videya/deals/vdy-winterwear-hoodies': '/images/prod-07-front.jpg',
  'videya/deals/vdy-winterwear-sweaters': '/images/prod-16-front.jpg',

  // Upcoming Drop Windows (Flip Window Deck)
  'videya/windows/vdy-05-solis-window': '/images/drop-01.jpg',
  'videya/windows/vdy-09-vesper-window': '/images/drop-02.jpg',
  'videya/windows/vdy-02-monolith-window': '/images/drop-03.jpg',
  'videya/windows/vdy-01-kuro-window': '/images/drop-04.jpg',
  'videya/windows/vdy-04-cobalt-window': '/images/drop-05.jpg',

  // Editorial Lookbook
  'videya/lookbook/look-01': '/images/lookbook-01.jpg',
  'videya/lookbook/look-02': '/images/lookbook-02.jpg',
  'videya/lookbook/look-03': '/images/lookbook-03.jpg',
  'videya/lookbook/look-04': '/images/lookbook-04.jpg',
  'videya/lookbook/look-05': '/images/lookbook-05.jpg',
  'videya/lookbook/look-06': '/images/lookbook-06.jpg',

  // Catalog Products (Front & Alt)
  'videya/catalog/vdy-01-kuro-blazer-front': '/images/prod-01-front.jpg',
  'videya/catalog/vdy-01-kuro-blazer-alt': '/images/prod-01-alt.jpg',
  'videya/catalog/vdy-02-monolith-trench-front': '/images/prod-02-front.jpg',
  'videya/catalog/vdy-02-monolith-trench-alt': '/images/prod-02-alt.jpg',
  'videya/catalog/vdy-03-kinetics-trouser-front': '/images/prod-03-front.jpg',
  'videya/catalog/vdy-03-kinetics-trouser-alt': '/images/prod-03-alt.jpg',
  'videya/catalog/vdy-04-cobalt-overshirt-front': '/images/prod-04-front.jpg',
  'videya/catalog/vdy-04-cobalt-overshirt-alt': '/images/prod-04-alt.jpg',
  'videya/catalog/vdy-05-solis-dress-front': '/images/prod-05-front.jpg',
  'videya/catalog/vdy-05-solis-dress-alt': '/images/prod-05-alt.jpg',
  'videya/catalog/vdy-06-meridian-knit-front': '/images/prod-06-front.jpg',
  'videya/catalog/vdy-06-meridian-knit-alt': '/images/prod-06-alt.jpg',
  'videya/catalog/vdy-07-apex-hoodie-front': '/images/prod-07-front.jpg',
  'videya/catalog/vdy-07-apex-hoodie-alt': '/images/prod-07-alt.jpg',
  'videya/catalog/vdy-08-vector-cargo-front': '/images/prod-08-front.jpg',
  'videya/catalog/vdy-08-vector-cargo-alt': '/images/prod-08-alt.jpg',
  'videya/catalog/vdy-09-vesper-dress-front': '/images/prod-09-front.jpg',
  'videya/catalog/vdy-09-vesper-dress-alt': '/images/prod-09-alt.jpg',
  'videya/catalog/vdy-10-stratum-overcoat-front': '/images/prod-10-front.jpg',
  'videya/catalog/vdy-10-stratum-overcoat-alt': '/images/prod-10-alt.jpg',
  'videya/catalog/vdy-11-axis-shirt-front': '/images/prod-11-front.jpg',
  'videya/catalog/vdy-11-axis-shirt-alt': '/images/prod-11-alt.jpg',
  'videya/catalog/vdy-12-lumen-jacket-front': '/images/prod-12-front.jpg',
  'videya/catalog/vdy-12-lumen-jacket-alt': '/images/prod-12-alt.jpg',
  'videya/catalog/vdy-13-atelier-derby-front': '/images/prod-13-front.jpg',
  'videya/catalog/vdy-13-atelier-derby-alt': '/images/prod-13-alt.jpg',
  'videya/catalog/vdy-14-transit-folio-front': '/images/prod-14-front.jpg',
  'videya/catalog/vdy-14-transit-folio-alt': '/images/prod-14-alt.jpg',
  'videya/catalog/vdy-15-vortex-jacket-front': '/images/prod-15-front.jpg',
  'videya/catalog/vdy-15-vortex-jacket-alt': '/images/prod-15-alt.jpg',
  'videya/catalog/vdy-16-kuro-sweater-front': '/images/prod-16-front.jpg',
  'videya/catalog/vdy-16-kuro-sweater-alt': '/images/prod-16-alt.jpg',
};

/**
 * Resolves any publicId or garment descriptor to a verified local studio photograph.
 */
export function resolveLocalEditorialPhoto(publicId: string): string | null {
  const clean = publicId.replace(/^\/+/, '');
  if (EDITORIAL_PHOTO_REGISTRY[clean]) {
    return EDITORIAL_PHOTO_REGISTRY[clean];
  }

  // Check product number match: e.g. vdy-01, vdy-12, etc.
  const prodMatch = clean.match(/vdy[-_]?0?([1-9]|1[0-6])/i);
  if (prodMatch) {
    const num = prodMatch[1].padStart(2, '0');
    const isAlt = clean.includes('alt') || clean.includes('back') || clean.includes('detail');
    return `/images/prod-${num}-${isAlt ? 'alt' : 'front'}.jpg`;
  }

  // Check category or theme keywords
  if (clean.includes('winterwear')) return '/images/cat-winterwear.jpg';
  if (clean.includes('tailoring') || clean.includes('blazer')) return '/images/cat-tailoring.jpg';
  if (clean.includes('streetwear') || clean.includes('overshirt')) return '/images/cat-streetwear.jpg';
  if (clean.includes('knit') || clean.includes('sweater')) return '/images/cat-knitwear.jpg';
  if (clean.includes('trouser') || clean.includes('cargo')) return '/images/cat-trousers.jpg';
  if (clean.includes('accessor') || clean.includes('footwear') || clean.includes('derby') || clean.includes('folio')) {
    return '/images/cat-accessories.jpg';
  }

  return null;
}

export function getCloudinaryCloudName(): string | null {
  const raw = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  if (PLACEHOLDER_CLOUD_NAMES.has(raw)) {
    return null;
  }
  return raw;
}

/**
 * Builds a Cloudinary CDN delivery URL using `f_auto,q_auto` by default,
 * reading cloud name exclusively from `VITE_CLOUDINARY_CLOUD_NAME`.
 * If cloud name is not set, resolves to the curated local editorial photo suite.
 */
export function buildCloudinaryUrl(
  publicIdOrUrl: string,
  options: CloudinaryTransformOptions = {}
): string {
  if (!publicIdOrUrl) {
    return createEditorialGarmentPlaceholder({
      title: 'VIDEYA ARCHIVE',
      code: 'VDY-00',
    });
  }

  if (
    publicIdOrUrl.startsWith('data:') ||
    publicIdOrUrl.startsWith('http://') ||
    publicIdOrUrl.startsWith('https://') ||
    publicIdOrUrl.startsWith('/images/')
  ) {
    return publicIdOrUrl;
  }

  const cleanId = publicIdOrUrl.replace(/^\/+/, '');
  const cloudName = getCloudinaryCloudName();

  if (!cloudName) {
    const localPhoto = resolveLocalEditorialPhoto(cleanId);
    if (localPhoto) {
      return localPhoto;
    }

    return createEditorialGarmentPlaceholder({
      title: formatPublicIdLabel(publicIdOrUrl),
      code: extractGarmentCode(publicIdOrUrl),
      variant:
        publicIdOrUrl.includes('alt') || publicIdOrUrl.includes('back')
          ? 'detail'
          : 'front',
    });
  }

  const transforms: string[] = [
    `f_${options.format ?? 'auto'}`,
    `q_${options.quality ?? 'auto'}`,
  ];

  if (options.width) transforms.push(`w_${options.width}`);
  if (options.height) transforms.push(`h_${options.height}`);
  if (options.aspectRatio) transforms.push(`ar_${options.aspectRatio}`);
  if (options.crop) transforms.push(`c_${options.crop}`);
  if (options.gravity) transforms.push(`g_${options.gravity}`);

  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${transforms.join(',')}/${cleanId}`;
}

export type GarmentSilhouette =
  | 'blazer'
  | 'trench'
  | 'trouser'
  | 'overshirt'
  | 'knit'
  | 'coat'
  | 'dress'
  | 'accessory'
  | 'jacket'
  | 'hoodie'
  | 'sweater'
  | 'winterwear';

export interface GarmentPlaceholderSpec {
  title: string;
  code?: string;
  tone?: 'navy' | 'obsidian' | 'ivory' | 'slate';
  silhouette?: GarmentSilhouette;
  variant?: 'front' | 'detail';
}

const TONE_PALETTES: Record<
  NonNullable<GarmentPlaceholderSpec['tone']>,
  {
    studioTop: string;
    studioBot: string;
    spotlight: string;
    garmentHi: string;
    garmentMid: string;
    garmentLow: string;
    rim: string;
    text: string;
    muted: string;
  }
> = {
  navy: {
    studioTop: '#134371',
    studioBot: '#134371',
    spotlight: '#D8E2EB',
    garmentHi: '#24598C',
    garmentMid: '#134371',
    garmentLow: '#0C2B4A',
    rim: '#D8E2EB',
    text: '#FFFFFF',
    muted: '#D8E2EB',
  },
  obsidian: {
    studioTop: '#134371',
    studioBot: '#134371',
    spotlight: '#DB0D75',
    garmentHi: '#24598C',
    garmentMid: '#134371',
    garmentLow: '#0C2B4A',
    rim: '#D8E2EB',
    text: '#FFFFFF',
    muted: '#D8E2EB',
  },
  ivory: {
    studioTop: '#D8E2EB',
    studioBot: '#D8E2EB',
    spotlight: '#FFFFFF',
    garmentHi: '#FFFFFF',
    garmentMid: '#D8E2EB',
    garmentLow: '#B7C6D4',
    rim: '#134371',
    text: '#134371',
    muted: '#134371',
  },
  slate: {
    studioTop: '#134371',
    studioBot: '#134371',
    spotlight: '#D8E2EB',
    garmentHi: '#24598C',
    garmentMid: '#134371',
    garmentLow: '#0C2B4A',
    rim: '#D8E2EB',
    text: '#FFFFFF',
    muted: '#D8E2EB',
  },
};

function formatPublicIdLabel(publicId: string): string {
  const leaf = publicId.split('/').pop() ?? publicId;
  return leaf.replace(/[-_]+/g, ' ').toUpperCase().slice(0, 28);
}

function extractGarmentCode(publicId: string): string {
  const match = publicId.match(/vdy[-_]?\d+/i);
  return match ? match[0].toUpperCase().replace('_', '-') : 'VDY-STUDIO';
}

function getEditorialGarmentArtwork(
  silhouette: GarmentSilhouette,
  variant: 'front' | 'detail',
  rim: string
): string {
  if (variant === 'detail') {
    return `
      <ellipse cx="300" cy="645" rx="170" ry="22" fill="#000000" opacity="0.35" />
      <rect x="112" y="128" width="376" height="476" fill="url(#garmentShade)" stroke="${rim}" stroke-opacity="0.65" stroke-width="1.5" />
      <rect x="128" y="144" width="344" height="444" fill="url(#weave)" opacity="0.55" />
      <line x1="300" y1="128" x2="300" y2="604" stroke="${rim}" stroke-width="2" />
      <rect x="155" y="255" width="118" height="145" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.4" />
      <rect x="327" y="255" width="118" height="145" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.4" />
      <rect x="292" y="195" width="16" height="28" fill="#DB0D75" />
      <circle cx="300" cy="272" r="6" fill="${rim}" />
      <circle cx="300" cy="342" r="6" fill="${rim}" />
      <circle cx="300" cy="412" r="6" fill="#DB0D75" />
    `;
  }

  switch (silhouette) {
    case 'hoodie':
      return `
        <ellipse cx="300" cy="648" rx="165" ry="20" fill="#000000" opacity="0.38" />
        <!-- Structured Hood -->
        <path d="M236 142 Q300 72 364 142 L348 188 L252 188 Z" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.6" />
        <path d="M255 138 Q300 96 345 138 Q320 175 280 175 Z" fill="#134371" opacity="0.55" />
        <!-- Heavy Drop-Shoulder Body & Sleeves -->
        <path d="M236 148 L142 192 L108 468 L174 478 L196 270 L196 588 L404 588 L404 270 L426 478 L492 468 L458 192 L364 148 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <!-- Fabric Weave Texture Overlay -->
        <path d="M196 250 L404 250 L404 588 L196 588 Z" fill="url(#weave)" opacity="0.35" />
        <!-- Kangaroo Pocket & Ribbed Hem -->
        <path d="M224 415 L376 415 L392 522 L208 522 Z" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.3" />
        <rect x="196" y="556" width="208" height="32" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.2" />
        <rect x="292" y="218" width="16" height="5" fill="#DB0D75" />
      `;

    case 'jacket':
    case 'winterwear':
      return `
        <ellipse cx="300" cy="650" rx="175" ry="22" fill="#000000" opacity="0.42" />
        <!-- High Storm Funnel Collar -->
        <path d="M242 112 L358 112 L372 162 L228 162 Z" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.6" />
        <!-- Insulated Baffle Jacket Silhouette -->
        <path d="M228 148 L136 192 L106 478 L176 488 L198 262 L198 602 L402 602 L402 262 L424 488 L494 478 L464 192 L372 148 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <!-- Quilted Puffer Baffles -->
        <line x1="198" y1="242" x2="402" y2="242" stroke="${rim}" stroke-opacity="0.55" stroke-width="1.4" />
        <line x1="198" y1="332" x2="402" y2="332" stroke="${rim}" stroke-opacity="0.55" stroke-width="1.4" />
        <line x1="198" y1="422" x2="402" y2="422" stroke="${rim}" stroke-opacity="0.55" stroke-width="1.4" />
        <line x1="198" y1="512" x2="402" y2="512" stroke="${rim}" stroke-opacity="0.55" stroke-width="1.4" />
        <!-- Center Storm Placket & Electric Blue Hardware -->
        <rect x="292" y="148" width="16" height="454" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.2" />
        <rect x="295" y="182" width="10" height="20" fill="#DB0D75" />
        <rect x="218" y="362" width="52" height="84" fill="none" stroke="${rim}" stroke-width="1.3" />
        <rect x="330" y="362" width="52" height="84" fill="none" stroke="${rim}" stroke-width="1.3" />
      `;

    case 'sweater':
    case 'knit':
      return `
        <ellipse cx="300" cy="645" rx="160" ry="20" fill="#000000" opacity="0.35" />
        <path d="M236 132 L364 132 L456 188 L482 456 L420 464 L398 250 L398 584 L202 584 L202 250 L180 464 L118 456 L144 188 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <!-- Ribbed Fisherman Texture -->
        <path d="M202 180 L398 180 L398 584 L202 584 Z" fill="url(#ribPattern)" opacity="0.5" />
        <!-- Crew Mockneck Ribbing -->
        <path d="M242 132 Q300 176 358 132 Q300 156 242 132 Z" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.8" />
        <!-- Raglan Seam Lines & Hem -->
        <line x1="236" y1="132" x2="202" y2="250" stroke="${rim}" stroke-width="1.3" />
        <line x1="364" y1="132" x2="398" y2="250" stroke="${rim}" stroke-width="1.3" />
        <rect x="202" y="548" width="196" height="36" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.2" />
        <rect x="352" y="520" width="22" height="7" fill="#DB0D75" />
      `;

    case 'trench':
    case 'coat':
      return `
        <ellipse cx="300" cy="655" rx="175" ry="20" fill="#000000" opacity="0.4" />
        <path d="M225 115 L375 115 L445 165 L482 470 L425 480 L405 245 L398 615 L202 615 L195 245 L175 480 L118 470 L155 165 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <path d="M202 220 L398 220 L398 615 L202 615 Z" fill="url(#weave)" opacity="0.28" />
        <path d="M244 115 L300 250 L356 115" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.6" />
        <line x1="300" y1="250" x2="300" y2="615" stroke="${rim}" stroke-width="1.3" />
        <rect x="202" y="345" width="196" height="24" fill="url(#garmentFold)" stroke="#DB0D75" stroke-width="1.4" />
      `;

    case 'trouser':
      return `
        <ellipse cx="300" cy="650" rx="150" ry="18" fill="#000000" opacity="0.38" />
        <path d="M205 130 L395 130 L422 615 L322 615 L300 325 L278 615 L178 615 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <line x1="205" y1="170" x2="395" y2="170" stroke="${rim}" stroke-width="1.5" />
        <line x1="252" y1="170" x2="232" y2="600" stroke="${rim}" stroke-opacity="0.65" stroke-width="1.2" />
        <line x1="348" y1="170" x2="368" y2="600" stroke="${rim}" stroke-opacity="0.65" stroke-width="1.2" />
        <circle cx="300" cy="150" r="5" fill="#DB0D75" />
      `;

    case 'dress':
      return `
        <ellipse cx="300" cy="655" rx="165" ry="18" fill="#000000" opacity="0.35" />
        <path d="M240 115 L360 115 L388 180 L368 295 L428 625 L172 625 L232 295 L212 180 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <path d="M255 115 L300 205 L345 115" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.5" />
        <line x1="232" y1="295" x2="368" y2="295" stroke="#DB0D75" stroke-width="1.6" />
      `;

    case 'accessory':
      return `
        <ellipse cx="300" cy="610" rx="155" ry="18" fill="#000000" opacity="0.35" />
        <rect x="155" y="205" width="290" height="230" fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <path d="M225 205 L225 150 L375 150 L375 205" fill="none" stroke="${rim}" stroke-width="2" />
        <line x1="155" y1="305" x2="445" y2="305" stroke="${rim}" stroke-width="1.5" />
        <rect x="276" y="288" width="48" height="34" fill="#DB0D75" stroke="${rim}" stroke-width="1.2" />
        <rect x="175" y="485" width="250" height="75" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.5" />
        <line x1="175" y1="536" x2="425" y2="536" stroke="#DB0D75" stroke-width="1.5" />
      `;

    case 'overshirt':
    case 'blazer':
    default:
      return `
        <ellipse cx="300" cy="642" rx="170" ry="20" fill="#000000" opacity="0.38" />
        <path d="M225 125 L375 125 L455 178 L475 450 L418 458 L396 245 L396 585 L204 585 L204 245 L182 458 L125 450 L145 178 Z"
              fill="url(#garmentShade)" stroke="${rim}" stroke-width="1.6" />
        <path d="M204 200 L396 200 L396 585 L204 585 Z" fill="url(#weave)" opacity="0.28" />
        <path d="M250 125 L300 236 L350 125" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.6" />
        <line x1="300" y1="236" x2="300" y2="585" stroke="${rim}" stroke-width="1.3" />
        <rect x="224" y="340" width="54" height="66" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.2" />
        <rect x="322" y="340" width="54" height="66" fill="url(#garmentFold)" stroke="${rim}" stroke-width="1.2" />
        <circle cx="300" cy="285" r="4.5" fill="#DB0D75" />
      `;
  }
}

/**
 * Generates a high-contrast studio editorial garment artwork SVG data URI
 * with multi-stop studio lighting, fabric weave/rib shading, and rim highlights.
 * Used cleanly when VITE_CLOUDINARY_CLOUD_NAME is not configured or an image fails to load.
 */
export function createEditorialGarmentPlaceholder(spec: GarmentPlaceholderSpec): string {
  const palette = TONE_PALETTES[spec.tone ?? 'ivory'];
  const silhouette = spec.silhouette ?? 'blazer';
  const variant = spec.variant ?? 'front';
  const safeTitle = (spec.title || 'VIDEYA').replace(/[<>&'"]/g, '').slice(0, 32);
  const safeCode = (spec.code || 'VDY-01').replace(/[<>&'"]/g, '').slice(0, 22);

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" width="600" height="750">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${palette.studioTop}" />
          <stop offset="100%" stop-color="${palette.studioBot}" />
        </linearGradient>
        <radialGradient id="spot" cx="50%" cy="40%" r="55%">
          <stop offset="0%" stop-color="${palette.spotlight}" stop-opacity="0.34" />
          <stop offset="70%" stop-color="${palette.spotlight}" stop-opacity="0.06" />
          <stop offset="100%" stop-color="${palette.studioBot}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="garmentShade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${palette.garmentHi}" />
          <stop offset="55%" stop-color="${palette.garmentMid}" />
          <stop offset="100%" stop-color="${palette.garmentLow}" />
        </linearGradient>
        <linearGradient id="garmentFold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${palette.garmentMid}" />
          <stop offset="100%" stop-color="${palette.garmentLow}" />
        </linearGradient>
        <pattern id="weave" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 8 L8 0 M-2 2 L2 -2 M6 10 L10 6" stroke="${palette.rim}" stroke-opacity="0.22" stroke-width="0.9" />
        </pattern>
        <pattern id="ribPattern" width="12" height="12" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="12" stroke="${palette.rim}" stroke-opacity="0.28" stroke-width="2" />
        </pattern>
      </defs>
      <rect width="600" height="750" fill="url(#bgGrad)" />
      <rect width="600" height="750" fill="url(#spot)" />
      <rect x="22" y="22" width="556" height="706" fill="none" stroke="${palette.rim}" stroke-opacity="0.32" stroke-width="1" />
      <rect x="38" y="38" width="9" height="9" fill="#DB0D75" />
      <text x="58" y="47" fill="${palette.muted}" font-family="monospace" font-size="13" letter-spacing="3">${safeCode}</text>
      <text x="560" y="47" text-anchor="end" fill="${palette.muted}" font-family="monospace" font-size="11" letter-spacing="2.5">VIDEYA ATELIER</text>
      ${getEditorialGarmentArtwork(silhouette, variant, palette.rim)}
      <line x1="38" y1="674" x2="562" y2="674" stroke="${palette.rim}" stroke-opacity="0.35" stroke-width="1" />
      <text x="38" y="704" fill="${palette.text}" font-family="sans-serif" font-weight="700" font-size="16" letter-spacing="2.5">${safeTitle}</text>
      <text x="562" y="704" text-anchor="end" fill="#DB0D75" font-family="monospace" font-size="12" letter-spacing="2">READY STATE</text>
    </svg>
  `.trim();

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
