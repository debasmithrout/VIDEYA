import React, { useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';

interface FloatingShoppingBagProps {
  cartCount: number;
  isDraggingProduct: boolean;
  isPointerOverTarget?: boolean;
  isPointerApproachingTarget?: boolean;
  lastAddedNotice: string | null;
  justDroppedPulse?: boolean;
  onDropProductId: (productId: string) => void;
  onOpenBag: () => void;
  containerRef?: React.Ref<HTMLDivElement>;
  compact?: boolean;
  className?: string;
}

export const FloatingShoppingBag: React.FC<FloatingShoppingBagProps> = ({
  cartCount,
  isDraggingProduct,
  isPointerOverTarget = false,
  isPointerApproachingTarget = false,
  lastAddedNotice,
  justDroppedPulse = false,
  onDropProductId,
  onOpenBag,
  containerRef,
  compact = false,
  className = '',
}) => {
  const [isNativeDragOver, setIsNativeDragOver] = useState(false);

  const isHighlightedOver = isPointerOverTarget || isNativeDragOver;
  const isApproaching = isDraggingProduct && isPointerApproachingTarget && !isHighlightedOver;

  return (
    <div
      ref={containerRef}
      data-testid="lookbook-floating-bag"
      data-drop-active={isHighlightedOver ? 'true' : 'false'}
      data-dragging={isDraggingProduct ? 'true' : 'false'}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('application/x-videya-look-product')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setIsNativeDragOver(true);
      }}
      onDragLeave={() => setIsNativeDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsNativeDragOver(false);
        const productId = e.dataTransfer.getData('application/x-videya-look-product');
        if (productId) {
          onDropProductId(productId);
        }
      }}
      className={`transition-all duration-200 ${className}`}
    >
      <button
        type="button"
        onClick={onOpenBag}
        aria-label={
          isDraggingProduct
            ? `Drop product here to add to VIDEYA shopping bag (${cartCount} items)`
            : `Open VIDEYA shopping bag (${cartCount} items)`
        }
        className={`group flex items-center gap-2.5 ${
          compact ? 'w-full justify-between px-3.5 py-2.5' : 'px-3.5 py-2.5'
        } rounded-arch border transition-all duration-200 cursor-pointer shadow-md backdrop-blur-xs ${
          isHighlightedOver
            ? 'bg-[var(--color-fuchsia)] border-white text-white scale-[1.06] ring-4 ring-[var(--color-fuchsia)]/35 shadow-xl'
            : isApproaching
              ? 'bg-[var(--color-deep-blue)] border-[var(--color-fuchsia)] text-white scale-[1.03] ring-4 ring-[var(--color-fuchsia)]/25'
              : isDraggingProduct
                ? 'bg-[var(--color-deep-blue)] border-[var(--color-fuchsia)] text-white ring-2 ring-[var(--color-fuchsia)]/40'
                : justDroppedPulse
                  ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white scale-[1.04] ring-2 ring-[var(--color-deep-blue)]/25'
                  : 'bg-white/95 hover:bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)]/25 text-[var(--color-deep-blue)] hover:text-white'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`relative flex items-center justify-center w-8 h-8 rounded-sharp shrink-0 transition-colors ${
              isHighlightedOver || isDraggingProduct || justDroppedPulse
                ? 'bg-white/15'
                : 'bg-[var(--color-ice-blue)]/65 group-hover:bg-white/15'
            }`}
          >
            {(lastAddedNotice || justDroppedPulse) && !isDraggingProduct ? (
              <Check
                className={`w-4 h-4 ${
                  justDroppedPulse ? 'text-white' : 'text-[var(--color-fuchsia)] group-hover:text-white'
                }`}
              />
            ) : (
              <ShoppingBag className="w-4 h-4" />
            )}
            <span
              data-testid="lookbook-bag-count"
              aria-hidden="true"
              className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 font-mono text-[9px] font-bold flex items-center justify-center rounded-none transition-transform duration-200 ${
                justDroppedPulse ? 'scale-125 bg-white text-[var(--color-deep-blue)]' : 'bg-[var(--color-fuchsia)] text-white'
              }`}
            >
              {cartCount}
            </span>
          </div>

          <div className="text-left min-w-0">
            <div className="flex items-center gap-1.5">
              <VideyaLogo
                variant="mark"
                surface={isHighlightedOver || isDraggingProduct || justDroppedPulse ? 'dark' : 'light'}
                className="w-3.5 h-3.5 opacity-90 shrink-0"
              />
              <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] opacity-85">
                {isHighlightedOver ? 'DROP ZONE ACTIVE' : 'VIDEYA BAG'}
              </span>
            </div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] truncate max-w-[195px] mt-0.5">
              {isHighlightedOver
                ? 'Release to Add to Bag'
                : isDraggingProduct
                  ? 'Drop Product Here'
                  : lastAddedNotice
                    ? lastAddedNotice
                    : cartCount > 0
                      ? `${cartCount} ${cartCount === 1 ? 'Piece' : 'Pieces'} in Bag`
                      : 'Drag a Piece Here'}
            </p>
          </div>
        </div>

        {compact && (
          <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] px-2 py-1 border border-current/25 rounded-sharp shrink-0">
            {isHighlightedOver ? 'DROP' : isDraggingProduct ? 'DROP HERE' : 'VIEW'}
          </span>
        )}
      </button>
    </div>
  );
};
