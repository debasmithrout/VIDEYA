import {
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type { CustomerAddressRepositoryPort, UpdateCustomerAddressData } from './ports.js';
import type { CustomerAddressDto, CustomerAddressRecord } from './types.js';
import type { CreateAddressInput, UpdateAddressInput } from './validators.js';

export const MAX_SAVED_ADDRESSES_PER_CUSTOMER = 25;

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
  constructor(private readonly addressRepo: CustomerAddressRepositoryPort) {}

  private assertConfigured(): void {
    if (!this.addressRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase customer addresses integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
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

    const existing = await this.addressRepo.listByCustomerId(customerId);
    if (existing.length >= MAX_SAVED_ADDRESSES_PER_CUSTOMER) {
      throw new UnprocessableEntityError(
        `Maximum of ${MAX_SAVED_ADDRESSES_PER_CUSTOMER} saved addresses reached.`,
        'ADDRESS_LIMIT_EXCEEDED'
      );
    }

    const shouldBeDefault = input.isDefault || existing.length === 0;
    if (shouldBeDefault && existing.some((addr) => addr.isDefault)) {
      await this.addressRepo.unsetDefaultAddresses(customerId);
    }

    const created = await this.addressRepo.createAddress(customerId, {
      ...input,
      landmark: input.landmark && input.landmark.length > 0 ? input.landmark : undefined,
      isDefault: shouldBeDefault,
    });

    return toCustomerAddressDto(created);
  }

  public async updateAddress(
    customerId: string,
    addressId: string,
    input: UpdateAddressInput
  ): Promise<CustomerAddressDto> {
    this.assertConfigured();

    const existing = await this.addressRepo.findByIdForCustomer(addressId, customerId);
    if (!existing) {
      throw new NotFoundError('Saved address was not found.');
    }

    const patch: UpdateCustomerAddressData = { ...input };

    if (input.isDefault === true) {
      await this.addressRepo.unsetDefaultAddresses(customerId);
      patch.isDefault = true;
    } else if (existing.isDefault && input.isDefault === false) {
      const all = await this.addressRepo.listByCustomerId(customerId);
      const other = all.find((a) => a.id !== existing.id);
      if (other) {
        await this.addressRepo.updateAddressForCustomer(other.id, customerId, { isDefault: true });
      } else {
        // Keep the sole remaining address as default for consistent checkout behavior.
        patch.isDefault = true;
      }
    }

    const updated = await this.addressRepo.updateAddressForCustomer(addressId, customerId, patch);
    if (!updated) {
      throw new NotFoundError('Saved address was not found.');
    }

    return toCustomerAddressDto(updated);
  }

  public async setDefaultAddress(
    customerId: string,
    addressId: string
  ): Promise<CustomerAddressDto> {
    return this.updateAddress(customerId, addressId, { isDefault: true });
  }

  public async deleteAddress(customerId: string, addressId: string): Promise<void> {
    this.assertConfigured();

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
      const nextDefault = remaining[0];
      if (nextDefault) {
        await this.addressRepo.updateAddressForCustomer(nextDefault.id, customerId, {
          isDefault: true,
        });
      }
    }
  }
}
