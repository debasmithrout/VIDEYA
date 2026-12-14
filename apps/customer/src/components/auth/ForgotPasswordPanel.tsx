import { FormEvent, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import {
  evaluatePasswordStrength,
  formatAuthError,
  isValidEmailOrMobile,
  requestPasswordRecovery,
  resetPasswordWithOtp,
} from '@/services/authService';

interface ForgotPasswordPanelProps {
  onBackToLogin: () => void;
}

type RecoveryStep = 'request' | 'verify_reset' | 'completed';

export function ForgotPasswordPanel({ onBackToLogin }: ForgotPasswordPanelProps) {
  const [step, setStep] = useState<RecoveryStep>('request');
  const [identifier, setIdentifier] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleRequestRecovery = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!identifier.trim()) {
      setErrorMsg('Please enter your registered email address or mobile number.');
      return;
    }
    if (!isValidEmailOrMobile(identifier)) {
      setErrorMsg('Enter a valid email address or mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await requestPasswordRecovery({ identifier });
      setStatusMsg(
        result.message ||
          'Verification pending: enter the OTP / recovery code sent by our backend verification service.'
      );
      setStep('verify_reset');
    } catch (err) {
      setErrorMsg(formatAuthError(err, 'POST /api/v1/auth/forgot-password'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!verificationCode.trim()) {
      setErrorMsg('Enter the verification code sent to your registered contact.');
      return;
    }
    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.isValidPolicy) {
      setErrorMsg('New password must satisfy all 5 password strength requirements.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await resetPasswordWithOtp({
        identifier,
        verificationCode,
        newPassword,
      });
      setStatusMsg(result.message || 'Password updated. You may now sign in with your new password.');
      setNewPassword('');
      setConfirmPassword('');
      setVerificationCode('');
      setStep('completed');
    } catch (err) {
      setErrorMsg(formatAuthError(err, 'POST /api/v1/auth/reset-password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
            ACCOUNT RECOVERY
          </span>
          <h2 className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
            Reset Customer Password
          </h2>
        </div>
        <KeyRound className="w-5 h-5 text-[var(--color-deep-blue)] shrink-0" />
      </div>

      {/* Step progress indicator */}
      <div className="grid grid-cols-3 gap-2 font-mono text-[10px] uppercase tracking-[0.12em]">
        <div
          className={`px-2.5 py-2 border rounded-sharp text-center ${
            step === 'request'
              ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)] font-bold'
              : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] border-[var(--border-subtle)]'
          }`}
        >
          1. Request
        </div>
        <div
          className={`px-2.5 py-2 border rounded-sharp text-center ${
            step === 'verify_reset'
              ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)] font-bold'
              : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] border-[var(--border-subtle)]'
          }`}
        >
          2. Verify &amp; Reset
        </div>
        <div
          className={`px-2.5 py-2 border rounded-sharp text-center ${
            step === 'completed'
              ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)] font-bold'
              : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] border-[var(--border-subtle)]'
          }`}
        >
          3. Done
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && step !== 'request' && (
        <div
          role="status"
          className="p-3.5 bg-[var(--color-ice-blue)]/60 border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {step === 'request' && (
        <form onSubmit={handleRequestRecovery} className="space-y-4" noValidate>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Enter your registered email address or mobile number. Our backend recovery service will issue a time-limited verification OTP/link.
          </p>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Registered Email or Mobile Number
            </span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@example.com or +91 9876543210"
              autoComplete="username"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Requesting...
                </>
              ) : (
                'Request Recovery Code'
              )}
            </button>
          </div>

          {/* Allow entering verification step if customer already holds a valid backend OTP code */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep('verify_reset');
              }}
              className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline cursor-pointer"
            >
              Already have a verification code?
            </button>
          </div>
        </form>
      )}

      {step === 'verify_reset' && (
        <form onSubmit={handleConfirmReset} className="space-y-4" noValidate>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Verification pending. Enter the OTP/recovery code issued by the VIDEYA backend along with your new password.
          </p>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Registered Email or Mobile
            </span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@example.com or +91 9876543210"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Verification Code (OTP)
            </span>
            <input
              type="text"
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value)}
              placeholder="Enter 6-digit code or reset token"
              autoComplete="one-time-code"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              New Password
            </span>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          <PasswordStrengthMeter password={newPassword} />

          <label className="block space-y-1.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
              Confirm New Password
            </span>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 pr-11 text-sm bg-white border border-[var(--border-strong)] rounded-arch text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] cursor-pointer"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setStep('request')}
              className="py-3 px-4 border border-[var(--border-strong)] bg-white text-[var(--color-deep-blue)] font-mono text-xs uppercase tracking-[0.12em] rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
            >
              Resend Code
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Updating...
                </>
              ) : (
                'Confirm New Password'
              )}
            </button>
          </div>
        </form>
      )}

      {step === 'completed' && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-deep-blue)] font-medium">
            Your password reset request succeeded. Proceed to Customer Login using your updated credentials.
          </p>
          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full py-3 px-5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors cursor-pointer"
          >
            Return to Customer Login
          </button>
        </div>
      )}

      <div className="pt-3 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Customer Sign In
        </button>
      </div>
    </div>
  );
}
