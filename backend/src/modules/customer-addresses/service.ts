import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type { CustomerAddressRepositoryPort, UpdateCustomerAddressData } from './ports.js';
import type { CustomerAddressDto, CustomerAddressRecord } from './types.js';
import type { CreateAddressInput, UpdateAddressInput } from './validators.js';

export const MAX_SAVED_ADDRESSES_PER_CUSTOMER = 25;

function pickReplacementDefault(
  addresses: CustomerAddressRecord[],
  excludedId: string
): CustomerAddressRecord | undefined {
  return [...addresses]
    .filter((addr) => addr.id !== excludedId)
    .sort((a, b) => {
      const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    })[0];
}

function buildRollbackSnapshot(existing: CustomerAddressRecord): UpdateCustomerAddressData {
  return {
    fullName: existing.fullName,
    mobileNumber: existing.mobileNumber,
    houseFlatNumber: existing.houseFlatNumber,
    streetArea: existing.streetArea,
    landmark: existing.landmark ?? '',
    city: existing.city,
    state: existing.state,
    pinCode: existing.pinCode,
    country: existing.country,
    addressType: existing.addressType,
    isDefault: existing.isDefault,
    mapCoordinates: existing.mapCoordinates ?? null,
    selectedLocationLabel: existing.selectedLocationLabel ?? null,
  };
}

export function toCustomerAddressDto(record: CustomerAddressRecord): CustomerAddressDto {
  return {
    id: record.id,
    fullName: record.fullName,
    mobileNumber: record.mobileNumber,
    houseFlatNumber: record.houseFlatNumber,
    streetArea: record.streetArea,
    ...(record.landmark ? { landmark: record.landmark } : {}),
    city: record.city,
    state: record.state,
    pinCode: record.pinCode,
    country: record.country,
    addressType: record.addressType,
    isDefault: record.isDefault,
    mapCoordinates: record.mapCoordinates ?? null,
    selectedLocationLabel: record.selectedLocationLabel ?? null,
  };
}

export class CustomerAddressService {
  private readonly customerLocks = new Map<string, Promise<void>>();

  constructor(private readonly addressRepo: CustomerAddressRepositoryPort) {}

  private assertConfigured(): void {
    if (!this.addressRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase customer addresses integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
  }

  /**
   * Serializes mutating address operations per customer within a single Node instance so concurrent
   * default transitions never interleave between unset and promote steps.
   */
  private async withCustomerLock<T>(customerId: string, fn: () => Promise<T>): Promise<T> {
    const prior = this.customerLocks.get(customerId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prior.catch(() => undefined).then(() => current);
    this.customerLocks.set(customerId, tail);

    await prior.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.customerLocks.get(customerId) === tail) {
        this.customerLocks.delete(customerId);
      }
    }
  }

