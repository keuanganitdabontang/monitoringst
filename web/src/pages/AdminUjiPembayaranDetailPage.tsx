import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Info,
  Lock,
  Printer,
  RotateCcw,
  Save,
  Unlock,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { DateInput } from '../components/DateInput';
import { KetidakhadiranModal } from '../components/KetidakhadiranModal';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import {
  formatRentangTanggal,
  formatTanggalDmy,
  isoToUtcDay,
  isValidIsoDate,
  NAMA_HARI_PENDEK,
  todayJakartaIso,
  utcDayOfWeek,
} from '../domain/tanggal';
import {
  evaluateSuratPembayaran,
  toUjiPembayaranDetail,
  type EvaluatedDay,
} from '../domain/ujiPembayaran';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { DateOverrideAction } from '../types/models';
import { exportKertasKerjaExcel, exportKertasKerjaPdf } from '../utils/exportPembayaran';

function pillClasses(day: EvaluatedDay): string {
  if (!day.isDeducted) {
    if (day.primaryKind === 'overlap_unpaid' && !day.override) {
      return 'border-amber-400 bg-amber-50 text-amber-900 ring-1 ring-amber-300/60';
    }
    if (day.override === 'pay') {
      return 'border-emerald-400 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300/60';
    }
    return 'border-emerald-200 bg-emerald-50/70 text-emerald-800';
  }
  switch (day.effectiveCategory) {
    case 'libur':
      return 'border-rose-300 bg-rose-50 text-rose-800 line-through decoration-rose-400';
    case 'cuti':
      return 'border-orange-300 bg-orange-50 text-orange-800 line-through decoration-orange-400';
    case 'dinas_luar':
      return 'border-sky-300 bg-sky-50 text-sky-800 line-through decoration-sky-400';
    case 'tumpang_tindih':
      return 'border-overlap-300 bg-overlap-50 text-overlap-800 line-through decoration-overlap-400';
    default:
      return 'border-slate-400 bg-slate-200 text-slate-700 line-through decoration-slate-500';
  }
}

function pillSubtitle(day: EvaluatedDay): string {
  if (!day.isDeducted) {
    if (day.primaryKind === 'overlap_unpaid' && !day.override) return 'Bentrok (Pilih)';
    if (day.override === 'pay') return 'Dibayar (Override)';
    return 'Dibayar';
  }
  if (day.effectiveCategory === 'libur') return 'Libur';
  if (day.effectiveCategory === 'cuti') return 'Cuti';
  if (day.effectiveCategory === 'dinas_luar') return 'Dinas Luar';
  if (day.effectiveCategory === 'tumpang_tindih') return 'Bentrok';
  return 'Manual';
}

