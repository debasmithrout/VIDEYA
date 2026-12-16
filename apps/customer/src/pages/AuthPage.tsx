import { useConfirmation, registrationNotice } from '@/components/common/Feedback';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ForgotPasswordPanel } from '@/components/auth/ForgotPasswordPanel';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import {
  evaluatePasswordStrength,
  formatAuthError,
  getAdminPortalLoginUrl,
  isValidEmail,
  isValidEmailOrMobile,
  isValidMobile,
  loginAdminFromGateway,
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
  const { user, isAuthenticated, signIn, register, signOut, enterDevCustomerPreview } =
    useCustomerAuth();

  const rawFrom = (location.state as { from?: unknown } | null)?.from;
  const safeRedirectTarget =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
      ? rawFrom
      : '/';

  const [mode, setMode] = useState<AuthGatewayMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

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

  // Admin Gateway state (never prefilled, never hardcoded)
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const adminPortalUrl = getAdminPortalLoginUrl();
  const isAdminMode = mode === 'admin-gateway';

  const switchMode = (next: AuthGatewayMode) => {
    setMode(next);
    setLoginError(null);
    setLoginNotice(null);
    setRegError(null);
    setRegPendingMessage(null);
    setRegVerifyTarget('');
    setRegOtpCode('');
    setRegOtpFeedback(null);
    setAdminError(null);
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
        if (message) announce(message, 'welcome');
        navigate(safeRedirectTarget, { replace: true });
      }
    } catch (err) {
      setRegError(formatAuthError(err, 'POST /api/v1/auth/register'));
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleAdminGatewayLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    if (!adminIdentifier.trim()) {
      setAdminError('Admin ID or official email address is required.');
      return;
    }
    if (!adminPassword) {
      setAdminError('Admin password is required.');
      return;
    }

    setAdminSubmitting(true);
    try {
      const verifiedAdmin = await loginAdminFromGateway({
        adminIdentifier,
        password: adminPassword,
      });
      setAdminPassword('');
      const baseAdminUrl = adminPortalUrl.replace(/\/login$/, '');
      const targetPath = verifiedAdmin.redirectPath?.startsWith('/')
        ? verifiedAdmin.redirectPath
        : '/';
      window.location.assign(`${baseAdminUrl}${targetPath}`);
    } catch (err) {
      setAdminError(formatAuthError(err, 'POST /api/v1/admin/auth/login'));
    } finally {
      setAdminSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] py-10 sm:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Return to Storefront
          </Link>

          {/* Gateway Switcher: Customer vs Admin */}
          <div
            className="inline-flex border border-[var(--border-strong)] bg-white p-1 rounded-arch"
            role="tablist"
            aria-label="Select Access Portal"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isAdminMode}
              onClick={() => switchMode('customer-login')}
              className={`px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer ${
                !isAdminMode
                  ? 'bg-[var(--color-fuchsia)] text-white'
                  : 'text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/60'
              }`}
            >
              Customer Access
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isAdminMode}
              onClick={() => switchMode('admin-gateway')}
              className={`px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer ${
                isAdminMode
                  ? 'bg-[var(--color-deep-blue)] text-white'
                  : 'text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/60'
              }`}
            >
              Admin Access
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Editorial Identity Rail */}
          <section
            className={`lg:col-span-5 p-7 sm:p-9 rounded-arch border transition-colors ${
              isAdminMode
                ? 'bg-[var(--color-deep-blue)] text-white border-white/15'
                : 'bg-white text-[var(--color-deep-blue)] border-[var(--border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className={isAdminMode ? 'p-1.5 bg-white rounded-arch inline-flex' : 'inline-flex'}>
                <VideyaLogo
                  variant="mark"
                  surface="light"
                  className={isAdminMode ? 'w-7 h-7' : 'w-9 h-9'}
                />
              </div>
              <span
                className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] rounded-sharp ${
                  isAdminMode
                    ? 'bg-[var(--color-fuchsia)] text-white'
                    : 'bg-[var(--color-deep-blue)] text-white'
                }`}
              >
                {isAdminMode ? 'OPERATIONS GATE' : 'CLIENT PORTAL'}
              </span>
            </div>

            <h1
              className={`editorial-heading text-3xl sm:text-4xl font-bold uppercase mt-6 ${
                isAdminMode ? 'text-white' : 'text-[var(--color-deep-blue)]'
              }`}
            >
              {isAdminMode ? 'VIDEYA Admin Gateway' : 'Wear Your Confidence.'}
            </h1>

            <p
              className={`text-sm mt-3 leading-relaxed ${
                isAdminMode ? 'text-[var(--color-ice-blue)]' : 'text-[var(--ink-secondary)]'
              }`}
            >
              {isAdminMode
                ? 'Restricted operational access for VIDEYA Owner and authorized staff. Public sign-up is disabled; credentials are verified exclusively by the backend role service.'
                : 'Sign in or create a VIDEYA client account to manage your saved archive, track orders across Shiprocket dispatch stages, and verify deliveries securely.'}
            </p>

            <div
              className={`mt-7 pt-6 border-t space-y-3 text-xs ${
                isAdminMode ? 'border-white/15 text-[var(--color-ice-blue)]' : 'border-[var(--border-subtle)] text-[var(--ink-secondary)]'
              }`}
            >
              {isAdminMode ? (
                <>
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <span>
                      <strong>No Public Registration:</strong> Admin staff accounts are pre-provisioned or invited by the Owner only.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <span>
                      <strong>Zero Client Bypass:</strong> Selecting Admin mode never elevates permissions; server JWT claims validate every Admin session.
                    </span>
                  </div>
                  <a
                    href={adminPortalUrl}
                    className="inline-flex items-center gap-2 mt-3 px-4 py-2.5 bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] hover:text-white font-mono text-[11px] font-bold uppercase tracking-[0.14em] rounded-arch transition-colors"
                  >
                    Open Standalone Admin Portal <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <span>
                      Separate Customer &amp; Admin portals protect account isolation and checkout integrity.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <span>
                      Passwords are never saved to browser storage or telemetry logs.
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Right Form Card */}
          <section
            className={`lg:col-span-7 p-6 sm:p-9 rounded-arch border ${
              isAdminMode
                ? 'bg-[#0E3357] text-white border-[var(--color-deep-blue)] shadow-xl'
                : 'bg-white text-[var(--color-deep-blue)] border-[var(--border-subtle)] deck-elevation'
            }`}
          >
            {/* Authenticated Customer View */}
            {!isAdminMode && isAuthenticated && user ? (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 bg-[var(--color-deep-blue)] text-white inline-flex items-center justify-center rounded-arch">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <div>
                    <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                      SESSION ACTIVE
                    </span>
                    <h2 className="font-editorial text-2xl font-bold uppercase">
                      Welcome, {user.fullName}
                    </h2>
                  </div>
                </div>

                <div className="p-4 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-arch space-y-1.5 text-xs">
                  <p>
                    <span className="font-mono uppercase text-[var(--ink-muted)] mr-2">Email:</span>
                    <strong className="text-[var(--color-deep-blue)]">{user.email}</strong>
                  </p>
                  <p>
                    <span className="font-mono uppercase text-[var(--ink-muted)] mr-2">Mobile:</span>
                    <strong className="text-[var(--color-deep-blue)]">{user.mobile}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link
                    to="/account"
                    className="px-5 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center gap-2"
                  >
                    Open My Account <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/account/orders"
                    className="px-5 py-3 border border-[var(--border-strong)] bg-white hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
                  >
                    My Orders
                  </Link>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="px-5 py-3 border border-[var(--border-strong)] bg-white hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Customer Sub-Tabs */}
                {!isAdminMode && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-4 mb-6">
                    <button
                      type="button"
                      onClick={() => switchMode('customer-login')}
                      className={`px-3.5 py-2 font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer ${
                        mode === 'customer-login'
                          ? 'bg-[var(--color-deep-blue)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('customer-register')}
                      className={`px-3.5 py-2 font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer ${
                        mode === 'customer-register'
                          ? 'bg-[var(--color-deep-blue)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                      }`}
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('customer-forgot')}
                      className={`px-3.5 py-2 font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors cursor-pointer ${
                        mode === 'customer-forgot'
                          ? 'bg-[var(--color-deep-blue)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                      }`}
                    >
                      Forgot Password
                    </button>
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
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
                          Password
                        </span>
                        <button
                          type="button"
                          onClick={() => switchMode('customer-forgot')}
                          className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-fuchsia)] hover:text-[var(--color-deep-blue)] underline cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          autoComplete="current-password"
                          className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={loginSubmitting}
                      className="w-full py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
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

                    <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => switchMode('customer-register')}
                        className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        New to VIDEYA? Create Account →
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('admin-gateway')}
                        className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                      >
                        Switch to Admin Access →
                      </button>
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
                            className="flex-1 min-w-[160px] px-3 py-2 text-xs border border-[var(--border-strong)] bg-white rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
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
                            className="px-3.5 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-50 text-white font-mono text-[10px] uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                          >
                            {regOtpSubmitting ? 'Verifying...' : 'Verify Code'}
                          </button>
                        </div>
                        {regOtpFeedback && (
                          <p className="font-semibold text-[var(--color-deep-blue)]">{regOtpFeedback}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => switchMode('customer-login')}
                          className="font-mono text-[11px] uppercase text-[var(--color-fuchsia)] underline cursor-pointer"
                        >
                          Proceed to Customer Login
                        </button>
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
                        placeholder="Aarav Sharma"
                        autoComplete="name"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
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
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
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
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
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
                          className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((prev) => !prev)}
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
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
                          className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegConfirm((prev) => !prev)}
                          aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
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
                        className="mt-0.5 w-4 h-4 accent-[var(--color-fuchsia)]"
                      />
                      <span>
                        I accept the{' '}
                        <Link
                          to="/policies#terms" style={{ display: 'inline-block' }}
                          className="text-[var(--color-deep-blue)] font-semibold underline hover:text-[var(--color-fuchsia)]"
                        >
                          Terms of Service
                        </Link>{' '}
                        and{' '}
                        <Link
                          to="/policies#privacy" style={{ display: 'inline-block' }}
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
                      className="w-full py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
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
                  </form>
                )}

                {/* MODE 3: FORGOT PASSWORD */}
                {mode === 'customer-forgot' && (
                  <ForgotPasswordPanel onBackToLogin={() => switchMode('customer-login')} />
                )}

                {/* MODE 4: ADMIN ACCESS GATEWAY */}
                {mode === 'admin-gateway' && (
                  <form aria-busy={adminSubmitting} onSubmit={handleAdminGatewayLogin} className="space-y-5" noValidate>
                    <div className="border-b border-white/15 pb-4">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-fuchsia)]">
                        OWNER-PROVISIONED ACCESS ONLY
                      </span>
                      <h2 className="font-editorial text-2xl font-bold text-white uppercase mt-1">
                        Admin Sign In
                      </h2>
                      <p className="text-xs text-[var(--color-ice-blue)] mt-1.5 leading-relaxed">
                        Public Admin registration is disabled. Sign in with Owner-issued Admin credentials, or open the standalone Admin Portal directly.
                      </p>
                    </div>

                    {adminError && (
                      <div
                        role="alert"
                        className="p-3.5 bg-[var(--color-fuchsia)]/20 border-l-4 border-[var(--color-fuchsia)] text-xs text-white flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                        <span>{adminError}</span>
                      </div>
                    )}

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ice-blue)]">
                        Admin ID or Official Email
                      </span>
                      <input
                        type="text"
                        value={adminIdentifier}
                        onChange={(e) => setAdminIdentifier(e.target.value)}
                        placeholder="staff@videya-domain"
                        autoComplete="username"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-white/25 rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ice-blue)]">
                        Admin Password
                      </span>
                      <div className="relative">
                        <input
                          type={showAdminPassword ? 'text' : 'password'}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Enter staff password"
                          autoComplete="current-password"
                          className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-white/25 rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPassword((prev) => !prev)}
                          aria-label={showAdminPassword ? 'Hide admin password' : 'Show admin password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                        >
                          {showAdminPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={adminSubmitting}
                      className="w-full py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-bold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {adminSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Verifying Admin Role...
                        </>
                      ) : (
                        <>
                          Verify &amp; Enter Admin Dashboard <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => switchMode('customer-login')}
                        className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-ice-blue)] hover:text-white cursor-pointer"
                      >
                        ← Back to Customer Login
                      </button>
                      <a
                        href={adminPortalUrl}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-white hover:text-[var(--color-fuchsia)]"
                      >
                        Standalone Admin Login <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </form>
                )}
              </>
            )}

            {/* Development / Vercel-Preview-only demo trigger (omitted completely from production bundles) */}
            {!isAdminMode && !isAuthenticated && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && (
              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-[var(--ink-muted)] max-w-sm">
                  <strong className="font-mono uppercase text-[var(--color-deep-blue)]">
                    {import.meta.env.DEV ? 'DEV PREVIEW' : 'DEMO / MOCK PREVIEW'} (MOCK DATA):
                  </strong>{' '}
                  Preview Profile, My Orders &amp; Addresses UI with mock fixtures without claiming real auth.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    enterDevCustomerPreview();
                    navigate('/account');
                  }}
                  className="px-3.5 py-2 border border-[var(--color-deep-blue)] bg-[var(--color-ice-blue)]/45 hover:bg-[var(--color-deep-blue)] hover:text-white text-[var(--color-deep-blue)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp transition-colors cursor-pointer"
                >
                  Preview Customer Account (Demo)
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
