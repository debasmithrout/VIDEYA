import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { CollectionsDropsPage } from '@/pages/CollectionsDropsPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { HomepageEditorPage } from '@/pages/HomepageEditorPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { PreOrdersPage } from '@/pages/PreOrdersPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ReturnsPage } from '@/pages/ReturnsPage';
import { ShippingPage } from '@/pages/ShippingPage';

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
              <Route path="/shipping" element={<ShippingPage />} />
              <Route path="/returns" element={<ReturnsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AdminLayout>
        </BrowserRouter>
      </AdminStoreProvider>
    </AdminAuthProvider>
  );
}

export default App;
