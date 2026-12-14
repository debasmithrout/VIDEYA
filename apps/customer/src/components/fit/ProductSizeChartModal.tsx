import { useEffect, useState } from 'react';
import { Ruler, X } from 'lucide-react';
import {
  formatMeasurementRange,
  formatMeasurementValue,
  resolveProductFitProfile,
} from '@/lib/fitRecommendation';
import { trackStorefrontEvent } from '@/lib/telemetry';
import type { GarmentSize, Product } from '@/types/catalog';
import type { MeasurementUnit, SizingCategory } from '@/types/sizing';

interface ProductSizeChartModalProps {
  open: boolean;
  onClose: () => void;
  product: Product;
  selectedSize?: GarmentSize;
  onSelectSize?: (size: GarmentSize) => void;
  source?: 'pdp' | 'fit_assistant';
}

function renderMeasurementGuide(category: SizingCategory) {
  if (category === 'footwear') {
    return [
      {
        label: 'Heel-to-Toe Length',
        detail:
          'Stand barefoot with your heel lightly touching a wall on a flat sheet of paper. Mark your longest toe and measure straight across to the wall.',
      },
      {
        label: 'Fit Tip',
        detail:
          'Measure in the evening wearing the socks you plan to pair with the footwear. If between sizes, choose the larger UK/IN size.',
      },
    ];
  }

  if (category === 'trousers') {
    return [
      {
        label: 'Waist',
        detail:
          'Measure horizontally around your natural waistband level where you normally wear tailored trousers, keeping one finger of comfort slack.',
      },
      {
        label: 'Hip',
        detail: 'Stand with feet together and measure around the fullest part of your seat/hips.',
      },
      {
        label: 'Inseam',
        detail:
          'Measure along the inside leg seam from the crotch intersection straight down to the ankle hem.',
      },
    ];
  }

  return [
    {
      label: 'Chest',
      detail:
        'Measure horizontally under your arms across the fullest part of your chest while standing relaxed and breathing normally.',
    },
    {
      label: 'Shoulder',
      detail:
        'Measure flat across the upper back from one outer shoulder bone seam straight to the other.',
    },
    {
      label: 'Garment Length',
      detail:
        'Measured from the highest shoulder point beside the collar down vertically to the bottom hem.',
    },
  ];
}

