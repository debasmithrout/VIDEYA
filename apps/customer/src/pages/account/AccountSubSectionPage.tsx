import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  KeyRound,
  LogOut,
  RefreshCcw,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { fetchCustomerReviews } from '@/services/customerOrdersService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import type { ProductReviewRecord } from '@/types/account';

export function CustomerReviewsPlaceholderPage() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();
  const [reviews, setReviews] = useState<ProductReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCustomerReviews({ isDevPreview, simulateEmpty });
      setReviews(res.data);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/reviews'));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  return (
    <AccountShellLayout
      eyebrow="VERIFIED PRODUCT FEEDBACK"
      title="My Reviews"
      description="View submitted product reviews tied to verified delivered purchases. Full moderation publishing connects in Phase 5."
    >
      {loading && (
        <div className="h-40 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2 text-xs text-[var(--color-deep-blue)]">
            <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadReviews()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !errorMsg && reviews.length === 0 && (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3">
          <Star className="w-7 h-7 text-[var(--color-deep-blue)] mx-auto" />
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            Your product reviews will appear here.
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
            Only verified delivered orders are eligible for product ratings. Open My Orders to rate a delivered piece.
          </p>
          <Link
            to="/account/orders"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Go to My Orders <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {!loading && !errorMsg && reviews.length > 0 && (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={`/products/${rev.productSlug}`}
                  className="font-editorial text-base font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
                >
                  {rev.productTitle}
                </Link>
                {rev.verifiedPurchase && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase rounded-sharp">
                    <ShieldCheck className="w-3 h-3" /> Verified Purchase · #{rev.orderNumber}
                  </span>
                )}
              </div>
              <p className="font-mono text-xs text-[var(--color-fuchsia)] font-semibold">
                Overall {rev.rating}/5 · Fabric {rev.fabricRating}/5 · Quality {rev.qualityRating}/5 · Fit: {rev.fitting}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{rev.comment}</p>
            </article>
          ))}
        </div>
      )}
    </AccountShellLayout>
  );
}

export function CustomerReturnsPlaceholderPage() {
  return (
    <AccountShellLayout
      eyebrow="PLANNED MODULE · PHASE 6"
      title="Returns & Refunds"
      description="Return requests with video evidence proof, courier pickup tracking, and Cashfree refund lifecycle."
    >
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 sm:p-8 space-y-4">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-mono text-[10px] font-bold uppercase tracking-[0.14em] rounded-sharp">
          PHASE 6 ROADMAP PLACEHOLDER
        </div>
        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
          Return Requests &amp; Refund Tracking
        </h2>
        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          Full customer return initiation, video evidence upload, admin verification queue integration, and Cashfree refund status tracking will be implemented in Phase 6 without fabricating refund outcomes on the client.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            to="/account/orders"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            View Delivered Orders <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/policies#returns"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs uppercase tracking-[0.14em] rounded-arch"
          >
            Read 30-Day Return Policy
          </Link>
        </div>
      </div>
    </AccountShellLayout>
  );
}

export function CustomerVipPlaceholderPage() {
  return (
    <AccountShellLayout
      eyebrow="PLANNED MODULE · PHASE 11"
      title="VIDEYA VIP PASS"
      description="Configurable loyalty tiers (Regular, Loyal, Elite, VIP), qualifying order milestones, and member privileges."
    >
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 sm:p-8 space-y-4">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.14em] rounded-sharp">
          <Award className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" /> PHASE 11 ROADMAP PLACEHOLDER
        </div>
        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
          VIP Membership Tiers &amp; Activity Policy
        </h2>
        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          VIP qualification counts exclusively backend-verified non-refunded delivered orders. Live progress bars, drop early-access rules, and inactivity reminders activate with Phase 11 &amp; VIP backend rules.
        </p>
      </div>
    </AccountShellLayout>
  );
}

export function CustomerSettingsPage() {
  const navigate = useNavigate();
  const { user, signOut } = useCustomerAuth();

  return (
    <AccountShellLayout
      eyebrow="ACCOUNT PREFERENCES & SECURITY"
      title="Account Settings"
      description="Review active session security and credential recovery controls."
    >
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-5 text-xs">
        <div className="border-b border-[var(--border-subtle)] pb-4 space-y-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            SIGNED IN ACCOUNT
          </p>
          <p className="font-editorial text-lg font-bold text-[var(--color-deep-blue)]">
            {user?.fullName ?? 'Customer Account'}
          </p>
          <p className="text-[var(--ink-secondary)]">{user?.email}</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/forgot-password"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch"
          >
            <KeyRound className="w-3.5 h-3.5" /> Reset Password
          </Link>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => navigate('/login', { replace: true }));
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out Everywhere
          </button>
        </div>
      </div>
    </AccountShellLayout>
  );
}
