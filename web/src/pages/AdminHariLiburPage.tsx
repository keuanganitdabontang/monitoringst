import { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  DownloadCloud,
  Info,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { DateInput } from '../components/DateInput';
import { useAuth } from '../context/AuthContext';
import { LIBUR_NASIONAL_2026 } from '../domain/liburPresets';
import {
  formatTanggalDmy,
  isoToUtcDay,
  isValidIsoDate,
  NAMA_HARI_PENDEK,
  utcDayOfWeek,
} from '../domain/tanggal';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { JenisHariLibur } from '../types/models';

export function AdminHariLiburPage() {
  const { isAdmin, token } = useAuth();
  const { data: pembayaranData, isLoading, isError, error, refetch, invalidatePembayaran } =
    useAdminPembayaran();

  const [tahunFilter, setTahunFilter] = useState<string>('ALL');
  const [newTanggal, setNewTanggal] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newJenis, setNewJenis] = useState<JenisHariLibur>('libur_nasional');
  const [saving, setSaving] = useState(false);
  const [loadingPreset, setLoadingPreset] = useState(false);
  const [deletingTanggal, setDeletingTanggal] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const records = pembayaranData?.hari_libur ?? [];

  const tahunOptions = useMemo(() => {
    const years = new Set<string>(['2026']);
    for (const h of records) {
      if (h.tanggal.length >= 4) years.add(h.tanggal.slice(0, 4));
    }
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [records]);

  const filtered = useMemo(() => {
    return [...records]
      .filter((h) => (tahunFilter === 'ALL' ? true : h.tanggal.startsWith(tahunFilter)))
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }, [records, tahunFilter]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const handleLoadPreset2026 = async () => {
    if (!token) return;
    setLoadingPreset(true);
    setBanner(null);
    try {
      const res = await apiClient.saveHariLiburBulk(token, LIBUR_NASIONAL_2026);
      if (!res.ok || !res.data) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal memuat preset libur nasional 2026.',
        });
        return;
      }
      await invalidatePembayaran();
      setBanner({
        type: 'success',
        message: `Preset 2026 selesai dimuat: ${res.data.added.length} tanggal ditambahkan, ${res.data.skipped.length} sudah ada sebelumnya. Harap tetap verifikasi sesuai SKB 3 Menteri terbaru.`,
      });
    } finally {
      setLoadingPreset(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBanner(null);
    if (!isValidIsoDate(newTanggal)) {
      setBanner({ type: 'error', message: 'Isi tanggal libur yang valid (dd/mm/yyyy).' });
      return;
    }
    if (!newNama.trim()) {
      setBanner({ type: 'error', message: 'Nama hari libur wajib diisi.' });
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.saveHariLibur(token, {
        tanggal: newTanggal,
        nama: newNama.trim(),
        jenis: newJenis,
      });
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal menyimpan hari libur.',
        });
        return;
      }
      await invalidatePembayaran();
      setNewTanggal('');
      setNewNama('');
      setBanner({
        type: 'success',
        message: `Hari libur tanggal ${formatTanggalDmy(newTanggal)} berhasil disimpan.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tanggal: string) => {
    if (!token) return;
    setDeletingTanggal(tanggal);
    setBanner(null);
    try {
      const res = await apiClient.deleteHariLibur(token, tanggal);
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal menghapus hari libur.',
        });
        return;
      }
      await invalidatePembayaran();
      setBanner({
        type: 'success',
        message: `Hari libur ${formatTanggalDmy(tanggal)} berhasil dihapus.`,
      });
    } finally {
      setDeletingTanggal(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-navy-900 sm:text-2xl">
            <CalendarDays className="h-6 w-6 text-maritime-600" />
            <span>Kalender Hari Libur &amp; Cuti Bersama</span>
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Referensi khusus Admin untuk pemotongan otomatis pada Uji Pembayaran. Tidak ditampilkan di dashboard publik.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadPreset2026}
          disabled={loadingPreset}
          className="btn-secondary border-maritime-300 bg-maritime-50 text-xs font-semibold text-maritime-800 hover:bg-maritime-100"
        >
          <DownloadCloud className="h-4 w-4" />
          {loadingPreset ? 'Memuat Preset...' : 'Muat Libur Nasional 2026'}
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <p>
          Hari libur &amp; cuti bersama hanya memotong otomatis pada surat tugas bersatuan{' '}
          <strong>hari kerja</strong>. Pada surat tugas bersatuan <strong>hari kalender</strong>,
          tanggal libur tidak dipotong otomatis (tetap dapat disesuaikan manual oleh Admin per tanggal).
        </p>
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
            <p className="font-semibold">Gagal memuat daftar hari libur</p>
            <p className="mt-0.5">{error?.message}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 font-semibold underline">
              Coba muat ulang
            </button>
          </div>
        </div>
      )}

      {/* Form tambah manual */}
      <form onSubmit={handleAdd} className="card p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-bold text-navy-900">Tambah / Perbarui Tanggal Libur</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Tanggal (dd/mm/yyyy)
            </label>
            <DateInput
              value={newTanggal}
              onChange={setNewTanggal}
              className="input-field text-xs tabular-nums"
              required
            />
          </div>
          <div className="sm:col-span-4">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Nama Hari Libur
            </label>
            <input
              type="text"
              value={newNama}
              onChange={(e) => setNewNama(e.target.value)}
              placeholder="Contoh: Hari Kemerdekaan RI"
              className="input-field text-xs"
              required
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">Jenis</label>
            <select
              value={newJenis}
              onChange={(e) => setNewJenis(e.target.value as JenisHariLibur)}
              className="input-field text-xs"
            >
              <option value="libur_nasional">Libur Nasional</option>
              <option value="cuti_bersama">Cuti Bersama</option>
            </select>
          </div>
          <div className="flex items-end sm:col-span-2">
            <button type="submit" disabled={saving} className="btn-primary w-full text-xs">
              <Plus className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>
        <p className="mt-2.5 text-[11px] text-slate-500">
          Catatan: Tombol preset memuat 25 tanggal referensi Libur Nasional &amp; Cuti Bersama 2026; silakan sesuaikan kembali dengan SKB 3 Menteri terbaru jika ada perubahan.
        </p>
      </form>

      {/* Tabel */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <p className="text-xs font-semibold text-slate-700">
            Daftar Hari Libur ({filtered.length})
          </p>
          <select
            value={tahunFilter}
            onChange={(e) => setTahunFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-maritime-600 focus:outline-none"
          >
            <option value="ALL">Semua Tahun</option>
            {tahunOptions.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-32 px-4 py-2.5">Tanggal</th>
                <th className="w-20 px-4 py-2.5">Hari</th>
                <th className="px-4 py-2.5">Nama Hari Libur / Cuti Bersama</th>
                <th className="w-36 px-4 py-2.5">Jenis</th>
                <th className="w-20 px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Memuat kalender hari libur...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data hari libur. Klik &ldquo;Muat Libur Nasional 2026&rdquo; atau tambahkan manual di atas.
                  </td>
                </tr>
              ) : (
                filtered.map((h) => {
                  const dayName = isValidIsoDate(h.tanggal)
                    ? NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(h.tanggal))]
                    : '-';
                  const isDeleting = deletingTanggal === h.tanggal;
                  return (
                    <tr key={h.tanggal} className="hover:bg-slate-50/80">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-navy-900 tabular-nums">
                        {formatTanggalDmy(h.tanggal)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{dayName}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{h.nama}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            h.jenis === 'cuti_bersama'
                              ? 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200'
                              : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200'
                          }`}
                        >
                          {h.jenis === 'cuti_bersama' ? 'Cuti Bersama' : 'Libur Nasional'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDelete(h.tanggal)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-overlap-50 hover:text-overlap-700 disabled:opacity-40"
                          title="Hapus tanggal libur"
                          aria-label={`Hapus ${formatTanggalDmy(h.tanggal)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
