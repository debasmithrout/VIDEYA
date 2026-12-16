import { Clock, XCircle } from 'lucide-react';
import type { CheckoutSubmissionState } from '@/types/checkout';
import type { VerifyPaymentResponse } from '@/services/checkoutService';
import { BrandLoad, ConfirmationMark } from '@/components/common/Feedback';

export function paymentOutcome(result: VerifyPaymentResponse, expectedId: string) {
  if (!expectedId || result.orderId !== expectedId) throw new Error('The verified order did not match.');
  if (result.paymentStatus === 'paid' && result.verified === true) return 'payment_successful';
  if (['failed', 'cancelled', 'canceled'].includes(result.paymentStatus)) return 'payment_failed';
  return 'payment_pending';
}

export function OrderFeedback({ state, cod, cancelled, verifying }: {
  state: CheckoutSubmissionState; cod: boolean; cancelled: boolean; verifying: boolean;
}) {
  if (verifying) return <BrandLoad label="Verifying payment" />;
  const paid = !cod && state === 'payment_successful';
  const pending = state === 'payment_pending' || state === 'order_created_pending_confirm';
  const title = paid ? 'Order confirmed & payment verified'
    : state === 'order_creation_failed' ? 'Order submission failed'
    : cod ? (pending ? 'Cash on delivery · Confirmation pending' : 'Order created · Cash on delivery')
    : state === 'order_created_pending_confirm' ? 'Order created · Confirmation pending'
    : pending ? 'Payment verification pending'
    : cancelled ? 'Payment cancelled' : 'Payment failed';
  const tone = cod ? 'delivery' : paid ? 'paid' : pending ? 'pending' : cancelled ? 'cancelled' : 'failed';
  return <div data-outcome={tone} key={title} role={pending || paid || cod ? 'status' : 'alert'} className="flex items-center gap-4">
    {paid ? <div className="paid-seal">
      <ConfirmationMark />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {Array.from({length:12}, (_, i) => <path key={i} d="M50 3v10"
          transform={`rotate(${i * 30} 50 50)`} />)}
      </svg>
    </div> : pending || cod ? <Clock className="shrink-0" /> : <XCircle className="shrink-0" />}
    <div>
      <p className="eyebrow-label">VIDEYA / {paid ? "Order receipt" : "Checkout"}</p>
      <h2 className="font-editorial text-2xl font-bold uppercase mt-1">{title}</h2>
    </div>
  </div>;
}
