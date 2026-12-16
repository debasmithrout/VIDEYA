import type { AppEnv } from '../../config/env.js';
import { ConflictError, ServiceUnavailableError } from '../../utils/errors.js';
import type { AuthModuleDependencies, UpdateCustomerProfilePatch } from '../auth/ports.js';
import { createOtpChallenge } from '../auth/sessionService.js';
import type { CustomerRecord } from '../auth/types.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import type { CustomerAddressRepositoryPort } from '../customer-addresses/ports.js';
import type { CustomerAddressRecord } from '../customer-addresses/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import type { UpdateCustomerProfileInput } from './validators.js';

export interface CustomerOverviewOrderSummaryDto {
  id: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  finalPayableInr: number;
  itemsCount: number;
  createdAt: string;
}

export interface CustomerOverviewAddressSummaryDto {
  id: string;
  fullName: string;
  city: string;
  state: string;
  pinCode: string;
  addressType: string;
  isDefault: boolean;
}

export interface CustomerOverviewDto {
  profile: CustomerProfileDto;
  ordersSummary: {
    totalOrders: number;
    activeOrders: number;
    deliveredOrders: number;
    cancelledOrReturnedOrders: number;
  };
  recentOrders: CustomerOverviewOrderSummaryDto[];
  savedAddressesCount: number;
  defaultAddress: CustomerOverviewAddressSummaryDto | null;
}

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
    private readonly env: AppEnv,
    private readonly deps: AuthModuleDependencies,
    private readonly orderRepo?: OrderRepositoryPort,
    private readonly addressRepo?: CustomerAddressRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService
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

    if (patch.email && this.transactionalEmail && this.env.auth.secretsConfigured) {
      try {
        const challenge = await createOtpChallenge(this.env, this.deps, {
          purpose: 'contact_verify',
          normalizedIdentifier: updated.email,
          principalId: updated.id,
        });
        await this.transactionalEmail.notifyEmailChangeVerificationOtp({
          customer: updated,
          newEmail: updated.email,
          otpCode: challenge.rawCode,
          expiresInMinutes: challenge.expiresInMinutes,
        });
      } catch {
        // Re-verification OTP dispatch failure must not undo profile email update.
      }
    }

    return toCustomerProfileDto(updated);
  }

  public async getOverview(customer: CustomerRecord): Promise<CustomerOverviewDto> {
    this.assertConfigured();
    if (this.orderRepo && !this.orderRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase order database integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
    if (this.addressRepo && !this.addressRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase customer address database integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }

    const [orders, addresses] = await Promise.all([
      this.orderRepo ? this.orderRepo.listByCustomerId(customer.id) : Promise.resolve([]),
      this.addressRepo ? this.addressRepo.listByCustomerId(customer.id) : Promise.resolve([]),
    ]);

    const sortedOrders = [...orders].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );

    const activeOrders = sortedOrders.filter(
      (o) =>
        o.orderStatus !== 'delivered' &&
        o.orderStatus !== 'cancelled' &&
        o.orderStatus !== 'returned'
    ).length;
    const deliveredOrders = sortedOrders.filter((o) => o.orderStatus === 'delivered').length;
    const cancelledOrReturnedOrders = sortedOrders.filter(
      (o) => o.orderStatus === 'cancelled' || o.orderStatus === 'returned'
    ).length;

    const recentOrders: CustomerOverviewOrderSummaryDto[] = sortedOrders.slice(0, 5).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      finalPayableInr: o.billing.finalPayableInr,
      itemsCount: o.items.reduce((acc, item) => acc + item.quantity, 0),
      createdAt: o.createdAt,
    }));

    const pickDefault: CustomerAddressRecord | null =
      addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

    return {
      profile: toCustomerProfileDto(customer),
      ordersSummary: {
        totalOrders: sortedOrders.length,
        activeOrders,
        deliveredOrders,
        cancelledOrReturnedOrders,
      },
      recentOrders,
      savedAddressesCount: addresses.length,
      defaultAddress: pickDefault
        ? {
            id: pickDefault.id,
            fullName: pickDefault.fullName,
            city: pickDefault.city,
            state: pickDefault.state,
            pinCode: pickDefault.pinCode,
            addressType: pickDefault.addressType,
            isDefault: pickDefault.isDefault,
          }
        : null,
    };
  }
}
