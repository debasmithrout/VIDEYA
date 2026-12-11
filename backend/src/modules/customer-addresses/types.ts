export type AddressType = 'Home' | 'Work' | 'Other';

export interface MapCoordinates {
  lat: number;
  lng: number;
}

export interface CustomerAddressDto {
  id: string;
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

export interface CustomerAddressRecord extends CustomerAddressDto {
  customerId: string;
  createdAt: string;
  updatedAt: string;
}