  public async listAddresses(customerId: string): Promise<CustomerAddressDto[]> {
    this.assertConfigured();
    const records = await this.addressRepo.listByCustomerId(customerId);
    const sorted = [...records].sort((a, b) => {
      if (a.isDefault !== b.isDefault) return Number(b.isDefault) - Number(a.isDefault);
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return sorted.map(toCustomerAddressDto);
  }

  public async getAddress(customerId: string, addressId: string): Promise<CustomerAddressDto> {
    this.assertConfigured();
    const record = await this.addressRepo.findByIdForCustomer(addressId, customerId);
    if (!record) {
      throw new NotFoundError('Saved address was not found.');
    }
    return toCustomerAddressDto(record);
  }

  public async createAddress(
    customerId: string,
    input: CreateAddressInput
  ): Promise<CustomerAddressDto> {
    this.assertConfigured();

    return this.withCustomerLock(customerId, async () => {
      const normalizedLandmark = input.landmark && input.landmark.length > 0 ? input.landmark : undefined;

      if (this.addressRepo.createAddressAtomic) {
        const atomic = await this.addressRepo.createAddressAtomic(customerId, {
          ...input,
          landmark: normalizedLandmark,
          requestedDefault: input.isDefault,
          maxAddresses: MAX_SAVED_ADDRESSES_PER_CUSTOMER,
        });
        if (atomic.executed) {
          return toCustomerAddressDto(atomic.result);
        }
      }

      const existing = await this.addressRepo.listByCustomerId(customerId);
      if (existing.length >= MAX_SAVED_ADDRESSES_PER_CUSTOMER) {
        throw new UnprocessableEntityError(
          `Maximum of ${MAX_SAVED_ADDRESSES_PER_CUSTOMER} saved addresses reached.`,
          'ADDRESS_LIMIT_EXCEEDED'
        );
      }

      const previousDefault = existing.find((addr) => addr.isDefault);
      const shouldBeDefault = input.isDefault || existing.length === 0;
      let unsetPreviousDefault = false;

      if (shouldBeDefault && previousDefault) {
        await this.addressRepo.unsetDefaultAddresses(customerId);
        unsetPreviousDefault = true;
      }

      try {
        const created = await this.addressRepo.createAddress(customerId, {
          ...input,
          landmark: normalizedLandmark,
          isDefault: shouldBeDefault,
        });

        return toCustomerAddressDto(created);
      } catch (err) {
        if (unsetPreviousDefault && previousDefault) {
          await this.addressRepo
            .updateAddressForCustomer(previousDefault.id, customerId, { isDefault: true })
            .catch(() => undefined);
        }
        throw err;
      }
    });
  }

  public async updateAddress(
    customerId: string,
    addressId: string,
    input: UpdateAddressInput
  ): Promise<CustomerAddressDto> {
    this.assertConfigured();

    return this.withCustomerLock(customerId, async () => {
      if (this.addressRepo.updateAddressAtomic) {
        const atomic = await this.addressRepo.updateAddressAtomic(addressId, customerId, {
          ...input,
        });
        if (atomic.executed) {
          if (!atomic.result) {
            throw new NotFoundError('Saved address was not found.');
          }
          return toCustomerAddressDto(atomic.result);
        }
      }

      const existing = await this.addressRepo.findByIdForCustomer(addressId, customerId);
      if (!existing) {
        throw new NotFoundError('Saved address was not found.');
      }

      const patch: UpdateCustomerAddressData = { ...input };

      if (input.isDefault === true) {
        const all = await this.addressRepo.listByCustomerId(customerId);
        const otherDefaults = all.filter((a) => a.isDefault && a.id !== existing.id);
        let unsetPreviousDefault = false;

        if (otherDefaults.length > 0) {
          await this.addressRepo.unsetDefaultAddresses(customerId);
          unsetPreviousDefault = true;
        }

        patch.isDefault = true;
        try {
          const updated = await this.addressRepo.updateAddressForCustomer(addressId, customerId, patch);
          if (!updated) {
            throw new NotFoundError('Saved address was not found.');
          }
          return toCustomerAddressDto(updated);
        } catch (err) {
          const restoreTarget = otherDefaults[0] ?? (existing.isDefault ? existing : undefined);
          if (unsetPreviousDefault && restoreTarget) {
            await this.addressRepo
              .updateAddressForCustomer(restoreTarget.id, customerId, { isDefault: true })
              .catch(() => undefined);
          }
          throw err;
        }
      }

      if (existing.isDefault && input.isDefault === false) {
        const all = await this.addressRepo.listByCustomerId(customerId);
        const replacement = pickReplacementDefault(all, existing.id);

        if (!replacement) {
          // Keep the sole remaining address as default for consistent checkout behavior.
          patch.isDefault = true;
          const updated = await this.addressRepo.updateAddressForCustomer(addressId, customerId, patch);
          if (!updated) {
            throw new NotFoundError('Saved address was not found.');
          }
          return toCustomerAddressDto(updated);
        }

        // Unset current default FIRST so uq_customer_addresses_one_default is never violated
        // when the replacement address is promoted SECOND.
        const updatedTarget = await this.addressRepo.updateAddressForCustomer(addressId, customerId, {
          ...patch,
          isDefault: false,
        });
        if (!updatedTarget) {
          throw new NotFoundError('Saved address was not found.');
        }

        try {
          const promotedReplacement = await this.addressRepo.updateAddressForCustomer(
            replacement.id,
            customerId,
            { isDefault: true }
          );
          if (!promotedReplacement) {
            throw new ConflictError(
              'Unable to promote a replacement default address.',
              'DEFAULT_ADDRESS_PROMOTION_FAILED'
            );
          }
          return toCustomerAddressDto(updatedTarget);
        } catch (err) {
          await this.addressRepo
            .updateAddressForCustomer(addressId, customerId, buildRollbackSnapshot(existing))
            .catch(() => undefined);
          throw err;
        }
      }

      const updated = await this.addressRepo.updateAddressForCustomer(addressId, customerId, patch);
      if (!updated) {
        throw new NotFoundError('Saved address was not found.');
      }

      return toCustomerAddressDto(updated);
    });
  }

  public async setDefaultAddress(
    customerId: string,
    addressId: string
  ): Promise<CustomerAddressDto> {
    return this.updateAddress(customerId, addressId, { isDefault: true });
  }

  public async deleteAddress(customerId: string, addressId: string): Promise<void> {
    this.assertConfigured();

    return this.withCustomerLock(customerId, async () => {
      if (this.addressRepo.deleteAddressAtomic) {
        const atomic = await this.addressRepo.deleteAddressAtomic(addressId, customerId);
        if (atomic.executed) {
          if (!atomic.result) {
            throw new NotFoundError('Saved address was not found.');
          }
          return;
        }
      }

      const existing = await this.addressRepo.findByIdForCustomer(addressId, customerId);
      if (!existing) {
        throw new NotFoundError('Saved address was not found.');
      }

      const deleted = await this.addressRepo.deleteAddressForCustomer(addressId, customerId);
      if (!deleted) {
        throw new NotFoundError('Saved address was not found.');
      }

      if (existing.isDefault) {
        const remaining = await this.addressRepo.listByCustomerId(customerId);
        const nextDefault = pickReplacementDefault(remaining, existing.id);
        if (nextDefault) {
          await this.addressRepo.updateAddressForCustomer(nextDefault.id, customerId, {
            isDefault: true,
          });
        }
      }
    });
  }
}
