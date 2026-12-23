import { useCallback, useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { apiClient } from '@/lib/apiClient';

interface CustomerNotificationRow {
  id: string;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export function CustomerNotificationsSection() {
  const { isAuthenticated, isDevPreview } = useCustomerAuth();
  const [items, setItems] = useState<CustomerNotificationRow[]>([]);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated || isDevPreview) return;
    setLoading(true);
    try {
      const res = await apiClient.get<CustomerNotificationRow[]>('/customer/notifications');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, isDevPreview]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id: string) => {
    try {
      const res = await apiClient.patch<{ id: string; is_read: boolean; read_at: string }>(
        `/customer/notifications/${encodeURIComponent(id)}/read`,
        {}
      );
      setItems((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, is_read: res.data.is_read, read_at: res.data.read_at } : n
        )
      );
    } catch {
      // Leave state unchanged on failure
    }
  };

  if (!isAuthenticated || isDevPreview) return null;

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <section
      aria-label="In-app notifications"
      className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[var(--color-fuchsia)]" />
          <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)] uppercase">
            Notifications
          </h2>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold">
              {unreadCount} unread
            </span>
          )}
        </div>
        {loading && (
          <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
            Updating...
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-[var(--ink-secondary)]">No notifications yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li
              key={n.id}
              className={`p-3 rounded-arch border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                n.is_read
                  ? 'border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]'
                  : 'border-[var(--color-fuchsia)]/40 bg-[var(--color-ice-blue)]/35 text-[var(--color-deep-blue)]'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold">{n.title}</p>
                <p className="text-[11px]">{n.body}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                </p>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => void markRead(n.id)}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-sharp border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-[10px] uppercase font-semibold cursor-pointer"
                >
                  <Check className="w-3 h-3" /> Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
