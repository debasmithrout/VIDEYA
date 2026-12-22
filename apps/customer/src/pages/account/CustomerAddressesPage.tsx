import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit3,
  MapPin,
  Plus,
  RefreshCcw,
  Trash2,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { AddressFormModal } from '@/components/account/AddressFormModal';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import {
  createCustomerAddress,
  deleteCustomerAddress,
  fetchCustomerAddresses,
  setDefaultCustomerAddress,
  updateCustomerAddress,
} from '@/services/customerAddressService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import type { CustomerAddress, CustomerAddressInput } from '@/types/account';

export function CustomerAddressesPage() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();

  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'manual' | 'maps'>('manual');
  const [editingAddress, setEditingAddress] = useState<CustomerAddress | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCustomerAddresses({ isDevPreview, simulateEmpty });
      setAddresses(res.data);
      const def = res.data.find((a) => a.isDefault) ?? res.data[0] ?? null;
      setSelectedDeliveryId(def?.id ?? null);
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, 'GET /api/v1/customer/addresses'));
    } finally {
      setLoading(false);
    }
  }, [isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const handleSaveAddress = async (input: CustomerAddressInput) => {
    setFeedback(null);
    if (editingAddress) {
      const res = await updateCustomerAddress(editingAddress.id, input, { isDevPreview });
      setAddresses((prev) =>
        prev.map((item) => {
          if (item.id === editingAddress.id) return res.data;
          return input.isDefault ? { ...item, isDefault: false } : item;
        })
      );
      setFeedback(`Address updated for ${res.data.fullName}.`);
    } else {
      const res = await createCustomerAddress(input, { isDevPreview });
      setAddresses((prev) => {
        const cleaned = input.isDefault
          ? prev.map((a) => ({ ...a, isDefault: false }))
          : prev;
        return [res.data, ...cleaned];
      });
      if (input.isDefault || addresses.length === 0) {
        setSelectedDeliveryId(res.data.id);
      }
      setFeedback(`Added ${res.data.addressType} address for ${res.data.fullName}.`);
    }
    setModalOpen(false);
    setEditingAddress(null);
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (mutatingId) return;
    setFeedback(null);
    setErrorMsg(null);
    setMutatingId(addressId);
    try {
      await deleteCustomerAddress(addressId, { isDevPreview });
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      if (selectedDeliveryId === addressId) {
        setSelectedDeliveryId(null);
      }
      setPendingDeleteId(null);
      setFeedback('Delivery address removed.');
    } catch (err) {
      setErrorMsg(formatAccountServiceError(err, `DELETE /api/v1/customer/addresses/${addressId}`));
    } finally {
      setMutatingId(null);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    if (mutatingId) return;
    setFeedback(null);
    setErrorMsg(null);
    setMutatingId(addressId);
    try {
      await setDefaultCustomerAddress(addressId, { isDevPreview });
      setAddresses((prev) =>
        prev.map((a) => ({ ...a, isDefault: a.id === addressId }))
      );
      setSelectedDeliveryId(addressId);
      setFeedback('Default delivery address updated.');
    } catch (err) {
      setErrorMsg(
        formatAccountServiceError(err, `PATCH /api/v1/customer/addresses/${addressId}/default`)
      );
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <AccountShellLayout
      eyebrow="DELIVERY DESTINATIONS"
      title="Saved Addresses"
      description="Manage verified Indian shipping addresses, select default destinations, and prepare location pins for courier dispatch."
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[var(--border-subtle)] rounded-arch p-4">
        <p className="text-xs text-[var(--ink-secondary)]">
          Saved destinations reuse your verified Indian postal PIN and optional coordinates during checkout.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditingAddress(null);
              setModalMode('maps');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
          >
            <MapPin className="w-4 h-4 text-[var(--color-fuchsia)]" /> Select from Google Maps
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingAddress(null);
              setModalMode('manual');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> Add New Address
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="p-3.5 bg-white border-l-4 border-[var(--color-deep-blue)] text-xs text-[var(--color-deep-blue)] flex items-center justify-between gap-2 rounded-arch"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && errorMsg && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[var(--color-deep-blue)]">Unable to Load Addresses</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAddresses()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !errorMsg && addresses.length === 0 && (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3">
          <MapPin className="w-7 h-7 text-[var(--color-deep-blue)] mx-auto" />
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            Add your first delivery address.
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
            Store your home or studio destination for express 24H Shiprocket dispatch.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingAddress(null);
              setModalMode('manual');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Delivery Address
          </button>
        </div>
      )}

      {!loading && !errorMsg && addresses.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const isSelected = selectedDeliveryId === addr.id;
            return (
              <article
                key={addr.id}
                data-address-id={addr.id}
                className={`bg-white border rounded-arch p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isSelected
                    ? 'border-[var(--color-fuchsia)] ring-1 ring-[var(--color-fuchsia)]/30'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                        {addr.addressType}
                      </span>
                      {addr.isDefault && (
                        <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                          DEFAULT
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-[var(--color-fuchsia)]">
                        <Check className="w-3.5 h-3.5" /> Selected for Delivery
                      </span>
                    )}
                  </div>

                  <h3 className="font-editorial text-base font-bold text-[var(--color-deep-blue)]">
                    {addr.fullName}
                  </h3>

                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {addr.houseFlatNumber}, {addr.streetArea}
                    {addr.landmark ? `, ${addr.landmark}` : ''}
                    <br />
                    {addr.city}, {addr.state} —{' '}
                    <span className="font-mono font-semibold text-[var(--color-deep-blue)]">
                      {addr.pinCode}
                    </span>
                    <br />
                    {addr.country}
                  </p>

                  <p className="font-mono text-xs text-[var(--color-deep-blue)]">
                    Mobile: {addr.mobileNumber}
                  </p>

                  {addr.mapCoordinates && (
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Coordinates: {addr.mapCoordinates.lat}, {addr.mapCoordinates.lng}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                  {!isSelected && (
                    <button
                      type="button"
                      onClick={() => setSelectedDeliveryId(addr.id)}
                      className="px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer transition-colors"
                    >
                      Select for Delivery
                    </button>
                  )}
                  {!addr.isDefault && (
                    <button
                      type="button"
                      disabled={mutatingId === addr.id}
                      onClick={() => void handleSetDefault(addr.id)}
                      className="px-3 py-1.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] disabled:opacity-50 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer"
                    >
                      {mutatingId === addr.id ? 'Updating...' : 'Set Default'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAddress(addr);
                      setModalMode('manual');
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  {pendingDeleteId === addr.id ? (
                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        disabled={mutatingId === addr.id}
                        onClick={() => void handleDeleteAddress(addr.id)}
                        className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
                      >
                        {mutatingId === addr.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(null)}
                        className="px-2.5 py-1.5 border border-[var(--border-strong)] text-[var(--color-deep-blue)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(mutatingId)}
                      onClick={() => setPendingDeleteId(addr.id)}
                      aria-label={`Delete address for ${addr.fullName}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-[var(--border-strong)] hover:border-red-600 hover:text-red-600 disabled:opacity-50 text-[var(--ink-muted)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <AddressFormModal
          initialAddress={editingAddress}
          initialMode={modalMode}
          onSave={handleSaveAddress}
          onClose={() => {
            setModalOpen(false);
            setEditingAddress(null);
          }}
        />
      )}
    </AccountShellLayout>
  );
}
