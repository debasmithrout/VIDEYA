import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { ActivityLogsPage } from '@/pages/ActivityLogsPage';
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
import { SettingsPage } from '@/pages/SettingsPage';
import { ShippingPage } from '@/pages/ShippingPage';
import { StaffRolesPage } from '@/pages/StaffRolesPage';

export function App() {
  return (
    <AdminAuthProvider>
      <AdminStoreProvider>
        <BrowserRouter>
          <AdminLayout>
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
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/staff" element={<StaffRolesPage />} />
              <Route path="/activity-logs" element={<ActivityLogsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AdminLayout>
        </BrowserRouter>
      </AdminStoreProvider>
    </AdminAuthProvider>
  );
}

export default App;