export function ProductSizeChartModal({
  open,
  onClose,
  product,
  selectedSize,
  onSelectSize,
  source = 'pdp',
}: ProductSizeChartModalProps) {
  const resolved = resolveProductFitProfile(product);
  const [unit, setUnit] = useState<MeasurementUnit>(resolved.defaultUnit);

  useEffect(() => {
    setUnit(resolved.defaultUnit);
  }, [product.id, resolved.defaultUnit]);

  useEffect(() => {
    if (!open) return;
    trackStorefrontEvent({
      name: 'size_chart_opened',
      payload: {
        productId: product.id,
        sizingCategory: resolved.sizingCategory,
        source,
      },
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, product.id, resolved.sizingCategory, source]);

  if (!open) return null;

  const guideItems = renderMeasurementGuide(resolved.sizingCategory);
  const hasShoulder = resolved.sizeChart.some((r) => typeof r.shoulderCm === 'number');
  const hasLength = resolved.sizeChart.some((r) => typeof r.lengthCm === 'number');
  const hasGarmentChest = resolved.sizeChart.some((r) => typeof r.garmentChestCm === 'number');
  const hasEu = resolved.sizeChart.some((r) => Boolean(r.euEquivalent));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-chart-modal-title"
    >
      <div
        className="fixed inset-0 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white border border-[var(--border-strong)] rounded-arch deck-elevation">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[var(--color-deep-blue)] text-white px-5 py-4 flex items-center justify-between gap-4 border-b border-white/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <Ruler className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
            <div className="min-w-0">
              <p className="eyebrow-label text-[var(--color-ice-blue)]">
                VIDEYA // SIZE &amp; MEASUREMENT GUIDE
              </p>
              <h2
                id="size-chart-modal-title"
                className="font-editorial text-lg font-semibold uppercase truncate"
              >
                {product.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close size chart"
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6 text-[var(--color-deep-blue)]">
          {/* Product Fit Note + Unit Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
            <div className="space-y-1 max-w-lg">
              {resolved.fitLabel && (
                <span className="inline-block px-2 py-0.5 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp">
                  {resolved.fitLabel}
                </span>
              )}
              {resolved.fitGuidance && (
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {resolved.fitGuidance}
                </p>
              )}
            </div>

            {resolved.hasSufficientData && (
              <div
                role="group"
                aria-label="Measurement unit"
                className="inline-flex border border-[var(--border-strong)] rounded-arch overflow-hidden shrink-0"
              >
                {(['cm', 'in'] as MeasurementUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    aria-pressed={unit === u}
                    className={`px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                      unit === u
                        ? 'bg-[var(--color-deep-blue)] text-white'
                        : 'bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/60'
                    }`}
                  >
                    {u === 'cm' ? 'CM' : 'INCHES'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Chart Table OR Honest Unavailable State */}
          {!resolved.hasSufficientData ? (
            <div className="p-6 bg-[var(--color-ice-blue)]/45 border border-dashed border-[var(--border-strong)] rounded-arch text-center space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-fuchsia)]">
                {resolved.sizingCategory === 'non_sized'
                  ? 'ONE SIZE / NON-SIZED ITEM'
                  : 'SIZE CHART AWAITING MEASUREMENTS'}
              </p>
              <p className="text-sm text-[var(--ink-secondary)]">
                {resolved.sizingCategory === 'non_sized'
                  ? 'Body and footwear size charts do not apply to this accessory.'
                  : 'Detailed garment measurements have not yet been published for this item.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-arch">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--color-ice-blue)]/75 border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
                      <th className="py-3 px-3.5">
                        {resolved.sizingCategory === 'footwear' ? 'UK / IN Size' : 'Size'}
                      </th>
                      {resolved.sizingCategory === 'tops_outerwear' && (
                        <>
                          <th className="py-3 px-3.5">Body Chest ({unit})</th>
                          {hasGarmentChest && <th className="py-3 px-3.5">Garment Chest ({unit})</th>}
                          {hasShoulder && <th className="py-3 px-3.5">Shoulder ({unit})</th>}
                          {hasLength && <th className="py-3 px-3.5">Length ({unit})</th>}
                        </>
                      )}
                      {resolved.sizingCategory === 'trousers' && (
                        <>
                          <th className="py-3 px-3.5">Waist ({unit})</th>
                          {resolved.supportsHip && <th className="py-3 px-3.5">Hip ({unit})</th>}
                          {resolved.supportsInseam && <th className="py-3 px-3.5">Inseam ({unit})</th>}
                        </>
                      )}
                      {resolved.sizingCategory === 'footwear' && (
                        <>
                          <th className="py-3 px-3.5">Foot Length ({unit})</th>
                          {hasEu && <th className="py-3 px-3.5">EU Size</th>}
                        </>
                      )}
                      {onSelectSize && <th className="py-3 px-3.5 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {resolved.sizeChart.map((row) => {
                      const isActive = selectedSize === row.size;
                      return (
                        <tr
                          key={row.size}
                          className={
                            isActive
                              ? 'bg-[var(--color-fuchsia)]/8 font-semibold'
                              : 'hover:bg-[var(--color-ice-blue)]/30'
                          }
                        >
                          <td className="py-2.5 px-3.5 font-mono font-bold text-[var(--color-deep-blue)]">
                            {row.size}
                            {isActive && (
                              <span className="ml-2 text-[9px] uppercase text-[var(--color-fuchsia)]">
                                Selected
                              </span>
                            )}
                          </td>

                          {resolved.sizingCategory === 'tops_outerwear' && (
                            <>
                              <td className="py-2.5 px-3.5 font-mono">
                                {typeof row.chestMinCm === 'number' && typeof row.chestMaxCm === 'number'
                                  ? formatMeasurementRange(row.chestMinCm, row.chestMaxCm, unit)
                                  : '—'}
                              </td>
                              {hasGarmentChest && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {typeof row.garmentChestCm === 'number'
                                    ? formatMeasurementValue(row.garmentChestCm, unit)
                                    : '—'}
                                </td>
                              )}
                              {hasShoulder && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {typeof row.shoulderCm === 'number'
                                    ? formatMeasurementValue(row.shoulderCm, unit)
                                    : '—'}
                                </td>
                              )}
                              {hasLength && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {typeof row.lengthCm === 'number'
                                    ? formatMeasurementValue(row.lengthCm, unit)
                                    : '—'}
                                </td>
                              )}
                            </>
                          )}

                          {resolved.sizingCategory === 'trousers' && (
                            <>
                              <td className="py-2.5 px-3.5 font-mono">
                                {typeof row.waistMinCm === 'number' && typeof row.waistMaxCm === 'number'
                                  ? formatMeasurementRange(row.waistMinCm, row.waistMaxCm, unit)
                                  : '—'}
                              </td>
                              {resolved.supportsHip && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {typeof row.hipMinCm === 'number' && typeof row.hipMaxCm === 'number'
                                    ? formatMeasurementRange(row.hipMinCm, row.hipMaxCm, unit)
                                    : '—'}
                                </td>
                              )}
                              {resolved.supportsInseam && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {typeof row.inseamCm === 'number'
                                    ? formatMeasurementValue(row.inseamCm, unit)
                                    : '—'}
                                </td>
                              )}
                            </>
                          )}

                          {resolved.sizingCategory === 'footwear' && (
                            <>
                              <td className="py-2.5 px-3.5 font-mono">
                                {typeof row.footLengthCm === 'number'
                                  ? formatMeasurementValue(row.footLengthCm, unit)
                                  : '—'}
                              </td>
                              {hasEu && (
                                <td className="py-2.5 px-3.5 font-mono">
                                  {row.euEquivalent ?? '—'}
                                </td>
                              )}
                            </>
                          )}

                          {onSelectSize && (
                            <td className="py-2.5 px-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectSize(row.size as GarmentSize);
                                  onClose();
                                }}
                                className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-[var(--color-fuchsia)] text-white'
                                    : 'border border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)]'
                                }`}
                              >
                                {isActive ? 'Selected' : 'Choose'}
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Only sizes supported by this garment are shown above. Garment measurements may vary within +/- 1 cm tolerance.
              </p>
            </div>
          )}

          {/* Category-Specific Measurement Guide */}
          {resolved.sizingCategory !== 'non_sized' && (
            <div className="p-4 sm:p-5 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-arch space-y-3">
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                HOW TO MEASURE
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {guideItems.map((item) => (
                  <div key={item.label} className="bg-white p-3.5 border border-[var(--border-subtle)] rounded-arch space-y-1">
                    <p className="font-mono text-[11px] font-bold uppercase text-[var(--color-deep-blue)]">
                      {item.label}
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
