import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CustomerNotificationsSection } from '@/components/account/CustomerNotificationsSection';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { apiClient } from '@/lib/apiClient';
import { useTheme, type ThemePreference } from '@/context/ThemeContext';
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
  const { isAuthenticated, isDevPreview, simulateEmpty } = useCustomerAuth();
  const [overview, setOverview] = useState<CustomerAccountOverview | null>(null);
  const [liveLoyalty, setLiveLoyalty] = useState<{
    qualifying_order_count: number;
    tier: string;
    updated_at: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadVipStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [res, loyaltyRes] = await Promise.all([
        fetchCustomerAccountOverview({ isDevPreview, simulateEmpty }),
        isAuthenticated && !isDevPreview
          ? apiClient
              .get<{
                qualifying_order_count: number;
                tier: string;
                updated_at: string | null;
              }>('/customer/loyalty')
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      setOverview(res.data);
      setLiveLoyalty(loyaltyRes?.data ?? null);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/overview'));
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadVipStatus();
  }, [loadVipStatus]);

  const activeTier =
    liveLoyalty?.tier ??
    (overview?.vipTier && overview.vipTier !== 'Not Enrolled' ? overview.vipTier : null);
  const qualifyingCount =
    typeof liveLoyalty?.qualifying_order_count === 'number'
      ? liveLoyalty.qualifying_order_count
      : typeof overview?.qualifyingOrdersCount === 'number'
        ? overview.qualifyingOrdersCount
        : null;
  const nextThreshold =
    qualifyingCount === null
      ? null
      : qualifyingCount < 5
        ? { target: 5, label: 'Loyal' }
        : qualifyingCount < 10
          ? { target: 10, label: 'Elite' }
          : qualifyingCount < 20
            ? { target: 20, label: 'VIP' }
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

          {qualifyingCount !== null && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--color-deep-blue)]">
                <span>
                  {nextThreshold
                    ? `${qualifyingCount} / ${nextThreshold.target} delivered orders toward ${nextThreshold.label}`
                    : `${qualifyingCount} qualifying delivered orders · Highest VIP tier reached`}
                </span>
                <span>
                  {nextThreshold
                    ? `${Math.min(100, Math.round((qualifyingCount / nextThreshold.target) * 100))}%`
                    : '100%'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--color-ice-blue)] overflow-hidden">
                <div
                  className="h-full bg-[var(--color-fuchsia)] transition-all"
                  style={{
                    width: `${
                      nextThreshold
                        ? Math.min(100, Math.round((qualifyingCount / nextThreshold.target) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          <p className="text-[11px] text-[var(--ink-muted)]">
            Cancelled and refunded orders are excluded from qualification counts.
          </p>
        </div>
      )}

      <CustomerNotificationsSection />
    </AccountShellLayout>
  );
}

export function CustomerSettingsPage() {
  const navigate = useNavigate();
  const { user, isSigningOut, signOutError, signOut } = useCustomerAuth();
  const {
    themePreference,
    resolvedTheme,
    liquidGlass,
    glassCapability,
    setThemePreference,
    setLiquidGlass,
  } = useTheme();

  const handleLogout = async () => {
    const ok = await signOut();
    if (ok) {
      navigate('/login', { replace: true });
    }
  };

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    detail: string;
    icon: typeof Sun;
  }> = [
    {
      value: 'light',
      label: 'Light',
      detail: 'Crisp white default',
      icon: Sun,
    },
    {
      value: 'dark',
      label: 'Dark',
      detail: 'Deep graphite surfaces',
      icon: Moon,
    },
    {
      value: 'system',
      label: 'System',
      detail: `Follows device (${resolvedTheme})`,
      icon: Monitor,
    },
  ];

  return (
    <AccountShellLayout
      eyebrow="ACCOUNT PREFERENCES & SECURITY"
      title="Account Settings"
      description="Manage account identity, appearance preferences, password recovery, and session sign-out controls."
    >
      <div className="space-y-4">
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-6 text-xs">
          <div className="border-b border-[var(--border-subtle)] pb-4 space-y-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              General · Signed In Account
            </p>
            <p className="font-editorial text-lg font-bold text-[var(--color-deep-blue)]">
              {user?.fullName ?? 'VIDEYA Member'}
            </p>
            <p className="text-[var(--ink-secondary)] break-all">{user?.email}</p>
          </div>

          <div className="space-y-5" aria-labelledby="customer-appearance-heading">
            <div className="space-y-1">
              <h2
                id="customer-appearance-heading"
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]"
              >
                General · Appearance
              </h2>
              <p className="text-[var(--ink-secondary)] leading-relaxed">
                Stored privately on this device as a display preference. Changes apply immediately and persist across reloads and sign-out.
              </p>
            </div>

            {/* Theme Selector: Light (Default) / Dark / System */}
            <fieldset className="space-y-2.5">
              <legend className="font-editorial text-sm font-bold text-[var(--color-deep-blue)]">
                Theme
              </legend>
              <div
                role="radiogroup"
                aria-label="Customer storefront theme"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {themeOptions.map((option) => {
                  const Icon = option.icon;
                  const selected = themePreference === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-theme-option={option.value}
                      onClick={() => setThemePreference(option.value)}
                      className={`vd-glass-control min-h-[56px] px-4 py-3 rounded-arch border text-left transition-all cursor-pointer flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] focus-visible:ring-offset-2 ${
                        selected
                          ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[var(--color-deep-blue)] ring-1 ring-[#0A84FF]'
                          : 'border-[var(--border-subtle)] bg-[var(--color-ice-blue)]/45 text-[var(--ink-secondary)] hover:border-[#0A84FF]/60'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-arch flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#0A84FF] text-white'
                            : 'bg-white/90 text-[var(--color-deep-blue)] border border-[var(--border-subtle)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-editorial text-sm font-semibold leading-tight">
                          {option.label}
                          {option.value === 'light' ? ' (Default)' : ''}
                        </span>
                        <span className="block text-[11px] text-[var(--ink-muted)] mt-0.5 truncate">
                          {option.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--ink-muted)]">
                <strong>System</strong> follows your device color scheme automatically. First-time visits always default to <strong>Light</strong>.
              </p>
            </fieldset>

            {/* Independent Liquid Glass Experience Switch (Default OFF) */}
            <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#0A84FF] shrink-0" aria-hidden="true" />
                  <h3 className="font-editorial text-sm font-bold text-[var(--color-deep-blue)]">
                    Liquid Glass Experience
                  </h3>
                  <span className="px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                    {liquidGlass ? 'ON' : 'OFF (Default)'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">
                  Optional translucent chrome for navigation bars, search, drawers, Quick View frames, and confirmation toasts. Product imagery, checkout inputs, totals, invoices, and the White 3D Runway stay crisp and unblurred. May use simplified effects when advanced rendering is unsupported or Reduced Motion is enabled.
                </p>
                {liquidGlass && (
                  <p
                    role="status"
                    data-testid="liquid-glass-status"
                    className="font-mono text-[10px] text-[#0A84FF] pt-0.5"
                  >
                    {glassCapability.tier === 'off'
                      ? 'Checking browser rendering capability…'
                      : `Active mode: ${glassCapability.tier} — ${glassCapability.reason}`}
                  </p>
                )}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={liquidGlass}
                aria-label="Toggle Liquid Glass Experience"
                data-glass-switch="" data-testid="liquid-glass-toggle"
                onClick={() => setLiquidGlass(!liquidGlass)}
                className={`relative shrink-0 inline-flex items-center h-11 w-[76px] rounded-full border p-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] focus-visible:ring-offset-2 ${
                  liquidGlass
                    ? 'bg-[#0A84FF] border-[#0A84FF] justify-end'
                    : 'bg-[var(--color-ice-blue)] border-[var(--border-strong)] justify-start'
                }`}
              >
                <span className="sr-only">
                  {liquidGlass ? 'Disable Liquid Glass Experience' : 'Enable Liquid Glass Experience'}
                </span>
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full bg-white shadow-sm flex items-center justify-center text-[9px] font-mono font-bold text-[#101114]"
                >
                  {liquidGlass ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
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
