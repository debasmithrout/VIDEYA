import { ServiceUnavailableError } from '../../utils/errors.js';
import type { AddressType, CustomerAddressRecord, MapCoordinates } from './types.js';

export interface CreateCustomerAddressData {
  fullName: string;
  mobileNumber: string;
  houseFlatNumber: string;
  streetArea: string;
  landmark?: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  addressType: AddressType;
  isDefault: boolean;
  mapCoordinates?: MapCoordinates | null;
  selectedLocationLabel?: string | null;
}

export type UpdateCustomerAddressData = Partial<CreateCustomerAddressData>;

export interface CustomerAddressRepositoryPort {
  isConfigured(): boolean;
  listByCustomerId(customerId: string): Promise<CustomerAddressRecord[]>;
  findByIdForCustomer(addressId: string, customerId: string): Promise<CustomerAddressRecord | null>;
  createAddress(customerId: string, input: CreateCustomerAddressData): Promise<CustomerAddressRecord>;
  updateAddressForCustomer(
    addressId: string,
    customerId: string,
    patch: UpdateCustomerAddressData
  ): Promise<CustomerAddressRecord | null>;
  unsetDefaultAddresses(customerId: string): Promise<void>;
  deleteAddressForCustomer(addressId: string, customerId: string): Promise<boolean>;
}

function unconfiguredAddressError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase customer addresses integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredCustomerAddressRepository(): CustomerAddressRepositoryPort {
  return {
    isConfigured: () => false,
    listByCustomerId: async () => {
      throw unconfiguredAddressError();
    },
    findByIdForCustomer: async () => {
      throw unconfiguredAddressError();
    },
    createAddress: async () => {
      throw unconfiguredAddressError();
    },
    updateAddressForCustomer: async () => {
      throw unconfiguredAddressError();
    },
    unsetDefaultAddresses: async () => {
      throw unconfiguredAddressError();
    },
    deleteAddressForCustomer: async () => {
      throw unconfiguredAddressError();
    },
  };
}
