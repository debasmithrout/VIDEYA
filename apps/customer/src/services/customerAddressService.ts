import { DEV_CUSTOMER_ADDRESSES_FIXTURE } from '@/data/accountDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { isValidMobile } from '@/services/authService';
import type {
  AccountDataResult,
  CustomerAddress,
  CustomerAddressInput,
} from '@/types/account';

const PIN_PATTERN = /^[1-9]\d{5}$/;

export function validateCustomerAddress(input: CustomerAddressInput): string | null {
  if (input.fullName.trim().length < 2) return 'Recipient full name is required.';
  if (!isValidMobile(input.mobileNumber)) {
    return 'Enter a valid mobile number for courier contact.';
  }
  if (!input.houseFlatNumber.trim()) return 'House / Flat / Building number is required.';
  if (!input.streetArea.trim()) return 'Street / Area / Locality is required.';
  if (!input.city.trim()) return 'City is required.';
  if (!input.state.trim()) return 'State is required.';
  if (!PIN_PATTERN.test(input.pinCode.trim())) {
    return 'Enter a valid 6-digit postal PIN code.';
  }
  if (!input.country.trim()) return 'Country is required.';
  if (input.mapCoordinates) {
    const { lat, lng } = input.mapCoordinates;
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return 'Selected map coordinates are outside valid latitude/longitude bounds.';
    }
  }
  return null;
}

export async function fetchCustomerAddresses(options: {
  isDevPreview: boolean;
  simulateEmpty?: boolean;
}): Promise<AccountDataResult<CustomerAddress[]>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: options.simulateEmpty
        ? []
        : DEV_CUSTOMER_ADDRESSES_FIXTURE.map((addr) => ({ ...addr })),
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<CustomerAddress[]>('/customer/addresses', {
    credentials: 'include',
  });
  if (!Array.isArray(res.data)) {
    throw new ApiClientError('Malformed addresses response from backend (expected list).', 502, 'INVALID_RESPONSE');
  }
  return { data: res.data, source: 'api' };
}

export async function createCustomerAddress(
  input: CustomerAddressInput,
  options: { isDevPreview: boolean }
): Promise<AccountDataResult<CustomerAddress>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: {
        ...input,
        id: `addr-dev-${Date.now()}`,
      },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.post<CustomerAddress>('/customer/addresses', input, {
    credentials: 'include',
  });
  return { data: res.data, source: 'api' };
}

export async function updateCustomerAddress(
  addressId: string,
  input: Partial<CustomerAddressInput>,
  options: { isDevPreview: boolean }
): Promise<AccountDataResult<CustomerAddress>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    const existing =
      DEV_CUSTOMER_ADDRESSES_FIXTURE.find((a) => a.id === addressId) ??
      DEV_CUSTOMER_ADDRESSES_FIXTURE[0];
    return {
      data: {
        ...existing,
        ...input,
        id: addressId,
      },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.patch<CustomerAddress>(
    `/customer/addresses/${encodeURIComponent(addressId)}`,
    input,
    { credentials: 'include' }
  );
  return { data: res.data, source: 'api' };
}

export async function setDefaultCustomerAddress(
  addressId: string,
  options: { isDevPreview: boolean }
): Promise<AccountDataResult<CustomerAddress>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    const existing =
      DEV_CUSTOMER_ADDRESSES_FIXTURE.find((a) => a.id === addressId) ??
      DEV_CUSTOMER_ADDRESSES_FIXTURE[0];
    return {
      data: {
        ...existing,
        id: addressId,
        isDefault: true,
      },
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.patch<CustomerAddress>(
    `/customer/addresses/${encodeURIComponent(addressId)}/default`,
    {},
    { credentials: 'include' }
  );
  return { data: res.data, source: 'api' };
}

export async function deleteCustomerAddress(
  addressId: string,
  options: { isDevPreview: boolean }
): Promise<{ deletedId: string }> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return { deletedId: addressId };
  }

  await apiClient.delete<null>(`/customer/addresses/${encodeURIComponent(addressId)}`, {
    credentials: 'include',
  });
  return { deletedId: addressId };
}
