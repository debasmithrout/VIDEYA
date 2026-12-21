import { useConfirmation, registrationNotice } from '@/components/common/Feedback';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ForgotPasswordPanel } from '@/components/auth/ForgotPasswordPanel';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { isCustomerQaQueryPreviewActive } from '@/lib/qaFixtureMode';
import {
  evaluatePasswordStrength,
  formatAuthError,
  isValidEmail,
  isValidEmailOrMobile,
  isValidMobile,
  verifyContactOtp,
} from '@/services/authService';
import type { AuthGatewayMode } from '@/types/auth';

interface AuthPageProps {
  initialMode?: AuthGatewayMode;
}

export function AuthPage({ initialMode = 'customer-login' }: AuthPageProps) {
  const announce = useConfirmation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    isAuthenticated,
    isSigningOut,
    signOutError,
    authEndReason,
    signIn,
    register,
    signOut,
    enterDevCustomerPreview,
  } = useCustomerAuth();

  const rawFrom = (location.state as { from?: unknown } | null)?.from;
  const safeRedirectTarget =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
      ? rawFrom
      : '/account';

  const [mode, setMode] = useState<AuthGatewayMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Isolated non-production QA fixture activation strictly requires BOTH
  // VITE_CUSTOMER_QA_FIXTURES=true (in non-production build) AND explicit ?preview=qa.
  // Production builds ALWAYS evaluate isCustomerQaQueryPreviewActive() === false.
  useEffect(() => {
    if (!isAuthenticated && isCustomerQaQueryPreviewActive(location.search)) {
      enterDevCustomerPreview();
      navigate('/account', { replace: true });
    }
  }, [enterDevCustomerPreview, isAuthenticated, location.search, navigate]);

  // Customer Login state (in-memory only; passwords are never persisted)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  // Customer Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regAcceptedTerms, setRegAcceptedTerms] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regPendingMessage, setRegPendingMessage] = useState<string | null>(null);
  const [regVerifyTarget, setRegVerifyTarget] = useState('');
  const [regOtpCode, setRegOtpCode] = useState('');
  const [regOtpSubmitting, setRegOtpSubmitting] = useState(false);
  const [regOtpFeedback, setRegOtpFeedback] = useState<string | null>(null);

  const switchMode = (next: AuthGatewayMode) => {
    setMode(next);
    setLoginError(null);
    setLoginNotice(null);
    setRegError(null);
    setRegPendingMessage(null);
    setRegVerifyTarget('');
    setRegOtpCode('');
    setRegOtpFeedback(null);
  };

  const handleCustomerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginNotice(null);

    if (!loginIdentifier.trim()) {
      setLoginError('Please enter your registered email address or mobile number.');
      return;
    }
    if (!isValidEmailOrMobile(loginIdentifier)) {
      setLoginError('Enter a valid email address or mobile number.');
      return;
    }
    if (!loginPassword) {
      setLoginError('Please enter your password.');
      return;
    }

    setLoginSubmitting(true);
    try {
      const signedInUser = await signIn({
        identifier: loginIdentifier,
        password: loginPassword,
      });
      setLoginPassword('');
      announce(`Welcome back, ${signedInUser.fullName.split(' ')[0]}.`);
      navigate(safeRedirectTarget, { replace: true });
    } catch (err) {
      setLoginError(formatAuthError(err, 'POST /api/v1/auth/login'));
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleCustomerRegister = async (e: FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegPendingMessage(null);

    if (regName.trim().length < 2) {
      setRegError('Full name is required (at least 2 characters).');
      return;
    }
    if (!isValidEmail(regEmail)) {
      setRegError('Enter a valid email address.');
      return;
    }
    if (!isValidMobile(regMobile)) {
      setRegError('Enter a valid mobile number (e.g. +91 9876543210 or 10-digit Indian mobile).');
      return;
    }
    const strength = evaluatePasswordStrength(regPassword);
    if (!strength.isValidPolicy) {
      setRegError('Password must satisfy all 5 security requirements shown below.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('Password and Confirm Password do not match.');
      return;
    }
    if (!regAcceptedTerms) {
      setRegError('Please accept the VIDEYA Terms of Service and Privacy Policy to continue.');
      return;
    }

    setRegSubmitting(true);
    try {
      const result = await register({
        fullName: regName,
        email: regEmail,
        mobile: regMobile,
        password: regPassword,
        acceptedTerms: regAcceptedTerms,
      });
      setRegPassword('');
      setRegConfirmPassword('');
      if (result.verificationRequired) {
        setRegVerifyTarget(result.user.email || regEmail);
        setRegPendingMessage(
          'Verification pending. Enter your code or follow the verification link to finish setting up your account.'
        );
      } else {
        const message = registrationNotice(result.user.fullName, result.verificationRequired);
        if (message) announce(message);
        navigate(safeRedirectTarget, { replace: true });
      }
    } catch (err) {
      setRegError(formatAuthError(err, 'POST /api/v1/auth/register'));
    } finally {
      setRegSubmitting(false);
    }
  };

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[var(--color-ice-blue)] py-8 sm:py-14">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Return to Storefront
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Brand Identity Rail */}
          <section className="lg:col-span-5 bg-white text-[var(--color-deep-blue)] border border-[var(--border-subtle)] rounded-arch p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <VideyaLogo variant="mark" surface="light" className="w-9 h-9 shrink-0" />
              <span className="px-2.5 py-1 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.16em] rounded-sharp">
                CLIENT ACCOUNT
              </span>
            </div>

            <div>
              <h1 className="editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold uppercase text-[var(--color-deep-blue)] leading-tight">
                Wear Your Confidence.
              </h1>
              <p className="text-sm text-[var(--ink-secondary)] mt-3 leading-relaxed">
                Sign in or create a VIDEYA account to manage saved addresses, track active deliveries, review past purchases, and manage returns.
              </p>
            </div>

            <div className="pt-5 border-t border-[var(--border-subtle)] space-y-3 text-xs text-[var(--ink-secondary)]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <span>Protected session cookies keep your personal orders and addresses private.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <UserCheck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <span>Order verification and delivery updates link directly to your verified account.</span>
              </div>
            </div>
          </section>

          {/* Right Form Card */}
          <section className="lg:col-span-7 bg-white text-[var(--color-deep-blue)] border border-[var(--border-subtle)] rounded-arch p-5 sm:p-8 deck-elevation">
            {isAuthenticated && user ? (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 bg-[var(--color-deep-blue)] text-white inline-flex items-center justify-center rounded-arch shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                      SESSION ACTIVE
                    </span>
                    <h2 className="font-editorial text-2xl font-bold uppercase truncate">
                      Welcome, {user.fullName}
                    </h2>
                  </div>
                </div>

                {signOutError && (
                  <div
                    role="alert"
                    className="p-3.5 bg-red-50 border border-red-200 border-l-4 border-l-red-600 text-xs text-red-800 rounded-arch"
                  >
                    {signOutError}
                  </div>
                )}

                <div className="p-4 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-arch space-y-1.5 text-xs">
                  <p className="break-all">
                    <span className="font-mono uppercase text-[var(--ink-muted)] mr-2">Email:</span>
                    <strong className="text-[var(--color-deep-blue)]">{user.email}</strong>
                  </p>
                  {user.mobile && (
                    <p>
                      <span className="font-mono uppercase text-[var(--ink-muted)] mr-2">Mobile:</span>
                      <strong className="text-[var(--color-deep-blue)]">{user.mobile}</strong>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    to="/account"
                    className="min-h-[44px] px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center gap-2"
                  >
                    Open My Account <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/account/orders"
                    className="min-h-[44px] px-5 py-2.5 border border-[var(--border-strong)] bg-white hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors inline-flex items-center"
                  >
                    My Orders
                  </Link>
                  <button
                    type="button"
                    disabled={isSigningOut}
                    onClick={() => void signOut()}
                    className="min-h-[44px] px-5 py-2.5 bg-red-600/10 hover:bg-red-600 border border-red-300 hover:border-red-600 text-red-700 hover:text-white disabled:opacity-60 font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {isSigningOut ? 'Logging Out...' : 'Logout'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Primary Auth Tabs: Sign In / Create Account */}
                {mode !== 'customer-forgot' && (
                  <div
                    role="tablist"
                    aria-label="Customer authentication options"
                    className="grid grid-cols-2 gap-2 border-b border-[var(--border-subtle)] pb-4 mb-6"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'customer-login'}
                      onClick={() => {
                        switchMode('customer-login');
                        if (location.pathname !== '/login') navigate('/login', { replace: true, state: location.state });
                      }}
                      className={`min-h-[44px] px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer ${
                        mode === 'customer-login'
                          ? 'bg-[var(--color-deep-blue)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/55 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'customer-register'}
                      onClick={() => {
                        switchMode('customer-register');
                        if (location.pathname !== '/register') navigate('/register', { replace: true, state: location.state });
                      }}
                      className={`min-h-[44px] px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer ${
                        mode === 'customer-register'
                          ? 'bg-[var(--color-deep-blue)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/55 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                )}

                {authEndReason === 'expired' && mode === 'customer-login' && !loginError && (
                  <div
                    role="status"
                    className="mb-5 p-3.5 bg-amber-50 border border-amber-200 border-l-4 border-l-amber-600 text-xs text-amber-900 rounded-arch"
                  >
                    Your session expired. Sign in again to continue to your account.
                  </div>
                )}

                {/* MODE 1: CUSTOMER LOGIN */}
                {mode === 'customer-login' && (
                  <form aria-busy={loginSubmitting} onSubmit={handleCustomerLogin} className="space-y-5" noValidate>
                    <div>
                      <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                        CUSTOMER LOGIN
                      </span>
                      <h2 className="font-editorial text-2xl font-bold uppercase mt-1">
                        Sign In to Your Account
                      </h2>
                    </div>

                    {loginError && (
                      <div
                        role="alert"
                        className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    {loginNotice && (
                      <div
                        role="status"
                        className="p-3.5 bg-[var(--color-ice-blue)]/60 border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)]"
                      >
                        {loginNotice}
                      </div>
                    )}

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Email or Mobile Number
                      </span>
                      <input
                        type="text"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="you@example.com or +91 9876543210"
                        autoComplete="username"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <label className="block space-y-1.5">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                          Password
                        </span>
                        <div className="relative">
                          <input
                            type={showLoginPassword ? 'text' : 'password'}
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Enter your password"
                            autoComplete="current-password"
                            className="w-full min-h-[44px] px-3.5 py-2.5 pr-12 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword((prev) => !prev)}
                            aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                          >
                            {showLoginPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </label>
                      <div className="flex justify-end">
                        <Link
                          to="/forgot-password"
                          state={location.state}
                          className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-fuchsia)] hover:text-[var(--color-deep-blue)] underline py-1"
                        >
                          Forgot Password?
                        </Link>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loginSubmitting}
                      className="w-full min-h-[48px] py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loginSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Verifying Credentials...
                        </>
                      ) : (
                        <>
                          Sign In <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ink-secondary)]">New to VIDEYA?</span>
                      <Link
                        to="/register"
                        state={location.state}
                        className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline"
                      >
                        Create Account →
                      </Link>
                    </div>
                  </form>
                )}

                {/* MODE 2: CUSTOMER REGISTRATION */}
                {mode === 'customer-register' && (
                  <form aria-busy={regSubmitting || regOtpSubmitting} onSubmit={handleCustomerRegister} className="space-y-4" noValidate>
                    <div>
                      <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                        NEW CLIENT ACCOUNT
                      </span>
                      <h2 className="font-editorial text-2xl font-bold uppercase mt-1">
                        Create VIDEYA Account
                      </h2>
                    </div>

                    {regError && (
                      <div
                        role="alert"
                        className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                        <span>{regError}</span>
                      </div>
                    )}

                    {regPendingMessage && (
                      <div
                        role="status"
                        className="p-4 bg-[var(--color-ice-blue)]/60 border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)] space-y-3"
                      >
                        <p className="font-semibold">{regPendingMessage}</p>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={regOtpCode}
                            onChange={(e) => setRegOtpCode(e.target.value)}
                            placeholder="Enter verification code"
                            aria-label="Contact verification code"
                            className="flex-1 min-w-[160px] min-h-[40px] px-3 py-2 text-xs border border-[var(--border-strong)] bg-white rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
                          />
                          <button
                            type="button"
                            disabled={regOtpSubmitting || !regOtpCode.trim()}
                            onClick={async () => {
                              setRegError(null);
                              setRegOtpFeedback(null);
                              setRegOtpSubmitting(true);
                              try {
                                const res = await verifyContactOtp({
                                  identifier: regVerifyTarget || regEmail || regMobile,
                                  verificationCode: regOtpCode,
                                });
                                setRegOtpFeedback(res.message || 'Verification complete. You may now sign in.');
                                setLoginNotice(res.message || 'Contact verified. Sign in with your credentials.');
                              } catch (err) {
                                setRegError(formatAuthError(err, 'POST /api/v1/auth/verify-contact'));
                              } finally {
                                setRegOtpSubmitting(false);
                              }
                            }}
                            className="min-h-[40px] px-3.5 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-50 text-white font-mono text-[10px] uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                          >
                            {regOtpSubmitting ? 'Verifying...' : 'Verify Code'}
                          </button>
                        </div>
                        {regOtpFeedback && (
                          <p className="font-semibold text-[var(--color-deep-blue)]">{regOtpFeedback}</p>
                        )}
                        <Link
                          to="/login"
                          state={location.state}
                          className="font-mono text-[11px] uppercase text-[var(--color-fuchsia)] underline inline-block"
                        >
                          Proceed to Customer Login
                        </Link>
                      </div>
                    )}

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Full Name
                      </span>
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Your full name"
                        autoComplete="name"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-1.5">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                          Email Address
                        </span>
                        <input
                          type="email"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="name@example.com"
                          autoComplete="email"
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                      </label>

                      <label className="block space-y-1.5">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                          Mobile Number
                        </span>
                        <input
                          type="tel"
                          value={regMobile}
                          onChange={(e) => setRegMobile(e.target.value)}
                          placeholder="+91 9876543210"
                          autoComplete="tel"
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Password
                      </span>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Create a strong password"
                          autoComplete="new-password"
                          className="w-full min-h-[44px] px-3.5 py-2.5 pr-12 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((prev) => !prev)}
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                        >
                          {showRegPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>

                    <PasswordStrengthMeter password={regPassword} />

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                        Confirm Password
                      </span>
                      <div className="relative">
                        <input
                          type={showRegConfirm ? 'text' : 'password'}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          autoComplete="new-password"
                          className="w-full min-h-[44px] px-3.5 py-2.5 pr-12 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegConfirm((prev) => !prev)}
                          aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                        >
                          {showRegConfirm ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={regAcceptedTerms}
                        onChange={(e) => setRegAcceptedTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--color-fuchsia)] shrink-0"
                      />
                      <span>
                        I accept the{' '}
                        <Link
                          to="/policies#terms"
                          className="text-[var(--color-deep-blue)] font-semibold underline hover:text-[var(--color-fuchsia)]"
                        >
                          Terms of Service
                        </Link>{' '}
                        and{' '}
                        <Link
                          to="/policies#privacy"
                          className="text-[var(--color-deep-blue)] font-semibold underline hover:text-[var(--color-fuchsia)]"
                        >
                          Privacy Policy
                        </Link>
                        .
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={regSubmitting}
                      className="w-full min-h-[48px] py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {regSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Creating Account...
                        </>
                      ) : (
                        <>
                          Create Account <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ink-secondary)]">Already have an account?</span>
                      <Link
                        to="/login"
                        state={location.state}
                        className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline"
                      >
                        Sign In →
                      </Link>
                    </div>
                  </form>
                )}

                {/* MODE 3: FORGOT PASSWORD */}
                {mode === 'customer-forgot' && (
                  <ForgotPasswordPanel
                    onBackToLogin={() => navigate('/login', { replace: true, state: location.state })}
                  />
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
