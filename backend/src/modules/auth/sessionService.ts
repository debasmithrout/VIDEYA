import type { AppEnv } from '../../config/env.js';
import {
  LockedError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashWithSecret,
  safeEqualDigest,
} from './crypto.js';
import type { AuthModuleDependencies } from './ports.js';
import type { OtpPurpose, PrincipalType, SessionRecord } from './types.js';

export const OTP_MAX_ATTEMPTS = 5;

export interface AuthSecrets {
  cookieSecret: string;
  otpHashSecret: string;
}

/**
 * Ensures runtime session & OTP HMAC secrets are configured before executing auth flows.
 * Fails closed (`503 AUTH_SERVICE_UNCONFIGURED`) rather than ever falling back to static secrets.
 */
export function requireAuthSecrets(env: AppEnv): AuthSecrets {
  if (!env.auth.secretsConfigured || !env.auth.cookieSecret || !env.auth.otpHashSecret) {
    throw new ServiceUnavailableError(
      'Authentication session secrets are not configured.',
      'AUTH_SERVICE_UNCONFIGURED'
    );
  }
  return {
    cookieSecret: env.auth.cookieSecret,
    otpHashSecret: env.auth.otpHashSecret,
  };
}

/**
 * Throws 423 ACCOUNT_LOCKED when an active temporary lockout timestamp has not yet elapsed.
 */
export function assertAccountNotLocked(lockedUntil: string | null): void {
  if (!lockedUntil) return;
  const unlockMs = Date.parse(lockedUntil);
  if (!Number.isNaN(unlockMs) && unlockMs > Date.now()) {
    throw new LockedError(
      'Account is temporarily locked due to repeated failed attempts. Please try again later.',
      'ACCOUNT_LOCKED',
      { lockedUntil }
    );
  }
}

export async function issueSessionForPrincipal(
  env: AppEnv,
  deps: AuthModuleDependencies,
  params: {
    principalType: PrincipalType;
    principalId: string;
    authUserId: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<{ rawToken: string; session: SessionRecord; expiresAt: string }> {
  const { cookieSecret } = requireAuthSecrets(env);
  const ttlSeconds =
    params.principalType === 'admin'
      ? env.auth.adminSessionTtlSeconds
      : env.auth.customerSessionTtlSeconds;

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashWithSecret(rawToken, cookieSecret);
  const ipHash = params.ipAddress ? hashWithSecret(params.ipAddress, cookieSecret) : null;
  const userAgentHash = params.userAgent ? hashWithSecret(params.userAgent, cookieSecret) : null;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  const session = await deps.sessions.createSession({
    principalType: params.principalType,
    principalId: params.principalId,
    authUserId: params.authUserId,
    tokenHash,
    ipHash,
    userAgentHash,
    expiresAt,
  });

  return { rawToken, session, expiresAt };
}

export async function createOtpChallenge(
  env: AppEnv,
  deps: AuthModuleDependencies,
  params: {
    purpose: OtpPurpose;
    normalizedIdentifier: string;
    principalId: string;
    tokenFormat?: 'otp' | 'token';
  }
): Promise<{ rawCode: string; expiresInMinutes: number }> {
  const { otpHashSecret } = requireAuthSecrets(env);
  const rawCode =
    params.tokenFormat === 'token' ? generateOpaqueToken(24) : generateNumericOtp();

  const identifierHash = hashWithSecret(
    `${params.purpose}:${params.normalizedIdentifier}`,
    otpHashSecret
  );
  const codeHash = hashWithSecret(`${params.purpose}:${rawCode}`, otpHashSecret);
  const expiresAt = new Date(Date.now() + env.auth.otpTtlSeconds * 1000).toISOString();

  await deps.otpChallenges.invalidateActiveChallenges(params.purpose, identifierHash);
  await deps.otpChallenges.createChallenge({
    purpose: params.purpose,
    identifierHash,
    principalId: params.principalId,
    codeHash,
    maxAttempts: OTP_MAX_ATTEMPTS,
    expiresAt,
  });

  return {
    rawCode,
    expiresInMinutes: Math.max(1, Math.round(env.auth.otpTtlSeconds / 60)),
  };
}

export async function verifyAndConsumeOtpChallenge(
  env: AppEnv,
  deps: AuthModuleDependencies,
  params: {
    purpose: OtpPurpose;
    normalizedIdentifier: string;
    submittedCode: string;
  }
): Promise<{ principalId: string }> {
  const { otpHashSecret } = requireAuthSecrets(env);
  const identifierHash = hashWithSecret(
    `${params.purpose}:${params.normalizedIdentifier}`,
    otpHashSecret
  );

  const challenge = await deps.otpChallenges.findLatestActiveChallenge(
    params.purpose,
    identifierHash
  );

  if (!challenge) {
    throw new UnprocessableEntityError(
      'Verification code or token is invalid or has expired.',
      'INVALID_OR_EXPIRED_OTP'
    );
  }

  if (challenge.consumedAt || Date.parse(challenge.expiresAt) <= Date.now()) {
    throw new UnprocessableEntityError(
      'Verification code or token has expired.',
      'INVALID_OR_EXPIRED_OTP'
    );
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    await deps.otpChallenges.consumeChallenge(challenge.id);
    throw new UnprocessableEntityError(
      'Maximum verification attempts exceeded. Please request a new code.',
      'OTP_ATTEMPTS_EXCEEDED'
    );
  }

  const submittedHash = hashWithSecret(`${params.purpose}:${params.submittedCode.trim()}`, otpHashSecret);
  if (!safeEqualDigest(submittedHash, challenge.codeHash)) {
    const updatedAttempts = await deps.otpChallenges.incrementAttempts(challenge.id);
    if (updatedAttempts >= challenge.maxAttempts) {
      await deps.otpChallenges.consumeChallenge(challenge.id);
    }
    throw new UnprocessableEntityError(
      'Verification code or token is invalid or has expired.',
      'INVALID_OR_EXPIRED_OTP'
    );
  }

  await deps.otpChallenges.consumeChallenge(challenge.id);
  await deps.otpChallenges.invalidateActiveChallenges(params.purpose, identifierHash);
  return { principalId: challenge.principalId };
}
