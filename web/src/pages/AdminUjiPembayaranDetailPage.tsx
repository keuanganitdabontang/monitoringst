import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarOff,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Info,
  Lock,
  MessageSquare,
  Printer,
  RotateCcw,
  Save,
  Trash2,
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
  isWeekendIso,
  NAMA_HARI_PENDEK,
  todayJakartaIso,
  utcDayOfWeek,
} from '../domain/tanggal';
import {
  evaluateSuratPembayaran,
  GANTT_COLORS,
  GANTT_LEGEND_ITEMS,
  groupDatesByMonth,
  toUjiPembayaranDetail,
  type EvaluatedDay,
  type EvaluatedPersonilPembayaran,
} from '../domain/ujiPembayaran';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { DateOverrideAction } from '../types/models';
import { exportKertasKerjaExcel, exportKertasKerjaPdf } from '../utils/exportPembayaran';

interface InspectedCell {
  idPegawai: string;
  namaTampil: string;
  day: EvaluatedDay;
}

function buildCellTooltip(
  personil: EvaluatedPersonilPembayaran,
  day: EvaluatedDay,
  holidayName?: string
): string {
  const dayName = NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(day.tanggal))];
  const lines = [
    `${personil.nama_tampil} · ${dayName}, ${formatTanggalDmy(day.tanggal)}`,
    `Status warna: ${GANTT_COLORS[day.ganttColor].label}`,
  ];
  if (holidayName) {
    lines.push(`Hari libur: ${holidayName}`);
  } else if (day.isWeekend) {
    lines.push('Akhir pekan (Sabtu/Minggu)');
  }
  for (const f of day.factors) {
    lines.push(`${f.label}: ${f.detail}`);
  }
  if (day.primaryKind === 'overlap_unpaid' && !day.override) {
    lines.push('Perlu keputusan Admin: klik sel untuk memotong (merah) atau menetapkan bayar.');
  }
  if (day.override) {
    lines.push(`Override Admin: ${day.override === 'pay' ? 'Dibayar' : 'Dipotong'}`);
  }
  return lines.join('\n');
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
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [showPayConfirm, setShowPayConfirm] = useState(false);
  const [showReopenConfirm, setShowReopenConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [inspectedCell, setInspectedCell] = useState<InspectedCell | null>(null);
  const [activeNotePegawaiId, setActiveNotePegawaiId] = useState<string | null>(null);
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
    setInspectedCell(null);
    setActiveNotePegawaiId(null);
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

  const redSet = new Set(evaluated.redDateSet);
  const monthGroups = groupDatesByMonth(evaluated.calendarDates);
  const hasLocalOverrides = Object.values(overridesByPegawai).some(
    (ov) => Object.keys(ov).length > 0
  );
  const hasLocalNotes = Object.values(catatanByPegawai).some((v) => v.trim().length > 0);
  const hasLocalEdits = hasLocalOverrides || hasLocalNotes || catatan.trim().length > 0;
  const canReset = Boolean(savedRecord) || hasLocalEdits;

  const handleToggleDay = (personil: EvaluatedPersonilPembayaran, day: EvaluatedDay) => {
    setInspectedCell({
      idPegawai: personil.id_pegawai,
      namaTampil: personil.nama_tampil,
      day,
    });
    if (isLocked) return;
    setOverridesByPegawai((prev) => {
      const pegOv = { ...(prev[personil.id_pegawai] ?? {}) };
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
      return { ...prev, [personil.id_pegawai]: pegOv };
    });
  };

  const handleDeductAllUnresolved = () => {
    if (isLocked) return;
    setOverridesByPegawai((prev) => {
      const next: Record<string, Record<string, DateOverrideAction>> = { ...prev };
      for (const peg of evaluated.personil) {
        let changed = false;
        const pegOv = { ...(next[peg.id_pegawai] ?? {}) };
        for (const d of peg.days) {
          if (d.primaryKind === 'overlap_unpaid' && !d.override) {
            pegOv[d.tanggal] = 'deduct';
            changed = true;
          }
        }
        if (changed) {
          next[peg.id_pegawai] = pegOv;
        }
      }
      return next;
    });
    setBanner({
      type: 'success',
      message: 'Seluruh tanggal bentrok belum dibayar telah dipotong otomatis (berwarna merah).',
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

  const handleConfirmReset = async () => {
    setResetting(true);
    setBanner(null);
    try {
      if (savedRecord) {
        if (!token) return;
        const res = await apiClient.deleteUjiPembayaran(token, surat.id);
        if (!res.ok) {
          setBanner({
            type: 'error',
            message: res.error?.message || 'Gagal mereset uji pembayaran.',
          });
          return;
        }
        await invalidatePembayaran();
      }
      initKeyRef.current = '';
      setOverridesByPegawai({});
      setCatatanByPegawai({});
      setTanggalBayar(todayJakartaIso());
      setCatatan('');
      setInspectedCell(null);
      setActiveNotePegawaiId(null);
      setShowResetConfirm(false);
      setBanner({
        type: 'success',
        message: savedRecord
          ? 'Hasil uji pembayaran telah direset kembali ke status Belum Diuji.'
          : 'Perubahan lokal pada kertas kerja telah dibersihkan.',
      });
    } finally {
      setResetting(false);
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
  const activeNotePersonil = activeNotePegawaiId
    ? evaluated.personil.find((p) => p.id_pegawai === activeNotePegawaiId) ?? null
    : null;

  // Sel inspeksi yang selalu mencerminkan state terbaru setelah klik override
  const liveInspectedDay = inspectedCell
    ? evaluated.personil
        .find((p) => p.id_pegawai === inspectedCell.idPegawai)
        ?.days.find((d) => d.tanggal === inspectedCell.day.tanggal) ?? inspectedCell.day
    : null;
  const inspectedHoliday = liveInspectedDay
    ? evaluated.holidayByDate[liveInspectedDay.tanggal]
    : undefined;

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
            {exporting === 'pdf' ? 'Menyiapkan...' : 'Cetak PDF'}
          </button>
          <button
            type="button"
            disabled={!canReset || saving || resetting}
            onClick={() => setShowResetConfirm(true)}
            className="btn-secondary border-rose-200 py-1.5 text-xs text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Uji
          </button>
          {!isLocked && (
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => setShowPayConfirm(true)}
              className="btn-primary bg-emerald-700 py-1.5 text-xs hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tandai Sudah Dibayar
            </button>
          )}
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
              · {evaluated.personil.length} personil · Total:{' '}
              <strong className="text-navy-900">{t.hari_netto} UH</strong>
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => setShowReopenConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Unlock className="h-3.5 w-3.5" />
              Buka Kembali ke Draft (Revisi Uji)
            </button>
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => setShowResetConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset ke Belum Diuji
            </button>
          </div>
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
            Surat tugas ini bersatuan <strong>hari kalender</strong>, sehingga tanggal merah/akhir pekan
            dan hari libur nasional otomatis terhitung UH (warna hijau muda) kecuali terdapat Cuti,
            Dinas Luar, atau tumpang tindih yang dibayar di surat lain.
          </p>
        </div>
      )}

      {t.unresolved_overlaps > 0 && !isLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">
                Terdapat {t.unresolved_overlaps} tanggal tumpang tindih dengan surat lain yang belum dibayar
              </p>
              <p className="mt-0.5">
                Sel tersebut ditandai ikon <strong>!</strong> pada Gantt Chart. Klik sel untuk memilih{' '}
                <strong>Potong</strong> (berubah merah) atau <strong>Bayar di sini</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDeductAllUnresolved}
            className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
          >
            Potong Semua Bentrok Belum Dibayar
          </button>
        </div>
      )}

      {/* Gantt Chart Utama */}
      <div className="card overflow-hidden p-4 sm:p-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-xs">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="w-10 border border-slate-700 bg-white px-2 py-2 text-center text-[11px] font-bold uppercase text-slate-900"
                >
                  NO
                </th>
                <th
                  rowSpan={2}
                  className="min-w-[240px] border border-slate-700 bg-white px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-900"
                >
                  NAMA / NIP
                </th>
                {monthGroups.map((mg) => (
                  <th
                    key={mg.key}
                    colSpan={mg.count}
                    className="border border-slate-700 bg-white px-2 py-1.5 text-center text-xs font-bold uppercase tracking-wide text-slate-900"
                  >
                    {mg.monthLabel}
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="w-16 border border-slate-700 bg-white px-2 py-2 text-center text-[11px] font-bold text-slate-900"
                >
                  Jml UH
                </th>
              </tr>
              <tr>
                {evaluated.calendarDates.map((iso) => {
                  const isRed = redSet.has(iso);
                  const holiday = evaluated.holidayByDate[iso];
                  const weekend = isWeekendIso(iso);
                  const title = holiday
                    ? `${formatTanggalDmy(iso)} · ${holiday.nama}`
                    : weekend
                      ? `${formatTanggalDmy(iso)} · Akhir Pekan (${NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(iso))]})`
                      : `${formatTanggalDmy(iso)} (${NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(iso))]})`;
                  return (
                    <th
                      key={iso}
                      title={title}
                      className={`w-9 min-w-[34px] border border-slate-700 bg-white px-1 py-1.5 text-center text-xs font-bold tabular-nums ${
                        isRed ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {Number(iso.slice(8, 10))}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {evaluated.personil.map((p, idx) => {
                const hasNote = Boolean((catatanByPegawai[p.id_pegawai] ?? '').trim());
                return (
                  <tr key={p.id_pegawai}>
                    <td className="border border-slate-700 bg-white px-2 py-2 text-center font-medium text-slate-800 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-700 bg-white px-3 py-2 align-middle">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 underline decoration-slate-800 underline-offset-2">
                            {p.nama_tampil}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-700 tabular-nums">
                            {p.jenis_id}. {p.id_pegawai}
                          </p>
                          {p.peran && (
                            <p className="mt-0.5 text-[10px] text-slate-500">{p.peran}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveNotePegawaiId((prev) =>
                              prev === p.id_pegawai ? null : p.id_pegawai
                            )
                          }
                          title={hasNote ? `Catatan: ${catatanByPegawai[p.id_pegawai]}` : 'Tambah/lihat catatan personil'}
                          className={`mt-0.5 shrink-0 rounded p-1 transition-colors ${
                            hasNote
                              ? 'bg-maritime-50 text-maritime-700 hover:bg-maritime-100'
                              : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                          }`}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    {p.days.map((d) => {
                      const holidayName = evaluated.holidayByDate[d.tanggal]?.nama;
                      const isUnresolved = d.primaryKind === 'overlap_unpaid' && !d.override;
                      const isInspected =
                        inspectedCell?.idPegawai === p.id_pegawai &&
                        inspectedCell?.day.tanggal === d.tanggal;
                      const colorCfg = GANTT_COLORS[d.ganttColor];
                      return (
                        <td
                          key={d.tanggal}
                          className="border border-slate-700 p-0 align-middle"
                          style={{ backgroundColor: colorCfg.hex }}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleDay(p, d)}
                            onMouseEnter={() =>
                              setInspectedCell({
                                idPegawai: p.id_pegawai,
                                namaTampil: p.nama_tampil,
                                day: d,
                              })
                            }
                            title={buildCellTooltip(p, d, holidayName)}
                            aria-label={`${p.nama_tampil} ${formatTanggalDmy(d.tanggal)} ${colorCfg.label}`}
                            className={`relative flex h-11 w-full items-center justify-center transition-opacity ${
                              isLocked ? 'cursor-default' : 'cursor-pointer hover:opacity-85'
                            } ${isInspected ? 'ring-2 ring-inset ring-navy-900' : ''}`}
                          >
                            {isUnresolved && (
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[11px] font-black text-white shadow-sm"
                                aria-hidden="true"
                              >
                                !
                              </span>
                            )}
                            {Boolean(d.override) && (
                              <span
                                className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-navy-900/75"
                                title="Diubah manual oleh Admin"
                              />
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="border border-slate-700 bg-white px-2 py-2 text-center font-bold text-slate-900 tabular-nums">
                      <span className="text-sm">{p.hari_netto}</span>
                      {p.terkena_cap && (
                        <span
                          className="block text-[9px] font-semibold text-amber-700"
                          title={`Hari efektif kalender (${p.hari_efektif_kalender}) dibatasi cap bruto (${p.hari_bruto})`}
                        >
                          cap {p.hari_bruto}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {/* Baris Total */}
              <tr className="bg-slate-50">
                <td
                  colSpan={2 + evaluated.calendarDates.length}
                  className="border border-slate-700 px-3 py-2 text-right text-xs font-bold uppercase tracking-wide text-slate-900"
                >
                  TOTAL
                </td>
                <td className="border border-slate-700 px-2 py-2 text-center text-sm font-bold text-navy-900 tabular-nums">
                  {t.hari_netto}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Detail bar sel yang di-hover / diklik */}
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
          {liveInspectedDay && inspectedCell ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-sm border border-slate-600"
                style={{ backgroundColor: GANTT_COLORS[liveInspectedDay.ganttColor].hex }}
              />
              <span className="font-bold text-navy-900">{inspectedCell.namaTampil}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono font-semibold tabular-nums">
                {NAMA_HARI_PENDEK[utcDayOfWeek(isoToUtcDay(liveInspectedDay.tanggal))]},{' '}
                {formatTanggalDmy(liveInspectedDay.tanggal)}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-medium">
                {GANTT_COLORS[liveInspectedDay.ganttColor].label}
              </span>
              {(inspectedHoliday || liveInspectedDay.factors.length > 0) && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600">
                    {[
                      inspectedHoliday ? `${inspectedHoliday.nama}` : '',
                      ...liveInspectedDay.factors.map((f) => `${f.label} (${f.detail})`),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </>
              )}
              {liveInspectedDay.override && (
                <span className="rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  Override: {liveInspectedDay.override === 'pay' ? 'Dibayar' : 'Dipotong'}
                </span>
              )}
              {liveInspectedDay.primaryKind === 'overlap_unpaid' && !liveInspectedDay.override && (
                <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                  Klik sel untuk memotong / membayar
                </span>
              )}
            </div>
          ) : (
            <p className="text-slate-500">
              {isLocked
                ? 'Arahkan kursor atau klik sel tanggal pada Gantt Chart untuk melihat detail status & faktor.'
                : 'Arahkan kursor untuk melihat detail faktor, atau klik sel tanggal untuk mengubah status Bayar ↔ Potong (titik kecil menandakan override manual).'}
            </p>
          )}
        </div>

        {/* Editor catatan personil opsional */}
        {activeNotePersonil && (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-maritime-200 bg-maritime-50/40 px-3.5 py-3">
            <div className="min-w-[220px] flex-1">
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Catatan untuk {activeNotePersonil.nama_tampil} (opsional, ikut tampil di Excel/PDF bila ada)
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={catatanByPegawai[activeNotePersonil.id_pegawai] ?? ''}
                onChange={(e) =>
                  setCatatanByPegawai((prev) => ({
                    ...prev,
                    [activeNotePersonil.id_pegawai]: e.target.value,
                  }))
                }
                placeholder="Contoh: Dibayarkan di ST ini karena penugasan utama"
                className="input-field bg-white py-1.5 text-xs disabled:bg-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => setActiveNotePegawaiId(null)}
              className="btn-secondary py-1.5 text-xs"
            >
              Selesai
            </button>
          </div>
        )}

        {/* Legenda 4 Warna sesuai contoh */}
        <div className="mt-4 inline-block border border-slate-700 bg-white">
          {GANTT_LEGEND_ITEMS.map((colorKey, idx) => (
            <div
              key={colorKey}
              className={`flex items-center gap-3 px-3 py-1.5 text-xs text-slate-900 ${
                idx > 0 ? 'border-t border-slate-300' : ''
              }`}
            >
              <span
                className="inline-block h-4 w-10 shrink-0 border border-slate-700"
                style={{ backgroundColor: GANTT_COLORS[colorKey].hex }}
              />
              <span className="font-medium">{GANTT_COLORS[colorKey].label}</span>
            </div>
          ))}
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
              disabled={saving || resetting}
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
              disabled={saving || resetting}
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
            message: 'Data cuti / dinas luar berhasil ditambahkan. Gantt Chart dan hari netto telah diperbarui otomatis.',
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
              Total Hari Netto <strong>{t.hari_netto} UH</strong> (dari {t.hari_bruto} hari bruto).
            </p>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanggal Pembayaran (dd/mm/yyyy)
                </label>
                <DateInput
                  value={tanggalBayar}
                  onChange={setTanggalBayar}
                  className="input-field text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Catatan / No. SPM (Opsional)
                </label>
                <input
                  type="text"
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Contoh: SPM No. 042/GU/ITDA/2026"
                  className="input-field text-xs"
                />
              </div>
            </div>
            {t.unresolved_overlaps > 0 && (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Perhatian: masih ada <strong>{t.unresolved_overlaps}</strong> tanggal bentrok belum
                dibayar yang belum Anda putuskan.
              </p>
            )}
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
              Tanggal yang dibayarkan pada surat ini akan otomatis memotong tumpang tindih di surat
              tugas lain yang belum dibayar. Bila diperlukan revisi SPJ, Anda tetap dapat membukanya
              kembali ke Draft atau meresetnya.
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
                disabled={saving || !isValidIsoDate(tanggalBayar)}
                onClick={() =>
                  persistUji(
                    'dibayar',
                    'Surat tugas berhasil ditandai Sudah Dibayar dan kertas kerja telah dikunci.'
                  )
                }
                className="btn-primary bg-emerald-700 text-xs hover:bg-emerald-800 disabled:opacity-50"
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

      {/* Konfirmasi Reset Uji Pembayaran */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">
              {savedRecord ? 'Reset Uji Pembayaran ke Belum Diuji?' : 'Bersihkan Perubahan Lokal?'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {savedRecord ? (
                <>
                  Data perhitungan untuk <strong className="font-mono">{surat.nomor_surat}</strong>{' '}
                  pada sheet <code>uji_pembayaran</code> akan dihapus seluruhnya (termasuk override,
                  catatan, tanggal pembayaran, dan status kunci tumpang tindih). Status akan kembali
                  menjadi <strong>Belum Diuji</strong>.
                </>
              ) : (
                <>
                  Seluruh klik override dan catatan sementara yang belum disimpan untuk surat{' '}
                  <strong className="font-mono">{surat.nomor_surat}</strong> akan dikembalikan ke
                  hasil otomatis awal.
                </>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setShowResetConfirm(false)}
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
                {resetting
                  ? 'Mereset...'
                  : savedRecord
                    ? 'Ya, Reset ke Belum Diuji'
                    : 'Ya, Bersihkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
