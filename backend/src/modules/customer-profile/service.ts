import type { AppEnv } from '../../config/env.js';
import { ConflictError, ServiceUnavailableError } from '../../utils/errors.js';
import type { AuthModuleDependencies, UpdateCustomerProfilePatch } from '../auth/ports.js';
import type { CustomerRecord } from '../auth/types.js';
import type { UpdateCustomerProfileInput } from './validators.js';

export interface CustomerProfileDto {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  mobileVerified: boolean;
  joinedAt: string;
}

export function toCustomerProfileDto(customer: CustomerRecord): CustomerProfileDto {
  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    mobile: customer.mobile,
    avatarUrl: customer.avatarUrl ?? null,
    emailVerified: customer.emailVerified,
    mobileVerified: customer.mobileVerified,
    joinedAt: customer.createdAt,
  };
}

export class CustomerProfileService {
  constructor(
    _env: AppEnv,
    private readonly deps: AuthModuleDependencies
  ) {}

  private assertConfigured(): void {
    if (!this.deps.identityProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase authentication and customer database integration are not configured yet.',
        'AUTH_SERVICE_UNCONFIGURED'
      );
    }
  }

  public async getProfile(customer: CustomerRecord): Promise<CustomerProfileDto> {
    this.assertConfigured();
    return toCustomerProfileDto(customer);
  }

  public async updateProfile(
    customer: CustomerRecord,
    input: UpdateCustomerProfileInput
  ): Promise<CustomerProfileDto> {
    this.assertConfigured();

    const patch: UpdateCustomerProfilePatch = {};

    if (input.fullName !== undefined) {
      patch.fullName = input.fullName;
    }

    if (input.avatarUrl !== undefined) {
      patch.avatarUrl = input.avatarUrl;
    }

    if (input.mobile !== undefined && input.mobile !== customer.mobile) {
      const existingByMobile = await this.deps.customers.findByMobile(input.mobile);
      if (existingByMobile && existingByMobile.id !== customer.id) {
        throw new ConflictError(
          'An account with this mobile number already exists.',
          'ACCOUNT_EXISTS'
        );
      }
      patch.mobile = input.mobile;
      patch.mobileVerified = false;
    }

    if (input.email !== undefined && input.email !== customer.email) {
      const existingByEmail = await this.deps.customers.findByEmail(input.email);
      if (existingByEmail && existingByEmail.id !== customer.id) {
        throw new ConflictError(
          'An account with this email address already exists.',
          'ACCOUNT_EXISTS'
        );
      }
      if (this.deps.identityProvider.updateEmail) {
        await this.deps.identityProvider.updateEmail(customer.authUserId, input.email);
      }
      patch.email = input.email;
      patch.emailVerified = false;
    }

    if (Object.keys(patch).length === 0) {
      return toCustomerProfileDto(customer);
    }

    const updated = await this.deps.customers.updateProfile(customer.id, patch);
    return toCustomerProfileDto(updated);
  }
}
