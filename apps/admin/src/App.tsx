import { Component, ErrorInfo, ReactNode } from 'react';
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

class AdminErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected Admin UI error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('VIDEYA Admin ErrorBoundary:', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#D8E2EB] text-[#134371] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[var(--border-strong)] rounded-arch p-8 text-center space-y-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#DB0D75]">
              ADMIN CONSOLE RECOVERY
            </p>
            <h1 className="font-editorial text-2xl font-bold uppercase">View Encountered an Error</h1>
            <p className="text-xs text-[var(--ink-secondary)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
            >
              Reload Admin Console
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AdminErrorBoundary>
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
    </AdminErrorBoundary>
  );
}

export default App;
