import { Link } from 'react-router-dom';
import { BarChart3, ExternalLink, Filter } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { ReviewStarMeter } from '@/components/reviews/ReviewPrimitives';
import type { ProductReviewInsights } from '@/types/reviews';

interface ProductRatingInsightsTabProps {
  insights: ProductReviewInsights[];
  loading: boolean;
  onFilterByProduct: (productId: string) => void;
}

export function ProductRatingInsightsTab({
  insights,
  loading,
  onFilterByProduct,
}: ProductRatingInsightsTabProps) {
  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2].map((n) => (
          <div
            key={n}
            className="h-36 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (insights.length === 0) {
    return (
      <EmptyState
        title="No Product Rating Insights Available"
        message="Adjust your product, category, or date filters or wait for backend review analytics synchronization."
      />
    );
  }

  return (
    <div className="space-y-4" data-testid="product-rating-insights">
      {insights.map((item) => (
        <article
          key={item.productId}
          className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
        >
          {/* Product Identity & Actions */}
          <div className="lg:col-span-5 flex items-start gap-3.5 min-w-0">
            <img
              src={item.productImageUrl}
              alt={item.productName}
              className="w-14 h-18 object-cover rounded-sharp border border-[var(--border-subtle)] shrink-0"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-sm text-[#134371] truncate">
                  {item.productName}
                </h3>
                <StatusBadge label={item.category} tone="ice" />
              </div>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                SKU: {item.productSku} • {item.productId}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onFilterByProduct(item.productId)}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-[#134371] hover:text-[#DB0D75] underline underline-offset-4 cursor-pointer"
                >
                  <Filter className="w-3 h-3" /> Filter Queue
                </button>
                <Link
                  to={`/products?q=${encodeURIComponent(item.productSku)}`}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-[#DB0D75] hover:text-[#134371] underline underline-offset-4"
                >
                  View in Products <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>

          {/* Metrics Grid */}
          <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-2.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                Avg Rating
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                <strong className="font-editorial text-lg text-[#134371]">
                  {item.averageRating !== null ? item.averageRating.toFixed(1) : '—'}
                </strong>
                {item.averageRating !== null && (
                  <ReviewStarMeter rating={item.averageRating} size={11} />
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                Reviews
              </span>
              <strong className="font-editorial text-lg text-[#134371] block mt-1">
                {item.totalReviews}
              </strong>
              <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                5★ {item.fiveStarPercent}% · 1★ {item.oneStarPercent}%
              </span>
            </div>

            <div className="p-2.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)] col-span-2 sm:col-span-1">
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)] block">
                Queue Flags
              </span>
              <p className="font-mono text-[11px] text-[#134371] mt-1">
                Pending: <strong>{item.pendingModerationCount}</strong>
              </p>
              <p className="font-mono text-[11px] text-[#DB0D75]">
                Reported: <strong>{item.reportedCount}</strong>
              </p>
            </div>
          </div>

          {/* Rating Trend over time (only if genuine trend data exists) */}
          <div className="lg:col-span-3 p-3 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="font-mono text-[10px] font-bold uppercase text-[#134371] inline-flex items-center gap-1">
                <BarChart3 className="w-3 h-3 text-[#DB0D75]" />
                Rating Trend
              </span>
              <span className="font-mono text-[9px] uppercase text-[var(--ink-muted)]">
                {item.trendStatus === 'available' ? 'Observed' : 'Insufficient'}
              </span>
            </div>

            {item.trendStatus === 'available' && item.trend.length >= 2 ? (
              <div className="flex items-end gap-2 h-14 pt-2">
                {item.trend.map((pt) => {
                  const pct = Math.max(18, Math.round((pt.averageRating / 5) * 100));
                  return (
                    <div
                      key={pt.periodLabel}
                      className="flex-1 flex flex-col items-center gap-1"
                    >
                      <span className="font-mono text-[9px] text-[#134371] font-semibold">
                        {pt.averageRating.toFixed(1)}
                      </span>
                      <div className="w-full h-7 bg-[#D8E2EB] rounded-xs flex items-end overflow-hidden">
                        <div
                          className="w-full bg-[#134371]"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[9px] text-[var(--ink-muted)]">
                        {pt.periodLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p
                data-testid={`insufficient-trend-${item.productId}`}
                className="text-[11px] text-[var(--ink-muted)] py-2"
              >
                Insufficient historical data to plot rating trend for this period.
              </p>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
