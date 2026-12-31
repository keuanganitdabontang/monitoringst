import { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarOff,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { KetidakhadiranModal } from '../components/KetidakhadiranModal';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { formatRentangTanggal, isoToUtcDay, isValidIsoDate } from '../domain/tanggal';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { KategoriKetidakhadiran, Ketidakhadiran } from '../types/models';

function hitungDurasiHari(mulai: string, selesai: string): number {
  if (!isValidIsoDate(mulai) || !isValidIsoDate(selesai)) return 0;
  const diff = isoToUtcDay(selesai) - isoToUtcDay(mulai) + 1;
  return diff > 0 ? diff : 0;
}

export function AdminKetidakhadiranPage() {
  const { isAdmin, token } = useAuth();
  const { data: dashboardData, pegawaiById } = useDashboard();
  const { data: pembayaranData, isLoading, isError, error, refetch, invalidatePembayaran } =
    useAdminPembayaran();

  const [search, setSearch] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<'ALL' | KategoriKetidakhadiran>('ALL');
  const [tahunFilter, setTahunFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Ketidakhadiran | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Ketidakhadiran | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const records = pembayaranData?.ketidakhadiran ?? [];
  const pegawaiList = dashboardData?.pegawai ?? [];

  const tahunOptions = useMemo(() => {
    const years = new Set<string>();
    for (const r of records) {
      if (r.tanggal_mulai.length >= 4) years.add(r.tanggal_mulai.slice(0, 4));
      if (r.tanggal_selesai.length >= 4) years.add(r.tanggal_selesai.slice(0, 4));
    }
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...records]
      .filter((r) => {
        if (kategoriFilter !== 'ALL' && r.kategori !== kategoriFilter) return false;
        if (tahunFilter !== 'ALL') {
          const matchStart = r.tanggal_mulai.startsWith(tahunFilter);
          const matchEnd = r.tanggal_selesai.startsWith(tahunFilter);
          if (!matchStart && !matchEnd) return false;
        }
        if (!q) return true;
        const peg = pegawaiById.get(r.id_pegawai);
        const hay = [
          r.id_pegawai,
          peg?.nama ?? '',
          peg?.nama_lengkap ?? '',
          r.jenis,
          r.nomor_referensi,
          r.keterangan,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.tanggal_mulai.localeCompare(a.tanggal_mulai) || a.id_pegawai.localeCompare(b.id_pegawai));
  }, [records, kategoriFilter, tahunFilter, search, pegawaiById]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const handleDelete = async () => {
    if (!token || !confirmDelete) return;
    setDeleting(true);
    setBanner(null);
    try {
      const res = await apiClient.deleteKetidakhadiran(token, confirmDelete.id);
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal menghapus data ketidakhadiran.',
        });
        return;
      }
      await invalidatePembayaran();
      setBanner({ type: 'success', message: 'Data cuti / dinas luar berhasil dihapus.' });
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const countCuti = records.filter((r) => r.kategori === 'cuti').length;
  const countDl = records.filter((r) => r.kategori === 'dinas_luar').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-navy-900 sm:text-2xl">
            <CalendarOff className="h-6 w-6 text-maritime-600" />
            <span>Data Cuti &amp; Dinas Luar Kota</span>
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Data khusus Admin sebagai pengurang otomatis saat Uji Pembayaran Hari Netto. Tidak ditampilkan di dashboard publik.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="btn-primary text-xs"
        >
          <Plus className="h-4 w-4" />
          Tambah Cuti / Dinas Luar
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-overlap-200 bg-overlap-50 text-overlap-700'
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-[11px] font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {isError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Gagal memuat data ketidakhadiran</p>
            <p className="mt-0.5">{error?.message}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-2 font-semibold underline"
            >
              Coba muat ulang
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Total Catatan
          </p>
          <p className="mt-1 text-2xl font-bold text-navy-900 tabular-nums">{records.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
            Cuti / Izin
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{countCuti}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-maritime-600">
            Dinas Luar Kota
          </p>
          <p className="mt-1 text-2xl font-bold text-maritime-700 tabular-nums">{countDl}</p>
        </div>
      </div>

      {/* Filter */}
      <div className="card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIP, nama, nomor surat, keterangan..."
              className="input-field pl-9 text-xs"
            />
          </div>
          <select
            value={kategoriFilter}
            onChange={(e) => setKategoriFilter(e.target.value as 'ALL' | KategoriKetidakhadiran)}
            className="input-field text-xs"
          >
            <option value="ALL">Semua Kategori</option>
            <option value="cuti">Cuti / Izin</option>
            <option value="dinas_luar">Dinas Luar Kota</option>
          </select>
          <select
            value={tahunFilter}
            onChange={(e) => setTahunFilter(e.target.value)}
            className="input-field text-xs"
          >
            <option value="ALL">Semua Tahun</option>
            {tahunOptions.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabel */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Pegawai</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Jenis &amp; Referensi</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3 text-right">Durasi</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="w-28 px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Memuat data cuti &amp; dinas luar...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data cuti atau dinas luar kota yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const peg = pegawaiById.get(item.id_pegawai);
                  const durasi = hitungDurasiHari(item.tanggal_mulai, item.tanggal_selesai);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900">
                          {peg?.nama_lengkap || peg?.nama || '(Tidak ditemukan di Master)'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.id_pegawai}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            item.kategori === 'dinas_luar'
                              ? 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200'
                          }`}
                        >
                          {item.kategori === 'dinas_luar' ? 'Dinas Luar' : 'Cuti'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{item.jenis}</p>
                        {item.nomor_referensi && (
                          <p className="font-mono text-[11px] text-slate-500">
                            {item.nomor_referensi}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800 tabular-nums">
                        {formatRentangTanggal(item.tanggal_mulai, item.tanggal_selesai)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-navy-900 tabular-nums">
                        {durasi} hr
                      </td>
                      <td className="max-w-xs px-4 py-3 text-slate-600">
                        {item.keterangan || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(item);
                              setModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy-900"
                            title="Edit"
                            aria-label="Edit data"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(item)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-overlap-50 hover:text-overlap-700"
                            title="Hapus"
                            aria-label="Hapus data"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <KetidakhadiranModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSuccess={async () => {
          await invalidatePembayaran();
          setBanner({
            type: 'success',
            message: editing
              ? 'Perubahan data cuti / dinas luar berhasil disimpan.'
              : 'Data cuti / dinas luar baru berhasil ditambahkan.',
          });
        }}
        pegawaiList={pegawaiList}
        editing={editing}
      />

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Hapus Data Ketidakhadiran?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Catatan <strong>{confirmDelete.jenis}</strong> untuk{' '}
              <strong>
                {pegawaiById.get(confirmDelete.id_pegawai)?.nama_lengkap ||
                  confirmDelete.id_pegawai}
              </strong>{' '}
              ({formatRentangTanggal(confirmDelete.tanggal_mulai, confirmDelete.tanggal_selesai)})
              akan dihapus permanen dari Google Sheet.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="btn-danger text-xs"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
