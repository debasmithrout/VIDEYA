import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError } from '../../utils/errors.js';
import type {
  CreateCustomerAddressData,
  CustomerAddressRepositoryPort,
  UpdateCustomerAddressData,
} from './ports.js';
import type { AddressType, CustomerAddressRecord } from './types.js';

const ADDRESS_COLUMNS =
  'id, customer_id, full_name, mobile_number, house_flat_number, street_area, landmark, city, state, pin_code, country, address_type, is_default, lat, lng, selected_location_label, created_at, updated_at';

interface DbCustomerAddressRow {
  id: string;
  customer_id: string;
  full_name: string;
  mobile_number: string;
  house_flat_number: string;
  street_area: string;
  landmark: string | null;
  city: string;
  state: string;
  pin_code: string;
  country: string;
  address_type: AddressType;
  is_default: boolean;
  lat: number | null;
  lng: number | null;
  selected_location_label: string | null;
  created_at: string;
  updated_at: string;
}

function mapAddressRow(row: DbCustomerAddressRow): CustomerAddressRecord {
  return {
    id: row.id,
    customerId: row.customer_id,
    fullName: row.full_name,
    mobileNumber: row.mobile_number,
    houseFlatNumber: row.house_flat_number,
    streetArea: row.street_area,
    ...(row.landmark ? { landmark: row.landmark } : {}),
    city: row.city,
    state: row.state,
    pinCode: row.pin_code,
    country: row.country,
    addressType: row.address_type,
    isDefault: Boolean(row.is_default),
    mapCoordinates:
      row.lat !== null &&
      row.lat !== undefined &&
      row.lng !== null &&
      row.lng !== undefined
        ? { lat: Number(row.lat), lng: Number(row.lng) }
        : null,
    selectedLocationLabel: row.selected_location_label ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SupabaseCustomerAddressRepository implements CustomerAddressRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async listByCustomerId(customerId: string): Promise<CustomerAddressRecord[]> {
    const { data, error } = await this.client
      .from('customer_addresses')
      .select(ADDRESS_COLUMNS)
      .eq('customer_id', customerId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .returns<DbCustomerAddressRow[]>();

    if (error) {
      throw new InternalServerError('Failed to list customer saved addresses.');
    }

    return (data ?? []).map(mapAddressRow);
  }

  public async findByIdForCustomer(
    addressId: string,
    customerId: string
  ): Promise<CustomerAddressRecord | null> {
    const { data, error } = await this.client
      .from('customer_addresses')
      .select(ADDRESS_COLUMNS)
      .eq('id', addressId.trim())
      .eq('customer_id', customerId)
      .maybeSingle<DbCustomerAddressRow>();

    if (error) {
      throw new InternalServerError('Failed to retrieve customer address.');
    }

    return data ? mapAddressRow(data) : null;
  }

  public async createAddress(
    customerId: string,
    input: CreateCustomerAddressData
  ): Promise<CustomerAddressRecord> {
    const { data, error } = await this.client
      .from('customer_addresses')
      .insert({
        customer_id: customerId,
        full_name: input.fullName,
        mobile_number: input.mobileNumber,
        house_flat_number: input.houseFlatNumber,
        street_area: input.streetArea,
        landmark: input.landmark ?? null,
        city: input.city,
        state: input.state,
        pin_code: input.pinCode,
        country: input.country,
        address_type: input.addressType,
        is_default: input.isDefault,
        lat: input.mapCoordinates ? input.mapCoordinates.lat : null,
        lng: input.mapCoordinates ? input.mapCoordinates.lng : null,
        selected_location_label: input.selectedLocationLabel ?? null,
      })
      .select(ADDRESS_COLUMNS)
      .single<DbCustomerAddressRow>();

    if (error) {
      throw new InternalServerError('Failed to create customer address.');
    }

    return mapAddressRow(data);
  }

  public async updateAddressForCustomer(
    addressId: string,
    customerId: string,
    patch: UpdateCustomerAddressData
  ): Promise<CustomerAddressRecord | null> {
    const dbPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (patch.fullName !== undefined) dbPatch.full_name = patch.fullName;
    if (patch.mobileNumber !== undefined) dbPatch.mobile_number = patch.mobileNumber;
    if (patch.houseFlatNumber !== undefined) dbPatch.house_flat_number = patch.houseFlatNumber;
    if (patch.streetArea !== undefined) dbPatch.street_area = patch.streetArea;
    if (patch.landmark !== undefined) dbPatch.landmark = patch.landmark || null;
    if (patch.city !== undefined) dbPatch.city = patch.city;
    if (patch.state !== undefined) dbPatch.state = patch.state;
    if (patch.pinCode !== undefined) dbPatch.pin_code = patch.pinCode;
    if (patch.country !== undefined) dbPatch.country = patch.country;
    if (patch.addressType !== undefined) dbPatch.address_type = patch.addressType;
    if (patch.isDefault !== undefined) dbPatch.is_default = patch.isDefault;
    if (patch.mapCoordinates !== undefined) {
      dbPatch.lat = patch.mapCoordinates ? patch.mapCoordinates.lat : null;
      dbPatch.lng = patch.mapCoordinates ? patch.mapCoordinates.lng : null;
    }
    if (patch.selectedLocationLabel !== undefined) {
      dbPatch.selected_location_label = patch.selectedLocationLabel ?? null;
    }

    const { data, error } = await this.client
      .from('customer_addresses')
      .update(dbPatch)
      .eq('id', addressId.trim())
      .eq('customer_id', customerId)
      .select(ADDRESS_COLUMNS)
      .maybeSingle<DbCustomerAddressRow>();

    if (error) {
      throw new InternalServerError('Failed to update customer address.');
    }

    return data ? mapAddressRow(data) : null;
  }

  public async unsetDefaultAddresses(customerId: string): Promise<void> {
    const { error } = await this.client
      .from('customer_addresses')
      .update({
        is_default: false,
        updated_at: new Date().toISOString(),
      })
      .eq('customer_id', customerId)
      .eq('is_default', true);

    if (error) {
      throw new InternalServerError('Failed to reset existing default address flags.');
    }
  }

  public async deleteAddressForCustomer(addressId: string, customerId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('customer_addresses')
      .delete()
      .eq('id', addressId.trim())
      .eq('customer_id', customerId)
      .select('id');

    if (error) {
      throw new InternalServerError('Failed to delete customer address.');
    }

    return Array.isArray(data) && data.length > 0;
  }
}
