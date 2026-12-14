import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, EyeOff, RefreshCcw, ShieldAlert, Star } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import {
  type AdminStyleGalleryItem,
  getAdminStyleGallery,
  updateAdminGalleryStatus,
} from '@/services/galleryModerationService';

interface StyleGalleryModerationTabProps {
  canModerate: boolean;
}

export function StyleGalleryModerationTab({ canModerate }: StyleGalleryModerationTabProps) {
  const [items, setItems] = useState<AdminStyleGalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await getAdminStyleGallery();
    setItems(res.items);
    if (res.source === 'backend_offline' && res.message) {
      setNotice(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (
    item: AdminStyleGalleryItem,
    nextStatus: AdminStyleGalleryItem['status'],
    nextFeatured?: boolean
  ) => {
    if (!canModerate) return;
    setBusyId(item.id);
    const res = await updateAdminGalleryStatus(item.id, {
      status: nextStatus,
      featured: nextFeatured ?? item.featured,
    });
    setBusyId(null);
    setNotice(res.message);
    if (res.ok && res.item) {
      setItems((prev) => prev.map((it) => (it.id === item.id ? res.item! : it)));
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-8 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
        Loading Community Style Gallery Moderation Queue...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[var(--border-subtle)] rounded-arch p-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase text-[#134371]">
            Customer Style Gallery Moderation (#READYINVIDEYA)
          </p>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Only approved looks appear on the Customer Storefront. Customer emails/phones are never exposed here.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-strong)] rounded-sharp font-mono text-[10px] uppercase text-[#134371] hover:border-[#DB0D75] cursor-pointer"
        >
          <RefreshCcw className="w-3 h-3" /> Refresh Gallery
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="p-3 bg-white border-l-4 border-[#134371] rounded-arch text-xs text-[#134371]"
        >
          {notice}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No Style Gallery Submissions"
          message="Customer style photos appear here once backend /api/v1/admin/gallery endpoints receive submissions."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden flex flex-col justify-between"
            >
              <div className="aspect-[4/3] bg-[#D8E2EB]/30 relative overflow-hidden">
                <img
                  src={item.imageUrl}
                  alt={`${item.productName} style photo`}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  <StatusBadge label={item.status} tone={item.status === 'approved' ? 'navy' : 'fuchsia'} />
                  {item.featured && <StatusBadge label="featured" tone="fuchsia" />}
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--ink-muted)]">
                  <span className="font-bold text-[#134371]">{item.customerHandle}</span>
                  <span>{item.customerId}</span>
                </div>
                <p className="text-xs font-semibold text-[#134371]">
                  {item.productName} {item.wornSize ? `· Size ${item.wornSize}` : ''}
                </p>
                <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{item.caption}</p>

                {canModerate ? (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleAction(item, 'approved', item.featured)}
                      className="px-2.5 py-1.5 bg-[#134371] hover:bg-[#0d3154] text-white font-mono text-[10px] uppercase rounded-sharp inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleAction(item, 'approved', !item.featured)}
                      className="px-2.5 py-1.5 bg-[#DB0D75] hover:bg-[#b50960] text-white font-mono text-[10px] uppercase rounded-sharp inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Star className="w-3 h-3" /> {item.featured ? 'Unfeature' : 'Feature'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleAction(item, 'hidden', false)}
                      className="px-2.5 py-1.5 border border-[var(--border-strong)] text-[#134371] font-mono text-[10px] uppercase rounded-sharp inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <EyeOff className="w-3 h-3" /> Hide
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleAction(item, 'rejected', false)}
                      className="px-2.5 py-1.5 border border-[#DB0D75]/40 text-[#DB0D75] font-mono text-[10px] uppercase rounded-sharp inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3 h-3" /> Reject
                    </button>
                  </div>
                ) : (
                  <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)] pt-2 border-t border-[var(--border-subtle)]">
                    Read-only role (`reviews:moderate` required)
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
