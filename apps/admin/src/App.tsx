import { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminAuthProvider, useAdminAuth } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { ActivityLogsPage } from '@/pages/ActivityLogsPage';
import { AdminLoginPage } from '@/pages/AdminLoginPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { CollectionsDropsPage } from '@/pages/CollectionsDropsPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DiscountsPage } from '@/pages/DiscountsPage';
import { HomepageEditorPage } from '@/pages/HomepageEditorPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { PreOrdersPage } from '@/pages/PreOrdersPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ReturnsPage } from '@/pages/ReturnsPage';
import { ReviewsPage } from '@/pages/ReviewsPage';
import { SellingGstPage } from '@/pages/SellingGstPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ShippingPage } from '@/pages/ShippingPage';
import { StaffRolesPage } from '@/pages/StaffRolesPage';

function AdminProtectedShell({ children }: { children: ReactNode }) {
  const { isAuthenticatedOrDevPreview, isCheckingSession } = useAdminAuth();

  if (isCheckingSession && !isAuthenticatedOrDevPreview) {
    return (
      <main className="min-h-screen bg-[#D8E2EB] text-[#134371] flex items-center justify-center p-6 font-mono text-xs uppercase tracking-[0.14em]">
        Verifying VIDEYA Admin Session...
      </main>
    );
  }

  if (!isAuthenticatedOrDevPreview) {
    return <Navigate to="/login" replace />;
  }

  return <AdminLayout>{children}</AdminLayout>;
}

export function App() {
  return (
    <AdminAuthProvider>
      <AdminStoreProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AdminLoginPage />} />
            <Route
              path="/*"
              element={
                <AdminProtectedShell>
                  <Routes>
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route path="/products" element={<ProductsPage />} />
                    <Route path="/inventory" element={<InventoryPage />} />
                    <Route path="/pre-orders" element={<PreOrdersPage />} />
                    <Route path="/collections" element={<CollectionsDropsPage />} />
                    <Route path="/homepage-editor" element={<HomepageEditorPage />} />
                    <Route path="/customers" element={<CustomersPage />} />
                    <Route path="/discounts" element={<DiscountsPage />} />
                    <Route path="/shipping" element={<ShippingPage />} />
                    <Route path="/returns" element={<ReturnsPage />} />
                    <Route path="/reviews" element={<ReviewsPage />} />
                    <Route path="/selling-gst" element={<SellingGstPage />} />
                    <Route path="/analytics" element={<AnalyticsPage />} />
                    <Route path="/staff" element={<StaffRolesPage />} />
                    <Route path="/activity-logs" element={<ActivityLogsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </AdminProtectedShell>
              }
            />
          </Routes>
        </BrowserRouter>
      </AdminStoreProvider>
    </AdminAuthProvider>
  );
}

export default App;
