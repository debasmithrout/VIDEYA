import { ReactNode, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { StorefrontDrawers } from '@/components/layout/StorefrontDrawers';
import { CustomerAuthProvider, useCustomerAuth } from '@/context/CustomerAuthContext';
import { StorefrontProvider } from '@/context/StorefrontContext';
import {
  CustomerReturnsPlaceholderPage,
  CustomerSettingsPage,
  CustomerVipPlaceholderPage,
} from '@/pages/account/AccountSubSectionPage';
import { AccountReviewsPage } from '@/pages/account/AccountReviewsPage';
import { CustomerAccountPage } from '@/pages/account/CustomerAccountPage';
import { CustomerAddressesPage } from '@/pages/account/CustomerAddressesPage';
import { CustomerOrderDetailPage } from '@/pages/account/CustomerOrderDetailPage';
import { CustomerOrdersPage } from '@/pages/account/CustomerOrdersPage';
import { AuthPage } from '@/pages/AuthPage';
import { CheckoutPage } from '@/pages/CheckoutPage';
import { CollectionPage } from '@/pages/CollectionPage';
import { HomePage } from '@/pages/HomePage';
import { LookbookPage } from '@/pages/LookbookPage';
import { PoliciesPage } from '@/pages/PoliciesPage';
import { ProductDetailPage } from '@/pages/ProductDetailPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function RequireCustomerAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { isAuthenticated, isCheckingSession } = useCustomerAuth();

  if (isCheckingSession && !isAuthenticated) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] flex items-center justify-center p-6 font-mono text-xs uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
        Verifying Client Session...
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
    <BrowserRouter>
      <CustomerAuthProvider>
        <StorefrontProvider>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-ivory text-[var(--ink-primary)]">
            <Navbar />
            <div className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/men" element={<HomePage />} />
                <Route path="/login" element={<AuthPage initialMode="customer-login" />} />
                <Route path="/register" element={<AuthPage initialMode="customer-register" />} />
                <Route path="/forgot-password" element={<AuthPage initialMode="customer-forgot" />} />
                <Route path="/admin-access" element={<AuthPage initialMode="admin-gateway" />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route
                  path="/account"
                  element={
                    <RequireCustomerAuth>
                      <CustomerAccountPage />
                    </RequireCustomerAuth>
                  }
                />
                <Route
                  path="/account/orders"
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
                      <CustomerReturnsPlaceholderPage />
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
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
            <Footer />
            <StorefrontDrawers />
          </div>
        </StorefrontProvider>
      </CustomerAuthProvider>
    </BrowserRouter>
  );
}

export default App;
