import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { formatRentangTanggal, formatTanggalDmy } from '../domain/tanggal';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { StatusUjiPembayaran } from '../types/models';

function StatusBadge({ status }: { status: StatusUjiPembayaran }) {
  if (status === 'dibayar') {
    return (
      <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
        Sudah Dibayar
      </span>
    );
  }
  if (status === 'draft') {
    return (
      <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
        Draft Uji
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
      Belum Diuji
    </span>
  );
}

export function AdminPembayaranListPage() {
  const { isAdmin } = useAuth();
  const { data: dashboardData, penugasanBySuratId, isLoading: dashLoading } = useDashboard();
  const { ujiBySuratId, isLoading: payLoading, isError, error, refetch } = useAdminPembayaran();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StatusUjiPembayaran>('ALL');
  const [tahunFilter, setTahunFilter] = useState<string>('ALL');

  const surats = useMemo(
    () => (dashboardData?.surat ?? []).filter((s) => !s.is_deleted),
    [dashboardData?.surat]
  );

  const tahunOptions = useMemo(() => {
    const years = new Set<string>();
    for (const s of surats) {
      if (s.tanggal_mulai.length >= 4) years.add(s.tanggal_mulai.slice(0, 4));
    }
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [surats]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return surats
      .map((surat) => {
        const uji = ujiBySuratId.get(surat.id);
        const status: StatusUjiPembayaran = uji ? uji.status : 'belum_diuji';
        const personil = penugasanBySuratId.get(surat.id) ?? [];
        const sumNetto = uji
          ? uji.detail.personil.reduce((acc, p) => acc + p.hari_netto, 0)
          : null;
        const sumBruto = uji
          ? uji.detail.personil.reduce((acc, p) => acc + p.hari_bruto, 0)
          : personil.reduce((acc, pg) => acc + (pg.jumlah_hari > 0 ? pg.jumlah_hari : surat.jumlah_hari), 0);
        return { surat, uji, status, personilCount: personil.length, sumNetto, sumBruto };
      })
      .filter((row) => {
        if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
        if (tahunFilter !== 'ALL' && !row.surat.tanggal_mulai.startsWith(tahunFilter)) return false;
        if (!q) return true;
        return (
          row.surat.nomor_surat.toLowerCase().includes(q) ||
          row.surat.perihal.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.surat.tanggal_mulai.localeCompare(a.surat.tanggal_mulai));
  }, [surats, ujiBySuratId, penugasanBySuratId, search, statusFilter, tahunFilter]);

  const stats = useMemo(() => {
    let belum = 0;
    let draft = 0;
    let dibayar = 0;
    for (const s of surats) {
      const uji = ujiBySuratId.get(s.id);
      if (!uji) belum += 1;
      else if (uji.status === 'draft') draft += 1;
      else dibayar += 1;
    }
    return { total: surats.length, belum, draft, dibayar };
  }, [surats, ujiBySuratId]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const loading = dashLoading || payLoading;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-navy-900 sm:text-2xl">
            <ClipboardCheck className="h-6 w-6 text-maritime-600" />
            <span>Uji Pembayaran (Perhitungan Hari Netto)</span>
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Pilih surat tugas untuk menghitung hari netto setelah memperhitungkan libur nasional, tumpang tindih, cuti, dan dinas luar kota.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/admin/ketidakhadiran" className="btn-secondary py-1.5 text-xs">
            <CalendarOff className="h-3.5 w-3.5" />
            Cuti &amp; Dinas Luar
          </Link>
          <Link to="/admin/libur" className="btn-secondary py-1.5 text-xs">
            <CalendarDays className="h-3.5 w-3.5" />
            Hari Libur
          </Link>
        </div>
      </div>

      {isError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Gagal memuat status uji pembayaran</p>
            <p className="mt-0.5">{error?.message}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 font-semibold underline">
              Coba muat ulang
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Total Surat
          </p>
          <p className="mt-1 text-2xl font-bold text-navy-900 tabular-nums">{stats.total}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Belum Diuji
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-700 tabular-nums">{stats.belum}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
            Draft Uji
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{stats.draft}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
            Sudah Dibayar
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{stats.dibayar}</p>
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
              placeholder="Cari nomor surat atau perihal..."
              className="input-field pl-9 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | StatusUjiPembayaran)}
            className="input-field text-xs"
          >
            <option value="ALL">Semua Status Uji</option>
            <option value="belum_diuji">Belum Diuji</option>
            <option value="draft">Draft Uji</option>
            <option value="dibayar">Sudah Dibayar</option>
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
                <th className="px-4 py-3">Surat Tugas</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3 text-center">Personil</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Hari Netto</th>
                <th className="px-4 py-3">Tgl Bayar</th>
                <th className="w-36 px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Memuat daftar surat tugas...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada surat tugas yang sesuai filter.
                  </td>
                </tr>
              ) : (
                rows.map(({ surat, uji, status, personilCount, sumNetto, sumBruto }) => (
                  <tr key={surat.id} className="hover:bg-slate-50/80">
                    <td className="max-w-md px-4 py-3">
                      <p className="font-mono font-semibold text-navy-900">{surat.nomor_surat}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                        {surat.perihal}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <p className="font-medium text-slate-800">
                        {formatRentangTanggal(surat.tanggal_mulai, surat.tanggal_selesai)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {surat.jumlah_hari} hari {surat.satuan_hari}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700 tabular-nums">
                      {personilCount}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {sumNetto !== null ? (
                        <span className="font-bold text-navy-900">
                          {sumNetto}{' '}
                          <span className="font-normal text-slate-400">/ {sumBruto} hr</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 tabular-nums">
                      {uji?.tanggal_bayar ? formatTanggalDmy(uji.tanggal_bayar) : '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        to={`/admin/pembayaran/${encodeURIComponent(surat.id)}`}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          status === 'dibayar'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-navy-900 text-white hover:bg-navy-800'
                        }`}
                      >
                        <span>{status === 'dibayar' ? 'Lihat Hasil' : 'Uji Pembayaran'}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
