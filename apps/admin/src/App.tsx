import { Component, ErrorInfo, ReactNode, Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminAuthProvider, useAdminAuth } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { AdminThemeProvider } from '@/context/AdminThemeContext';
import { AdminLoginPage } from '@/pages/AdminLoginPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { SellingGstPage } from '@/pages/SellingGstPage';
import { ModuleLoadingSkeleton } from '@/components/common/CommercePrimitives';

const LazyCollectionsDropsPage = lazy(() =>
  import('@/pages/CollectionsDropsPage').then((m) => ({ default: m.CollectionsDropsPage }))
);
const LazyPreOrdersPage = lazy(() =>
  import('@/pages/PreOrdersPage').then((m) => ({ default: m.PreOrdersPage }))
);
const LazyDiscountsPage = lazy(() =>
  import('@/pages/DiscountsPage').then((m) => ({ default: m.DiscountsPage }))
);
const SupportDesk = lazy(() => import('@/pages/SupportDesk').then(m => ({ default: m.SupportDesk })));
const Customization = lazy(() => import('@/pages/CustomizationPage').then(m => ({ default: m.CustomizationPage })));
const LazyHomepageEditorPage = lazy(() =>
  import('@/pages/HomepageEditorPage').then((m) => ({ default: m.HomepageEditorPage }))
);

const LazyCustomersPage = lazy(() =>
  import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const LazyShippingPage = lazy(() =>
  import('@/pages/ShippingPage').then((m) => ({ default: m.ShippingPage }))
);
const LazyReturnsPage = lazy(() =>
  import('@/pages/ReturnsPage').then((m) => ({ default: m.ReturnsPage }))
);
const LazyReviewsPage = lazy(() =>
  import('@/pages/ReviewsPage').then((m) => ({ default: m.ReviewsPage }))
);
const LazyStaffRolesPage = lazy(() =>
  import('@/pages/StaffRolesPage').then((m) => ({ default: m.StaffRolesPage }))
);
const LazyActivityLogsPage = lazy(() =>
  import('@/pages/ActivityLogsPage').then((m) => ({ default: m.ActivityLogsPage }))
);
const LazySettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function AdminProtectedShell({ children }: { children: ReactNode }) {
  const { isAuthenticatedOrDevPreview, isCheckingSession } = useAdminAuth();

  if (isCheckingSession && !isAuthenticatedOrDevPreview) {
    return (
      <main className="min-h-screen bg-[#F5F7FA] text-[#111827] flex items-center justify-center p-6 font-mono text-xs uppercase tracking-[0.14em]">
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
        <main className="min-h-screen bg-[#F5F7FA] text-[#111827] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-[12px] p-8 text-center space-y-4 shadow-sm">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#DC2626]">
              ADMIN CONSOLE RECOVERY
            </p>
            <h1 className="font-editorial text-2xl font-bold">View Encountered an Error</h1>
            <p className="text-xs text-[#64748B]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 bg-[#0A84FF] hover:bg-[#0066CC] text-white font-semibold text-xs rounded-[8px] cursor-pointer"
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
    <AdminThemeProvider>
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
                    <Route
                      path="/pre-orders"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyPreOrdersPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/collections"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyCollectionsDropsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/support" element={<Suspense fallback={<ModuleLoadingSkeleton rows={2} />}><SupportDesk /></Suspense>} />
                    <Route path="/customization" element={<Suspense fallback={<ModuleLoadingSkeleton rows={5} />}><Customization /></Suspense>} />
                    <Route path="/homepage-editor"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyHomepageEditorPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/customers"
                      element={
                        <Suspense
                          fallback={
                            <div className="p-6 font-mono text-xs text-[#64748B]">
                              Loading Customer Intelligence...
                            </div>
                          }
                        >
                          <LazyCustomersPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/loyalty"
                      element={
                        <Suspense
                          fallback={
                            <div className="p-6 font-mono text-xs text-[#64748B]">
                              Loading VIP &amp; Loyalty Center...
                            </div>
                          }
                        >
                          <LazyCustomersPage initialTab="loyalty" />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/discounts"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyDiscountsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/shipping"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyShippingPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/returns"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyReturnsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/reviews"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyReviewsPage />
                        </Suspense>
                      }
                    />
                    <Route path="/selling-gst" element={<SellingGstPage />} />
                    <Route path="/analytics" element={<AnalyticsPage />} />
                    <Route
                      path="/staff"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyStaffRolesPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/activity-logs"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazyActivityLogsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/settings"
                      element={
                        <Suspense fallback={<ModuleLoadingSkeleton rows={5} />}>
                          <LazySettingsPage />
                        </Suspense>
                      }
                    />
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
    </AdminThemeProvider>
  );
}

export default App;
