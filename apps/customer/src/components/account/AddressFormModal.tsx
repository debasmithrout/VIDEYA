import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, Compass, MapPin, Navigation, Search, X } from 'lucide-react';
import { getGoogleMapsProviderStatus, loadGoogleMapsScript } from '@/lib/googleMapsProvider';
import { validateCustomerAddress } from '@/services/customerAddressService';
import type {
  AddressType,
  CustomerAddress,
  CustomerAddressInput,
  MapCoordinates,
} from '@/types/account';

interface AddressFormModalProps {
  initialAddress?: CustomerAddress | null;
  initialMode?: 'manual' | 'maps';
  onSave: (input: CustomerAddressInput) => Promise<void>;
  onClose: () => void;
}

const ADDRESS_TYPES: AddressType[] = ['Home', 'Work', 'Other'];

export function AddressFormModal({
  initialAddress,
  initialMode = 'manual',
  onSave,
  onClose,
}: AddressFormModalProps) {
  const [fullName, setFullName] = useState(initialAddress?.fullName ?? '');
  const [mobileNumber, setMobileNumber] = useState(initialAddress?.mobileNumber ?? '');
  const [houseFlatNumber, setHouseFlatNumber] = useState(initialAddress?.houseFlatNumber ?? '');
  const [streetArea, setStreetArea] = useState(initialAddress?.streetArea ?? '');
  const [landmark, setLandmark] = useState(initialAddress?.landmark ?? '');
  const [city, setCity] = useState(initialAddress?.city ?? '');
  const [state, setState] = useState(initialAddress?.state ?? '');
  const [pinCode, setPinCode] = useState(initialAddress?.pinCode ?? '');
  const [country, setCountry] = useState(initialAddress?.country ?? 'India');
  const [addressType, setAddressType] = useState<AddressType>(
    initialAddress?.addressType ?? 'Home'
  );
  const [isDefault, setIsDefault] = useState(initialAddress?.isDefault ?? false);
  const [mapSearchQuery, setMapSearchQuery] = useState(
    initialAddress?.selectedLocationLabel ?? ''
  );
  const [mapCoordinates, setMapCoordinates] = useState<MapCoordinates | null>(
    initialAddress?.mapCoordinates ?? null
  );
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsLoaded, setMapsLoaded] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mapsProvider = getGoogleMapsProviderStatus();

  useEffect(() => {
    if (initialMode !== 'maps' || !mapsProvider.configured || mapsLoaded || mapsLoading) return;
    let active = true;
    setMapsLoading(true);
    setMapsError(null);
    loadGoogleMapsScript()
      .then(() => {
        if (active) setMapsLoaded(true);
      })
      .catch((err) => {
        if (active) {
          setMapsError(
            err instanceof Error
              ? err.message
              : 'Unable to load Google Maps. Continue with manual entry.'
          );
        }
      })
      .finally(() => {
        if (active) setMapsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialMode, mapsLoaded, mapsLoading, mapsProvider.configured]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const handleUseCurrentLocation = () => {
    setGeoStatus(null);
    if (!('geolocation' in navigator)) {
      setGeoStatus('Browser geolocation is unavailable on this device. Please fill address fields manually.');
      return;
    }

    setGeoStatus('Requesting location permission from browser...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapCoordinates({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoStatus(
          'Coordinates captured from browser permission. Automated Google Maps reverse geocoding awaits approved provider configuration — confirm street/PIN manually below.'
        );
      },
      (err) => {
        setGeoStatus(
          `Location permission unavailable (${err.message}). Continue with manual address entry below.`
        );
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payload: CustomerAddressInput = {
      fullName: fullName.trim(),
      mobileNumber: mobileNumber.trim(),
      houseFlatNumber: houseFlatNumber.trim(),
      streetArea: streetArea.trim(),
      landmark: landmark.trim(),
      city: city.trim(),
      state: state.trim(),
      pinCode: pinCode.trim(),
      country: country.trim(),
      addressType,
      isDefault,
      mapCoordinates,
      selectedLocationLabel: mapSearchQuery.trim() || null,
    };

    const validationError = validateCustomerAddress(payload);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSaving(true);
    try {
      await onSave(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save delivery address.');
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialAddress ? 'Edit delivery address' : 'Add new delivery address'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl bg-white border border-[var(--border-strong)] rounded-arch overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)]">
              DELIVERY DESTINATION
            </span>
            <h2 className="font-editorial text-lg font-bold uppercase mt-0.5">
              {initialAddress ? 'Edit Saved Address' : 'Add New Delivery Address'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close address dialog"
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 overflow-y-auto" noValidate>
          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Google Maps Provider-Safe Address Selector */}
          <div className="p-4 bg-[var(--color-ice-blue)]/40 border border-[var(--border-strong)] rounded-arch space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--color-fuchsia)]" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
                  {mapsProvider.configured
                    ? 'Select Location via Google Maps'
                    : 'Google Maps Picker — Setup Required (BLOCKED_PROVIDER)'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                Use Current Location
              </button>
            </div>

            <div className="flex items-center bg-white border border-[var(--border-strong)] rounded-arch px-3">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <input
                type="text"
                value={mapSearchQuery}
                onChange={(e) => setMapSearchQuery(e.target.value)}
                placeholder={
                  mapsProvider.configured
                    ? 'Enter location label or landmark'
                    : 'Optional location label (Places autocomplete requires provider setup)'
                }
                className="w-full px-2.5 py-2 text-xs bg-transparent text-[var(--color-deep-blue)] focus:outline-none"
              />
            </div>

            <div className="min-h-[108px] bg-white border border-dashed border-[var(--border-strong)] rounded-arch flex flex-col items-center justify-center px-4 py-3 text-center gap-1">
              <Compass className="w-5 h-5 text-[var(--color-deep-blue)]" />
              {mapsLoading && (
                <p className="text-[11px] text-[var(--color-deep-blue)] font-mono uppercase">
                  Loading Google Maps SDK...
                </p>
              )}
              {mapsError && (
                <p role="alert" className="text-[11px] text-[var(--color-fuchsia)]">
                  {mapsError}
                </p>
              )}
              {mapCoordinates ? (
                <p className="font-mono text-[11px] font-semibold text-[var(--color-deep-blue)]">
                  Selected Coordinates: {mapCoordinates.lat}, {mapCoordinates.lng}
                </p>
              ) : (
                <p className="text-[11px] text-[var(--ink-muted)] max-w-lg">
                  {mapsProvider.configured
                    ? mapsLoaded
                      ? 'Google Maps script loaded. Confirm your exact street address, PIN code, and serviceability manually below.'
                      : 'Map picker loads lazily only when explicitly opened. Confirm all fields manually before saving.'
                    : mapsProvider.message}
                </p>
              )}
              {geoStatus && (
                <p className="text-[11px] text-[var(--color-fuchsia)] mt-0.5">{geoStatus}</p>
              )}
            </div>
            <p className="text-[10px] text-[var(--ink-muted)]">
              Coordinates do not guarantee delivery serviceability. Checkout validates PIN eligibility on the backend.
            </p>
          </div>

          {/* Manual Address Entry Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                Full Name
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Recipient full name"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                Mobile Number
              </span>
              <input
                type="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                House / Flat / Building Number
              </span>
              <input
                type="text"
                value={houseFlatNumber}
                onChange={(e) => setHouseFlatNumber(e.target.value)}
                placeholder="Flat 4B, Wing North"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                Street / Area / Locality
              </span>
              <input
                type="text"
                value={streetArea}
                onChange={(e) => setStreetArea(e.target.value)}
                placeholder="Linking Road, Bandra West"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                Landmark (Optional)
              </span>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near central atrium / opposite metro gate"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                City
              </span>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                State
              </span>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="Maharashtra"
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                PIN Code
              </span>
              <input
                type="text"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="400050"
                className="w-full px-3 py-2 text-xs font-mono border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em]">
                Country
              </span>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] block">
              Address Type
            </span>
            <div className="grid grid-cols-3 gap-2">
              {ADDRESS_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAddressType(t)}
                  className={`py-2 font-mono text-xs uppercase border rounded-sharp cursor-pointer transition-colors ${
                    addressType === t
                      ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                      : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-fuchsia)]"
            />
            <span>Make this my default delivery address</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
            >
              {saving ? 'Saving...' : initialAddress ? 'Update Address' : 'Save Address'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
