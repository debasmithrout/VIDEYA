import { FormEvent, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Loader2 } from 'lucide-react';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { subscribeVariantRestockAlert } from '@/services/stockAlertsService';
import type { GarmentSize, Product } from '@/types/catalog';

interface BackInStockNotifyCardProps {
  product: Product;
  selectedSize?: GarmentSize;
  selectedColor?: string;
}

export function BackInStockNotifyCard({
  product,
  selectedSize,
  selectedColor,
}: BackInStockNotifyCardProps) {
  const { user } = useCustomerAuth();
  const [email, setEmail] = useState(user?.email ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (user?.email) {
      setEmail((prev) => prev || user.email);
    }
  }, [user?.email]);

  useEffect(() => {
    setFeedback(null);
  }, [product.id, selectedSize, selectedColor]);

  const resolvedSize = selectedSize ?? product.available_sizes[0];
  const resolvedColor = selectedColor ?? product.available_colors[0]?.name ?? 'Default';
  const matchedVariant =
    product.variants.find(
      (v) =>
        v.size === resolvedSize &&
        v.color_name.trim().toLowerCase() === resolvedColor.trim().toLowerCase()
    ) ??
    product.variants.find((v) => v.size === resolvedSize) ??
    product.variants[0];

  const variantId = matchedVariant?.id ?? `${product.id}-${resolvedSize ?? 'OS'}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!V1_CUSTOMER_SCOPE.enableBackInStockAlerts || !resolvedSize) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await subscribeVariantRestockAlert({
      productId: product.id,
      variantId,
      size: resolvedSize,
      colorName: resolvedColor,
      email,
    });
    setSubmitting(false);
    setFeedback({ ok: res.subscribed, message: res.message });
  };

  if (!V1_CUSTOMER_SCOPE.enableBackInStockAlerts) {
    return (
      <div
        role="status"
        data-testid="back-in-stock-notify-card"
        className="p-4 bg-[var(--color-ice-blue)]/45 border border-[var(--border-strong)] rounded-arch space-y-1.5"
      >
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
          Out of Stock — Size {resolvedSize} ({resolvedColor})
        </p>
        <p className="text-xs text-[var(--ink-secondary)]">
          This size and colourway is currently sold out. Automated restock alert sign-ups open in VIDEYA v1.1.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="back-in-stock-notify-card"
      className="p-4 bg-[var(--color-ice-blue)]/45 border border-[var(--border-strong)] rounded-arch space-y-2.5"
    >
      <div className="flex items-start gap-2">
        <Bell className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
            Out of Stock — Size {resolvedSize} ({resolvedColor})
          </p>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Register your email for a size-specific restock alert when inventory opens.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@domain.com"
          aria-label="Restock notification email"
          className="flex-1 px-3 py-2 bg-white border border-[var(--border-strong)] rounded-sharp text-xs text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)]"
        />
        <button
          type="submit"
          disabled={submitting || !resolvedSize}
          className="px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-50 text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Notify Me
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          className={`text-[11px] flex items-start gap-1.5 ${
            feedback.ok ? 'text-[var(--color-deep-blue)] font-semibold' : 'text-[var(--color-fuchsia)]'
          }`}
        >
          {feedback.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
          <span>{feedback.message}</span>
        </p>
      )}
    </form>
  );
}
