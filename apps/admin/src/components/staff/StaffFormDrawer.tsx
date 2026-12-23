import { FormEvent, useEffect, useState } from 'react';
import { Loader2, ShieldAlert, UserPlus, X } from 'lucide-react';
import { InlineFeedback, ModalPortal } from '@/components/common/CommercePrimitives';
import { INVITABLE_STAFF_ROLES } from '@/components/staff/staffDisplayHelpers';
import { ROLE_LABELS } from '@/context/AdminAuthContext';
import type { AdminRole } from '@/types/admin';

export function StaffFormDrawer({
  open,
  submitting,
  existingEmails,
  errorMessage,
  onClose,
  onInvite,
}: {
  open: boolean;
  submitting: boolean;
  existingEmails: string[];
  errorMessage: string | null;
  onClose: () => void;
  onInvite: (payload: { name: string; email: string; role: AdminRole }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<AdminRole, 'OWNER'>>('ORDER_STAFF');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setEmail('');
      setRole('ORDER_STAFF');
      setLocalError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setLocalError('Enter the staff member’s full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Enter a valid official VIDEYA email address.');
      return;
    }
    if (existingEmails.some((em) => em.toLowerCase() === cleanEmail)) {
      setLocalError(`An Admin staff record for "${cleanEmail}" already exists.`);
      return;
    }

    setLocalError(null);
    await onInvite({ name: cleanName, email: cleanEmail, role });
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Invite Admin Staff Member"
        data-testid="staff-invite-drawer"
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <form
          onSubmit={(e) => void handleSubmit(e)}
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-md h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col justify-between"
        >
          <div>
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0A84FF]" />
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF] block">
                    OWNER Provisioning Only
                  </span>
                  <h2 className="text-base font-bold text-[#111827]">
                    Invite Admin Staff Member
                  </h2>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close staff invite drawer"
                className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF]/60 flex items-start gap-2 text-[#1E3A8A]">
                <ShieldAlert className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed">
                  Submits <code>POST /api/v1/admin/staff/invite</code>. New accounts start as <code>active: false</code> until email invitation onboarding completes (requires backend notification provider). No plaintext passwords are displayed or stored in browser state.
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#111827]">
                  Full Name <span className="text-[#DC2626]">*</span>
                </span>
                <input
                  type="text"
                  required
                  disabled={submitting}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Ananya Sharma"
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] text-xs focus:outline-none focus:border-[#0A84FF]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#111827]">
                  Official Email Address <span className="text-[#DC2626]">*</span>
                </span>
                <input
                  type="email"
                  required
                  disabled={submitting}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@videya.in"
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] text-xs focus:outline-none focus:border-[#0A84FF]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#111827]">
                  Assigned Role <span className="text-[#DC2626]">*</span>
                </span>
                <select
                  aria-label="Invited staff role"
                  disabled={submitting}
                  value={role}
                  onChange={(e) => setRole(e.target.value as Exclude<AdminRole, 'OWNER'>)}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-[8px] bg-white font-mono text-xs focus:outline-none focus:border-[#0A84FF]"
                >
                  {INVITABLE_STAFF_ROLES.map((rk) => (
                    <option key={rk} value={rk}>
                      {rk} — {ROLE_LABELS[rk]}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-[#64748B] block">
                  <code>OWNER</code> cannot be invited from the Admin console. Public Admin registration is disabled.
                </span>
              </label>

              {(localError || errorMessage) && (
                <InlineFeedback tone="error" message={localError ?? errorMessage ?? ''} />
              )}
            </div>
          </div>

          <div className="p-5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitting ? 'Sending Invite...' : 'Send Invite'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
