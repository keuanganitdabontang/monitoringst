import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { DashboardProvider } from './context/DashboardContext';
import { AdminEditPage } from './pages/AdminEditPage';
import { AdminHariLiburPage } from './pages/AdminHariLiburPage';
import { AdminInputPage } from './pages/AdminInputPage';
import { AdminKetidakhadiranPage } from './pages/AdminKetidakhadiranPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminPegawaiPage } from './pages/AdminPegawaiPage';
import { AdminPembayaranListPage } from './pages/AdminPembayaranListPage';
import { AdminUjiPembayaranDetailPage } from './pages/AdminUjiPembayaranDetailPage';
import { BerandaPage } from './pages/BerandaPage';
import { DaftarSuratPage } from './pages/DaftarSuratPage';
import { DetailPersonilPage } from './pages/DetailPersonilPage';
import { DetailSuratPage } from './pages/DetailSuratPage';
import { RekapPersonilPage } from './pages/RekapPersonilPage';
import { StatistikPage } from './pages/StatistikPage';
import { TimelinePage } from './pages/TimelinePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <DashboardProvider>
            <Layout>
              <Routes>
                <Route path="/" element={<BerandaPage />} />
                <Route path="/surat" element={<DaftarSuratPage />} />
                <Route path="/surat/:id" element={<DetailSuratPage />} />
                <Route path="/rekap" element={<RekapPersonilPage />} />
                <Route path="/personil/:id" element={<DetailPersonilPage />} />
                <Route path="/timeline" element={<TimelinePage />} />
                <Route path="/statistik" element={<StatistikPage />} />
                <Route path="/admin" element={<AdminLoginPage />} />
                <Route path="/admin/input" element={<AdminInputPage />} />
                <Route path="/admin/edit/:id" element={<AdminEditPage />} />
                <Route path="/admin/pegawai" element={<AdminPegawaiPage />} />
                <Route path="/admin/pembayaran" element={<AdminPembayaranListPage />} />
                <Route path="/admin/pembayaran/:id" element={<AdminUjiPembayaranDetailPage />} />
                <Route path="/admin/ketidakhadiran" element={<AdminKetidakhadiranPage />} />
                <Route path="/admin/libur" element={<AdminHariLiburPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </DashboardProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
