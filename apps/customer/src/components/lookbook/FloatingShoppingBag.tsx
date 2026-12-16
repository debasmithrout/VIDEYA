import React, { useState } from 'react';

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
      data-caught={justDroppedPulse}
      data-near={isApproaching}
      className={className}
    >
      <button
        type="button"
        onClick={onOpenBag}
        aria-label={
          isDraggingProduct
            ? `Drop product here to add to VIDEYA shopping bag (${cartCount} items)`
            : `Open VIDEYA shopping bag (${cartCount} items)`
        }
        className={`flex items-center gap-4 px-4 py-2 ice-pane text-[var(--color-deep-blue)] border shadow-sm transition-colors
          ${compact ? 'w-full justify-between' : ''}
          ${isHighlightedOver ? 'border-[var(--accent-blue)] ring-2 ring-[var(--accent-blue)]'
          : isApproaching || isDraggingProduct ? 'border-[var(--accent-blue)]' : 'border-black/20 hover:border-black'}`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="paper-bag" aria-hidden="true">
            <svg viewBox="0 0 58 64" fill="none">
              <path className="rear-handle" d="M19 23V13a9 9 0 0 1 18 0v10" stroke="#134371" strokeWidth="2.2" />
              <path className="bag-mouth" d="M6 18l7-4h40l-6 6Z" fill="#DB0D75" />
              <path d="M47 18l6-4 4 43-8 5Z" fill="#134371" />
              <path d="M47 18l4 5 6 34-8 5Z" fill="#D8E2EB" opacity=".34" />
              <path d="M6 18h41l3 44H2Z" fill="#134371" />
              <path d="M6 18h41L2 62Z" fill="#D8E2EB" opacity=".1" />
              <path d="M2 61l8-7h32l8 7" stroke="#D8E2EB" strokeOpacity=".25" />
              <path className="front-handle" d="M15 23V14a10 10 0 1 1 20 0v9" stroke="#134371" strokeWidth="2.5" />
              <path d="M6 18h41M2 61h48" stroke="#D8E2EB" opacity=".52" />
              <path d="M14 22h2m18 0h2" stroke="#DB0D75" strokeWidth="3" />
            </svg>
            <img src="/videya-logo-ivory.png" alt="" />
            <span data-testid="lookbook-bag-count">{cartCount}</span>
          </div>

          <div className="text-left min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] opacity-85">
                {isHighlightedOver ? 'DROP ZONE ACTIVE' : 'VIDEYA BAG'}
              </span>
            </div>
            <p role="status" className="font-mono text-[10px] font-semibold uppercase tracking-wider">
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
