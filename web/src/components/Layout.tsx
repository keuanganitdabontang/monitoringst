import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  ClipboardCheck,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  UserSquare2,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  matchPrefix?: string;
}

const PUBLIC_NAV: NavItem[] = [
  { to: '/', label: 'Beranda', icon: LayoutDashboard },
  { to: '/surat', label: 'Daftar Surat Tugas', icon: FileText, matchPrefix: '/surat' },
  { to: '/rekap', label: 'Rekap Personil', icon: Users, matchPrefix: '/personil' },
  { to: '/timeline', label: 'Timeline Penugasan', icon: CalendarRange },
  { to: '/statistik', label: 'Statistik', icon: BarChart3 },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin/input', label: 'Input / Upload PDF', icon: FilePlus2 },
  { to: '/admin/pembayaran', label: 'Uji Pembayaran', icon: ClipboardCheck, matchPrefix: '/admin/pembayaran' },
  { to: '/admin/ketidakhadiran', label: 'Cuti & Dinas Luar', icon: CalendarOff },
  { to: '/admin/libur', label: 'Hari Libur', icon: CalendarDays },
  { to: '/admin/pegawai', label: 'Master Pegawai', icon: UserSquare2 },
];

export function Layout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const isAltActive =
      item.matchPrefix &&
      location.pathname.startsWith(item.matchPrefix) &&
      item.to !== location.pathname;

    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        onClick={() => setMobileOpen(false)}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
            isActive || isAltActive
              ? 'bg-navy-800 text-white shadow-sm'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{item.label}</span>
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-maritime-600 text-sm font-bold text-white shadow-inner">
          IT
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-white">Monitoring ST</p>
          <p className="truncate text-[11px] text-slate-300">Inspektorat Kota Bontang</p>
        </div>
        <button
          type="button"
          className="ml-auto rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navigasi utama">
        <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Dashboard Publik
        </p>
        {PUBLIC_NAV.map(renderNavLink)}

        <div className="my-4 border-t border-white/10 pt-4">
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Pengelolaan
          </p>
          {isAdmin ? (
            <>
              {ADMIN_NAV.map(renderNavLink)}
              <button
                type="button"
                id="btn-admin-logout"
                onClick={handleLogout}
                className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-200 transition-colors hover:bg-red-500/15 hover:text-red-100"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Keluar Admin</span>
              </button>
            </>
          ) : (
            <NavLink
              to="/admin"
              id="nav-admin-login"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-navy-800 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Panel Admin</span>
            </NavLink>
          )}
        </div>
      </nav>

      <div className="border-t border-white/10 px-4 py-3 text-[11px] text-slate-300">
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Mode Data</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              apiClient.isMock
                ? 'bg-amber-400/15 text-amber-200'
                : 'bg-emerald-400/15 text-emerald-200'
            }`}
          >
            {apiClient.isMock ? 'Mock Lokal' : 'Apps Script'}
          </span>
        </div>
        {isAdmin && (
          <div className="mt-2 flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Sesi Admin Aktif</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] lg:flex">
      {/* Sidebar desktop */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[85vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        {/* Topbar mobile */}
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            id="btn-mobile-menu"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            aria-label="Buka menu navigasi"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-navy-900">Monitoring Surat Tugas</p>
            <p className="truncate text-[11px] text-slate-500">Inspektorat Daerah Kota Bontang</p>
          </div>
          {isAdmin && (
            <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              Admin
            </span>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </main>

        <footer className="border-t border-slate-200/80 bg-white px-4 py-3 text-center text-xs text-slate-500 sm:px-6 lg:px-8">
          Sistem Monitoring Surat Tugas · Inspektorat Daerah Kota Bontang · Zona waktu Asia/Jakarta
        </footer>
      </div>
    </div>
  );
}
