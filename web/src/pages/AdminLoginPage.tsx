import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';

export function AdminLoginPage() {
  const { isAdmin, login } = useAuth();
  const { invalidate } = useDashboard();
  const navigate = useNavigate();

  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  useEffect(() => {
    if (isAdmin) {
      navigate('/admin/input', { replace: true });
    }
  }, [isAdmin, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!pin.trim()) {
      setError('Masukkan PIN admin.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(pin.trim());
      if (!res.ok) {
        setError(res.error || 'PIN salah.');
        setPin('');
        return;
      }
      navigate('/admin/input', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDemo = async () => {
    apiClient.resetMockDb();
    await invalidate();
    setError('');
    setResetMsg('Data demo dan penghitung kunci PIN berhasil direset ke kondisi awal.');
  };

  return (
    <div className="mx-auto max-w-md py-8 sm:py-14">
      <div className="card overflow-hidden">
        <div className="bg-navy-900 px-6 py-6 text-white">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-maritime-600/90">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight">Panel Admin</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Masukkan PIN bersama untuk menginput, mengunggah PDF, merevisi, atau mengelola master pegawai.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-overlap-200 bg-overlap-50 px-3 py-2.5 text-xs text-overlap-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
              <span>{error}</span>
            </div>
          )}

          {resetMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {resetMsg}
            </div>
          )}

          <div>
            <label htmlFor="admin-pin-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
              PIN Admin Bersama
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="admin-pin-input"
                type="password"
                autoComplete="current-password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan PIN..."
                className="input-field pl-9 font-mono tracking-widest"
                autoFocus
                required
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Sesi berlaku 8 jam. Salah 5 kali berturut-turut akan mengunci login selama 15 menit.
            </p>
          </div>

          <button type="submit" id="btn-admin-login-submit" disabled={submitting} className="btn-primary w-full py-2.5">
            {submitting ? 'Memverifikasi...' : 'Masuk ke Panel Admin'}
          </button>
        </form>

        {apiClient.isMock && (
          <div className="border-t border-slate-100 bg-amber-50/70 px-6 py-4 text-xs text-amber-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">Mode Mock Lokal</p>
                <p className="mt-0.5 text-amber-800">
                  PIN demo: <code className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono font-bold">123456</code>
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Demo
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
