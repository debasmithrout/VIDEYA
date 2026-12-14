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
  ShieldAlert,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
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
    <main className="min-h-screen bg-[#D8E2EB] text-[#134371] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-10">
      <div className="max-w-5xl w-full mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {customerLoginUrl ? (
            <a
              href={customerLoginUrl}
              className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#134371] hover:text-[#DB0D75] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Customer Login
            </a>
          ) : (
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-[#134371]">
              VIDEYA Storefront Admin
            </span>
          )}
          <span className="px-2.5 py-1 bg-[#134371] text-white font-mono text-[10px] font-bold uppercase tracking-[0.16em] rounded-sharp">
            VIDEYA OPERATIONS · ADMIN GATE
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Security Policy Rail */}
          <section className="lg:col-span-5 bg-[#134371] text-white p-7 sm:p-9 rounded-arch border border-white/15 flex flex-col justify-between">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#DB0D75]">
                RESTRICTED WORKSPACE
              </p>
              <h1 className="font-editorial text-3xl sm:text-4xl font-bold uppercase mt-3 leading-tight">
                VIDEYA Admin Portal
              </h1>
              <p className="text-sm text-[#D8E2EB] mt-3 leading-relaxed">
                Central operations console for catalog, warehouse stock, GST analytics, orders, Cashfree refunds, and staff permissions.
              </p>

              <div className="mt-7 pt-6 border-t border-white/15 space-y-3.5 text-xs text-[#D8E2EB]">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
                  <span>
                    <strong>No Public Registration:</strong> Admin staff profiles are strictly created, invited, and controlled by the Store Owner.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
                  <span>
                    <strong>Zero Client Credentials:</strong> Passwords and staff roles are verified on backend `/api/v1/admin/auth/login` with attempt rate-limiting.
                  </span>
                </div>
              </div>
            </div>

            {authStatus === 'authenticated' && (
              <div className="mt-6 pt-5 border-t border-white/15">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="w-full py-2.5 px-4 bg-[#DB0D75] hover:bg-white hover:text-[#134371] text-white font-mono text-xs font-bold uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer"
                >
                  Open Authenticated Dashboard →
                </button>
              </div>
            )}
          </section>

          {/* Right Authentication Card */}
          <section className="lg:col-span-7 bg-white border border-[var(--border-subtle)] rounded-arch p-6 sm:p-9 card-elevation flex flex-col justify-between">
            {viewMode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-5" noValidate>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#DB0D75]">
                      STAFF AUTHENTICATION
                    </span>
                    <h2 className="font-editorial text-2xl font-bold text-[#134371] uppercase mt-1">
                      Secure Admin Sign In
                    </h2>
                  </div>
                  <Lock className="w-5 h-5 text-[#134371] shrink-0 mt-1" />
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3.5 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] text-xs text-[#134371] flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                    Admin ID or Official Email
                  </span>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="adm-id or staff@company-domain"
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                      Password
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setViewMode('recovery');
                      }}
                      className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#DB0D75] hover:text-[#134371] underline cursor-pointer"
                    >
                      Forgot Password / Owner Recovery
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Owner-issued password"
                      autoComplete="current-password"
                      className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide admin password' : 'Show admin password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[#134371] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 bg-[#DB0D75] hover:bg-[#134371] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Verifying Staff Credentials...
                    </>
                  ) : (
                    <>
                      Secure Admin Login <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#DB0D75]">
                      OWNER-CONTROLLED RECOVERY
                    </span>
                    <h2 className="font-editorial text-2xl font-bold text-[#134371] uppercase mt-1">
                      Admin Credential Recovery
                    </h2>
                  </div>
                  <KeyRound className="w-5 h-5 text-[#134371] shrink-0 mt-1" />
                </div>

                {recoveryError && (
                  <div
                    role="alert"
                    className="p-3.5 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] text-xs text-[#134371] flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
                    <span>{recoveryError}</span>
                  </div>
                )}

                {recoveryNotice && (
                  <div
                    role="status"
                    className="p-3.5 bg-[#D8E2EB]/55 border-l-4 border-[#134371] text-xs text-[#134371] flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#134371] shrink-0 mt-0.5" />
                    <span>{recoveryNotice}</span>
                  </div>
                )}

                {recoveryStage === 'request' && (
                  <form onSubmit={handleRecoveryRequest} className="space-y-4" noValidate>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      Admin password resets require backend verification and Owner notification. Enter your pre-provisioned Admin ID or email to initiate recovery.
                    </p>
                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Admin ID or Official Email
                      </span>
                      <input
                        type="text"
                        value={recoveryIdentifier}
                        onChange={(e) => setRecoveryIdentifier(e.target.value)}
                        placeholder="staff@company-domain"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={recoverySubmitting}
                      className="w-full py-3 px-5 bg-[#DB0D75] hover:bg-[#134371] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {recoverySubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Sending Request...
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
                      className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#134371] hover:text-[#DB0D75] underline cursor-pointer"
                    >
                      Already issued a recovery token? Enter Reset Token
                    </button>
                  </form>
                )}

                {recoveryStage === 'verify_reset' && (
                  <form onSubmit={handleRecoveryReset} className="space-y-4" noValidate>
                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Recovery Token / OTP
                      </span>
                      <input
                        type="text"
                        value={recoveryToken}
                        onChange={(e) => setRecoveryToken(e.target.value)}
                        placeholder="Enter backend recovery token"
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        New Staff Password
                      </span>
                      <div className="relative">
                        <input
                          type={showRecoveryNewPwd ? 'text' : 'password'}
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="Minimum 10 characters"
                          className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRecoveryNewPwd((prev) => !prev)}
                          aria-label={showRecoveryNewPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[#134371] cursor-pointer"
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
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Confirm New Password
                      </span>
                      <input
                        type="password"
                        value={recoveryConfirmPassword}
                        onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[#134371] focus:outline-none focus:border-[#DB0D75]"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={recoverySubmitting}
                      className="w-full py-3 px-5 bg-[#DB0D75] hover:bg-[#134371] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {recoverySubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Resetting Password...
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
                    className="w-full py-3 px-5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.14em] text-[#134371] hover:text-[#DB0D75] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Login
                </button>
              </div>
            )}

            {/* Development / Vercel-Preview Fixture Workspace Entry (excluded completely from production bundles) */}
            {canEnterDevPreview && (
              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-[var(--ink-muted)] max-w-md">
                  <strong className="font-mono uppercase text-[#134371]">
                    {import.meta.env.DEV ? 'Dev Mode Only:' : 'Demo / Mock Preview Only:'}
                  </strong>{' '}
                  Open isolated mock fixture workspace without claiming live Admin authentication.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    enterDevFixturePreview();
                    navigate('/', { replace: true });
                  }}
                  className="px-3.5 py-2 border border-[#134371] bg-[#D8E2EB]/45 hover:bg-[#134371] hover:text-white text-[#134371] font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp transition-colors cursor-pointer"
                >
                  Preview Admin Fixtures (Demo / Mock)
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
