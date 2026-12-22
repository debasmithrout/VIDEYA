import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminTheme } from '@/context/AdminThemeContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  formatAdminAuthError,
  getCustomerLoginUrl,
  requestAdminRecovery,
  resetAdminPassword,
} from '@/services/adminAuthService';
import type { AdminLoginViewMode } from '@/types/auth';

type RecoveryStage = 'request' | 'verify_reset' | 'done';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { authStatus, signInWithBackend, enterDevFixturePreview } = useAdminAuth();
  const { resolvedTheme, toggleResolvedTheme } = useAdminTheme();
  const isDark = resolvedTheme === 'dark';

  const [viewMode, setViewMode] = useState<AdminLoginViewMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Recovery form state (never prefilled, never fake-completed)
  const [recoveryStage, setRecoveryStage] = useState<RecoveryStage>('request');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');
  const [showRecoveryNewPwd, setShowRecoveryNewPwd] = useState(false);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const canEnterDevPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled();
  const customerLoginUrl = getCustomerLoginUrl();

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!identifier.trim()) {
      setErrorMsg('Please enter your Owner-issued Admin ID or email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your Admin password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithBackend({ identifier, password });
      setPassword('');
      navigate('/', { replace: true });
    } catch (err) {
      setErrorMsg(formatAdminAuthError(err, 'POST /api/v1/admin/auth/login'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoveryRequest = async (e: FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    setRecoveryNotice(null);

    if (!recoveryIdentifier.trim()) {
      setRecoveryError('Enter your registered staff Admin ID or official VIDEYA email.');
      return;
    }

    setRecoverySubmitting(true);
    try {
      const res = await requestAdminRecovery({ identifier: recoveryIdentifier });
      setRecoveryNotice(
        res.message ||
          'Recovery initiated. Enter the Owner-approved recovery token / OTP once issued.'
      );
      setRecoveryStage('verify_reset');
    } catch (err) {
      setRecoveryError(formatAdminAuthError(err, 'POST /api/v1/admin/auth/recover'));
    } finally {
      setRecoverySubmitting(false);
    }
  };

  const handleRecoveryReset = async (e: FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    if (!recoveryToken.trim()) {
      setRecoveryError('Owner recovery token or verified OTP is required.');
      return;
    }
    if (recoveryNewPassword.length < 10) {
      setRecoveryError('Admin password must be at least 10 characters with mixed case, digits, and symbol.');
      return;
    }
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setRecoveryError('New password and confirmation password do not match.');
      return;
    }

    setRecoverySubmitting(true);
    try {
      const res = await resetAdminPassword({
        identifier: recoveryIdentifier,
        recoveryToken,
        newPassword: recoveryNewPassword,
      });
      setRecoveryNewPassword('');
      setRecoveryConfirmPassword('');
      setRecoveryToken('');
      setRecoveryNotice(res.message || 'Admin credentials updated. Sign in with your new password.');
      setRecoveryStage('done');
    } catch (err) {
      setRecoveryError(formatAdminAuthError(err, 'POST /api/v1/admin/auth/reset-password'));
    } finally {
      setRecoverySubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F5F7FA] text-[#111827] flex flex-col justify-between px-4 py-6 sm:px-6 sm:py-8 lg:px-10 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))]">
      {/* Subtle Top Operations Bar */}
      <header className="w-full max-w-[1160px] mx-auto flex items-center justify-between gap-3">
        {customerLoginUrl ? (
          <a
            href={customerLoginUrl}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-[#475569] hover:text-[#0A84FF] hover:bg-white/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Back to Customer Login</span>
          </a>
        ) : (
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#64748B]">
            VIDEYA Operations Console
          </span>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[#E2E8F0] bg-white text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-[#475569]">
            <ShieldCheck className="w-3 h-3 text-[#0A84FF]" aria-hidden="true" />
            Restricted Admin Gate
          </span>
          <button
            type="button"
            onClick={toggleResolvedTheme}
            data-testid="admin-login-theme-toggle"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
          >
            {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </header>

      {/* Main Split Operations Card (Single-column mobile, balanced desktop) */}
      <div className="w-full max-w-[1160px] mx-auto my-6 sm:my-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-[#E2E8F0] bg-white shadow-[0_24px_60px_-24px_rgba(16,24,32,0.18)]">
          {/* Desktop Editorial Brand & Security Column */}
          <section
            aria-label="VIDEYA Operations Overview"
            className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-10 bg-[#101820] text-white overflow-hidden"
          >
            {/* Subtle architectural grid & blue ambient accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
                backgroundSize: '40px 40px',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#0A84FF]/20 blur-3xl"
            />

            <div className="relative z-10 space-y-8">
              <div className="flex items-center gap-3">
                <img
                  src="/videya-mark-ivory.png"
                  alt=""
                  aria-hidden="true"
                  className="w-9 h-9 object-contain select-none"
                />
                <img
                  src="/videya-wordmark-ivory.png"
                  alt="VIDEYA"
                  className="h-6 w-auto object-contain select-none"
                />
              </div>

              <div className="space-y-3">
                <p className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
                  <span className="w-5 h-[1.5px] bg-[#0A84FF]" aria-hidden="true" />
                  Command Center
                </p>
                <h1 className="font-editorial text-3xl xl:text-[38px] font-bold tracking-tight leading-[1.08] text-white">
                  Precision retail operations.
                </h1>
                <p className="text-sm leading-relaxed text-[#CBD5E1] max-w-sm">
                  Unified workspace for catalog, inventory, GST analytics, orders, returns, reviews, and authorized staff governance.
                </p>
              </div>
            </div>

            <div className="relative z-10 space-y-4 pt-8 border-t border-white/15">
              <div className="flex items-start gap-3 text-xs text-[#CBD5E1]">
                <ShieldCheck className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white font-semibold">Provisioned Access Only:</strong> No public Admin sign-up exists. Staff accounts are created and governed solely by the Store Owner.
                </span>
              </div>
              <div className="flex items-start gap-3 text-xs text-[#CBD5E1]">
                <Lock className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white font-semibold">Server-Enforced RBAC:</strong> Credentials verify via{' '}
                  <code className="font-mono text-[11px] text-[#93C5FD]">/api/v1/admin/auth/login</code> using HttpOnly session cookies and rate limiting.
                </span>
              </div>

              {authStatus === 'authenticated' && (
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="w-full mt-2 min-h-[44px] px-4 bg-[#0A84FF] hover:bg-[#0070E0] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-xl transition-colors cursor-pointer"
                >
                  Open Authenticated Console →
                </button>
              )}
            </div>
          </section>

          {/* Form Column (Clean Single-Column Mobile + Refined Desktop) */}
          <section className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-between bg-white">
            {/* Compact Official Brand Header on Mobile / Tablet */}
            <div className="lg:hidden flex items-center justify-between gap-3 pb-6 mb-6 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2.5">
                <img
                  src={isDark ? '/videya-mark-ivory.png' : '/videya-mark.png'}
                  alt=""
                  aria-hidden="true"
                  className="w-7 h-7 object-contain select-none"
                />
                <img
                  src={isDark ? '/videya-wordmark-ivory.png' : '/videya-wordmark.png'}
                  alt="VIDEYA"
                  className="h-5 w-auto object-contain select-none"
                />
              </div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#0A84FF]">
                Admin Gate
              </span>
            </div>

            {viewMode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-6 my-auto" noValidate>
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0A84FF]">
                    Staff Authentication
                  </p>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
                    Sign in to Admin Console
                  </h2>
                  <p className="text-xs sm:text-sm text-[#64748B]">
                    Enter your Owner-issued Admin ID or official VIDEYA staff email.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-600 text-xs text-red-800 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="space-y-4">
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-semibold text-[#334155]">
                      Admin ID or Official Email
                    </span>
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="adm-id or staff@company-domain"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full min-h-[46px] px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20 transition-all"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="admin-login-password" className="text-xs font-semibold text-[#334155]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setViewMode('recovery');
                        }}
                        className="text-xs font-medium text-[#0A84FF] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="admin-login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter Owner-issued password"
                        autoComplete="current-password"
                        className="w-full min-h-[46px] pl-3.5 pr-12 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide admin password' : 'Show admin password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#111827] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 bg-[#0A84FF] hover:bg-[#0070E0] disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] focus-visible:ring-offset-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Verifying Staff Credentials...
                    </>
                  ) : (
                    <>
                      Sign In to Command Center
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-[#64748B] leading-relaxed lg:hidden">
                  Provisioned staff accounts only — no public Admin registration. Verified server-side via HttpOnly session cookies.
                </p>

                {authStatus === 'authenticated' && (
                  <div className="lg:hidden pt-2">
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="w-full min-h-[44px] px-4 border border-[#0A84FF] text-[#0A84FF] hover:bg-[#0A84FF] hover:text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      Open Authenticated Console →
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <div className="space-y-6 my-auto">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0A84FF]">
                      Owner-Controlled Recovery
                    </p>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
                      Admin Credential Recovery
                    </h2>
                  </div>
                  <KeyRound className="w-5 h-5 text-[#0A84FF] shrink-0 mt-1" aria-hidden="true" />
                </div>

                {recoveryError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 border-l-4 border-l-red-600 text-xs text-red-800 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{recoveryError}</span>
                  </div>
                )}

                {recoveryNotice && (
                  <div
                    role="status"
                    className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 border-l-4 border-l-[#0A84FF] text-xs text-[#1E3A8A] flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{recoveryNotice}</span>
                  </div>
                )}

                {recoveryStage === 'request' && (
                  <form onSubmit={handleRecoveryRequest} className="space-y-4" noValidate>
                    <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                      Admin password resets require backend verification and Owner notification. Enter your pre-provisioned Admin ID or official email.
                    </p>
                    <label className="block space-y-1.5">
                      <span className="block text-xs font-semibold text-[#334155]">
                        Admin ID or Official Email
                      </span>
                      <input
                        type="text"
                        value={recoveryIdentifier}
                        onChange={(e) => setRecoveryIdentifier(e.target.value)}
                        placeholder="staff@company-domain"
                        autoCapitalize="none"
                        className="w-full min-h-[46px] px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#111827] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={recoverySubmitting}
                      className="w-full min-h-[46px] px-5 bg-[#0A84FF] hover:bg-[#0070E0] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {recoverySubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          Sending Request...
                        </>
                      ) : (
                        'Request Owner-Controlled Recovery'
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryError(null);
                        setRecoveryStage('verify_reset');
                      }}
                      className="text-xs font-medium text-[#0A84FF] hover:underline cursor-pointer"
                    >
                      Already issued a recovery token? Enter Reset Token
                    </button>
                  </form>
                )}

                {recoveryStage === 'verify_reset' && (
                  <form onSubmit={handleRecoveryReset} className="space-y-4" noValidate>
                    <label className="block space-y-1.5">
                      <span className="block text-xs font-semibold text-[#334155]">
                        Recovery Token / OTP
                      </span>
                      <input
                        type="text"
                        value={recoveryToken}
                        onChange={(e) => setRecoveryToken(e.target.value)}
                        placeholder="Enter backend recovery token"
                        className="w-full min-h-[46px] px-3.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-xl text-[#111827] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="block text-xs font-semibold text-[#334155]">
                        New Staff Password
                      </span>
                      <div className="relative">
                        <input
                          type={showRecoveryNewPwd ? 'text' : 'password'}
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="Minimum 10 characters"
                          className="w-full min-h-[46px] pl-3.5 pr-12 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#111827] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRecoveryNewPwd((prev) => !prev)}
                          aria-label={showRecoveryNewPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#111827] cursor-pointer"
                        >
                          {showRecoveryNewPwd ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="block text-xs font-semibold text-[#334155]">
                        Confirm New Password
                      </span>
                      <input
                        type="password"
                        value={recoveryConfirmPassword}
                        onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full min-h-[46px] px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-xl text-[#111827] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/20"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={recoverySubmitting}
                      className="w-full min-h-[46px] px-5 bg-[#0A84FF] hover:bg-[#0070E0] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {recoverySubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          Resetting Password...
                        </>
                      ) : (
                        'Confirm Admin Password Reset'
                      )}
                    </button>
                  </form>
                )}

                {recoveryStage === 'done' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryStage('request');
                      setViewMode('login');
                    }}
                    className="w-full min-h-[46px] px-5 bg-[#0A84FF] hover:bg-[#0070E0] text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Return to Admin Sign In
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setRecoveryError(null);
                    setRecoveryNotice(null);
                    setRecoveryStage('request');
                    setViewMode('login');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#0A84FF] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Back to Admin Sign In
                </button>
              </div>
            )}

            {/* Isolated QA Fixture Workspace Entry (strictly disabled in normal mode & production bundles) */}
            {canEnterDevPreview && (
              <div className="mt-8 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-[#64748B] max-w-md">
                  <strong className="font-mono uppercase text-[#111827]">
                    Isolated QA Mode (`VITE_ADMIN_USE_FIXTURES=true`):
                  </strong>{' '}
                  Local fixture workspace only — disabled in normal and production builds.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    enterDevFixturePreview();
                    navigate('/', { replace: true });
                  }}
                  className="px-3.5 py-2 border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0A84FF] hover:border-[#0A84FF] hover:text-white text-[#111827] font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-lg transition-colors cursor-pointer"
                >
                  Open Isolated QA Fixtures (Not Live Auth)
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Minimal Security Footer */}
      <footer className="w-full max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
        <span>© 2026 VIDEYA Atelier · Authorized Operations Portal</span>
        <span className="font-mono">IST (UTC+05:30)</span>
      </footer>
    </main>
  );
}
