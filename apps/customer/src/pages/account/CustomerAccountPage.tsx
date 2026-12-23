import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Edit3,
  Package,
  RefreshCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CustomerNotificationsSection } from '@/components/account/CustomerNotificationsSection';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { getCustomerInitials, isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { apiClient } from '@/lib/apiClient';
import {
  formatAuthError,
  isValidMobile,
  verifyContactOtp,
} from '@/services/authService';
import { formatInr } from '@/services/catalogService';
import {
  fetchCustomerAccountOverview,
  fetchCustomerProfile,
  formatAccountServiceError,
  updateCustomerProfile,
} from '@/services/customerProfileService';
import type { CustomerAccountOverview, CustomerProfile } from '@/types/account';

export function CustomerAccountPage() {
  const { isDevPreview, simulateEmpty, user, refreshSession } = useCustomerAuth();

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [overview, setOverview] = useState<CustomerAccountOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [verifyingChannel, setVerifyingChannel] = useState<'email' | 'mobile' | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [verifyOtpError, setVerifyOtpError] = useState<string | null>(null);

  const loadAccountData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [profileRes, overviewRes] = await Promise.all([
        fetchCustomerProfile({ isDevPreview, simulateEmpty }),
        fetchCustomerAccountOverview({ isDevPreview, simulateEmpty }),
      ]);
      const resolvedProfile =
        !isDevPreview && user
          ? {
              ...profileRes.data,
              fullName: profileRes.data.fullName || user.fullName,
              email: profileRes.data.email || user.email,
              mobile: profileRes.data.mobile || user.mobile,
            }
          : profileRes.data;

      setProfile(resolvedProfile);
      setOverview(overviewRes.data);
      setEditFullName(resolvedProfile.fullName);
      setEditMobile(resolvedProfile.mobile);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/profile'));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, simulateEmpty, user]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setSaveFeedback(null);

    if (editFullName.trim().length < 2) {
      setEditError('Full name must be at least 2 characters.');
      return;
    }
    if (!isValidMobile(editMobile)) {
      setEditError('Enter a valid mobile number.');
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateCustomerProfile(
        {
          fullName: editFullName,
          mobile: editMobile,
          avatarUrl: profile?.avatarUrl ?? null,
        },
        { isDevPreview }
      );
      setProfile(updated.data);
      setEditing(false);
      setSaveFeedback(
        updated.source === 'dev_fixture'
          ? 'Profile updated cleanly in local Dev Preview state (backend API persistence awaits Phase 2 backend deployment).'
          : 'Profile details saved.'
      );
    } catch (err) {
      setEditError(formatAccountServiceError(err, 'PATCH /api/v1/customer/profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const initials = getCustomerInitials(profile?.fullName ?? user?.fullName);

  return (
    <AccountShellLayout
      eyebrow="ACCOUNT OVERVIEW"
      title="My Profile"
      description="Manage personal verification details, track recent VIDEYA acquisitions, and review membership status."
    >
      {loading && (
        <div className="space-y-4">
          <div className="h-44 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-24 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
              />
            ))}
          </div>
        </div>
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--color-deep-blue)]">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to Load Profile</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAccountData()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !errorMsg && profile && overview && (
        <div className="space-y-6">
          {saveFeedback && (
            <div
              role="status"
              className="p-3.5 bg-white border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)] flex items-center justify-between gap-2 rounded-arch"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
                {saveFeedback}
              </span>
              <button
                type="button"
                onClick={() => setSaveFeedback(null)}
                className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Personal Information Card */}
          <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div className="flex items-center gap-4">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.fullName}
                    className="w-16 h-16 object-cover border border-[var(--border-strong)] rounded-arch"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="w-16 h-16 bg-[var(--color-deep-blue)] text-white font-editorial text-xl font-bold flex items-center justify-center rounded-arch shrink-0"
                  >
                    {initials}
                  </div>
                )}
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-fuchsia)]">
                    PERSONAL INFORMATION
                  </span>
                  <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)]">
                    {profile.fullName}
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    Client ID: <span className="font-mono">{profile.id}</span>
                  </p>
                </div>
              </div>

              {!editing ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditFullName(profile.fullName);
                    setEditMobile(profile.mobile);
                    setEditError(null);
                    setEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit Profile
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] font-mono text-xs uppercase cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
              )}
            </div>

            {!editing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 text-xs">
                <div className="p-3.5 bg-[var(--color-ice-blue)]/35 border border-[var(--border-subtle)] rounded-arch space-y-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    Email Address
                  </p>
                  <p className="font-semibold text-sm text-[var(--color-deep-blue)] break-all">
                    {profile.email}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[10px] uppercase rounded-sharp ${
                        profile.emailVerified
                          ? 'bg-[var(--color-deep-blue)] text-white'
                          : 'bg-[var(--color-fuchsia)]/15 text-[var(--color-fuchsia)]'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {profile.emailVerified ? 'Verified Email' : 'Verification Pending'}
                    </span>
                    {!profile.emailVerified && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyingChannel('email');
                          setVerificationCode('');
                          setVerifyOtpError(null);
                        }}
                        className="font-mono text-[10px] uppercase underline text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        Verify with Code
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3.5 bg-[var(--color-ice-blue)]/35 border border-[var(--border-subtle)] rounded-arch space-y-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    Mobile Number
                  </p>
                  <p className="font-semibold text-sm text-[var(--color-deep-blue)] font-mono">
                    {profile.mobile}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[10px] uppercase rounded-sharp ${
                        profile.mobileVerified
                          ? 'bg-[var(--color-deep-blue)] text-white'
                          : 'bg-[var(--color-fuchsia)]/15 text-[var(--color-fuchsia)]'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {profile.mobileVerified ? 'Verified Mobile' : 'Verification Pending'}
                    </span>
                    {!profile.mobileVerified && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyingChannel('mobile');
                          setVerificationCode('');
                          setVerifyOtpError(null);
                        }}
                        className="font-mono text-[10px] uppercase underline text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        Verify with Code
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="pt-5 space-y-4" noValidate>
                {editError && (
                  <div
                    role="alert"
                    className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)]"
                  >
                    {editError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                      Full Name
                    </span>
                    <input
                      type="text"
                      value={editFullName}
                      onChange={(e) => setEditFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                      Mobile Number
                    </span>
                    <input
                      type="tel"
                      value={editMobile}
                      onChange={(e) => setEditMobile(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
                  >
                    {savingProfile ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
                  >
                    Cancel Editing
                  </button>
                </div>
              </form>
            )}

            {verifyingChannel && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setVerifyOtpError(null);
                  const identifier =
                    verifyingChannel === 'email' ? profile.email : profile.mobile;
                  if (!verificationCode.trim()) {
                    setVerifyOtpError('Enter the verification code sent to your contact.');
                    return;
                  }
                  if (isDevPreview && isCustomerQaFixtureModeEnabled()) {
                    setVerifyOtpError(
                      'Contact OTP verification requires the live backend API (POST /api/v1/auth/verify-contact).'
                    );
                    return;
                  }
                  setVerifyingOtp(true);
                  try {
                    if (verifyingChannel === 'mobile') {
                      const mobileRes = await apiClient.post<{
                        emailVerified: boolean;
                        mobileVerified: boolean;
                      }>('/customer/profile/mobile/verify-otp', {
                        verificationCode: verificationCode.trim(),
                      });
                      setProfile((prev) =>
                        prev
                          ? {
                              ...prev,
                              emailVerified: mobileRes.data.emailVerified,
                              mobileVerified: mobileRes.data.mobileVerified,
                            }
                          : prev
                      );
                      setVerifyingChannel(null);
                      setVerificationCode('');
                      setSaveFeedback('Mobile number verified successfully.');
                      void refreshSession();
                    } else {
                      const res = await verifyContactOtp({
                        identifier,
                        verificationCode,
                      });
                      setProfile((prev) =>
                        prev
                          ? {
                              ...prev,
                              emailVerified: res.emailVerified,
                              mobileVerified: res.mobileVerified,
                            }
                          : prev
                      );
                      setVerifyingChannel(null);
                      setVerificationCode('');
                      setSaveFeedback(res.message || 'Contact verified successfully.');
                      void refreshSession();
                    }
                  } catch (err) {
                    setVerifyOtpError(
                      formatAuthError(
                        err,
                        verifyingChannel === 'mobile'
                          ? 'POST /api/v1/customer/profile/mobile/verify-otp'
                          : 'POST /api/v1/auth/verify-contact'
                      )
                    );
                  } finally {
                    setVerifyingOtp(false);
                  }
                }}
                className="mt-4 p-4 border border-[var(--color-deep-blue)] bg-[var(--color-ice-blue)]/25 rounded-arch space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
                    Verify {verifyingChannel === 'email' ? profile.email : profile.mobile}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyingChannel(null);
                      setVerifyOtpError(null);
                    }}
                    className="font-mono text-[10px] uppercase text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {verifyOtpError && (
                  <p role="alert" className="text-xs text-[var(--color-fuchsia)]">
                    {verifyOtpError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {verifyingChannel === 'mobile' && (
                    <button
                      type="button"
                      onClick={async () => {
                        setVerifyOtpError(null);
                        try {
                          const sentRes = await apiClient.post<{ maskedMobile: string; channel: string }>(
                            '/customer/profile/mobile/send-otp',
                            {}
                          );
                          setSaveFeedback(
                            `Verification code sent for ${sentRes.data.maskedMobile} (${sentRes.data.channel === 'local_mailpit' ? 'check local Mailpit at http://127.0.0.1:54324' : 'SMS'}).`
                          );
                        } catch (err) {
                          setVerifyOtpError(
                            formatAuthError(err, 'POST /api/v1/customer/profile/mobile/send-otp')
                          );
                        }
                      }}
                      className="px-3.5 py-2 border border-[var(--color-deep-blue)] bg-white hover:bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                    >
                      Send Code
                    </button>
                  )}
                  <input
                    type="text"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="Enter verification code"
                    className="flex-1 min-w-[180px] px-3 py-2 text-sm border border-[var(--border-strong)] rounded-arch bg-white focus:outline-none focus:border-[var(--color-fuchsia)]"
                  />
                  <button
                    type="submit"
                    disabled={verifyingOtp}
                    className="px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                  >
                    {verifyingOtp ? 'Verifying...' : 'Confirm Code'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Overview Metrics */}
          <section aria-label="Account summary KPIs" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Total Orders
              </p>
              <p className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-1">
                {overview.totalOrders}
              </p>
            </div>
            <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Completed
              </p>
              <p className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-1">
                {overview.completedOrders}
              </p>
            </div>
            <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Active Orders
              </p>
              <p className="font-editorial text-2xl font-bold text-[var(--color-fuchsia)] mt-1">
                {overview.activeOrders}
              </p>
            </div>
            <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                Pending Returns
              </p>
              <p className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-1">
                {overview.pendingReturns}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 bg-[var(--color-deep-blue)] text-white rounded-arch p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--color-ice-blue)] inline-flex items-center gap-1">
                <Award className="w-3 h-3 text-[var(--color-fuchsia)]" /> VIP Pass
              </p>
              <p className="font-editorial text-lg font-bold mt-1">
                {overview.vipTier === 'Not Enrolled' ? 'Standard Member' : overview.vipTier}
              </p>
              {overview.vipTier === 'Not Enrolled' && (
                <p className="text-[10px] text-[var(--color-ice-blue)]/75 mt-0.5">
                  Tier status pending backend
                </p>
              )}
            </div>
          </section>

          {/* Recently Purchased Products */}
          <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  RECENT ACQUISITIONS
                </span>
                <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                  Recently Purchased Products
                </h2>
              </div>
              <Link
                to="/account/orders"
                className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
              >
                View All Orders <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {overview.recentOrders && overview.recentOrders.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {overview.recentOrders.map((order) => (
                  <Link
                    key={order.id}
                    to={`/account/orders/${order.id}`}
                    className="flex items-center justify-between gap-3 p-3.5 border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-arch transition-colors bg-white"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] truncate">
                        {order.orderNumber}
                      </p>
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        {order.itemsCount} {order.itemsCount === 1 ? 'item' : 'items'} • {order.orderStatus}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--color-fuchsia)] uppercase">
                        {new Date(order.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)]">
                        {formatInr(order.finalPayableInr)}
                      </p>
                      <span className="inline-block px-2 py-0.5 bg-[var(--color-ice-blue)]/50 font-mono text-[10px] uppercase text-[var(--color-deep-blue)] rounded-sharp">
                        {order.paymentStatus}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : overview.recentPurchases.length === 0 ? (
              <div className="p-8 border border-dashed border-[var(--border-strong)] bg-[var(--color-ice-blue)]/25 rounded-arch text-center space-y-3">
                <Package className="w-6 h-6 text-[var(--color-deep-blue)] mx-auto" />
                <p className="text-sm font-medium text-[var(--color-deep-blue)]">
                  You haven&apos;t placed any orders yet.
                </p>
                <Link
                  to="/collections/all"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors"
                >
                  Explore Collection <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {overview.recentPurchases.map((item) => (
                  <Link
                    key={`${item.productId}-${item.purchasedAt}`}
                    to={`/products/${item.slug}`}
                    className="flex gap-3.5 p-3 border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-arch transition-colors bg-white"
                  >
                    <div className="w-16 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 overflow-hidden">
                      <CloudinaryImage
                        publicId={item.publicId}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        fallbackSpec={{
                          title: item.title,
                          code: item.size,
                          tone: item.tone ?? 'navy',
                          silhouette: item.silhouette ?? 'blazer',
                        }}
                      />
                    </div>
                    <div className="min-w-0 flex flex-col justify-center">
                      <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] truncate">
                        {item.title}
                      </p>
                      <p className="font-mono text-[11px] uppercase text-[var(--ink-muted)] mt-0.5">
                        Size {item.size}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--color-fuchsia)] uppercase mt-1">
                        {new Date(item.purchasedAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {(typeof overview.savedAddressesCount === 'number' || overview.defaultAddress) && (
              <div className="p-3.5 bg-[var(--color-ice-blue)]/30 border border-[var(--border-subtle)] rounded-arch flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    Saved Addresses ({overview.savedAddressesCount ?? 0}):
                  </span>{' '}
                  {overview.defaultAddress ? (
                    <span className="font-semibold text-[var(--color-deep-blue)]">
                      {overview.defaultAddress.fullName} — {overview.defaultAddress.city},{' '}
                      {overview.defaultAddress.state} {overview.defaultAddress.pinCode}
                    </span>
                  ) : (
                    <span className="text-[var(--ink-muted)]">No default address selected.</span>
                  )}
                </div>
                <Link
                  to="/account/addresses"
                  className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] underline"
                >
                  Manage Addresses
                </Link>
              </div>
            )}

            <p className="text-[11px] text-[var(--ink-muted)]">
              All amounts are displayed in INR and reconciled from authoritative backend order records.
            </p>
          </section>

          <CustomerNotificationsSection />
        </div>
      )}
    </AccountShellLayout>
  );
}