export function AdminUjiPembayaranDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isAdmin, token } = useAuth();
  const {
    data: dashboardData,
    suratById,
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

  const surat = id ? suratById.get(id) : undefined;
  const savedRecord = id ? ujiBySuratId.get(id) : undefined;
  const isLocked = savedRecord?.status === 'dibayar';

  const [overridesByPegawai, setOverridesByPegawai] = useState<
    Record<string, Record<string, DateOverrideAction>>
  >({});
  const [catatanByPegawai, setCatatanByPegawai] = useState<Record<string, string>>({});
  const [tanggalBayar, setTanggalBayar] = useState<string>(todayJakartaIso());
  const [catatan, setCatatan] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [showPayConfirm, setShowPayConfirm] = useState(false);
  const [showReopenConfirm, setShowReopenConfirm] = useState(false);
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const initKeyRef = useRef<string>('');

  // Reset form state hanya ketika pindah surat atau record uji pembayaran berubah versinya
  // (bukan saat refetch ketidakhadiran/libur sehingga edit lokal Admin tidak hilang).
  useEffect(() => {
    if (!id || payLoading) return;
    const nextKey = `${id}|${savedRecord?.updated_at ?? 'new'}|${savedRecord?.status ?? 'belum'}`;
    if (initKeyRef.current === nextKey) return;
    initKeyRef.current = nextKey;

    const nextOverrides: Record<string, Record<string, DateOverrideAction>> = {};
    const nextCatatan: Record<string, string> = {};
    if (savedRecord?.detail?.personil) {
      for (const p of savedRecord.detail.personil) {
        if (p.overrides && Object.keys(p.overrides).length > 0) {
          nextOverrides[p.id_pegawai] = { ...p.overrides };
        }
        if (p.catatan_personil) {
          nextCatatan[p.id_pegawai] = p.catatan_personil;
        }
      }
    }
    setOverridesByPegawai(nextOverrides);
    setCatatanByPegawai(nextCatatan);
    setTanggalBayar(savedRecord?.tanggal_bayar || todayJakartaIso());
    setCatatan(savedRecord?.catatan || '');
    setExpandedIds(new Set());
  }, [id, payLoading, savedRecord]);

  const evaluated = useMemo(() => {
    if (!surat) return null;
    const penugasanSurat = penugasanBySuratId.get(surat.id) ?? [];
    return evaluateSuratPembayaran({
      surat,
      penugasanSurat,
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
    surat,
    penugasanBySuratId,
    dashboardData?.surat,
    dashboardData?.penugasan,
    pegawaiById,
    pembayaranData?.ketidakhadiran,
    pembayaranData?.hari_libur,
    pembayaranData?.uji_pembayaran,
    overridesByPegawai,
    catatanByPegawai,
  ]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  if (dashLoading || payLoading) {
    return (
      <div className="card p-8 text-center text-sm text-slate-500">
        Memuat kertas kerja uji pembayaran...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/pembayaran"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Uji Pembayaran
        </Link>
        <div className="flex items-start gap-2.5 rounded-xl border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Gagal memuat data uji pembayaran</p>
            <p className="mt-0.5">{error?.message}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 font-semibold underline">
              Coba muat ulang
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!surat || !evaluated) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-slate-700">Surat tugas tidak ditemukan.</p>
        <Link to="/admin/pembayaran" className="btn-secondary mt-4 text-xs">
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Uji Pembayaran
        </Link>
      </div>
    );
  }

  const toggleExpand = (idPegawai: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(idPegawai)) next.delete(idPegawai);
      else next.add(idPegawai);
      return next;
    });
  };

  const allExpanded =
    evaluated.personil.length > 0 && evaluated.personil.every((p) => expandedIds.has(p.id_pegawai));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(evaluated.personil.map((p) => p.id_pegawai)));
    }
  };

  const handleToggleDay = (idPegawai: string, day: EvaluatedDay) => {
    if (isLocked) return;
    setOverridesByPegawai((prev) => {
      const pegOv = { ...(prev[idPegawai] ?? {}) };
      if (day.primaryKind === 'overlap_unpaid') {
        if (day.override === 'deduct') {
          pegOv[day.tanggal] = 'pay';
        } else {
          pegOv[day.tanggal] = 'deduct';
        }
      } else if (day.isDeducted) {
        if (day.defaultDeduct) pegOv[day.tanggal] = 'pay';
        else delete pegOv[day.tanggal];
      } else if (!day.defaultDeduct) {
        pegOv[day.tanggal] = 'deduct';
      } else {
        delete pegOv[day.tanggal];
      }
      return { ...prev, [idPegawai]: pegOv };
    });
  };

  const handleDeductAllUnresolved = (idPegawai: string) => {
    if (isLocked) return;
    const peg = evaluated.personil.find((p) => p.id_pegawai === idPegawai);
    if (!peg) return;
    setOverridesByPegawai((prev) => {
      const pegOv = { ...(prev[idPegawai] ?? {}) };
      for (const d of peg.days) {
        if (d.primaryKind === 'overlap_unpaid' && !d.override) {
          pegOv[d.tanggal] = 'deduct';
        }
      }
      return { ...prev, [idPegawai]: pegOv };
    });
  };

  const handleResetOverrides = (idPegawai: string) => {
    if (isLocked) return;
    setOverridesByPegawai((prev) => {
      const next = { ...prev };
      delete next[idPegawai];
      return next;
    });
  };

  const persistUji = async (nextStatus: 'draft' | 'dibayar', successMsg: string) => {
    if (!token) return;
    if (nextStatus === 'dibayar' && !isValidIsoDate(tanggalBayar)) {
      setBanner({
        type: 'error',
        message: 'Isi Tanggal Pembayaran (dd/mm/yyyy) terlebih dahulu sebelum menandai Sudah Dibayar.',
      });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const detail = toUjiPembayaranDetail(evaluated);
      const res = await apiClient.saveUjiPembayaran(token, {
        surat_id: surat.id,
        nomor_surat: surat.nomor_surat,
        status: nextStatus,
        tanggal_bayar: tanggalBayar || '',
        catatan: catatan.trim(),
        detail,
      });
      if (!res.ok) {
        setBanner({
          type: 'error',
          message: res.error?.message || 'Gagal menyimpan hasil uji pembayaran.',
        });
        return;
      }
      await invalidatePembayaran();
      setShowPayConfirm(false);
      setShowReopenConfirm(false);
      setBanner({ type: 'success', message: successMsg });
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting('xlsx');
    try {
      await exportKertasKerjaExcel(evaluated, { tanggalBayar, catatan });
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('pdf');
    try {
      await exportKertasKerjaPdf(evaluated, { tanggalBayar, catatan });
    } finally {
      setExporting(null);
    }
  };

  const t = evaluated.totals;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/pembayaran"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Uji Pembayaran
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/surat/${encodeURIComponent(surat.id)}`} className="btn-secondary py-1.5 text-xs">
            <FileText className="h-3.5 w-3.5" />
            Detail Surat
          </Link>
          {!isLocked && (
            <button
              type="button"
              onClick={() => setAbsenceModalOpen(true)}
              className="btn-secondary border-amber-300 bg-amber-50 py-1.5 text-xs text-amber-900 hover:bg-amber-100"
            >
              <CalendarOff className="h-3.5 w-3.5" />
              + Tambah Cuti / Dinas Luar
            </button>
          )}
          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportExcel}
            className="btn-secondary py-1.5 text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            {exporting === 'xlsx' ? 'Menyiapkan...' : 'Ekspor Excel (.xlsx)'}
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={handleExportPdf}
            className="btn-secondary py-1.5 text-xs"
          >
            <Printer className="h-3.5 w-3.5 text-navy-700" />
            {exporting === 'pdf' ? 'Menyiapkan...' : 'Cetak PDF Kertas Kerja'}
          </button>
        </div>
      </div>

      {/* Header Surat */}
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-navy-900">{surat.nomor_surat}</h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  evaluated.status === 'dibayar'
                    ? 'bg-emerald-100 text-emerald-800'
                    : evaluated.status === 'draft'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {evaluated.status === 'dibayar'
                  ? 'Sudah Dibayar'
                  : evaluated.status === 'draft'
                    ? 'Draft Uji'
                    : 'Belum Diuji'}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-700">{surat.perihal}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Periode: <strong>{formatRentangTanggal(surat.tanggal_mulai, surat.tanggal_selesai)}</strong>{' '}
              · {surat.jumlah_hari} hari{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                {surat.satuan_hari}
              </span>{' '}
              · {evaluated.personil.length} personil
            </p>
          </div>
        </div>
      </div>

      {/* Banner status locked / dibayar */}
      {isLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <p className="font-bold">Kertas Kerja Terkunci — Sudah Dibayar</p>
              <p className="mt-0.5">
                Tanggal pembayaran:{' '}
                <strong className="tabular-nums">
                  {savedRecord?.tanggal_bayar ? formatTanggalDmy(savedRecord.tanggal_bayar) : '-'}
                </strong>
                . Tanggal yang dibayarkan pada surat ini otomatis memotong tumpang tindih di surat tugas lain.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowReopenConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <Unlock className="h-3.5 w-3.5" />
            Buka Kembali ke Draft (Revisi Uji)
          </button>
        </div>
      )}

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-overlap-200 bg-overlap-50 text-overlap-700'
          }`}
        >
          <span>{banner.message}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-[11px] font-semibold underline">
            Tutup
          </button>
        </div>
      )}

      {surat.satuan_hari === 'kalender' && (
        <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <p>
            Surat tugas ini bersatuan <strong>hari kalender</strong>, sehingga hari libur nasional/cuti bersama tidak dipotong otomatis.
          </p>
        </div>
      )}

      {t.unresolved_overlaps > 0 && !isLocked && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">
              Terdapat {t.unresolved_overlaps} tanggal tumpang tindih dengan surat lain yang belum dibayar
            </p>
            <p className="mt-0.5">
              Tanggal tersebut tidak dipotong otomatis agar tidak terjadi pemotongan ganda. Buka rincian tanggal personil dan klik tanggal berwarna kuning untuk memilih <strong>Potong</strong> atau <strong>Bayar di sini</strong>.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Bruto</p>
          <p className="mt-1 text-xl font-bold text-slate-800 tabular-nums">{t.hari_bruto} hr</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-500">Libur</p>
          <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">-{t.potong_libur}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-overlap-600">
            Bentrok
          </p>
          <p className="mt-1 text-xl font-bold text-overlap-700 tabular-nums">
            -{t.potong_tumpang_tindih}
          </p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-orange-500">Cuti</p>
          <p className="mt-1 text-xl font-bold text-orange-700 tabular-nums">-{t.potong_cuti}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-600">
            Dinas Luar
          </p>
          <p className="mt-1 text-xl font-bold text-sky-700 tabular-nums">-{t.potong_dinas_luar}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Manual</p>
          <p className="mt-1 text-xl font-bold text-slate-700 tabular-nums">-{t.potong_manual}</p>
        </div>
        <div className="rounded-xl border border-navy-900 bg-navy-900 p-3.5 text-white shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
            Total Hari Netto
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums">{t.hari_netto} hr</p>
        </div>
      </div>

      {/* Tabel Personil */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-navy-900">
            Rincian Perhitungan per Personil ({evaluated.personil.length})
          </h2>
          <button
            type="button"
            onClick={toggleExpandAll}
            className="text-xs font-semibold text-maritime-700 hover:underline"
          >
            {allExpanded ? 'Tutup Semua Rincian' : 'Buka Semua Rincian'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-10 px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">Personil &amp; Peran</th>
                <th className="px-3 py-2.5 text-center">Bruto</th>
                <th className="px-3 py-2.5 text-center">Aktif</th>
                <th className="px-3 py-2.5 text-center">Libur</th>
                <th className="px-3 py-2.5 text-center">Bentrok</th>
                <th className="px-3 py-2.5 text-center">Cuti</th>
                <th className="px-3 py-2.5 text-center">DL</th>
                {t.potong_manual > 0 && <th className="px-3 py-2.5 text-center">Manual</th>}
                <th className="px-3 py-2.5 text-center">Hari Netto</th>
                <th className="w-36 px-4 py-2.5 text-right">Rincian Tanggal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evaluated.personil.map((p, idx) => {
                const isOpen = expandedIds.has(p.id_pegawai);
                const colSpan = t.potong_manual > 0 ? 11 : 10;
                const hasOverrides = Object.keys(p.overrides).length > 0;
                return (
                  <Fragment key={p.id_pegawai}>
                    <tr
                      className={
                        p.unresolvedOverlapCount > 0
                          ? 'bg-amber-50/40 hover:bg-amber-50/70'
                          : 'hover:bg-slate-50/80'
                      }
                    >
                      <td className="px-4 py-3 text-slate-500 tabular-nums">{idx + 1}.</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900">{p.nama_tampil}</p>
                        <p className="text-[11px] text-slate-500">
                          <span className="font-mono tabular-nums">{p.id_pegawai}</span> · {p.peran}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-slate-700 tabular-nums">
                        {p.hari_bruto}
                      </td>
                      <td className="px-3 py-3 text-center text-slate-600 tabular-nums">
                        {p.hari_kalender}
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-rose-700 tabular-nums">
                        {p.potong_libur > 0 ? `-${p.potong_libur}` : '0'}
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-overlap-700 tabular-nums">
                        {p.potong_tumpang_tindih > 0 ? `-${p.potong_tumpang_tindih}` : '0'}
                        {p.unresolvedOverlapCount > 0 && (
                          <span
                            className="ml-1 inline-flex rounded bg-amber-200 px-1 text-[10px] font-bold text-amber-900"
                            title={`${p.unresolvedOverlapCount} bentrok belum diputuskan`}
                          >
                            +{p.unresolvedOverlapCount}?
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-orange-700 tabular-nums">
                        {p.potong_cuti > 0 ? `-${p.potong_cuti}` : '0'}
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-sky-700 tabular-nums">
                        {p.potong_dinas_luar > 0 ? `-${p.potong_dinas_luar}` : '0'}
                      </td>
                      {t.potong_manual > 0 && (
                        <td className="px-3 py-3 text-center font-medium text-slate-700 tabular-nums">
                          {p.potong_manual > 0 ? `-${p.potong_manual}` : '0'}
                        </td>
                      )}
                      <td className="px-3 py-3 text-center tabular-nums">
                        <span className="inline-flex items-center rounded-lg bg-navy-900 px-2.5 py-1 text-xs font-bold text-white">
                          {p.hari_netto} hr
                        </span>
                        {p.terkena_cap && (
                          <span
                            className="ml-1 block text-[10px] font-semibold text-amber-700"
                            title={`Hari efektif kalender (${p.hari_efektif_kalender}) dibatasi cap bruto (${p.hari_bruto})`}
                          >
                            cap {p.hari_bruto}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpand(p.id_pegawai)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>{isOpen ? 'Tutup' : 'Rincian'}</span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={colSpan} className="px-5 py-4">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[11px] font-semibold text-slate-600">
                                {isLocked
                                  ? 'Rincian status setiap tanggal aktif (read-only karena sudah dibayar):'
                                  : 'Klik tanggal untuk mengubah status (Bayar ↔ Potong). Multi-faktor pada hari yang sama hanya memotong 1 hari.'}
                              </p>
                              {!isLocked && (
                                <div className="flex flex-wrap items-center gap-2">
                                  {p.unresolvedOverlapCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeductAllUnresolved(p.id_pegawai)}
                                      className="rounded-md border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
                                    >
                                      Potong semua bentrok belum dibayar ({p.unresolvedOverlapCount})
                                    </button>
                                  )}
                                  {hasOverrides && (
                                    <button
                                      type="button"
                                      onClick={() => handleResetOverrides(p.id_pegawai)}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      Reset Override
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {p.days.map((d) => {
                                const dayName = NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(d.tanggal))];
                                const titleText = [
                                  `${dayName}, ${formatTanggalDmy(d.tanggal)}`,
                                  ...d.factors.map((f) => `${f.label}: ${f.detail}`),
                                  d.override
                                    ? `Override Admin: ${d.override === 'pay' ? 'Dibayar' : 'Dipotong'}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join('\n');
                                return (
                                  <button
                                    key={d.tanggal}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => handleToggleDay(p.id_pegawai, d)}
                                    title={titleText}
                                    className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-transform ${
                                      isLocked ? 'cursor-default opacity-90' : 'hover:scale-[1.02]'
                                    } ${pillClasses(d)}`}
                                  >
                                    <span className="font-mono text-[11px] font-bold tabular-nums">
                                      {formatTanggalDmy(d.tanggal)}{' '}
                                      <span className="font-sans font-normal opacity-80">
                                        ({dayName})
                                      </span>
                                    </span>
                                    <span className="text-[10px] font-semibold">
                                      {pillSubtitle(d)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Rincian faktor jika ada */}
                            {p.days.some((d) => d.factors.length > 0) && (
                              <div className="rounded-lg border border-slate-200 bg-white p-3">
                                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  Detail Faktor Terdeteksi
                                </p>
                                <ul className="space-y-1 text-[11px] text-slate-700">
                                  {p.days
                                    .filter((d) => d.factors.length > 0)
                                    .map((d) => (
                                      <li key={d.tanggal} className="flex flex-wrap gap-1.5">
                                        <span className="font-mono font-semibold text-navy-900 tabular-nums">
                                          {formatTanggalDmy(d.tanggal)}:
                                        </span>
                                        <span>
                                          {d.factors
                                            .map((f) => `${f.label} (${f.detail})`)
                                            .join(' · ')}
                                        </span>
                                      </li>
                                    ))}
                                </ul>
                              </div>
                            )}

                            {/* Catatan per personil */}
                            <div className="max-w-lg">
                              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                                Catatan Personil (Opsional, ikut tercetak di Excel/PDF)
                              </label>
                              <input
                                type="text"
                                disabled={isLocked}
                                value={catatanByPegawai[p.id_pegawai] ?? ''}
                                onChange={(e) =>
                                  setCatatanByPegawai((prev) => ({
                                    ...prev,
                                    [p.id_pegawai]: e.target.value,
                                  }))
                                }
                                placeholder="Contoh: Dibayarkan di ST ini karena penugasan utama"
                                className="input-field bg-white py-1.5 text-xs disabled:bg-slate-100"
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Panel Aksi SPJ */}
      <div className="card p-5">
        <h2 className="mb-3 text-sm font-bold text-navy-900">Simpan &amp; Verifikasi Pembayaran SPJ</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tanggal Pembayaran (dd/mm/yyyy)
            </label>
            <DateInput
              value={tanggalBayar}
              onChange={setTanggalBayar}
              disabled={isLocked}
              className="input-field text-xs tabular-nums disabled:bg-slate-100"
            />
          </div>
          <div className="sm:col-span-8">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan / No. SPM (Opsional)
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Contoh: SPM No. 042/GU/ITDA/2026"
              className="input-field text-xs disabled:bg-slate-100"
            />
          </div>
        </div>

        {!isLocked && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                persistUji(
                  'draft',
                  'Draft uji pembayaran berhasil disimpan (belum mengunci tumpang tindih surat lain).'
                )
              }
              className="btn-secondary text-xs"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Simpan Draft Uji'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setShowPayConfirm(true)}
              className="btn-primary bg-emerald-700 text-xs hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              Tandai Sudah Dibayar
            </button>
          </div>
        )}
      </div>

      {/* Quick modal tambah Cuti / Dinas Luar */}
      <KetidakhadiranModal
        open={absenceModalOpen}
        onClose={() => setAbsenceModalOpen(false)}
        onSuccess={async () => {
          await invalidatePembayaran();
          setBanner({
            type: 'success',
            message: 'Data cuti / dinas luar berhasil ditambahkan. Perhitungan hari netto telah diperbarui otomatis.',
          });
        }}
        pegawaiList={dashboardData?.pegawai ?? []}
        defaultMulai={surat.tanggal_mulai}
        defaultSelesai={surat.tanggal_selesai}
      />

      {/* Konfirmasi Tandai Sudah Dibayar */}
      {showPayConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Tandai Surat Sudah Dibayar?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Surat <strong className="font-mono">{surat.nomor_surat}</strong> akan dikunci dengan
              Total Hari Netto <strong>{t.hari_netto} hari</strong> (dari {t.hari_bruto} hari bruto)
              pada tanggal bayar{' '}
              <strong className="tabular-nums">
                {tanggalBayar ? formatTanggalDmy(tanggalBayar) : '-'}
              </strong>
              .
            </p>
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              Tanggal yang dibayarkan pada surat ini akan otomatis memotong tumpang tindih di surat
              tugas lain yang belum dibayar. Bila diperlukan revisi SPJ, Anda tetap dapat membukanya
              kembali ke Draft.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowPayConfirm(false)}
                className="btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  persistUji(
                    'dibayar',
                    'Surat tugas berhasil ditandai Sudah Dibayar dan kertas kerja telah dikunci.'
                  )
                }
                className="btn-primary bg-emerald-700 text-xs hover:bg-emerald-800"
              >
                {saving ? 'Menyimpan...' : 'Ya, Tandai Sudah Dibayar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi Buka Kembali ke Draft */}
      {showReopenConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Buka Kembali ke Draft?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Status surat <strong className="font-mono">{surat.nomor_surat}</strong> akan diubah
              kembali menjadi <strong>Draft Uji</strong> sehingga Anda dapat merevisi override dan
              catatan. Seluruh override sebelumnya tetap dipertahankan.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowReopenConfirm(false)}
                className="btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  persistUji(
                    'draft',
                    'Kertas kerja berhasil dibuka kembali ke status Draft Uji.'
                  )
                }
                className="btn-primary text-xs"
              >
                {saving ? 'Memproses...' : 'Ya, Buka Kembali'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
