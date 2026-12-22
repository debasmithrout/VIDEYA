import { SupportCenter } from '@/pages/account/SupportCenter';
import { BrandLoad, Confirmations } from '@/components/common/Feedback';
import { Component, ErrorInfo, ReactNode, Suspense, lazy, useEffect, useRef } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from '@/components/layout/Footer';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { Navbar } from '@/components/layout/Navbar';
import { StorefrontDrawers } from '@/components/layout/StorefrontDrawers';
import { CustomerAuthProvider, useCustomerAuth } from '@/context/CustomerAuthContext';
import { StorefrontProvider, useStorefront } from '@/context/StorefrontContext';
import { ThemeProvider } from '@/context/ThemeContext';
import {
  CustomerSettingsPage,
  CustomerVipPlaceholderPage,
} from '@/pages/account/AccountSubSectionPage';
import { CustomerAccountPage } from '@/pages/account/CustomerAccountPage';
import { CustomerOrdersPage } from '@/pages/account/CustomerOrdersPage';
import { CustomerWishlistPage } from '@/pages/account/CustomerWishlistPage';
import {
  addCustomerWishlistItem,
  mergeGuestWishlist,
  removeCustomerWishlistItem,
} from '@/services/wishlistService';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { CollectionPage } from '@/pages/CollectionPage';
import { HomePage } from '@/pages/HomePage';
import { LookbookPage } from '@/pages/LookbookPage';

const AuthPage = lazy(() => import('@/pages/AuthPage').then(m => ({ default: m.AuthPage })));
const CheckoutPage = lazy(() => import('@/pages/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage').then(m => ({ default: m.ProductDetailPage })));
const PoliciesPage = lazy(() => import('@/pages/PoliciesPage').then(m => ({ default: m.PoliciesPage })));
const CustomerOrderDetailPage = lazy(() => import('@/pages/account/CustomerOrderDetailPage').then(m => ({ default: m.CustomerOrderDetailPage })));
const CustomerReturnsPage = lazy(() => import('@/pages/account/CustomerReturnsPage').then(m => ({ default: m.CustomerReturnsPage })));
const AccountReviewsPage = lazy(() => import('@/pages/account/AccountReviewsPage').then(m => ({ default: m.AccountReviewsPage })));
const CustomerAddressesPage = lazy(() => import('@/pages/account/CustomerAddressesPage').then(m => ({ default: m.CustomerAddressesPage })));

function AuthSessionSyncBridge() {
  const { user, isAuthenticated, isDevPreview } = useCustomerAuth();
  const { wishlistIds, setWishlistFromServer, refreshServerCart } = useStorefront();
  const syncedUserIdRef = useRef<string | null>(null);
  const wishlistMergedRef = useRef<boolean>(false);
  const prevWishlistRef = useRef<Set<string>>(new Set(wishlistIds));
  const lastCartFocusSyncRef = useRef<number>(0);
  const wishlistRef = useRef(wishlistIds);
  wishlistRef.current = wishlistIds;

  useEffect(() => {
    if (!isAuthenticated || isDevPreview || !user?.id) {
      if (!isAuthenticated) {
        syncedUserIdRef.current = null;
        wishlistMergedRef.current = false;
      }
      return;
    }
    if (syncedUserIdRef.current === user.id) return;
    syncedUserIdRef.current = user.id;
    wishlistMergedRef.current = false;

    let active = true;
    if (V1_CUSTOMER_SCOPE.enableWishlistDbSync) {
      void mergeGuestWishlist(wishlistRef.current).then((res) => {
        if (!active) return;
        if (res.synced) {
          prevWishlistRef.current = new Set(res.productIds);
          setWishlistFromServer(res.productIds, res.products);
        } else {
          prevWishlistRef.current = new Set(wishlistRef.current);
        }
        wishlistMergedRef.current = true;
      });
    } else {
      prevWishlistRef.current = new Set(wishlistRef.current);
      wishlistMergedRef.current = false;
    }
    return () => {
      active = false;
    };
  }, [isAuthenticated, isDevPreview, user?.id, setWishlistFromServer]);

  // Cross-session freshness on tab focus / visibility return (throttled)
  useEffect(() => {
    if (!isAuthenticated || isDevPreview || !user?.id || !refreshServerCart) return;
    const syncOnReturn = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastCartFocusSyncRef.current < 4000) return;
      lastCartFocusSyncRef.current = now;
      void refreshServerCart();
    };
    window.addEventListener('focus', syncOnReturn);
    document.addEventListener('visibilitychange', syncOnReturn);
    return () => {
      window.removeEventListener('focus', syncOnReturn);
      document.removeEventListener('visibilitychange', syncOnReturn);
    };
  }, [isAuthenticated, isDevPreview, user?.id, refreshServerCart]);

  useEffect(() => {
    if (
      !V1_CUSTOMER_SCOPE.enableWishlistDbSync ||
      !isAuthenticated ||
      isDevPreview ||
      !user?.id ||
      !wishlistMergedRef.current
    ) {
      prevWishlistRef.current = new Set(wishlistIds);
      return;
    }

    const prevSet = prevWishlistRef.current;
    const nextSet = new Set(wishlistIds);
    prevWishlistRef.current = nextSet;

    wishlistIds.forEach((id) => {
      if (!prevSet.has(id)) {
        void addCustomerWishlistItem(id);
      }
    });
    prevSet.forEach((id) => {
      if (!nextSet.has(id)) {
        void removeCustomerWishlistItem(id);
      }
    });
  }, [wishlistIds, isAuthenticated, isDevPreview, user?.id]);

  return null;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const targetId = hash.replace(/^#/, '');
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

class CustomerErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected interface error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('VIDEYA Customer ErrorBoundary:', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[var(--color-ice-blue)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[var(--border-strong)] rounded-arch p-8 text-center space-y-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-fuchsia)]">
              VIEW RECOVERY // RUNTIME ERROR
            </p>
            <h1 className="editorial-heading text-2xl font-bold text-[var(--color-deep-blue)] uppercase">
              Something Went Wrong
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase rounded-arch cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  return (
    <main className="min-h-[70vh] bg-[var(--color-ice-blue)] flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-[var(--border-subtle)] rounded-arch p-8 sm:p-10 text-center space-y-4">
        <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">404 // PAGE NOT FOUND</p>
        <h1 className="editorial-heading text-3xl font-bold text-[var(--color-deep-blue)] uppercase">
          Archive Route Unavailable
        </h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          The requested VIDEYA storefront path could not be found. Explore our active collections or return to the main editorial feed.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/"
            className="px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Back to Home
          </Link>
          <Link
            to="/collections/all"
            className="px-5 py-2.5 border border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] font-mono text-xs uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Browse Collections
          </Link>
        </div>
      </div>
    </main>
  );
}

function RequireCustomerAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { isAuthenticated, isCheckingSession } = useCustomerAuth();

  if (isCheckingSession && !isAuthenticated) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] flex items-center justify-center p-6 font-mono text-xs uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
        <BrandLoad label="Verifying client session" />
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
    <BrowserRouter>
      <CustomerAuthProvider>
        <StorefrontProvider>
          <Confirmations>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-ivory text-[var(--ink-primary)]">
            <Navbar />
            <div className="flex-1">
              <CustomerErrorBoundary>
              <Suspense fallback={<main className="py-20"><BrandLoad label="Loading page" /></main>}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/men" element={<HomePage />} />
                <Route path="/login" element={<AuthPage initialMode="customer-login" />} />
                <Route path="/register" element={<AuthPage initialMode="customer-register" />} />
                <Route path="/forgot-password" element={<AuthPage initialMode="customer-forgot" />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/checkout/payment-return" element={<CheckoutPage />} />
                <Route
                  path="/account"
                  element={
                    <RequireCustomerAuth>
                      <CustomerAccountPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/support" element={<RequireCustomerAuth><SupportCenter /></RequireCustomerAuth>} />
                <Route path="/account/orders"
                  element={
                    <RequireCustomerAuth>
                      <CustomerOrdersPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/orders/:orderId"
                  element={
                    <RequireCustomerAuth>
                      <CustomerOrderDetailPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/wishlist"
                  element={
                    <RequireCustomerAuth>
                      <CustomerWishlistPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/addresses"
                  element={
                    <RequireCustomerAuth>
                      <CustomerAddressesPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/reviews"
                  element={
                    <RequireCustomerAuth>
                      <AccountReviewsPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/returns"
                  element={
                    <RequireCustomerAuth>
                      <CustomerReturnsPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/vip"
                  element={
                    <RequireCustomerAuth>
                      <CustomerVipPlaceholderPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/settings"
                  element={
                    <RequireCustomerAuth>
                      <CustomerSettingsPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/collections/all"
                element={<CollectionPage collectionKey="all" />}
              />
              <Route
                path="/men-all-products"
                element={<CollectionPage collectionKey="men" />}
              />
              <Route
                path="/collections/new-drops"
                element={<CollectionPage collectionKey="new-drops" />}
              />
              <Route
                path="/collections/tailoring"
                element={<CollectionPage collectionKey="tailoring" />}
              />
              <Route
                path="/collections/streetwear"
                element={<CollectionPage collectionKey="streetwear" />}
              />
              <Route
                path="/collections/deals"
                element={<CollectionPage collectionKey="deals" />}
              />
              <Route
                path="/collections/winterwear"
                element={<CollectionPage collectionKey="winterwear" />}
              />
              <Route path="/lookbook" element={<LookbookPage />} />
              <Route path="/products/:slug" element={<ProductDetailPage />} />
              <Route path="/policies" element={<PoliciesPage />} />
              <Route path="*" element={<NotFoundPage />} />
              </Routes>
              </Suspense>
              </CustomerErrorBoundary>
          </div>
            <Footer />
            <MobileBottomNav />
            <StorefrontDrawers />
            <AuthSessionSyncBridge />
          </div>
          </Confirmations>
        </StorefrontProvider>
      </CustomerAuthProvider>
    </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
