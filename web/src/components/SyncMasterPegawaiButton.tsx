import { AlertTriangle, CheckCircle2, Info, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import type { SyncMasterPegawaiResult } from '../types/models';

interface SyncMasterPegawaiButtonProps {
  variant?: 'full' | 'compact';
  onSynced?: (result: SyncMasterPegawaiResult) => void;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }
}

export function SyncMasterPegawaiButton({
  variant = 'full',
  onSynced,
}: SyncMasterPegawaiButtonProps) {
  const { token } = useAuth();
  const { isSyncingMaster, lastSyncResult, lastSyncedAt, syncMasterPegawai } = useDashboard();

  const handleClick = async () => {
    if (!token || isSyncingMaster) return;
    try {
      const result = await syncMasterPegawai(token);
      onSynced?.(result);
    } catch {
      // Error sudah disimpan di DashboardContext.syncError
    }
  };

  const syncTime = formatSyncTime(lastSyncedAt);

  if (variant === 'compact') {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleClick}
          disabled={!token || isSyncingMaster}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-maritime-600 hover:bg-slate-50 hover:text-navy-900 disabled:opacity-50"
          title="Hapus cache server & tarik ulang data Master Pegawai terbaru dari Spreadsheet"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncingMaster ? 'animate-spin text-maritime-600' : ''}`} />
          <span>{isSyncingMaster ? 'Menyinkronkan...' : 'Sinkronkan Master'}</span>
        </button>
        {lastSyncResult && !isSyncingMaster && (
          <span
            className="hidden rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 sm:inline"
            title={`Sinkron terakhir pukul ${syncTime} WIB`}
          >
            ✓ {lastSyncResult.total_pegawai} peg.
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        id="btn-sync-master-pegawai"
        onClick={handleClick}
        disabled={!token || isSyncingMaster}
        className="btn-secondary py-2 text-xs disabled:opacity-60"
      >
        <RefreshCw className={`h-4 w-4 ${isSyncingMaster ? 'animate-spin text-maritime-600' : ''}`} />
        <span>{isSyncingMaster ? 'Menyinkronkan...' : 'Sinkronkan dari Spreadsheet'}</span>
      </button>
      {syncTime && (
        <span className="text-[11px] text-slate-400">Terakhir sinkron: {syncTime} WIB</span>
      )}
    </div>
  );
}

export function SyncMasterPegawaiBanner() {
  const { lastSyncResult, syncError, clearLastSyncResult } = useDashboard();

  if (!syncError && !lastSyncResult) return null;

  if (syncError) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-xl border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
          <span>{syncError}</span>
        </div>
        <button
          type="button"
          onClick={clearLastSyncResult}
          className="rounded p-1 text-overlap-500 hover:bg-overlap-100"
          aria-label="Tutup pesan error sinkronisasi"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (!lastSyncResult) return null;

  const nonaktifCount = Math.max(0, lastSyncResult.total_pegawai - lastSyncResult.aktif_pegawai);
  const syncTime = formatSyncTime(lastSyncResult.synced_at);

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div className="space-y-1">
            <p className="font-semibold">
              Sinkronisasi selesai ({syncTime} WIB) · {lastSyncResult.total_pegawai} pegawai (
              {lastSyncResult.aktif_pegawai} aktif
              {nonaktifCount > 0 ? `, ${nonaktifCount} nonaktif` : ''}) ·{' '}
              {lastSyncResult.total_unit} unit kerja
            </p>
            <p className="text-[11px] text-emerald-800">
              Perubahan terdeteksi:{' '}
              <strong>+{lastSyncResult.added_count} baru</strong> ·{' '}
              <strong>-{lastSyncResult.removed_count} dihapus</strong> ·{' '}
              <strong>{lastSyncResult.updated_count} diperbarui</strong>
              {lastSyncResult.server_cache_cleared
                ? ' · Cache server & browser dibersihkan.'
                : ' · Dimuat ulang dari browser.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={clearLastSyncResult}
          className="rounded p-1 text-emerald-600 hover:bg-emerald-100"
          aria-label="Tutup ringkasan sinkronisasi"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {lastSyncResult.notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <span>{lastSyncResult.notice}</span>
        </div>
      )}

      {lastSyncResult.anomalies.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Ditemukan {lastSyncResult.anomalies.length} anomali data pada tab <code>pegawai</code>{' '}
              Spreadsheet:
            </span>
          </div>
          <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-auto pl-5 text-[11px] text-amber-900">
            {lastSyncResult.anomalies.map((an, idx) => (
              <li key={`${an.jenis}-${an.row ?? idx}-${idx}`}>{an.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
