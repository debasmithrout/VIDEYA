import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { DashboardPage } from '@/pages/DashboardPage';

export function App() {
  return (
    <AdminAuthProvider>
      <AdminStoreProvider>
        <BrowserRouter>
          <AdminLayout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AdminLayout>
        </BrowserRouter>
      </AdminStoreProvider>
    </AdminAuthProvider>
  );
}

export default App;
