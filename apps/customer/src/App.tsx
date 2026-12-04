import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { StorefrontDrawers } from '@/components/layout/StorefrontDrawers';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { AuthPage } from '@/pages/AuthPage';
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
