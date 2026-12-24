import { productImageSource } from '@/types/catalog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ShoppingBag, Sparkles, X, Box, Eye } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { Garment360Viewer } from './Garment360Viewer';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize } from '@/types/catalog';
import type { ShowroomDisplayItem } from './types';

interface ProductFocusPanelProps {
  item: ShowroomDisplayItem;
  onClose: () => void;
}

export function ProductFocusPanel({ item, onClose }: ProductFocusPanelProps) {
  const product = item.product;
  const { addToCart } = useStorefront();

  const [viewMode, setViewMode] = useState<'3d' | 'gallery'>('3d');
  const [selectedSize, setSelectedSize] = useState<GarmentSize>(
    product.available_sizes[0] ?? 'M'
  );
  const [selectedColor, setSelectedColor] = useState<string>(
    product.available_colors[0]?.name ?? 'Midnight Navy'
  );
  const [addedAnimation, setAddedAnimation] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [onClose]);

  const selectedColorHex = useMemo(() => {
    const match = product.available_colors.find((c) => c.name === selectedColor);
    return match?.hex ?? '#07142F';
  }, [product.available_colors, selectedColor]);

  const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
  const secondaryImg = product.images.find((img) => !img.is_primary) ?? primaryImg;
  const [activeImage, setActiveImage] = useState(primaryImg);

  const handleAddToCart = () => {
    addToCart(product, selectedSize, selectedColor);
    setAddedAnimation(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setAddedAnimation(false), 1600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-product-title"
      className="absolute inset-y-0 right-0 z-20 w-full max-w-md bg-[var(--surface-navy)]/95 backdrop-blur-md text-[var(--ink-ivory)] border-l border-[var(--border-navy-strong)] flex flex-col justify-between shadow-2xl transition-transform duration-500 ease-out"
    >
      {/* Top Header Bar */}
      <div className="px-6 py-4 bg-[var(--bg-black)]/90 border-b border-[var(--border-navy)] flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.14em] text-[var(--ink-on-navy-muted)] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Showroom
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close product inspector"
          className="p-1.5 text-[var(--ink-on-navy-muted)] hover:text-white transition-colors rounded-sharp"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Inspection Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* View Mode Toggle: 3D Model vs 2D Gallery */}
        <div className="space-y-3">
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-black)] border border-[var(--border-navy)] rounded-sharp">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors rounded-sharp ${
                viewMode === '3d'
                  ? 'bg-[var(--accent-blue)] text-white font-semibold shadow-sm'
                  : 'text-[var(--ink-on-navy-muted)] hover:text-white'
              }`}
            >
              <Box className="w-3 h-3" />
              360° 3D Model
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors rounded-sharp ${
                viewMode === 'gallery'
                  ? 'bg-[var(--accent-blue)] text-white font-semibold shadow-sm'
                  : 'text-[var(--ink-on-navy-muted)] hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              Editorial Gallery
            </button>
          </div>

          {/* Active Visual Mode Viewer */}
          {viewMode === '3d' ? (
            <Garment360Viewer
              product={product}
              selectedColorHex={selectedColorHex}
            />
          ) : (
            <div className="space-y-2">
              <div className="relative aspect-[4/5] bg-[var(--bg-black)] rounded-arch overflow-hidden border border-[var(--border-navy)]">
                <CloudinaryImage
                  publicId={productImageSource(activeImage)}
                  alt={product.title}
                  transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                  className="w-full h-full object-cover"
                  fallbackSpec={{
                    title: product.title,
                    code: product.sku_prefix,
                    tone: activeImage?.tone ?? 'navy',
                    silhouette: activeImage?.silhouette ?? 'blazer',
                    variant: activeImage?.variant ?? 'front',
                  }}
                />

                <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[var(--bg-black)]/80 text-[var(--accent-blue)] border border-[var(--border-navy)] font-mono text-[9px] uppercase tracking-[0.16em]">
                  SHOWROOM POSITION // {item.zone}
                </div>
              </div>

              {/* Front / Detail Angle Selectors */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveImage(primaryImg)}
                  className={`flex-1 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] border transition-colors rounded-sharp ${
                    activeImage?.id === primaryImg?.id
                      ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white'
                      : 'bg-[var(--bg-navy)] border-[var(--border-navy)] text-[var(--ink-on-navy-muted)] hover:text-white'
                  }`}
                >
                  Front Angle
                </button>
                {secondaryImg && (
                  <button
                    type="button"
                    onClick={() => setActiveImage(secondaryImg)}
                    className={`flex-1 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] border transition-colors rounded-sharp ${
                      activeImage?.id === secondaryImg?.id
                        ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white'
                        : 'bg-[var(--bg-navy)] border-[var(--border-navy)] text-[var(--ink-on-navy-muted)] hover:text-white'
                    }`}
                  >
                    Detail Construction
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Product Identity & Price */}
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-[0.16em] text-[var(--accent-blue)] uppercase">
              {product.category}
            </span>
            {product.badge && (
              <span className="px-1.5 py-0.5 bg-[var(--accent-blue)]/20 border border-[var(--accent-blue)] text-[9px] font-mono uppercase text-white rounded-sharp">
                {product.badge}
              </span>
            )}
          </div>
          <h2 id="focus-product-title" className="editorial-heading text-2xl font-bold text-white uppercase mt-1">
            {product.title}
          </h2>
          <p className="text-xs text-[var(--ink-on-navy-muted)] mt-1">
            {product.subtitle}
          </p>

          <div className="flex items-baseline gap-3 mt-3">
            <span className="font-editorial text-2xl font-bold text-white">
              {formatInr(product.price_inr)}
            </span>
            {product.compare_at_price_inr && (
              <span className="font-mono text-xs text-[var(--ink-on-navy-muted)] line-through">
                {formatInr(product.compare_at_price_inr)}
              </span>
            )}
          </div>
        </div>

        {/* Textile Spec Block */}
        <div className="p-3.5 bg-[var(--bg-navy)] border border-[var(--border-navy)] rounded-arch space-y-1.5">
          <p className="eyebrow-label text-[var(--accent-blue)]">FABRIC SPECIFICATION</p>
          <p className="text-xs text-[var(--ink-ivory)] leading-relaxed">
            {product.fabric_spec}
          </p>
        </div>

        {/* Colorway Selection */}
        <div className="space-y-2">
          <p className="eyebrow-label text-[var(--ink-on-navy-muted)]">
            COLORWAY: <span className="text-white">{selectedColor}</span>
          </p>
          <div className="flex items-center gap-2">
            {product.available_colors.map((color) => {
              const isSelected = selectedColor === color.name;
              return (
                <button
                  key={color.name}
                  type="button"
                  onClick={() => setSelectedColor(color.name)}
                  title={color.name}
                  className={`w-7 h-7 border rounded-sharp transition-transform ${
                    isSelected
                      ? 'ring-2 ring-[var(--accent-blue)] ring-offset-2 ring-offset-[var(--bg-navy)] scale-110'
                      : 'border-[var(--border-navy-strong)] opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: color.hex }}
                />
              );
            })}
          </div>
        </div>

        {/* Size Selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="eyebrow-label text-[var(--ink-on-navy-muted)]">
              SIZE: <span className="text-white">{selectedSize}</span>
            </p>
            <span className="font-mono text-[10px] text-[var(--accent-blue)] uppercase">
              TAILORED FIT
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {product.available_sizes.map((size) => {
              const active = selectedSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedSize(size)}
                  className={`py-2 px-1 border font-mono text-xs uppercase transition-colors rounded-arch ${
                    active
                      ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white font-bold'
                      : 'bg-[var(--bg-navy)] border-[var(--border-navy-strong)] text-[var(--ink-on-navy-muted)] hover:border-white hover:text-white'
                  }`}
                >
                  {size}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Sticky Action Bar */}
      <div className="p-6 bg-[var(--bg-black)]/95 border-t border-[var(--border-navy)] space-y-2">
        <button
          type="button"
          onClick={handleAddToCart}
          className="w-full py-4 px-6 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-white font-mono text-xs uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch font-semibold"
        >
          {addedAnimation ? (
            <>
              <Check className="w-4 h-4" /> ADDED TO BAG
            </>
          ) : (
            <>
              <ShoppingBag className="w-4 h-4" /> ADD TO BAG — {formatInr(product.price_inr)}
            </>
          )}
        </button>

        <p className="text-center font-mono text-[10px] tracking-[0.14em] text-[var(--ink-on-navy-muted)] uppercase">
          <Sparkles className="w-3 h-3 inline text-[var(--accent-blue)] mr-1" />
          READY 24H DISPATCH • 30-DAY EXCHANGE
        </p>
      </div>
    </div>
  );
}
