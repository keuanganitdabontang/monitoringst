import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  Search,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { DateInput } from '../components/DateInput';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import {
  formatRentangTanggal,
  formatTanggalDmy,
  isValidIsoDate,
  todayJakartaIso,
} from '../domain/tanggal';
import { evaluateSuratPembayaran, toUjiPembayaranDetail } from '../domain/ujiPembayaran';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type {
  DateOverrideAction,
  StatusUjiPembayaran,
  SuratTugas,
  UjiPembayaranRecord,
} from '../types/models';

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

interface ActionTarget {
  surat: SuratTugas;
  uji?: UjiPembayaranRecord;
}

export function AdminPembayaranListPage() {
  const { isAdmin, token } = useAuth();
  const {
    data: dashboardData,
    penugasanBySuratId,
    pegawaiById,
    isLoading: dashLoading,
  } = useDashboard();
  const {
    data: pembayaranData,
    ujiBySuratId,
    isLoading: payLoading,
    isError,
    error,
    refetch,
    invalidatePembayaran,
  } = useAdminPembayaran();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StatusUjiPembayaran>('ALL');
  const [tahunFilter, setTahunFilter] = useState<string>('ALL');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [payTarget, setPayTarget] = useState<ActionTarget | null>(null);
  const [payDate, setPayDate] = useState<string>(todayJakartaIso());
  const [payCatatan, setPayCatatan] = useState<string>('');
  const [savingPay, setSavingPay] = useState(false);

  const [resetTarget, setResetTarget] = useState<ActionTarget | null>(null);
  const [resetting, setResetting] = useState(false);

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

  const payEvaluated = useMemo(() => {
    if (!payTarget) return null;
    const overridesByPegawai: Record<string, Record<string, DateOverrideAction>> = {};
    const catatanByPegawai: Record<string, string> = {};
    if (payTarget.uji?.detail?.personil) {
      for (const p of payTarget.uji.detail.personil) {
        if (p.overrides && Object.keys(p.overrides).length > 0) {
          overridesByPegawai[p.id_pegawai] = { ...p.overrides };
        }
        if (p.catatan_personil) {
          catatanByPegawai[p.id_pegawai] = p.catatan_personil;
        }
      }
    }
    return evaluateSuratPembayaran({
      surat: payTarget.surat,
      penugasanSurat: penugasanBySuratId.get(payTarget.surat.id) ?? [],
      allSurats: dashboardData?.surat ?? [],
      allPenugasan: dashboardData?.penugasan ?? [],
      pegawaiById,
      ketidakhadiran: pembayaranData?.ketidakhadiran ?? [],
      hariLibur: pembayaranData?.hari_libur ?? [],
      ujiPembayaranList: pembayaranData?.uji_pembayaran ?? [],
      overridesByPegawai,
      catatanByPegawai,
    });
  }, [
    payTarget,
    penugasanBySuratId,
    dashboardData?.surat,
    dashboardData?.penugasan,
    pegawaiById,
    pembayaranData?.ketidakhadiran,
    pembayaranData?.hari_libur,
    pembayaranData?.uji_pembayaran,
  ]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const openPayModal = (surat: SuratTugas, uji?: UjiPembayaranRecord) => {
    setPayTarget({ surat, uji });
    setPayDate(uji?.tanggal_bayar || todayJakartaIso());
    setPayCatatan(uji?.catatan || '');
  };

  const handleConfirmPay = async () => {
    if (!token || !payTarget || !payEvaluated) return;
    if (!isValidIsoDate(payDate)) {
      setBanner({
        type: 'error',
        message: 'Isi Tanggal Pembayaran (dd/mm/yyyy) yang valid sebelum menyimpan.',
      });
      return;
    }
    setSavingPay(true);
    setBanner(null);
    try {
      const detail = toUjiPembayaranDetail(payEvaluated);
      const res = await apiClient.saveUjiPembayaran(token, {
        surat_id: payTarget.surat.id,
        nomor_surat: payTarget.surat.nomor_surat,
        status: 'dibayar',
        tanggal_bayar: payDate,
        catatan: payCatatan.trim(),
        detail,
      });
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal menandai surat sudah dibayar.',
        });
        return;
      }
      await invalidatePembayaran();
      setBanner({
        type: 'success',
        message: `Surat ${payTarget.surat.nomor_surat} berhasil ditandai Sudah Dibayar (${payEvaluated.totals.hari_netto} UH).`,
      });
      setPayTarget(null);
    } finally {
      setSavingPay(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!token || !resetTarget) return;
    setResetting(true);
    setBanner(null);
    try {
      const res = await apiClient.deleteUjiPembayaran(token, resetTarget.surat.id);
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal mereset uji pembayaran.',
        });
        return;
      }
      await invalidatePembayaran();
      setBanner({
        type: 'success',
        message: `Hasil uji pembayaran untuk ${resetTarget.surat.nomor_surat} berhasil direset ke Belum Diuji.`,
      });
      setResetTarget(null);
    } finally {
      setResetting(false);
    }
  };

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
            Pilih surat tugas untuk melihat Gantt Chart hari netto, menandai sudah dibayar, atau mereset perhitungan.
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
                <th className="min-w-[260px] px-4 py-3 text-right">Aksi</th>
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
                      <div className="flex items-center justify-end gap-1.5">
                        {status !== 'dibayar' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(surat, uji)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Tandai Dibayar</span>
                          </button>
                        )}
                        {status !== 'belum_diuji' && (
                          <button
                            type="button"
                            onClick={() => setResetTarget({ surat, uji })}
                            title="Reset ke Belum Diuji"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reset</span>
                          </button>
                        )}
                        <Link
                          to={`/admin/pembayaran/${encodeURIComponent(surat.id)}`}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                            status === 'dibayar'
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-navy-900 text-white hover:bg-navy-800'
                          }`}
                        >
                          <span>{status === 'dibayar' ? 'Lihat Hasil' : 'Uji Pembayaran'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tandai Dibayar Cepat */}
      {payTarget && payEvaluated && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Tandai Surat Sudah Dibayar?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Surat <strong className="font-mono">{payTarget.surat.nomor_surat}</strong> akan
              dikunci dengan perhitungan{' '}
              <strong>{payEvaluated.totals.hari_netto} UH</strong> (dari{' '}
              {payEvaluated.totals.hari_bruto} hari bruto
              {payTarget.uji ? ', termasuk override draft tersimpan' : ', hasil otomatis'}).
            </p>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Pembayaran (dd/mm/yyyy)
                </label>
                <DateInput
                  value={payDate}
                  onChange={setPayDate}
                  className="input-field text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Catatan / No. SPM (Opsional)
                </label>
                <input
                  type="text"
                  value={payCatatan}
                  onChange={(e) => setPayCatatan(e.target.value)}
                  placeholder="Contoh: SPM No. 042/GU/ITDA/2026"
                  className="input-field text-xs"
                />
              </div>
            </div>
            {payEvaluated.totals.unresolved_overlaps > 0 && (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Terdapat <strong>{payEvaluated.totals.unresolved_overlaps}</strong> tanggal bentrok
                dengan ST lain yang belum dibayar. Anda dapat membuka halaman{' '}
                <strong>Uji Pembayaran</strong> jika perlu memutus per tanggal.
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingPay}
                onClick={() => setPayTarget(null)}
                className="btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingPay || !isValidIsoDate(payDate)}
                onClick={handleConfirmPay}
                className="btn-primary bg-emerald-700 text-xs hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingPay ? 'Menyimpan...' : 'Ya, Tandai Dibayar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Reset Uji Pembayaran */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Reset Uji Pembayaran?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Seluruh hasil uji untuk{' '}
              <strong className="font-mono">{resetTarget.surat.nomor_surat}</strong> (override,
              catatan, tanggal pembayaran, dan status kunci) akan dihapus dan dikembalikan ke{' '}
              <strong>Belum Diuji</strong>.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
                className="btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="btn-primary bg-rose-700 text-xs hover:bg-rose-800"
              >
                {resetting ? 'Mereset...' : 'Ya, Reset ke Belum Diuji'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
