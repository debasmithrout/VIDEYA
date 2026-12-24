import { productImageSource } from '@/types/catalog';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  GripVertical,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { getCartItemKey, useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';
import {
  evaluateAndAddProductToCart,
  getVariantStock,
  isSizeOptionAvailable,
  persistLookbookDragHintDismissed,
  readLookbookDragHintDismissed,
} from './lookbookBagUtils';
import type { LookbookOutfit } from './types';

export interface StartProductDragPayload {
  source: HTMLElement;
  product: Product;
  selectedSize?: GarmentSize;
  selectedColor: string;
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
}

interface InThisLookPanelProps {
  outfit: LookbookOutfit;
  selectedProductId?: string | null;
  onSelectProduct?: (productId: string) => void;
  onCloseMobile?: () => void;
  onStartProductDrag?: (payload: StartProductDragPayload) => void;
  draggingProductId?: string | null;
  droppedProductTrigger?: { productId: string; nonce: number } | null;
  invalidDropTrigger?: { productId: string; nonce: number } | null;
  onItemAddedToBag?: (summary: string, productTitle: string) => void;
  onInteraction?: () => void;
  dragHintDismissed?: boolean;
  onDismissDragHint?: () => void;
  unavailableMessage?: string | null;
  onRetry?: () => void;
  className?: string;
}

export const InThisLookPanel: React.FC<InThisLookPanelProps> = ({
  outfit,
  selectedProductId = null,
  onSelectProduct,
  onCloseMobile,
  onStartProductDrag,
  draggingProductId = null,
  droppedProductTrigger = null,
  invalidDropTrigger = null,
  onItemAddedToBag,
  onInteraction,
  dragHintDismissed: controlledHintDismissed,
  onDismissDragHint,
  unavailableMessage = null,
  onRetry,
  className = '',
}) => {
  const { cart, addToCart, openDrawer, cartSyncError } = useStorefront();

  useEffect(() => {
    if (cartSyncError) {
      setAddedFullLook(false);
      setAddedItemMap({});
      setPanelFeedback({ type: 'error', message: cartSyncError });
    }
  }, [cartSyncError]);

  const [selectedSizes, setSelectedSizes] = useState<Record<string, GarmentSize>>({});
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [addedItemMap, setAddedItemMap] = useState<Record<string, boolean>>({});
  const [addedFullLook, setAddedFullLook] = useState(false);

  // Explicit size-selection prompt shown when user adds/drops a sized piece without picking size first
  const [pendingSizePromptProduct, setPendingSizePromptProduct] = useState<Product | null>(null);
  const [showFullLookSizePicker, setShowFullLookSizePicker] = useState(false);

  const [localHintDismissed, setLocalHintDismissed] = useState<boolean>(() =>
    readLookbookDragHintDismissed()
  );
  const hintDismissed = controlledHintDismissed ?? localHintDismissed;

  const [panelFeedback, setPanelFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const prompt = useRef<HTMLDivElement>(null);
  const timers = useRef(new Set<number>());
  const later = (callback: () => void, ms: number) => {
    const timer = window.setTimeout(() => { timers.current.delete(timer); callback(); }, ms);
    timers.current.add(timer);
  };
  useEffect(() => () => timers.current.forEach(id => window.clearTimeout(id)), []);
  useEffect(() => {
    if (!pendingSizePromptProduct) return;
    prompt.current?.scrollIntoView({block:'nearest', behavior:'instant'});
    prompt.current?.querySelector<HTMLButtonElement>('button[aria-disabled="false"]')?.focus({preventScroll:true});
  }, [pendingSizePromptProduct]);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const singleAddLockRef = useRef<Record<string, boolean>>({});
  const lastDropNonceRef = useRef(droppedProductTrigger?.nonce ?? 0);
  const lastInvalidDropNonceRef = useRef(invalidDropTrigger?.nonce ?? 0);

  const handleDismissHint = () => {
    persistLookbookDragHintDismissed();
    setLocalHintDismissed(true);
    onDismissDragHint?.();
  };

  useEffect(() => {
    if (droppedProductTrigger) {
      persistLookbookDragHintDismissed();
      setLocalHintDismissed(true);
      onDismissDragHint?.();
    }
  }, [draggingProductId, droppedProductTrigger, onDismissDragHint]);

  useEffect(() => {
    setPendingSizePromptProduct(null);
    setShowFullLookSizePicker(false);
    setPanelFeedback(null);
    setAddedItemMap({});
  }, [outfit.id]);

  useEffect(() => {
    if (!selectedProductId) return;
    const el = itemRefs.current[selectedProductId];
    el?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
  }, [selectedProductId]);

  const cartKeys = useMemo(
    () => new Set(cart.map((item) => getCartItemKey(item))),
    [cart]
  );

  const totalLookPriceInr = useMemo(
    () => outfit.products.reduce((acc, p) => acc + p.price_inr, 0),
    [outfit.products]
  );

  const getChosenColor = (product: Product): string =>
    selectedColors[product.id] || product.available_colors[0]?.name || 'Default';

  const attemptAddSingleProduct = async (product: Product, overrideSize?: GarmentSize) => {
    onInteraction?.();
    if (fullLock.current || singleAddLockRef.current[product.id]) return;

    const chosenSize = overrideSize ?? selectedSizes[product.id];
    const chosenColor = getChosenColor(product);

    const stock = getVariantStock(product, chosenSize, chosenColor);
    const existing = cart.find(item => item.productId === product.id &&
      item.size === chosenSize && item.colorName === chosenColor);
    if (existing && stock !== null && existing.quantity >= stock) {
      setPanelFeedback({type:'error', message:'All available units of this size and colour are already in your bag.'});
      return;
    }
    let completion: Promise<boolean> | void = undefined;
    const outcome = evaluateAndAddProductToCart({
      product,
      selectedSize: chosenSize,
      selectedColor: chosenColor,
      addToCartFn: (...args) => { completion = addToCart(...args); },
    });

    if (!outcome.ok) {
      if (outcome.reason === 'MISSING_SIZE') {
        setPendingSizePromptProduct(product);
        setPanelFeedback({
          type: 'info',
          message: `Select a size for ${product.title} to complete adding to bag.`,
        });
        return;
      }
      setPanelFeedback({
        type: 'error',
        message: outcome.message || 'Unable to add this piece to bag.',
      });
      return;
    }

    singleAddLockRef.current[product.id] = true;
    if (await Promise.resolve<boolean | void>(completion) === false) {
      singleAddLockRef.current[product.id] = false;
      setPanelFeedback({type:'error',message:'Bag update failed. Check your bag before retrying.'});
      return;
    }
    const labelSummary = outcome.resolvedSize
      ? `${product.title} (${outcome.resolvedSize})`
      : product.title;

    onItemAddedToBag?.(
      outcome.resolvedSize
        ? `${product.title.split(' ')[0]} · ${outcome.resolvedSize}`
        : product.title,
      labelSummary
    );

    setPanelFeedback({
      type: 'success',
      message: outcome.message || `Added ${product.title} to bag.`,
    });

    setAddedItemMap((prev) => ({ ...prev, [product.id]: true }));
    later(() => {
      singleAddLockRef.current[product.id] = false;
      setAddedItemMap((prev) => ({ ...prev, [product.id]: false }));
    }, 1200);
  };

  const handleSelectSize = (product: Product, size: GarmentSize) => {
    onInteraction?.();
    const chosenColor = getChosenColor(product);
    if (!isSizeOptionAvailable(product, size, chosenColor)) {
      setPanelFeedback({
        type: 'error',
        message: `${product.title} size ${size} is out of stock.`,
      });
      return;
    }

    setSelectedSizes((prev) => ({ ...prev, [product.id]: size }));
    setPanelFeedback(null);

    // If customer was answering the post-drop/post-click size prompt, finish adding immediately
    if (pendingSizePromptProduct?.id === product.id) {
      setPendingSizePromptProduct(null);
      attemptAddSingleProduct(product, size);
    }
  };

  const handleSelectColor = (productId: string, color: string) => {
    onInteraction?.();
    setSelectedColors((prev) => ({ ...prev, [productId]: color }));
    setPanelFeedback(null);
  };

  // Handle successful drop onto VIDEYA Shopping Bag
  useEffect(() => {
    if (!droppedProductTrigger || droppedProductTrigger.nonce === lastDropNonceRef.current) {
      return;
    }
    lastDropNonceRef.current = droppedProductTrigger.nonce;
    const match = outfit.products.find((p) => p.id === droppedProductTrigger.productId);
    if (match) {
      attemptAddSingleProduct(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [droppedProductTrigger]);

  // Handle pointer release outside the VIDEYA Bag target
  useEffect(() => {
    if (!invalidDropTrigger || invalidDropTrigger.nonce === lastInvalidDropNonceRef.current) {
      return;
    }
    lastInvalidDropNonceRef.current = invalidDropTrigger.nonce;
    const match = outfit.products.find((p) => p.id === invalidDropTrigger.productId);
    if (match) {
      setPanelFeedback({
        type: 'info',
        message: `Drop ${match.title} inside the VIDEYA Bag target (or tap + Add) to add it.`,
      });
    }
  }, [invalidDropTrigger, outfit.products]);

  const fullLock = useRef(false);
  const handleAddFullLook = async () => {
    if (fullLock.current || Object.values(singleAddLockRef.current).some(Boolean)) return;
    onInteraction?.();

    const missingSizes = outfit.products.filter(
      (p) => p.available_sizes.length > 0 && !selectedSizes[p.id]
    );
    if (missingSizes.length > 0) {
      setShowFullLookSizePicker(true);
      setPanelFeedback({
        type: 'info',
        message: `Select sizes for ${missingSizes.map((m) => m.title).join(', ')} before adding full look.`,
      });
      return;
    }

    const toAdd: Array<{ product: Product; size?: GarmentSize; color: string }> = [];
    let alreadyInBagCount = 0;

    for (const product of outfit.products) {
      const sz = selectedSizes[product.id];
      const clr = getChosenColor(product);
      const stock = getVariantStock(product, sz, clr);
      if (stock !== null && stock <= 0) {
        setPanelFeedback({
          type: 'error',
          message: `${product.title}${sz ? ` (Size ${sz})` : ''} is currently out of stock.`,
        });
        return;
      }
      const key = sz
        ? getCartItemKey({ productId: product.id, size: sz, colorName: clr })
        : getCartItemKey({
            productId: product.id,
            size: (product.available_sizes[0] || 'M') as GarmentSize,
            colorName: clr,
          });
      if (cartKeys.has(key)) {
        alreadyInBagCount += 1;
      } else {
        toAdd.push({ product, size: sz, color: clr });
      }
    }

    if (toAdd.length === 0) {
      setPanelFeedback({
        type: 'info',
        message: 'All selected pieces from this look are already in your bag.',
      });
      return;
    }

    try {
      fullLock.current = true;
      for (const {product, size, color} of toAdd) {
        if (await addToCart(product, size, color) === false) throw new Error('Cart sync failed');
      }
    } catch {
      setPanelFeedback({
        type: 'error',
        message: 'Could not update your shopping bag. Please try again.',
      });
      return;
    } finally {
      fullLock.current = false;
    }

    setShowFullLookSizePicker(false);
    setAddedFullLook(true);

    const summary =
      alreadyInBagCount > 0
        ? `Added ${toAdd.length} remaining ${toAdd.length === 1 ? 'piece' : 'pieces'} (${alreadyInBagCount} already in bag).`
        : `Added all ${toAdd.length} pieces from ${outfit.lookCode} to your bag.`;

    onItemAddedToBag?.(`${outfit.lookCode} · ${toAdd.length} Added`, summary);
    setPanelFeedback({ type: 'success', message: summary });

    later(() => {
      setAddedFullLook(false);
    }, 1000);
  };

  return (
    <aside
      aria-label="In This Look Product Specifications and Cart"
      className={`bg-white border border-[var(--color-ice-blue)] rounded-arch flex flex-col justify-between shadow-sm ${className}`}
    >
      {/* Top Clean Editorial Header */}
      <div className="p-5 sm:p-6 border-b border-[var(--color-ice-blue)] flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
            <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--color-deep-blue)] uppercase font-semibold">
              {outfit.lookCode} — {outfit.title}
            </span>
          </div>
          <h3 className="font-editorial text-xl sm:text-2xl font-bold text-[var(--color-deep-blue)] tracking-tight uppercase">
            IN THIS LOOK
          </h3>
          <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
            {outfit.editorialDescription}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-0.5 bg-[var(--color-ice-blue)]/65 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold tracking-[0.14em] uppercase rounded-sharp">
            {outfit.products.length} PIECES
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close In This Look drawer"
              className="lg:hidden p-1.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] border border-[var(--color-ice-blue)] rounded-sharp cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* First-Use Dismissible Drag Instruction Hint */}
      {!hintDismissed && (
        <div
          data-testid="lookbook-drag-hint"
          className="px-4 sm:px-5 py-2 bg-[var(--color-ice-blue)]/35 border-b border-[var(--color-ice-blue)] flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--color-deep-blue)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <GripVertical className="w-3 h-3 text-[var(--color-fuchsia)]" />
            Drag a look to your bag or tap +
          </span>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[var(--ink-muted)]">Hold on mobile</span>
            <button
              type="button"
              onClick={handleDismissHint}
              aria-label="Dismiss drag guidance"
              className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Vertical Product List */}
      <div className="p-4 sm:p-5 space-y-3.5 lg:overflow-y-auto lg:max-h-[450px]">
        {outfit.products.length === 0 ? (
          <div
            role={unavailableMessage ? 'alert' : 'status'}
            className="p-5 bg-[var(--color-ice-blue)]/30 border border-[var(--border-strong)] rounded-sharp text-center space-y-3"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)]">
              {unavailableMessage ? 'LIVE GARMENTS UNAVAILABLE' : 'EDITORIAL PREVIEW'}
            </p>
            <p className="text-xs text-[var(--color-deep-blue)] leading-relaxed">
              {unavailableMessage ??
                'No live catalog pieces are linked to this look right now.'}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer"
              >
                Retry Lookbook
              </button>
            )}
          </div>
        ) : (
        outfit.products.map((product, index) => {
          const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
          const chosenSize = selectedSizes[product.id];
          const chosenColor = getChosenColor(product);
          const stockQty = getVariantStock(product, chosenSize, chosenColor);
          const isOutOfStock = stockQty !== null && stockQty <= 0;
          const isAdded = !!addedItemMap[product.id];
          const isHighlighted = selectedProductId === product.id;
          const isBeingDragged = draggingProductId === product.id;
          const pinMatch = outfit.hotspots.find((h) => h.productId === product.id);
          const pinNumber = pinMatch?.pinNumber ?? index + 1;

          return (
            <article
              key={`${outfit.id}-${product.id}`}
              ref={(el) => {
                itemRefs.current[product.id] = el;
              }}
              data-drag-product-id={product.id}
              draggable={false}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0 || !onStartProductDrag) return;
                const target = e.target as HTMLElement | null;
                if (target?.closest('button, a, input, select, label')) return;
                onStartProductDrag({
                  source: e.currentTarget,
                  product,
                  selectedSize: chosenSize,
                  selectedColor: chosenColor,
                  clientX: e.clientX,
                  clientY: e.clientY,
                  pointerId: e.pointerId,
                  pointerType: e.pointerType,
                });
              }}
              onClick={() => onSelectProduct?.(product.id)}
              onDragStart={e => e.preventDefault()}
              style={{ touchAction: 'pan-y' }}
              className={`group p-3.5 border transition-all duration-200 rounded-sharp flex items-start gap-3.5 select-none ${
                isBeingDragged
                  ? 'border-[var(--color-fuchsia)] bg-[var(--color-fuchsia)]/5 ring-2 ring-[var(--color-fuchsia)]/40 opacity-75 cursor-grabbing'
                  : isHighlighted
                    ? 'border-[var(--color-fuchsia)] bg-[var(--color-ice-blue)]/25 ring-1 ring-[var(--color-fuchsia)] cursor-grab'
                    : 'border-[var(--color-ice-blue)] bg-white hover:border-[var(--color-deep-blue)]/40 cursor-grab'
              }`}
            >
              {/* Product Thumbnail + Pin Number */}
              <div className="relative w-16 h-20 bg-[var(--color-ice-blue)]/30 border border-[var(--color-ice-blue)] overflow-hidden rounded-sharp shrink-0">
                <Link
                  to={`/products/${product.slug}`}
                  draggable={false}
                  onClick={(e) => e.stopPropagation()}
                  className="block w-full h-full"
                >
                  <CloudinaryImage
                    publicId={productImageSource(primaryImg)}
                    alt={product.title}
                    loading="eager"
                    transforms={{ width: 160, crop: 'fill', aspectRatio: '4:5' }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 pointer-events-none"
                    fallbackSpec={{
                      title: product.title,
                      code: product.sku_prefix,
                      tone: primaryImg?.tone ?? 'ivory',
                      silhouette: primaryImg?.silhouette ?? 'blazer',
                    }}
                  />
                </Link>
                <span
                  className={`absolute top-1 left-1 w-5 h-5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shadow-xs ${
                    isHighlighted
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-white text-[var(--color-deep-blue)] border border-[var(--color-deep-blue)]/30'
                  }`}
                >
                  {pinNumber}
                </span>
              </div>

              {/* Product Details */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        title="Grab card and drag onto the VIDEYA Bag"
                        data-grip=""
                        style={{ touchAction: 'none' }}
                        className="inline-flex items-center justify-center w-10 h-10 cursor-grab text-[var(--ink-muted)]"
                      >
                        <GripVertical className="w-5 h-5" />
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        VIDEYA · {product.category}
                      </span>
                      {isHighlighted && (
                        <span className="px-1.5 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[8px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                          PIN {pinNumber}
                        </span>
                      )}
                      {isOutOfStock && (
                        <span className="px-1.5 py-0.5 bg-[var(--color-deep-blue)] text-white font-mono text-[8px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                          OUT OF STOCK
                        </span>
                      )}
                    </div>

                    <Link
                      to={`/products/${product.slug}`}
                      draggable={false}
                      onClick={(e) => e.stopPropagation()}
                      className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors block mt-0.5 truncate"
                    >
                      {product.title}
                    </Link>
                    <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] mt-0.5">
                      {formatInr(product.price_inr)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={(e) => {
                      e.stopPropagation();
                      attemptAddSingleProduct(product);
                    }}
                    aria-label={
                      chosenSize
                        ? `Add ${product.title} size ${chosenSize} to bag`
                        : product.available_sizes.length > 0
                          ? `Select size and add ${product.title} to bag`
                          : `Add ${product.title} to bag`
                    }
                    className={`min-h-[34px] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      isAdded
                        ? 'bg-[var(--color-deep-blue)] text-white'
                        : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> ADDED
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" /> ADD
                      </>
                    )}
                  </button>
                </div>

                {/* Size Selector (Never picks an arbitrary size silently) */}
                {product.available_sizes.length > 0 && (
                  <div
                    className="flex items-center gap-1 flex-wrap pt-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="font-mono text-[9px] text-[var(--ink-muted)] uppercase mr-0.5">
                      {chosenSize ? `SIZE (${chosenSize}):` : 'SIZE:'}
                    </span>
                    {product.available_sizes.map((sz) => {
                      const available = isSizeOptionAvailable(product, sz, chosenColor);
                      const isActive = chosenSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          disabled={!available}
                          aria-disabled={!available}
                          aria-pressed={isActive}
                          title={!available ? `${sz} out of stock` : `Select size ${sz}`}
                          onClick={() => handleSelectSize(product, sz)}
                          className={`min-h-[30px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 font-mono text-[10px] sm:text-[9px] rounded-full sm:rounded-sharp transition-colors ${
                            !available
                              ? 'bg-gray-100 border border-gray-200 text-gray-400 line-through cursor-not-allowed'
                              : isActive
                                ? 'bg-[var(--color-fuchsia)] text-white font-semibold cursor-pointer'
                                : 'bg-[var(--color-ice-blue)]/40 border border-[var(--color-ice-blue)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] cursor-pointer'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Colorway + View Product Row */}
                <div
                  className="flex items-center justify-between gap-2 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {product.available_colors && product.available_colors.length > 0 ? (
                    <div className="flex items-center gap-1">
                      {product.available_colors.map((c) => {
                        const isColorActive = chosenColor === c.name;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => handleSelectColor(product.id, c.name)}
                            title={c.name}
                            aria-label={`${product.title} color ${c.name}`}
                            aria-pressed={isColorActive}
                            style={{ backgroundColor: c.hex }}
                            className={`w-2.5 h-2.5 rounded-full border cursor-pointer ${
                              isColorActive
                                ? 'border-[var(--color-deep-blue)] ring-1 ring-[var(--color-fuchsia)]'
                                : 'border-[var(--border-strong)]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <span />
                  )}

                  <Link
                    to={`/products/${product.slug}`}
                    draggable={false}
                    className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
                  >
                    View Product <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </article>
          );
        }))}

        {/* Post-Drop / Post-Click Quick Size Selection Prompt */}
        {pendingSizePromptProduct && (
          <div
              ref={prompt}
            role="dialog"
            aria-label={`Select size for ${pendingSizePromptProduct.title}`}
            className="p-3.5 bg-[var(--color-ice-blue)]/45 border-2 border-[var(--color-fuchsia)] rounded-sharp space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)] block">
                  SELECT SIZE TO ADD TO BAG
                </span>
                <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] mt-0.5">
                  {pendingSizePromptProduct.title} · {getChosenColor(pendingSizePromptProduct)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingSizePromptProduct(null)}
                aria-label="Cancel size selection"
                className="p-1 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pendingSizePromptProduct.available_sizes.map((sz) => {
                const available = isSizeOptionAvailable(
                  pendingSizePromptProduct,
                  sz,
                  getChosenColor(pendingSizePromptProduct)
                );
                return (
                  <button
                    key={sz}
                    type="button"
                    disabled={!available}
                    aria-disabled={!available}
                    onClick={() => handleSelectSize(pendingSizePromptProduct, sz)}
                    className={`px-2.5 py-1 font-mono text-[11px] rounded-sharp border transition-colors ${
                      !available
                        ? 'bg-gray-100 border-gray-200 text-gray-400 line-through cursor-not-allowed'
                        : 'bg-white border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] hover:text-white cursor-pointer'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline Full-Look Size Selector if ADD FULL LOOK clicked before picking every size */}
        {showFullLookSizePicker && (
          <div className="p-3.5 bg-[var(--color-ice-blue)]/45 border-2 border-[var(--color-deep-blue)] rounded-sharp space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
                CONFIRM SIZES FOR FULL LOOK
              </span>
              <button
                type="button"
                onClick={() => setShowFullLookSizePicker(false)}
                aria-label="Close full look size selector"
                className="p-0.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              {outfit.products
                .filter((p) => p.available_sizes.length > 0 && !selectedSizes[p.id])
                .map((p) => (
                  <div key={p.id} className="space-y-1">
                    <p className="font-mono text-[10px] font-semibold text-[var(--color-deep-blue)]">
                      {p.title}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {p.available_sizes.map((sz) => {
                        const available = isSizeOptionAvailable(p, sz, getChosenColor(p));
                        return (
                          <button
                            key={sz}
                            type="button"
                            disabled={!available}
                            aria-disabled={!available}
                            onClick={() =>
                              setSelectedSizes((prev) => ({ ...prev, [p.id]: sz }))
                            }
                            className={`px-2 py-0.5 font-mono text-[10px] rounded-sharp border ${
                              !available
                                ? 'bg-gray-100 border-gray-200 text-gray-400 line-through cursor-not-allowed'
                                : 'bg-white border-[var(--color-ice-blue)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] cursor-pointer'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Complete The Look Footer */}
      <div className="p-5 sm:p-6 bg-white border-t border-[var(--color-ice-blue)] rounded-b-arch space-y-3.5">
        {panelFeedback && (
          <div
            role={panelFeedback.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`px-3 py-2 rounded-sharp text-xs flex items-start justify-between gap-2 border-l-2 ${
              panelFeedback.type === 'error'
                ? 'bg-[var(--color-fuchsia)]/10 border-[var(--color-fuchsia)] text-[var(--color-deep-blue)]'
                : 'bg-[var(--color-ice-blue)]/55 border-[var(--color-deep-blue)] text-[var(--color-deep-blue)]'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {panelFeedback.type === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
              ) : (
                <Check className="w-3.5 h-3.5 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
              )}
              <span>{panelFeedback.message}</span>
            </div>
            {(panelFeedback.type === 'success' || panelFeedback.type === 'info') && (
              <button
                type="button"
                onClick={() => openDrawer('cart')}
                className="font-mono text-[10px] font-bold uppercase text-[var(--color-fuchsia)] hover:underline shrink-0 cursor-pointer"
              >
                Open Bag
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--color-fuchsia)] block">
              COMPLETE THE LOOK
            </span>
            <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] mt-0.5">
              {outfit.products.length} Coordinated Catalog Items
            </p>
          </div>
          {outfit.products.length > 0 && (
            <div className="text-right">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)] block">
                TOTAL
              </span>
              <span className="font-mono text-base sm:text-lg font-bold text-[var(--color-deep-blue)]">
                {formatInr(totalLookPriceInr)}
              </span>
            </div>
          )}
        </div>

        {outfit.products.length > 0 && (
          <button
            type="button"
            onClick={handleAddFullLook}
            disabled={addedFullLook}
            className={`w-full py-3.5 px-4 font-mono text-xs font-semibold uppercase tracking-[0.16em] transition-colors rounded-sharp flex items-center justify-center gap-2 shadow-sm ${
              addedFullLook
                ? 'bg-[var(--color-deep-blue)] text-white'
                : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white cursor-pointer'
            }`}
          >
            {addedFullLook ? (
              <>
                <Check className="w-4 h-4" /> ADDED FULL LOOK TO BAG
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" /> ADD FULL LOOK TO BAG
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        )}
      </div>
    </aside>
  );
};
