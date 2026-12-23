import type { AppEnv } from '../../config/env.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../utils/errors.js';
import { hashWithSecret } from '../auth/crypto.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
import {
  assertAccountNotLocked,
  createOtpChallenge,
  issueSessionForPrincipal,
  requireAuthSecrets,
  verifyAndConsumeOtpChallenge,
} from '../auth/sessionService.js';
import type { CustomerRecord, CustomerUser } from '../auth/types.js';
import { normalizeCustomerIdentifier } from '../auth/validators.js';

import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';

export function toCustomerUser(record: CustomerRecord): CustomerUser {
  return {
    id: record.id,
    fullName: record.fullName,
    email: record.email,
    mobile: record.mobile,
    emailVerified: record.emailVerified,
    mobileVerified: record.mobileVerified,
    role: 'customer',
  };
}

export class CustomerAuthService {
  constructor(
    private readonly env: AppEnv,
    private readonly deps: AuthModuleDependencies,
    private readonly transactionalEmail?: TransactionalEmailService
  ) {}

  private assertIdentityConfigured(): void {
    requireAuthSecrets(this.env);
    if (!this.deps.identityProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase authentication integration is not configured yet.',
        'AUTH_SERVICE_UNCONFIGURED'
      );
    }
  }

  public async registerCustomer(params: {
    fullName: string;
    email: string;
    mobile: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{
    user: CustomerUser;
    verificationRequired: boolean;
    expiresAt?: string;
    rawSessionToken?: string;
  }> {
    this.assertIdentityConfigured();

    const [existingByEmail, existingByMobile] = await Promise.all([
      this.deps.customers.findByEmail(params.email),
      this.deps.customers.findByMobile(params.mobile),
    ]);

    if (existingByEmail || existingByMobile) {
      throw new ConflictError(
        'An account with this email or mobile already exists.',
        'ACCOUNT_EXISTS'
      );
    }

    const { authUserId } = await this.deps.identityProvider.createUser({
      email: params.email,
      password: params.password,
      appRole: 'customer',
      fullName: params.fullName,
    });

    let customer: CustomerRecord;
    try {
      customer = await this.deps.customers.createCustomer({
        authUserId,
        fullName: params.fullName,
        email: params.email,
        mobile: params.mobile,
        acceptedTermsAt: new Date().toISOString(),
      });
    } catch (error) {
      await this.deps.identityProvider.deleteUser(authUserId).catch(() => undefined);
      throw error;
    }

    if (this.deps.notifications.isConfigured()) {
      const challenge = await createOtpChallenge(this.env, this.deps, {
        purpose: 'contact_verify',
        normalizedIdentifier: customer.email,
        principalId: customer.id,
      });

      await this.deps.notifications.sendCustomerContactVerification({
        email: customer.email,
        mobile: customer.mobile,
        otpCode: challenge.rawCode,
        expiresInMinutes: challenge.expiresInMinutes,
      });
    }

    const verificationRequired = !customer.emailVerified && !customer.mobileVerified;
    if (verificationRequired) {
      return {
        user: toCustomerUser(customer),
        verificationRequired: true,
      };
    }

    const issued = await issueSessionForPrincipal(this.env, this.deps, {
      principalType: 'customer',
      principalId: customer.id,
      authUserId: customer.authUserId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      user: toCustomerUser(customer),
      verificationRequired: false,
      expiresAt: issued.expiresAt,
      rawSessionToken: issued.rawToken,
    };
  }

  public async loginCustomer(params: {
    identifier: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{
    user: CustomerUser;
    expiresAt: string;
    rawSessionToken: string;
  }> {
    this.assertIdentityConfigured();

    const parsedIdentifier = normalizeCustomerIdentifier(params.identifier);
    if (!parsedIdentifier) {
      throw new UnauthorizedError(
        'Invalid credentials. Please verify your email/mobile and password.',
        null,
        'INVALID_CREDENTIALS'
      );
    }

    const customer =
      parsedIdentifier.kind === 'email'
        ? await this.deps.customers.findByEmail(parsedIdentifier.normalized)
        : await this.deps.customers.findByMobile(parsedIdentifier.normalized);

    if (!customer) {
      throw new UnauthorizedError(
        'Invalid credentials. Please verify your email/mobile and password.',
        null,
        'INVALID_CREDENTIALS'
      );
    }

    if (customer.status === 'suspended') {
      throw new ForbiddenError(
        'Your account has been suspended. Please contact VIDEYA support.',
        'ACCOUNT_SUSPENDED'
      );
    }

    assertAccountNotLocked(customer.lockedUntil);

    const signInResult = await this.deps.identityProvider.signInWithPassword(
      customer.email,
      params.password
    );

    if (!signInResult.authenticated) {
      const failureState = await this.deps.customers.recordFailedLogin(
        customer.id,
        this.env.auth.maxFailedAttempts,
        this.env.auth.lockoutSeconds
      );
      if (failureState.lockedUntil) {
        await this.transactionalEmail
          ?.notifySecurityAlert({
            portal: 'customer',
            actorId: customer.id,
            recipientEmail: customer.email,
            recipientName: customer.fullName,
            alertTitle: 'Customer Account Temporarily Locked',
            alertDescription:
              'Multiple unsuccessful sign-in attempts triggered temporary lockout protection on your VIDEYA account.',
            category: 'account_lockout',
            dedupKey: `cust-lockout:${customer.id}:${failureState.lockedUntil}`,
          })
          .catch(() => undefined);
        assertAccountNotLocked(failureState.lockedUntil);
      }
      throw new UnauthorizedError(
        'Invalid credentials. Please verify your email/mobile and password.',
        null,
        'INVALID_CREDENTIALS'
      );
    }

    await this.deps.customers.resetFailedLogin(customer.id);

    // Re-check status immediately before issuing a session to guard against concurrent suspension.
    const latestCustomer = await this.deps.customers.findById(customer.id);
    if (!latestCustomer || latestCustomer.status === 'suspended') {
      throw new ForbiddenError(
        'Your account has been suspended. Please contact VIDEYA support.',
        'ACCOUNT_SUSPENDED'
      );
    }

    const issued = await issueSessionForPrincipal(this.env, this.deps, {
      principalType: 'customer',
      principalId: latestCustomer.id,
      authUserId: latestCustomer.authUserId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      user: toCustomerUser(latestCustomer),
      expiresAt: issued.expiresAt,
      rawSessionToken: issued.rawToken,
    };
  }

  public async logoutCustomer(rawCookieToken: string | undefined): Promise<void> {
    if (
      !rawCookieToken ||
      !this.env.auth.secretsConfigured ||
      !this.env.auth.cookieSecret ||
      !this.deps.identityProvider.isConfigured()
    ) {
      return;
    }
    const tokenHash = hashWithSecret(rawCookieToken, this.env.auth.cookieSecret);
    const activeSession = await this.deps.sessions.findActiveSessionByTokenHash(
      tokenHash,
      'customer'
    );
    if (activeSession) {
      await this.deps.sessions.revokeSessionById(activeSession.id);
    }
  }

  public async requestPasswordRecovery(rawIdentifier: string): Promise<{
    message: string;
    channelHint: string;
  }> {
    this.assertIdentityConfigured();
    if (!this.deps.notifications.isConfigured()) {
      throw new ServiceUnavailableError(
        'Notification provider integration (integrations/notifications) is not configured yet.',
        'NOTIFICATIONS_NOT_CONFIGURED'
      );
    }

    const parsed = normalizeCustomerIdentifier(rawIdentifier);
    const channelHint = parsed?.kind === 'mobile' ? 'Registered Mobile SMS' : 'Registered Email';

    if (parsed) {
      const customer =
        parsed.kind === 'email'
          ? await this.deps.customers.findByEmail(parsed.normalized)
          : await this.deps.customers.findByMobile(parsed.normalized);

      if (customer) {
        const challenge = await createOtpChallenge(this.env, this.deps, {
          purpose: 'customer_recovery',
          normalizedIdentifier: parsed.normalized,
          principalId: customer.id,
        });

        await this.deps.notifications.sendCustomerRecoveryOtp({
          email: customer.email,
          mobile: customer.mobile,
          channel: parsed.kind,
          otpCode: challenge.rawCode,
          expiresInMinutes: challenge.expiresInMinutes,
        });
      }
    }

    return {
      message: 'If an account matches this contact, recovery instructions have been dispatched.',
      channelHint,
    };
  }

  public async resetPasswordWithOtp(params: {
    identifier: string;
    verificationCode: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    this.assertIdentityConfigured();

    const parsed = normalizeCustomerIdentifier(params.identifier);
    if (!parsed) {
      throw new NotFoundError('Customer account could not be resolved.');
    }

    const { principalId } = await verifyAndConsumeOtpChallenge(this.env, this.deps, {
      purpose: 'customer_recovery',
      normalizedIdentifier: parsed.normalized,
      submittedCode: params.verificationCode,
    });

    const customer = await this.deps.customers.findById(principalId);
    if (!customer) {
      throw new NotFoundError('Customer account no longer exists.');
    }

    await this.deps.identityProvider.updatePassword(customer.authUserId, params.newPassword);
    await this.deps.customers.resetFailedLogin(customer.id);
    await this.deps.sessions.revokeAllForPrincipal('customer', customer.id);

    await this.transactionalEmail
      ?.notifyPasswordChanged({
        portal: 'customer',
        actorId: customer.id,
        email: customer.email,
        recipientName: customer.fullName,
      })
      .catch(() => undefined);

    return {
      message: 'Password updated cleanly. Please sign in with your new credentials.',
    };
  }

  public async verifyContactWithOtp(params: {
    identifier: string;
    verificationCode: string;
  }): Promise<{
    verified: boolean;
    emailVerified: boolean;
    mobileVerified: boolean;
    message: string;
  }> {
    this.assertIdentityConfigured();

    const parsed = normalizeCustomerIdentifier(params.identifier);
    if (!parsed) {
      throw new NotFoundError('Customer contact identifier is invalid.');
    }

    const { principalId } = await verifyAndConsumeOtpChallenge(this.env, this.deps, {
      purpose: 'contact_verify',
      normalizedIdentifier: parsed.normalized,
      submittedCode: params.verificationCode,
    });

    const updated = await this.deps.customers.markContactVerified(principalId, parsed.kind);
    if (updated.emailVerified || parsed.kind === 'email') {
      const customer = await this.deps.customers.findById(principalId).catch(() => null);
      if (customer) {
        await this.transactionalEmail?.notifyCustomerWelcome(customer).catch(() => undefined);
      }
    }
    return {
      verified: true,
      emailVerified: updated.emailVerified,
      mobileVerified: updated.mobileVerified,
      message: 'Contact verification completed.',
    };
  }
}
