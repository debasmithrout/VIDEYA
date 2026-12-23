import { BrandLoad, useConfirmation } from '@/components/common/Feedback';
import { OrderFeedback, paymentOutcome } from '@/components/checkout/OrderFeedback';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  Edit3,
  FileText,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { AddressFormModal } from '@/components/account/AddressFormModal';
import { BillingBreakdownCard } from '@/components/checkout/BillingBreakdownCard';
import { CheckoutStepIndicator } from '@/components/checkout/CheckoutStepIndicator';
import { FreeShippingProgressBar } from '@/components/checkout/FreeShippingProgressBar';
import { InvoicePreviewModal } from '@/components/checkout/InvoicePreviewModal';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { getCartItemKey, useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import type { GarmentSize } from '@/types/catalog';
import {
  DEV_SUBMISSION_RESULT_PRESETS,
  type DevQuoteScenario,
} from '@/data/checkoutDevFixtures';
import { apiClient } from '@/lib/apiClient';
import { launchCashfreeCheckout } from '@/lib/cashfreeSdk';
import { formatInr } from '@/services/catalogService';
import {
  fetchAvailablePaymentMethods,
  fetchCheckoutBillingQuote,
  formatCheckoutApiError,
  hasValidMutuallyExclusiveTaxSplit,
  retryCustomerOrderPayment,
  submitCheckoutOrder,
  validateCheckoutCart,
  validateCheckoutCoupon,
  verifyCheckoutPayment,
} from '@/services/checkoutService';
import {
  createCustomerAddress,
  fetchCustomerAddresses,
  updateCustomerAddress,
} from '@/services/customerAddressService';
import { formatAccountServiceError } from '@/services/customerProfileService';
import type { CustomerAddress, CustomerAddressInput } from '@/types/account';
import type {
  CheckoutBillingQuote,
  CheckoutOrderSubmissionResponse,
  CheckoutStepNumber,
  CheckoutSubmissionState,
  InvoicePreviewData,
  PaymentMethodConfig,
  PaymentMethodId,
  ValidatedCartLine,
} from '@/types/checkout';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutPage() {
  const {
    cart,
    savedForLater,
    cartSubtotalInr,
    updateCartQuantity,
    updateCartItemVariant,
    removeFromCart,
    saveItemForLater,
    moveSavedToCart,
    removeSavedItem,
    clearCart,
    cartSyncError,
    refreshServerCart,
  } = useStorefront();
  const { user, isAuthenticated, isDevPreview, enterDevCustomerPreview } = useCustomerAuth();

  const announce = useConfirmation();
  const [cancelled, setCancelled] = useState(false);
  const [codOrder, setCodOrder] = useState(false);
  const [step, setStep] = useState<CheckoutStepNumber>(1);
  const [highestStep, setHighestStep] = useState<CheckoutStepNumber>(1);

  // Step 1: Cart validation
  const [validatedLines, setValidatedLines] = useState<ValidatedCartLine[]>([]);
  const [cartSource, setCartSource] = useState<'api' | 'dev_fixture' | 'unverified'>('unverified');
  const [loadingCart, setLoadingCart] = useState(true);
  const [cartError, setCartError] = useState<string | null>(null);

  // Step 2: Saved Addresses
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<CustomerAddress | null>(null);

  // Step 3 & 4: Coupon + Quote + GST Billing
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [appliedCouponDiscountInr, setAppliedCouponDiscountInr] = useState(0);
  const [couponFeedback, setCouponFeedback] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  const [devScenario, setDevScenario] = useState<DevQuoteScenario>('intra_state_cgst_sgst');
  const [quote, setQuote] = useState<CheckoutBillingQuote | null>(null);
  const [quoteSource, setQuoteSource] = useState<'api' | 'dev_fixture' | 'unavailable'>('unavailable');
  const [loadingQuote, setLoadingQuote] = useState(false);

  // Step 5: Payment Methods
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>([]);
  const [paymentMethodsAvailable, setPaymentMethodsAvailable] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PaymentMethodId>('cashfree_online');

  // Step 6 & 7: Terms, Submission & Result States
  const [acceptedOrderTerms, setAcceptedOrderTerms] = useState(false);
  const [submissionState, setSubmissionState] = useState<CheckoutSubmissionState>('idle');
  const [submissionResult, setSubmissionResult] =
    useState<CheckoutOrderSubmissionResponse | null>(null);
  const [submissionErrorMsg, setSubmissionErrorMsg] = useState<string | null>(null);
  const [invoicePreviewOpen, setInvoicePreviewOpen] = useState(false);
  const [submittedSnapshot, setSubmittedSnapshot] = useState<{
    lines: ValidatedCartLine[];
    quote: CheckoutBillingQuote;
    address: CustomerAddress;
  } | null>(null);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const cartReqIdRef = useRef(0);
  const addrReqIdRef = useRef(0);
  const quoteReqIdRef = useRef(0);

  const [searchParams] = useSearchParams();
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null);
  const returnVerifiedRef = useRef<string | null>(null);

  const loadCartValidation = useCallback(async () => {
    const reqId = ++cartReqIdRef.current;
    setLoadingCart(true);
    setCartError(null);
    try {
      const res = await validateCheckoutCart(cart, { isDevPreview, isAuthenticated });
      if (cartReqIdRef.current !== reqId) return;
      setValidatedLines(res.lines);
      setCartSource(res.source);
    } catch (err) {
      if (cartReqIdRef.current !== reqId) return;
      setCartError(formatCheckoutApiError(err, 'POST /api/v1/checkout/cart/validate'));
    } finally {
      if (cartReqIdRef.current === reqId) {
        setLoadingCart(false);
      }
    }
  }, [cart, isAuthenticated, isDevPreview]);

  useEffect(() => {
    if (isAuthenticated && !isDevPreview && refreshServerCart) {
      void refreshServerCart();
    }
  }, [isAuthenticated, isDevPreview, refreshServerCart]);

  useEffect(() => {
    if (cartSyncError) {
      setCartError(cartSyncError);
    }
  }, [cartSyncError]);

  useEffect(() => {
    void loadCartValidation();
  }, [loadCartValidation]);

  const loadAddresses = useCallback(async () => {
    if (!isAuthenticated && !isDevPreview) return;
    const reqId = ++addrReqIdRef.current;
    setLoadingAddresses(true);
    setAddressError(null);
    try {
      const res = await fetchCustomerAddresses({ isDevPreview, simulateEmpty: false });
      if (addrReqIdRef.current !== reqId) return;
      setAddresses(res.data);
      setSelectedAddressId((prevId) => {
        const preferred =
          res.data.find((a) => a.id === prevId) ??
          res.data.find((a) => a.isDefault) ??
          res.data[0] ??
          null;
        return preferred?.id ?? null;
      });
    } catch (err) {
      if (addrReqIdRef.current !== reqId) return;
      setAddressError(formatAccountServiceError(err, 'GET /api/v1/customer/addresses'));
    } finally {
      if (addrReqIdRef.current === reqId) {
        setLoadingAddresses(false);
      }
    }
  }, [isAuthenticated, isDevPreview]);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const refreshBillingQuote = useCallback(async () => {
    if (validatedLines.length === 0) return;
    const reqId = ++quoteReqIdRef.current;
    setLoadingQuote(true);
    try {
      const res = await fetchCheckoutBillingQuote({
        lines: validatedLines,
        addressId: selectedAddressId,
        couponCode: appliedCouponCode,
        couponDiscountInr: appliedCouponDiscountInr,
        isDevPreview,
        isAuthenticated,
        devScenario,
      });
      if (quoteReqIdRef.current !== reqId) return;
      setQuote(res.quote);
      setQuoteSource(res.source);
    } finally {
      if (quoteReqIdRef.current === reqId) {
        setLoadingQuote(false);
      }
    }
  }, [
    appliedCouponCode,
    appliedCouponDiscountInr,
    devScenario,
    isAuthenticated,
    isDevPreview,
    selectedAddressId,
    validatedLines,
  ]);

  useEffect(() => {
    void refreshBillingQuote();
  }, [refreshBillingQuote]);

  useEffect(() => {
    let active = true;
    fetchAvailablePaymentMethods({ isDevPreview, isAuthenticated }).then((res) => {
      if (!active) return;
      setPaymentMethods(res.methods);
      setPaymentMethodsAvailable(res.available);
      const firstEnabled = res.methods.find((m) => m.enabled);
      if (firstEnabled) setSelectedPaymentMethod(firstEnabled.id);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isDevPreview]);

  const selectedAddress = useMemo(
    () => addresses.find((a) => a.id === selectedAddressId) ?? null,
    [addresses, selectedAddressId]
  );

  const V1_SUPPORTED_SIZES = useMemo(
    () => new Set(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']),
    []
  );

  const hasUnsupportedV1Sizes = useMemo(
    () =>
      !V1_CUSTOMER_SCOPE.enableNumericSizes &&
      validatedLines.some((l) => !V1_SUPPORTED_SIZES.has(l.item.size)),
    [V1_SUPPORTED_SIZES, validatedLines]
  );

  const hasUnavailableCartItems = useMemo(
    () =>
      hasUnsupportedV1Sizes ||
      validatedLines.some(
        (l) =>
          l.availabilityStatus === 'out_of_stock' ||
          l.availabilityStatus === 'insufficient_stock' ||
          l.item.quantity < 1
      ),
    [hasUnsupportedV1Sizes, validatedLines]
  );

  const quoteIsPayable = useMemo(() => {
    if (!quote) return false;
    return (
      quote.shippingConfigurationAvailable &&
      quote.taxConfigurationAvailable &&
      hasValidMutuallyExclusiveTaxSplit(quote) &&
      quote.finalPayableInr !== null
    );
  }, [quote]);

  const selectedPaymentConfig = useMemo(
    () => paymentMethods.find((m) => m.id === selectedPaymentMethod) ?? null,
    [paymentMethods, selectedPaymentMethod]
  );

  const goToStep = (next: CheckoutStepNumber) => {
    setStep(next);
    setHighestStep((prev) => (next > prev ? next : prev));
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSaveAddress = async (input: CustomerAddressInput) => {
    if (editingAddress) {
      const res = await updateCustomerAddress(editingAddress.id, input, { isDevPreview });
      setAddresses((prev) =>
        prev.map((a) => {
          if (a.id === editingAddress.id) return res.data;
          return input.isDefault ? { ...a, isDefault: false } : a;
        })
      );
      setSelectedAddressId(res.data.id);
    } else {
      const res = await createCustomerAddress(input, { isDevPreview });
      setAddresses((prev) => {
        const cleaned = input.isDefault
          ? prev.map((a) => ({ ...a, isDefault: false }))
          : prev;
        return [res.data, ...cleaned];
      });
      setSelectedAddressId(res.data.id);
    }
    if (!isDevPreview) announce(editingAddress ? 'Address updated' : 'Address saved');
    setAddressModalOpen(false);
    setEditingAddress(null);
  };

  const handleApplyCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const raw = couponInput.trim();
    if (!raw) {
      setCouponFeedback({ valid: false, message: 'Enter a promo or coupon code first.' });
      return;
    }

    setApplyingCoupon(true);
    setCouponFeedback(null);
    const sellingSubtotal = validatedLines.reduce((s, l) => s + l.lineTotalInr, 0);

    try {
      const res = await validateCheckoutCoupon({
        code: raw,
        subtotalInr: sellingSubtotal,
        isDevPreview,
      });
      if (res.valid) {
        setAppliedCouponCode(res.code);
        setAppliedCouponDiscountInr(res.discountInr);
        setCouponFeedback({ valid: true, message: res.message });
      } else {
        setAppliedCouponCode(null);
        setAppliedCouponDiscountInr(0);
        setCouponFeedback({ valid: false, message: res.message });
      }
    } catch (err) {
      setCouponFeedback({
        valid: false,
        message: formatCheckoutApiError(err, 'POST /api/v1/checkout/coupons/validate'),
      });
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleClearCoupon = () => {
    setCouponInput('');
    setAppliedCouponCode(null);
    setAppliedCouponDiscountInr(0);
    setCouponFeedback(null);
  };

  const handlePlaceOrder = async () => {
    if (
      submissionState === 'submitting' ||
      !selectedAddress ||
      !quote ||
      !quoteIsPayable ||
      !acceptedOrderTerms ||
      hasUnavailableCartItems
    ) {
      return;
    }

    setSubmissionState('submitting');
    setSubmissionErrorMsg(null);
    const currentKey = idempotencyKeyRef.current;

    try {
      const response = await submitCheckoutOrder({
        idempotencyKey: currentKey,
        quoteId: quote.quoteId,
        addressId: selectedAddress.id,
        couponCode: appliedCouponCode,
        paymentMethod: selectedPaymentMethod,
        acceptedTerms: acceptedOrderTerms,
        items: validatedLines.map((l) => ({
          productId: l.item.productId,
          size: l.item.size,
          colorName: l.item.colorName,
          quantity: l.item.quantity,
        })),
      });

      setCancelled(false);
      setCodOrder(selectedPaymentMethod === 'cod' && (
        response.submissionState === 'order_created_pending_confirm' ||
        response.submissionState === 'payment_successful'
      ));
      setSubmissionResult(response);
      setSubmissionState(response.submissionState);
      idempotencyKeyRef.current = generateIdempotencyKey();
      setPaymentActionError(null);

      if (response.submissionState === 'payment_successful') {
        setSubmittedSnapshot({
          lines: validatedLines,
          quote,
          address: selectedAddress,
        });
        clearCart();
      } else if (
        response.submissionState === 'payment_pending' &&
        response.paymentSessionId &&
        !(isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__))
      ) {
        setSubmittedSnapshot({
          lines: validatedLines,
          quote,
          address: selectedAddress,
        });
        if (response.paymentSessionId.startsWith('sim_session_')) {
          setPaymentActionError(null);
          setVerifyingPayment(false);
        } else {
        try {
          const cfResult = await launchCashfreeCheckout({
            paymentSessionId: response.paymentSessionId,
            returnUrl: `${window.location.origin}/checkout/payment-return?orderId=${encodeURIComponent(response.orderId)}`,
            redirectTarget: '_modal',
          });
          if (cfResult?.error?.message) {
            setPaymentActionError(cfResult.error.message);
          }
          setVerifyingPayment(true);
          const verified = await verifyCheckoutPayment(response.orderId);
          const nextState = paymentOutcome(verified, response.orderId);
          setCancelled(['cancelled','canceled'].includes(verified.paymentStatus));
          setSubmissionState(nextState);
          setSubmissionResult((prev) =>
            prev
              ? {
                  ...prev,
                  orderNumber: verified.orderNumber || prev.orderNumber,
                  invoiceNumber: verified.invoiceNumber ?? prev.invoiceNumber,
                  submissionState: nextState,
                  message:
                    nextState === 'payment_successful'
                      ? 'Payment verified with VIDEYA backend.'
                      : nextState === 'payment_failed'
                        ? 'Payment was not completed or failed verification.'
                        : 'Payment verification is pending with gateway.',
                }
              : prev
          );
          if (nextState === 'payment_successful') {
            clearCart();
          }
        } catch (payErr) {
          setPaymentActionError(
            formatCheckoutApiError(payErr, 'Cashfree SDK / POST /api/v1/checkout/payments/verify')
          );
        } finally {
          setVerifyingPayment(false);
        }
        }
      } else {
        setSubmittedSnapshot(null);
      }
    } catch (err) {
      setSubmissionResult(null);
      setSubmissionState('order_creation_failed');
      setSubmissionErrorMsg(
        formatCheckoutApiError(err, 'POST /api/v1/checkout/orders')
      );
    }
  };

  const handleVerifyReturnedOrder = useCallback(
    async (targetOrderId: string) => {
      if (!targetOrderId || (isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__))) {
        return;
      }
      setVerifyingPayment(true);
      setPaymentActionError(null);
      try {
        const verified = await verifyCheckoutPayment(targetOrderId);
        const nextState = paymentOutcome(verified, targetOrderId);
        setCodOrder(false);
        setCancelled(['cancelled','canceled'].includes(verified.paymentStatus));
        setSubmissionState(nextState);
        setSubmissionResult((prev) => ({
          orderId: verified.orderId,
          orderNumber: verified.orderNumber,
          submissionState: nextState,
          paymentSessionId: prev?.paymentSessionId ?? null,
          paymentGatewayUrl: prev?.paymentGatewayUrl ?? null,
          invoiceNumber: verified.invoiceNumber,
          message:
            nextState === 'payment_successful'
              ? 'Payment verified with VIDEYA backend.'
              : nextState === 'payment_failed'
                ? 'Gateway reported payment failed or cancelled.'
                : 'Payment verification is still pending.',
        }));
        if (nextState === 'payment_successful') {
          clearCart();
          if (refreshServerCart) {
            void refreshServerCart();
          }
        }
      } catch (err) {
        setPaymentActionError(
          formatCheckoutApiError(err, 'POST /api/v1/checkout/payments/verify')
        );
      } finally {
        setVerifyingPayment(false);
      }
    },
    [clearCart, isDevPreview]
  );

  useEffect(() => {
    const returnedOrderId =
      searchParams.get('orderId') ?? searchParams.get('order_id') ?? searchParams.get('cf_order_id');
    if (
      returnedOrderId &&
      isAuthenticated &&
      !isDevPreview &&
      returnVerifiedRef.current !== returnedOrderId
    ) {
      returnVerifiedRef.current = returnedOrderId;
      void handleVerifyReturnedOrder(returnedOrderId);
    }
  }, [handleVerifyReturnedOrder, isAuthenticated, isDevPreview, searchParams]);

  const inResultStage = submissionState !== 'idle' && submissionState !== 'submitting';

  const safePaymentGatewayUrl = useMemo(() => {
    const rawUrl = submissionResult?.paymentGatewayUrl;
    if (!rawUrl) return null;
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost')) {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }, [submissionResult?.paymentGatewayUrl]);

  const invoicePreviewData: InvoicePreviewData | null = useMemo(() => {
    const activeQuote = (inResultStage && submittedSnapshot?.quote) || quote;
    if (!activeQuote) return null;
    const activeLines = (inResultStage && submittedSnapshot?.lines) || validatedLines;
    const activeAddress = (inResultStage && submittedSnapshot?.address) || selectedAddress;
    const isIssued = Boolean(
      submissionResult?.submissionState === 'payment_successful' &&
        submissionResult.invoiceNumber
    );
    return {
      invoiceMode: isIssued ? 'BACKEND_ISSUED' : 'PRE_ISSUANCE_PREVIEW',
      invoiceNumber: submissionResult?.invoiceNumber ?? null,
      orderId: submissionResult?.orderId || null,
      orderNumber: submissionResult?.orderNumber || null,
      issuedAt: isIssued ? new Date().toLocaleDateString('en-IN') : null,
      legalNote: isIssued
        ? 'Backend issued invoice record.'
        : 'This is a non-final Checkout Invoice Preview. Final serial Invoice Number, seller GSTIN, HSN codes, and legally binding tax document are generated by VIDEYA backend only after order creation and verified settlement.',
      customerName: activeAddress?.fullName ?? user?.fullName ?? 'VIDEYA Client',
      customerEmail: user?.email ?? 'Sign in required before issuance',
      customerMobile: activeAddress?.mobileNumber ?? user?.mobile ?? '',
      billingAddress: activeAddress,
      shippingAddress: activeAddress,
      lines: activeLines.map((l) => ({
        title: l.item.title,
        skuHint: `${l.item.productId}-${l.item.size}`,
        hsnCode: l.hsnCode ?? null,
        size: l.item.size,
        quantity: l.item.quantity,
        unitPriceInr: l.mrpUnitInr,
        discountInr: l.unitDiscountInr * l.item.quantity,
        lineTotalInr: l.lineTotalInr,
      })),
      quote: activeQuote,
      paymentMethodLabel: selectedPaymentConfig?.label ?? selectedPaymentMethod,
      paymentStatusLabel:
        codOrder ? 'Cash on delivery' :
        submissionState === 'payment_successful'
          ? 'Paid (Verified)'
          : submissionState === 'payment_pending'
          ? 'Payment Pending'
          : 'Unpaid / Pre-Submission',
    };
  }, [
    inResultStage,
    codOrder,
    quote,
    selectedAddress,
    selectedPaymentConfig,
    selectedPaymentMethod,
    submissionResult,
    submissionState,
    submittedSnapshot,
    user,
    validatedLines,
  ]);

  if (verifyingPayment && !inResultStage) {
    return <main className="py-20"><BrandLoad label="Verifying payment" /></main>;
  }
  if (paymentActionError && !inResultStage && returnVerifiedRef.current) {
    return <main className="mx-auto max-w-xl p-8">
      <p role="alert">{paymentActionError}</p>
      <button className="btn-primary mt-5 px-6" onClick={() => void handleVerifyReturnedOrder(returnVerifiedRef.current!)}>
        Verify payment status
      </button>
      <Link className="block mt-5 underline" to="/account/orders">View orders</Link>
    </main>;
  }
  // Empty cart gate (only when not showing a completed post-checkout result)
  if (cart.length === 0 && !inResultStage) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-12 sm:py-16">
        <div className="max-w-2xl mx-auto px-4">
          <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-8 sm:p-12 text-center space-y-4">
            <ShoppingBag className="w-8 h-8 text-[var(--color-deep-blue)] mx-auto" />
            <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold block">
              CHECKOUT EMPTY
            </span>
            <h1 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase">
              Your Shopping Bag is Empty
            </h1>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
              Add architectural outerwear, tailoring, or heavyweight streetwear silhouettes before initiating checkout.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Link
                to="/collections/all"
                className="inline-flex items-center gap-2 px-5 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
              >
                Browse Catalog <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/lookbook"
                className="inline-flex items-center gap-2 px-5 py-3 border border-[var(--border-strong)] bg-white text-[var(--color-deep-blue)] font-mono text-xs uppercase tracking-[0.14em] rounded-arch hover:border-[var(--color-fuchsia)]"
              >
                Explore Lookbook
              </Link>
            </div>

            {savedForLater.length > 0 && (
              <div className="pt-6 mt-4 border-t border-[var(--border-subtle)] text-left space-y-3">
                <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                  SAVED FOR LATER ({savedForLater.length})
                </p>
                <div className="space-y-2.5">
                  {savedForLater.map((saved) => (
                    <div
                      key={`empty-saved-${getCartItemKey(saved)}`}
                      className="flex items-center justify-between gap-3 p-3 bg-[var(--color-ice-blue)]/30 border border-[var(--border-subtle)] rounded-arch"
                    >
                      <div className="min-w-0">
                        <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] truncate">
                          {saved.title}
                        </p>
                        <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                          Size {saved.size} · {saved.colorName} · {formatInr(saved.priceInr)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveSavedToCart(saved.productId, saved.size, saved.colorName)}
                          className="px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                        >
                          Move to Bag
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedItem(saved.productId, saved.size, saved.colorName)}
                          className="px-2.5 py-1.5 border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] py-8 sm:py-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Continue Shopping
          </Link>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] px-2.5 py-1 bg-[var(--color-deep-blue)] text-white rounded-sharp">
            <Lock className="w-3 h-3 text-[var(--color-fuchsia)]" />
            Server-Validated Checkout
          </span>
        </div>

        {/* Isolated QA Fixture Controls Banner (Strictly disabled in normal mode & production bundles) */}
        {isCustomerQaFixtureModeEnabled() && (
          <div className="bg-[var(--color-deep-blue)] text-white p-3.5 rounded-arch border border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start sm:items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong className="font-mono uppercase">
                  {isDevPreview
                    ? `${import.meta.env.DEV ? 'DEV PREVIEW' : 'DEMO / MOCK PREVIEW'} QUOTE MODE (MOCK):`
                    : 'BACKEND CHECKOUT OFFLINE CHECK:'}
                </strong>{' '}
                {isDevPreview
                  ? 'Inspecting sample quote shapes & UI states (not live Cashfree payments or real orders).'
                  : 'Running against live /api/v1/checkout/* contract (fails closed cleanly if offline).'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isDevPreview ? (
                <button
                  type="button"
                  onClick={enterDevCustomerPreview}
                  className="px-3 py-1.5 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors"
                >
                  Enable Checkout Demo Preview
                </button>
              ) : (
                <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase">
                  <span>Quote Scenario:</span>
                  <select
                    aria-label="Checkout Dev Quote Scenario"
                    value={devScenario}
                    onChange={(e) => setDevScenario(e.target.value as DevQuoteScenario)}
                    className="px-2 py-1 bg-white text-[var(--color-deep-blue)] font-mono text-[10px] font-bold rounded-sharp cursor-pointer"
                  >
                    <option value="intra_state_cgst_sgst">Intra-State (CGST + SGST)</option>
                    <option value="inter_state_igst">Inter-State (IGST Only)</option>
                    <option value="unavailable">Tax / Shipping Unavailable</option>
                  </select>
                </label>
              )}
            </div>
          </div>
        )}

        {/* Header */}
        <header className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6">
          <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
            VIDEYA SECURE CHECKOUT
          </span>
          <h1 className="editorial-heading text-2xl sm:text-4xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
            Order Review &amp; GST Billing
          </h1>
        </header>

        {/* Progress Stepper */}
        <CheckoutStepIndicator
          currentStep={step}
          highestReachableStep={highestStep}
          onSelectStep={setStep}
          lockedForResult={inResultStage}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Left Flow Column */}
          <div className="checkout-flow lg:col-span-7 space-y-5 min-w-0">
            {submissionState === 'submitting' && <BrandLoad label="Submitting order" />}
            {/* STEP 7 RESULT VIEW (Distinct submission outcomes) */}
            {inResultStage ? (
              <section
                aria-label="Order submission outcome"
                data-testid="checkout-result-panel"
                className="bg-white border border-[var(--border-strong)] rounded-arch p-6 sm:p-8 space-y-5"
              >
              <OrderFeedback state={submissionState} cod={codOrder} cancelled={cancelled} verifying={verifyingPayment} />

                {submissionResult?.orderNumber && (
                  <p className="font-mono text-xs bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] px-3.5 py-2.5 rounded-arch text-[var(--color-deep-blue)]">
                    Reference Order ID: <strong>#{submissionResult.orderNumber}</strong>
                    {submissionResult.invoiceNumber
                      ? ` · Invoice ${submissionResult.invoiceNumber}`
                      : ''}
                  </p>
                )}

                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                  {submissionResult?.message ||
                    submissionErrorMsg ||
                    'Checkout result requires authoritative backend verification.'}
                </p>

                {paymentActionError && (
                  <div
                    role="alert"
                    className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)]"
                  >
                    {paymentActionError}
                  </div>
                )}

                {Boolean(submissionResult?.paymentSessionId?.startsWith('sim_session_')) &&
                  (submissionState === 'payment_pending' || submissionState === 'payment_failed') &&
                  submissionResult?.orderId && (
                    <div
                      data-testid="local-payment-simulator-panel"
                      className="p-4 bg-[var(--color-ice-blue)]/60 border border-dashed border-[var(--color-deep-blue)] rounded-arch space-y-3"
                    >
                      <div className="space-y-1">
                        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
                          LOCAL TEST PAYMENT SIMULATOR (NO REAL MONEY)
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          Select a simulated outcome below. The backend will still run real verification via{' '}
                          <code className="font-mono text-[11px]">POST /api/v1/checkout/payments/verify</code>.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { outcome: 'PAID', label: 'Simulate Paid', className: 'bg-emerald-700 hover:bg-emerald-800 text-white' },
                            { outcome: 'FAILED', label: 'Simulate Failed', className: 'bg-rose-700 hover:bg-rose-800 text-white' },
                            { outcome: 'PENDING', label: 'Simulate Pending', className: 'bg-amber-600 hover:bg-amber-700 text-white' },
                            { outcome: 'USER_DROPPED', label: 'Cancel / Drop', className: 'bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white' },
                          ] as const
                        ).map((btn) => (
                          <button
                            key={btn.outcome}
                            type="button"
                            disabled={verifyingPayment}
                            onClick={async () => {
                              setPaymentActionError(null);
                              setVerifyingPayment(true);
                              try {
                                await apiClient.post('/checkout/payments/local-sim/outcome', {
                                  orderId: submissionResult.orderId,
                                  outcome: btn.outcome,
                                });
                                await handleVerifyReturnedOrder(submissionResult.orderId);
                              } catch (err) {
                                setPaymentActionError(
                                  err instanceof Error ? err.message : 'Local payment simulation failed.'
                                );
                              } finally {
                                setVerifyingPayment(false);
                              }
                            }}
                            className={`px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp cursor-pointer disabled:opacity-60 transition-colors ${btn.className}`}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                <div className="flex flex-wrap gap-3 pt-2 border-t border-[var(--border-subtle)]">
                  {(submissionState === 'payment_pending' || submissionState === 'payment_failed') &&
                    submissionResult?.orderId && (
                      <button
                        type="button"
                        disabled={verifyingPayment}
                        onClick={async () => {
                          setPaymentActionError(null);
                          try {
                            let sessionId = submissionResult.paymentSessionId ?? null;
                            if (!sessionId || submissionState === 'payment_failed') {
                              const retried = await retryCustomerOrderPayment(submissionResult.orderId);
                              sessionId = retried.paymentSessionId;
                              setSubmissionResult((prev) =>
                                prev ? { ...prev, paymentSessionId: retried.paymentSessionId } : prev
                              );
                            }
                            if (sessionId && !sessionId.startsWith('sim_session_')) {
                              await launchCashfreeCheckout({
                                paymentSessionId: sessionId,
                                returnUrl: `${window.location.origin}/checkout/payment-return?orderId=${encodeURIComponent(submissionResult.orderId)}`,
                                redirectTarget: '_modal',
                              });
                            }
                            await handleVerifyReturnedOrder(submissionResult.orderId);
                          } catch (err) {
                            setPaymentActionError(
                              formatCheckoutApiError(
                                err,
                                'Cashfree Payment / POST /api/v1/checkout/payments/verify'
                              )
                            );
                          }
                        }}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
                      >
                        {verifyingPayment ? 'Verifying Payment...' : 'Pay / Retry via Cashfree'}{' '}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                  {submissionState === 'payment_pending' && submissionResult?.orderId && (
                    <button
                      type="button"
                      disabled={verifyingPayment}
                      onClick={() => void handleVerifyReturnedOrder(submissionResult.orderId)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] disabled:opacity-60 text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer"
                    >
                      <RefreshCcw className="w-3.5 h-3.5" /> Verify Payment Status
                    </button>
                  )}

                  {submissionState === 'payment_pending' &&
                    !submissionResult?.paymentSessionId &&
                    safePaymentGatewayUrl && (
                      <a
                        href={safePaymentGatewayUrl}
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
                      >
                        Complete Payment on Cashfree <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                    )}

                  {submissionResult?.orderId && (
                    <Link
                      to={`/account/orders/${encodeURIComponent(submissionResult.orderId)}`}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
                    >
                      View Order <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}

                  {invoicePreviewData && (
                    <button
                      type="button"
                      onClick={() => setInvoicePreviewOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                      Invoice Preview
                    </button>
                  )}

                  {(submissionState === 'payment_failed' ||
                    submissionState === 'order_creation_failed') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmissionState('idle');
                        setSubmissionErrorMsg(null);
                        setStep(5);
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
                    >
                      <RefreshCcw className="w-3.5 h-3.5" /> Return &amp; Retry
                    </button>
                  )}

                  <Link
                    to="/collections/all"
                    className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] text-[var(--color-deep-blue)] font-mono text-xs uppercase tracking-[0.12em] rounded-arch hover:border-[var(--color-fuchsia)]"
                  >
                    Continue Shopping
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {/* STEP 1 — REVIEW CART */}
                {step === 1 && (
                  <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                      <div>
                        <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                          STEP 01 // BAG INSPECTION
                        </span>
                        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                          Review Cart Items ({validatedLines.length})
                        </h2>
                      </div>
                      <span className="font-mono text-[10px] uppercase px-2 py-1 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] rounded-sharp">
                        {cartSource === 'api'
                          ? 'Live Stock Verified'
                          : cartSource === 'dev_fixture'
                          ? 'Dev Fixture Stock Check'
                          : 'Live Stock Check Pending Backend'}
                      </span>
                    </div>

                    {loadingCart ? (
                      <div className="h-44 bg-[var(--color-ice-blue)]/35 rounded-arch animate-pulse" />
                    ) : cartError ? (
                      <div
                        role="alert"
                        className="p-4 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs space-y-2"
                      >
                        <p>{cartError}</p>
                        <button
                          type="button"
                          onClick={() => void loadCartValidation()}
                          className="px-3 py-1.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                        >
                          Retry Cart Validation
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {validatedLines.map(({ item, mrpUnitInr, sellingUnitInr, unitDiscountInr, lineTotalInr, availabilityStatus, availableQty }) => (
                          <article
                            key={getCartItemKey(item)}
                            data-checkout-line={item.productId}
                            data-color={item.colorName}
                            className="flex flex-col sm:flex-row gap-4 p-4 border border-[var(--border-subtle)] rounded-arch"
                          >
                            <Link
                              to={`/products/${item.slug}`}
                              className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 overflow-hidden block"
                            >
                              <CloudinaryImage
                                publicId={item.publicId}
                                alt={item.title}
                                className="w-full h-full object-cover"
                                fallbackSpec={{
                                  title: item.title,
                                  code: item.size,
                                  tone: item.tone ?? 'navy',
                                  silhouette: item.silhouette ?? 'blazer',
                                }}
                              />
                            </Link>

                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <Link
                                    to={`/products/${item.slug}`}
                                    className="font-editorial text-base font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
                                  >
                                    {item.title}
                                  </Link>
                                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                    {(() => {
                                      const fixtureProduct = isCustomerQaFixtureModeEnabled()
                                        ? PRODUCT_FIXTURES.find((p) => p.id === item.productId)
                                        : undefined;
                                      const sizeOptions =
                                        item.availableSizes && item.availableSizes.length > 0
                                          ? item.availableSizes
                                          : fixtureProduct?.available_sizes ?? [item.size];
                                      return sizeOptions.length > 1 ? (
                                        <label className="inline-flex items-center gap-1 font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                                          <span>Size</span>
                                          <select
                                            aria-label={`Change size for ${item.title} (${item.colorName})`}
                                            value={item.size}
                                            onChange={(e) =>
                                              updateCartItemVariant(
                                                item.productId,
                                                item.size,
                                                e.target.value as GarmentSize,
                                                item.colorName,
                                                item.colorName
                                              )
                                            }
                                            className="px-1.5 py-0.5 border border-[var(--border-strong)] rounded-sharp bg-white text-[var(--color-deep-blue)] font-semibold cursor-pointer"
                                          >
                                            {sizeOptions.map((sz) => (
                                              <option key={sz} value={sz}>
                                                {sz}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                      ) : (
                                        <span className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                                          Size {item.size}
                                        </span>
                                      );
                                    })()}
                                    <span className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                                      · Colour: {item.colorName}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => saveItemForLater(item.productId, item.size, item.colorName)}
                                    className="font-mono text-[10px] uppercase text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline cursor-pointer"
                                  >
                                    Save for Later
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      removeFromCart(item.productId, item.size, item.colorName)
                                    }
                                    aria-label={`Remove ${item.title} (${item.colorName})`}
                                    className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs">
                                <span className="font-mono font-bold text-[var(--color-deep-blue)]">
                                  Unit: {formatInr(sellingUnitInr)}
                                </span>
                                {unitDiscountInr > 0 && (
                                  <span className="font-mono text-[11px] line-through text-[var(--ink-muted)]">
                                    {formatInr(mrpUnitInr)}
                                  </span>
                                )}
                                {unitDiscountInr > 0 && (
                                  <span className="font-mono text-[11px] text-[var(--color-fuchsia)] font-semibold">
                                    Save {formatInr(unitDiscountInr)}/unit
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="inline-flex items-center border border-[var(--border-strong)] rounded-arch">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCartQuantity(item.productId, item.size, -1, item.colorName)
                                    }
                                    aria-label={`Decrease quantity for ${item.title} (${item.colorName})`}
                                    className="p-2 hover:bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span
                                    data-testid={`qty-val-${item.productId}`}
                                    className="px-3 font-mono text-xs font-bold text-[var(--color-deep-blue)]"
                                  >
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={availableQty !== null && item.quantity >= availableQty}
                                    onClick={() =>
                                      updateCartQuantity(item.productId, item.size, 1, item.colorName)
                                    }
                                    aria-label={`Increase quantity for ${item.title} (${item.colorName})`}
                                    className="p-2 hover:bg-[var(--color-ice-blue)] disabled:opacity-40 text-[var(--color-deep-blue)] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>

                                <div className="text-right">
                                  <span className="font-mono text-sm font-bold text-[var(--color-deep-blue)] block">
                                    {formatInr(lineTotalInr)}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] uppercase font-semibold ${
                                      availabilityStatus === 'out_of_stock' ||
                                      availabilityStatus === 'insufficient_stock'
                                        ? 'text-[var(--color-fuchsia)]'
                                        : 'text-[var(--color-deep-blue)]'
                                    }`}
                                  >
                                    {availabilityStatus === 'in_stock' &&
                                      `In Stock (${availableQty} available)`}
                                    {availabilityStatus === 'low_stock' &&
                                      `Low Stock (${availableQty} left)`}
                                    {availabilityStatus === 'out_of_stock' && 'Out of Stock'}
                                    {availabilityStatus === 'insufficient_stock' &&
                                      `Insufficient Stock (max ${availableQty})`}
                                    {availabilityStatus === 'unverified' &&
                                      'Stock Verified on Backend Checkout'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}

                    {hasUnsupportedV1Sizes && (
                      <div
                        role="alert"
                        className="p-3.5 bg-white border-l-4 border-[#DB0D75] text-xs text-[var(--color-deep-blue)]"
                      >
                        One or more items in your saved bag use deferred v1.1 numeric sizing (28–42 or 6–12). VIDEYA v1.0 checkout currently processes standard apparel sizes (XXS–XXXL) only — existing items remain preserved safely in your bag.
                      </div>
                    )}

                    {hasUnavailableCartItems && !hasUnsupportedV1Sizes && (
                      <div
                        role="alert"
                        className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)]"
                      >
                        Adjust quantities or remove out-of-stock / insufficient-stock garments before continuing.
                      </div>
                    )}

                    <FreeShippingProgressBar subtotalInr={cartSubtotalInr} thresholdInr={null} />

                    {savedForLater.length > 0 && (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                        <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                          SAVED FOR LATER ({savedForLater.length})
                        </p>
                        {savedForLater.map((saved) => (
                          <div
                            key={`step1-saved-${getCartItemKey(saved)}`}
                            className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[var(--color-ice-blue)]/25 border border-[var(--border-subtle)] rounded-arch text-xs"
                          >
                            <span className="text-[var(--color-deep-blue)] font-medium">
                              {saved.title} · Size {saved.size} · {saved.colorName} ({formatInr(saved.priceInr)})
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => moveSavedToCart(saved.productId, saved.size, saved.colorName)}
                                className="px-2.5 py-1 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                              >
                                Move to Bag
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSavedItem(saved.productId, saved.size, saved.colorName)}
                                className="px-2 py-1 border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <Link
                        to="/collections/all"
                        className="px-4 py-2.5 border border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] font-mono text-xs uppercase tracking-[0.12em] rounded-arch transition-colors"
                      >
                        Continue Shopping
                      </Link>
                      <button
                        type="button"
                        disabled={validatedLines.length === 0 || hasUnavailableCartItems}
                        onClick={() => goToStep(2)}
                        className="px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-50 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        Continue to Delivery Address <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 2 — DELIVERY ADDRESS */}
                {step === 2 && (
                  <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                      <div>
                        <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                          STEP 02 // SHIPPING DESTINATION
                        </span>
                        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                          Select Delivery Address
                        </h2>
                      </div>
                      {(isAuthenticated || isDevPreview) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAddress(null);
                            setAddressModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Address
                        </button>
                      )}
                    </div>

                    {!isAuthenticated && !isDevPreview ? (
                      <div className="p-6 bg-[var(--color-ice-blue)]/35 border border-[var(--border-strong)] rounded-arch space-y-3 text-xs">
                        <p className="font-semibold text-sm text-[var(--color-deep-blue)]">
                          Sign in to load your verified VIDEYA saved addresses.
                        </p>
                        <p className="text-[var(--ink-secondary)]">
                          Customer orders require authenticated ownership so delivery addresses and GST invoices stay strictly private.
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                          <Link
                            to="/login"
                            state={{ from: '/checkout' }}
                            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch"
                          >
                            Sign In / Register <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                          {isCustomerQaFixtureModeEnabled() && (
                            <button
                              type="button"
                              onClick={enterDevCustomerPreview}
                              className="px-4 py-2.5 border border-[var(--border-strong)] bg-white text-[var(--color-deep-blue)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
                            >
                              Use QA Fixture Addresses (Not Live)
                            </button>
                          )}
                        </div>
                      </div>
                    ) : loadingAddresses ? (
                      <div className="h-36 bg-[var(--color-ice-blue)]/35 rounded-arch animate-pulse" />
                    ) : addressError ? (
                      <div
                        role="alert"
                        className="p-4 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs space-y-2"
                      >
                        <p>{addressError}</p>
                        <button
                          type="button"
                          onClick={() => void loadAddresses()}
                          className="px-3 py-1.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                        >
                          Retry Addresses
                        </button>
                      </div>
                    ) : addresses.length === 0 ? (
                      <div className="p-8 border border-dashed border-[var(--border-strong)] rounded-arch text-center space-y-3">
                        <MapPin className="w-6 h-6 text-[var(--color-deep-blue)] mx-auto" />
                        <p className="text-sm font-semibold text-[var(--color-deep-blue)]">
                          No saved delivery addresses found.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAddress(null);
                            setAddressModalOpen(true);
                          }}
                          className="px-4 py-2.5 bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
                        >
                          Add Delivery Address
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {addresses.map((addr) => {
                          const isSelected = addr.id === selectedAddressId;
                          return (
                            <div
                              key={addr.id}
                              onClick={() => setSelectedAddressId(addr.id)}
                              className={`p-4 border rounded-arch cursor-pointer transition-colors ${
                                isSelected
                                  ? 'border-[var(--color-fuchsia)] bg-[var(--color-ice-blue)]/25'
                                  : 'border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase rounded-sharp">
                                    {addr.addressType}
                                  </span>
                                  {addr.isDefault && (
                                    <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] uppercase rounded-sharp">
                                      DEFAULT
                                    </span>
                                  )}
                                  <strong className="text-sm text-[var(--color-deep-blue)]">
                                    {addr.fullName}
                                  </strong>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingAddress(addr);
                                      setAddressModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-strong)] bg-white text-[10px] font-mono uppercase rounded-sharp hover:border-[var(--color-fuchsia)] cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                  {isSelected && (
                                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[var(--color-fuchsia)]">
                                      <Check className="w-3.5 h-3.5" /> Selected
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs text-[var(--ink-secondary)] mt-2 leading-relaxed">
                                {addr.houseFlatNumber}, {addr.streetArea}
                                {addr.landmark ? `, ${addr.landmark}` : ''} · {addr.city},{' '}
                                {addr.state} — <strong className="font-mono">{addr.pinCode}</strong>
                              </p>
                              <p className="font-mono text-[11px] text-[var(--color-deep-blue)] mt-1">
                                Mobile: {addr.mobileNumber}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goToStep(1)}
                        className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to Cart
                      </button>
                      <button
                        type="button"
                        disabled={!selectedAddress}
                        onClick={() => goToStep(3)}
                        className="px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-50 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        Continue to Delivery &amp; Offers <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 3 — DELIVERY METHOD, CHARGES & PROMO COUPON */}
                {step === 3 && (
                  <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5">
                    <div className="border-b border-[var(--border-subtle)] pb-4">
                      <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                        STEP 03 // SHIPPING &amp; PROMOTIONS
                      </span>
                      <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                        Delivery Method &amp; Promo Code
                      </h2>
                    </div>

                    {/* Delivery SLA & Transparent Charge Card */}
                    <div className="p-4 bg-[var(--color-ice-blue)]/35 border border-[var(--border-strong)] rounded-arch space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Truck className="w-4 h-4 text-[var(--color-fuchsia)]" />
                          <strong className="text-sm text-[var(--color-deep-blue)]">
                            {quote?.deliveryMethodLabel ?? 'Pending Shipping Quote'}
                          </strong>
                        </div>
                        <span className="font-mono font-bold text-[var(--color-deep-blue)]">
                          {quote?.shippingConfigurationAvailable && quote.deliveryFeeInr !== null
                            ? quote.deliveryFeeInr === 0
                              ? 'COMPLIMENTARY'
                              : formatInr(quote.deliveryFeeInr)
                            : 'Pending Backend SLA'}
                        </span>
                      </div>
                      <p className="text-[var(--ink-secondary)]">
                        {quote?.estimatedDispatchText} · Packaging Fee:{' '}
                        <strong className="font-mono">
                          {quote?.packagingFeeInr !== null && quote?.packagingFeeInr !== undefined
                            ? formatInr(quote.packagingFeeInr)
                            : 'Pending'}
                        </strong>
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        Storefront customer delivery fees are strictly isolated from actual Shiprocket courier invoices settled by VIDEYA operations.
                      </p>
                    </div>

                    {/* Coupon Form */}
                    <form onSubmit={handleApplyCoupon} className="space-y-2.5" noValidate>
                      <label className="block space-y-1.5">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] inline-flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                          Promotional Coupon Code {isDevPreview && '(Try ATELIER10 in Dev Preview)'}
                        </span>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={couponInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                            placeholder="Enter coupon code"
                            className="flex-1 px-3.5 py-2.5 text-xs font-mono uppercase bg-white border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
                          />
                          <button
                            type="submit"
                            disabled={applyingCoupon}
                            className="px-4 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-60 text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                          >
                            {applyingCoupon ? 'Checking...' : 'Apply'}
                          </button>
                          {appliedCouponCode && (
                            <button
                              type="button"
                              onClick={handleClearCoupon}
                              className="px-3 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </label>

                      {couponFeedback && (
                        <div
                          role="status"
                          className={`p-3 border-l-4 text-xs ${
                            couponFeedback.valid
                              ? 'bg-[var(--color-ice-blue)]/50 border-[var(--color-deep-blue)] text-[var(--color-deep-blue)]'
                              : 'bg-[var(--color-fuchsia)]/10 border-[var(--color-fuchsia)] text-[var(--color-deep-blue)]'
                          }`}
                        >
                          {couponFeedback.message}
                        </div>
                      )}
                    </form>

                    <div className="pt-2 flex flex-wrap justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goToStep(2)}
                        className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to Address
                      </button>
                      <button
                        type="button"
                        onClick={() => goToStep(4)}
                        className="px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        Continue to GST Billing <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 4 — GST BILLING BREAKDOWN */}
                {step === 4 && (
                  <section className="space-y-4">
                    {loadingQuote || !quote ? (
                      <div className="h-64 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
                    ) : (
                      <BillingBreakdownCard
                        quote={quote}
                        quoteSource={quoteSource}
                        onRetryQuote={() => void refreshBillingQuote()}
                      />
                    )}

                    <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setInvoicePreviewOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-[var(--color-fuchsia)]" />
                        Open Invoice Preview
                      </button>

                      <div className="flex flex-wrap gap-2.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => goToStep(3)}
                          className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" /> Back
                        </button>
                        <button
                          type="button"
                          onClick={() => goToStep(5)}
                          className="px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          Continue to Payment <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {/* STEP 5 — PAYMENT METHOD */}
                {step === 5 && (
                  <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5">
                    <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                      <div>
                        <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                          STEP 05 // PAYMENT CONFIGURATION
                        </span>
                        <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                          Select Payment Method
                        </h2>
                      </div>
                      <CreditCard className="w-5 h-5 text-[var(--color-deep-blue)] shrink-0 mt-1" />
                    </div>

                    {!paymentMethodsAvailable && (
                      <div
                        role="status"
                        className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)]"
                      >
                        Payment gateway availability API (/api/v1/checkout/payment-methods) is offline. Payment options remain locked until backend verification deploys.
                      </div>
                    )}

                    <div className="space-y-3">
                      {paymentMethods.map((method) => {
                        const checked = selectedPaymentMethod === method.id;
                        return (
                          <label
                            key={method.id}
                            className={`block p-4 border rounded-arch transition-colors ${
                              !method.enabled
                                ? 'bg-[var(--color-ice-blue)]/25 border-[var(--border-subtle)] opacity-70 cursor-not-allowed'
                                : checked
                                ? 'border-[var(--color-fuchsia)] bg-[var(--color-ice-blue)]/25 cursor-pointer'
                                : 'border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)] cursor-pointer'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <input
                                type="radio"
                                name="paymentMethod"
                                value={method.id}
                                disabled={!method.enabled}
                                checked={checked}
                                onChange={() => setSelectedPaymentMethod(method.id)}
                                className="mt-1 accent-[var(--color-fuchsia)]"
                              />
                              <div className="space-y-1 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <strong className="text-sm text-[var(--color-deep-blue)]">
                                    {method.label}
                                  </strong>
                                  <span
                                    className={`px-2 py-0.5 font-mono text-[10px] uppercase rounded-sharp ${
                                      method.enabled
                                        ? 'bg-[var(--color-deep-blue)] text-white'
                                        : 'bg-[var(--color-ice-blue)] text-[var(--ink-muted)]'
                                    }`}
                                  >
                                    {method.enabled ? 'Available' : 'Unavailable'}
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--ink-secondary)]">
                                  {method.description}
                                </p>
                                {!method.enabled && method.unavailableReason && (
                                  <p className="text-[11px] font-mono text-[var(--color-fuchsia)]">
                                    {method.unavailableReason}
                                  </p>
                                )}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[var(--ink-muted)] flex items-start gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
                      <span>
                        Card numbers, CVV, and UPI PINs are entered strictly inside Cashfree&apos;s PCI-DSS portal after order creation and are never collected or stored by VIDEYA frontend.
                      </span>
                    </p>

                    <div className="pt-2 flex flex-wrap justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goToStep(4)}
                        className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back to Billing
                      </button>
                      <button
                        type="button"
                        onClick={() => goToStep(6)}
                        className="px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        Review Final Order <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 6 — FINAL ORDER REVIEW & SUBMISSION */}
                {step === 6 && (
                  <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6 space-y-5">
                    <div className="border-b border-[var(--border-subtle)] pb-4">
                      <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                        STEP 06 // FINAL CONFIRMATION
                      </span>
                      <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
                        Review &amp; Confirm Order
                      </h2>
                    </div>

                    {/* Editable Summary Blocks */}
                    <div className="space-y-3 text-xs">
                      <div className="p-3.5 border border-[var(--border-subtle)] rounded-arch flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                            Garments ({validatedLines.length})
                          </p>
                          <ul className="mt-1 space-y-0.5 font-medium text-[var(--color-deep-blue)]">
                            {validatedLines.map((l) => (
                              <li key={getCartItemKey(l.item)}>
                                {l.item.title} · Size {l.item.size} ({l.item.colorName}) × {l.item.quantity} ({formatInr(l.lineTotalInr)})
                              </li>
                            ))}
                          </ul>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(1)}
                          className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] underline cursor-pointer shrink-0"
                        >
                          Edit Cart
                        </button>
                      </div>

                      <div className="p-3.5 border border-[var(--border-subtle)] rounded-arch flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                            Delivery Address
                          </p>
                          {selectedAddress ? (
                            <p className="mt-1 text-[var(--color-deep-blue)]">
                              <strong>{selectedAddress.fullName}</strong> · {selectedAddress.houseFlatNumber},{' '}
                              {selectedAddress.streetArea}, {selectedAddress.city} — {selectedAddress.pinCode}
                            </p>
                          ) : (
                            <p className="mt-1 text-[var(--color-fuchsia)]">No address selected</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(2)}
                          className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] underline cursor-pointer shrink-0"
                        >
                          Edit Address
                        </button>
                      </div>

                      <div className="p-3.5 border border-[var(--border-subtle)] rounded-arch flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                            Delivery, Discounts &amp; Payment Method
                          </p>
                          <p className="mt-1 text-[var(--color-deep-blue)]">
                            {quote?.deliveryMethodLabel} · Payment:{' '}
                            <strong>{selectedPaymentConfig?.label ?? 'Unavailable'}</strong>
                            {appliedCouponCode ? ` · Coupon: ${appliedCouponCode}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(5)}
                          className="font-mono text-[10px] uppercase text-[var(--color-fuchsia)] underline cursor-pointer shrink-0"
                        >
                          Edit Payment
                        </button>
                      </div>
                    </div>

                    {!quoteIsPayable && (
                      <div
                        role="alert"
                        className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                        <span>
                          Order submission is blocked until authoritative server shipping and GST calculations are available (currently pending quote verification).
                        </span>
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedOrderTerms}
                        onChange={(e) => setAcceptedOrderTerms(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--color-fuchsia)]"
                      />
                      <span>
                        I verify that my shipping address and garment sizes are accurate and accept VIDEYA&apos;s{' '}
                        <Link to="/policies#terms" className="underline font-semibold text-[var(--color-deep-blue)]">
                          Terms of Service
                        </Link>{' '}
                        and{' '}
                        <Link to="/policies#returns" className="underline font-semibold text-[var(--color-deep-blue)]">
                          30-Day Return Policy
                        </Link>
                        .
                      </span>
                    </label>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setInvoicePreviewOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch hover:border-[var(--color-fuchsia)] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                        Invoice Preview
                      </button>

                      <button
                        type="button"
                        data-testid="place-order-btn"
                        disabled={
                          submissionState === 'submitting' ||
                          !acceptedOrderTerms ||
                          !quoteIsPayable ||
                          !selectedAddress ||
                          !selectedPaymentConfig?.enabled ||
                          hasUnavailableCartItems
                        }
                        onClick={() => void handlePlaceOrder()}
                        className="px-6 py-3.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-50 text-white font-mono text-xs font-bold uppercase tracking-[0.16em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        {submissionState === 'submitting' ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" /> Submitting Order...
                          </>
                        ) : (
                          <>
                            Confirm &amp; Submit Order <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>

                    {/* DEV / PREVIEW ONLY RESULT STATE INSPECTOR (omitted from production builds) */}
                    {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevPreview && (
                      <div className="mt-4 pt-4 border-t border-dashed border-[var(--border-strong)] space-y-2">
                        <p className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                          {import.meta.env.DEV ? 'DEV PREVIEW' : 'DEMO / MOCK PREVIEW'} ONLY · INSPECT STEP 7 UI RESULT STATES (MOCK — NO REAL PAYMENT):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(Object.keys(DEV_SUBMISSION_RESULT_PRESETS) as Array<keyof typeof DEV_SUBMISSION_RESULT_PRESETS>).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => {
                                setSubmissionResult(DEV_SUBMISSION_RESULT_PRESETS[k]);
                                setSubmissionState(k);
                              }}
                              className="px-2.5 py-1 border border-[var(--border-strong)] bg-[var(--color-ice-blue)]/40 hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer transition-colors"
                            >
                              {k.replace(/_/g, ' ')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </div>

          {/* Sticky Order & Billing Summary Rail */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            {quote && (
              <BillingBreakdownCard
                quote={quote}
                quoteSource={quoteSource}
                onRetryQuote={() => void refreshBillingQuote()}
                title="Live Order Summary"
              />
            )}

            <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                <Package className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
                <span>View item-level GST, HSN placeholder &amp; billing snapshot</span>
              </div>
              <button
                type="button"
                disabled={!invoicePreviewData}
                onClick={() => setInvoicePreviewOpen(true)}
                className="px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer shrink-0 transition-colors"
              >
                Invoice Preview
              </button>
            </div>
          </aside>
        </div>
      </div>

      {addressModalOpen && (
        <AddressFormModal
          initialAddress={editingAddress}
          onSave={handleSaveAddress}
          onClose={() => {
            setAddressModalOpen(false);
            setEditingAddress(null);
          }}
        />
      )}

      {invoicePreviewOpen && invoicePreviewData && (
        <InvoicePreviewModal
          invoice={invoicePreviewData}
          onClose={() => setInvoicePreviewOpen(false)}
        />
      )}
    </main>
  );
}
