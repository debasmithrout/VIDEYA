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
import {
  fetchCustomerAccountOverview,
  formatAccountServiceError,
} from '@/services/customerProfileService';
import type { CustomerAccountOverview, ProductReviewRecord } from '@/types/account';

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
      description="View submitted product reviews and garment media tied to verified delivered purchases."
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
      eyebrow="CUSTOMER RETURNS"
      title="Returns & Refunds"
      description="Return requests, courier pickup tracking, and Cashfree refund lifecycle."
    >
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 sm:p-8 space-y-4">
        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
          Return Requests &amp; Refund Tracking
        </h2>
        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          Initiate and track garment returns from your delivered orders or open your live Returns workspace.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            to="/account/returns"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Open My Returns <ArrowRight className="w-3.5 h-3.5" />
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
  const { isDevPreview, simulateEmpty } = useCustomerAuth();
  const [overview, setOverview] = useState<CustomerAccountOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadVipStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCustomerAccountOverview({ isDevPreview, simulateEmpty });
      setOverview(res.data);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/overview'));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadVipStatus();
  }, [loadVipStatus]);

  const activeTier =
    overview?.vipTier && overview.vipTier !== 'Not Enrolled' ? overview.vipTier : null;
  const qualifyingCount =
    typeof overview?.qualifyingOrdersCount === 'number'
      ? overview.qualifyingOrdersCount
      : null;

  return (
    <AccountShellLayout
      eyebrow="MEMBERSHIP PROGRAM · STAGE C"
      title="VIDEYA VIP Pass"
      description="Membership eligibility is evaluated exclusively by the VIDEYA backend using verified delivered, non-refunded orders."
    >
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
            onClick={() => void loadVipStatus()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {(loading || !errorMsg) && (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.14em] rounded-sharp">
              <Award className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
              {activeTier ? `${activeTier} Member (Backend Verified)` : 'Standard Member Experience'}
            </div>
            {loading && (
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Checking backend status...
              </span>
            )}
            {qualifyingCount !== null && (
              <span className="font-mono text-xs font-semibold text-[var(--color-deep-blue)]">
                Qualifying Delivered Orders: {qualifyingCount}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
              {activeTier ? `VIDEYA ${activeTier} Tier Active` : 'VIP Membership Verification Pending'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
              {activeTier
                ? 'Your membership status above was returned directly by the VIDEYA backend. Cancelled and refunded orders are excluded from tier qualification.'
                : 'No membership tier has been assigned yet because backend VIP tier evaluation is not active in v1.0. Zero-order accounts never receive a fabricated tier, and no paid subscription or unapproved inactivity expiration rule is active.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            {[
              { tier: 'Regular', rule: '1–4 delivered non-refunded orders' },
              { tier: 'Loyal', rule: '5–9 delivered non-refunded orders' },
              { tier: 'Elite', rule: '10–19 delivered non-refunded orders' },
              { tier: 'VIP', rule: '20+ delivered non-refunded orders' },
            ].map((entry) => {
              const isCurrent = activeTier === entry.tier;
              return (
                <div
                  key={entry.tier}
                  className={`p-4 rounded-arch space-y-1 border ${
                    isCurrent
                      ? 'bg-[var(--color-deep-blue)] border-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)]/40 border-[var(--border-subtle)] text-[var(--color-deep-blue)]'
                  }`}
                >
                  <p className="font-editorial text-base font-bold">
                    {entry.tier}
                    {isCurrent ? ' · Active' : ''}
                  </p>
                  <p className={`text-[11px] ${isCurrent ? 'text-[var(--color-ice-blue)]' : 'text-[var(--ink-secondary)]'}`}>
                    {entry.rule}
                  </p>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-[var(--ink-muted)]">
            Cancelled and refunded orders are excluded from planned qualification counts. Final entitlements await backend confirmation.
          </p>
        </div>
      )}
    </AccountShellLayout>
  );
}

export function CustomerSettingsPage() {
  const navigate = useNavigate();
  const { user, isSigningOut, signOutError, signOut } = useCustomerAuth();

  const handleLogout = async () => {
    const ok = await signOut();
    if (ok) {
      navigate('/login', { replace: true });
    }
  };

  return (
    <AccountShellLayout
      eyebrow="ACCOUNT PREFERENCES & SECURITY"
      title="Account Settings"
      description="Manage account identity, password recovery, and session sign-out controls."
    >
      <div className="space-y-4">
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-4 text-xs">
          <div className="border-b border-[var(--border-subtle)] pb-4 space-y-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              General · Signed In Account
            </p>
            <p className="font-editorial text-lg font-bold text-[var(--color-deep-blue)]">
              {user?.fullName ?? 'VIDEYA Member'}
            </p>
            <p className="text-[var(--ink-secondary)] break-all">{user?.email}</p>
          </div>

          <div className="space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              Appearance (Planned · Stage D)
            </p>
            <p className="text-[var(--ink-secondary)] leading-relaxed">
              Theme controls (Light default, Dark, System) and optional Liquid Glass preferences are scheduled for Stage D and intentionally inactive in Stage B.
            </p>
          </div>
        </section>

        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-4 text-xs">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Security &amp; Session
          </p>

          {signOutError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-red-600 text-red-800 rounded-arch"
            >
              {signOutError}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Link
              to="/forgot-password"
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch"
            >
              <KeyRound className="w-3.5 h-3.5" /> Reset Password
            </Link>
            <button
              type="button"
              disabled={isSigningOut}
              onClick={() => void handleLogout()}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> {isSigningOut ? 'Logging Out...' : 'Logout'}
            </button>
          </div>
        </section>
      </div>
    </AccountShellLayout>
  );
}
