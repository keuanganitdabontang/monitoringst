import type {
  DateOverrideAction,
  HariLibur,
  JenisId,
  Ketidakhadiran,
  Pegawai,
  Penugasan,
  StatusUjiPembayaran,
  SuratTugas,
  UjiPembayaranDetail,
  UjiPembayaranRecord,
} from '../types/models';
import { getHariAktif } from './hariAktif';
import {
  formatTanggalDmy,
  isValidIsoDate,
  isoToUtcDay,
  isWeekendIso,
  NAMA_BULAN_PANJANG,
  utcDayToIso,
} from './tanggal';

export type DayFactorKind =
  | 'weekend'
  | 'libur'
  | 'cuti'
  | 'dinas_luar'
  | 'overlap_paid'
  | 'overlap_unpaid';

export interface DayFactor {
  kind: DayFactorKind;
  label: string;
  detail: string;
  refId?: string;
}

export type EffectiveDayCategory =
  | 'paid'
  | 'weekend'
  | 'libur'
  | 'cuti'
  | 'dinas_luar'
  | 'tumpang_tindih'
  | 'manual';

export type GanttCellColor =
  | 'normal_uh'
  | 'holiday_uh'
  | 'tidak_hadir'
  | 'double_penugasan'
  | 'kosong';

export const GANTT_COLORS: Record<
  GanttCellColor,
  { hex: string; argb: string; rgb: [number, number, number]; label: string }
> = {
  normal_uh: {
    hex: '#7CC8F8',
    argb: 'FF7CC8F8',
    rgb: [124, 200, 248],
    label: 'Normal, terhitung UH',
  },
  tidak_hadir: {
    hex: '#FACC48',
    argb: 'FFFACC48',
    rgb: [250, 204, 72],
    label: 'Tidak Hadir Kantor (Cuti / Dinas Luar)',
  },
  double_penugasan: {
    hex: '#F87171',
    argb: 'FFF87171',
    rgb: [248, 113, 113],
    label: 'Double Penugasan',
  },
  holiday_uh: {
    hex: '#BCE0B3',
    argb: 'FFBCE0B3',
    rgb: [188, 224, 179],
    label: 'terhitung UH, penugasan ditanggal merah/hari libur',
  },
  kosong: {
    hex: '#FFFFFF',
    argb: 'FFFFFFFF',
    rgb: [255, 255, 255],
    label: 'Tidak dihitung UH',
  },
};

export const GANTT_LEGEND_ITEMS: readonly GanttCellColor[] = [
  'normal_uh',
  'tidak_hadir',
  'double_penugasan',
  'holiday_uh',
];

export interface MonthGroup {
  key: string;
  monthLabel: string;
  count: number;
}

export function groupDatesByMonth(dates: string[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const iso of dates) {
    if (!isValidIsoDate(iso)) continue;
    const year = iso.slice(0, 4);
    const monthIdx = Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1));
    const key = `${year}-${iso.slice(5, 7)}`;
    const monthLabel = NAMA_BULAN_PANJANG[monthIdx].toUpperCase();
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.count += 1;
    } else {
      groups.push({ key, monthLabel, count: 1 });
    }
  }
  return groups;
}

export interface EvaluatedDay {
  tanggal: string;
  isWeekend: boolean;
  isHoliday: boolean;
  isRedDate: boolean;
  factors: DayFactor[];
  primaryKind: DayFactorKind | 'normal';
  defaultDeduct: boolean;
  isDeducted: boolean;
  override?: DateOverrideAction;
  effectiveCategory: EffectiveDayCategory;
  ganttColor: GanttCellColor;
}

export interface EvaluatedPersonilPembayaran {
  id_pegawai: string;
  jenis_id: JenisId;
  urutan: number;
  nama_snapshot: string;
  nama_tampil: string;
  peran: string;
  hari_bruto: number;
  hari_kalender: number;
  potong_libur: number;
  potong_tumpang_tindih: number;
  potong_cuti: number;
  potong_dinas_luar: number;
  potong_manual: number;
  total_potongan: number;
  hari_efektif_kalender: number;
  hari_netto: number;
  terkena_cap: boolean;
  unresolvedOverlapCount: number;
  tanggal_dibayar: string[];
  days: EvaluatedDay[];
  overrides: Record<string, DateOverrideAction>;
  catatan_personil: string;
}

export interface EvaluatedSuratPembayaran {
  surat: SuratTugas;
  status: StatusUjiPembayaran;
  calendarDates: string[];
  redDateSet: string[];
  holidayByDate: Record<string, HariLibur>;
  personil: EvaluatedPersonilPembayaran[];
  totals: {
    hari_bruto: number;
    hari_kalender: number;
    potong_libur: number;
    potong_tumpang_tindih: number;
    potong_cuti: number;
    potong_dinas_luar: number;
    potong_manual: number;
    hari_netto: number;
    unresolved_overlaps: number;
  };
}

export interface EvaluateSuratPembayaranParams {
  surat: SuratTugas;
  penugasanSurat: Penugasan[];
  allSurats: SuratTugas[];
  allPenugasan: Penugasan[];
  pegawaiById: Map<string, Pegawai>;
  ketidakhadiran: Ketidakhadiran[];
  hariLibur: HariLibur[];
  ujiPembayaranList: UjiPembayaranRecord[];
  overridesByPegawai?: Record<string, Record<string, DateOverrideAction>>;
  catatanByPegawai?: Record<string, string>;
}

const PRIORITY: DayFactorKind[] = [
  'weekend',
  'libur',
  'cuti',
  'dinas_luar',
  'overlap_paid',
  'overlap_unpaid',
];

function expandRangeIso(mulai: string, selesai: string): string[] {
  if (!isValidIsoDate(mulai) || !isValidIsoDate(selesai)) return [];
  const start = isoToUtcDay(mulai);
  const end = isoToUtcDay(selesai);
  if (end < start) return [];
  const out: string[] = [];
  for (let d = start; d <= end; d += 1) {
    out.push(utcDayToIso(d));
  }
  return out;
}

function pickPrimaryKind(factors: DayFactor[]): DayFactorKind | 'normal' {
  for (const kind of PRIORITY) {
    if (factors.some((f) => f.kind === kind)) return kind;
  }
  return 'normal';
}

function categoryForDeducted(primaryKind: DayFactorKind | 'normal'): EffectiveDayCategory {
  if (primaryKind === 'weekend') return 'weekend';
  if (primaryKind === 'libur') return 'libur';
  if (primaryKind === 'cuti') return 'cuti';
  if (primaryKind === 'dinas_luar') return 'dinas_luar';
  if (primaryKind === 'overlap_paid' || primaryKind === 'overlap_unpaid') return 'tumpang_tindih';
  return 'manual';
}

/**
 * Menghitung hari netto pembayaran per personil pada 1 Surat Tugas dengan tampilan Gantt Chart kalender penuh:
 * - Seluruh tanggal kalender dari tanggal_mulai s.d. tanggal_selesai ditampilkan.
 * - Tanggal merah (Sabtu/Minggu atau hari libur nasional/cuti bersama) ditandai isRedDate = true.
 * - Pada ST 'kerja': akhir pekan dan hari libur nasional tidak dihitung UH otomatis (bisa di-override bayar -> holiday_uh Hijau Muda).
 * - Pada ST 'kalender': akhir pekan dan hari libur nasional terhitung UH otomatis (holiday_uh Hijau Muda) kecuali ada Cuti/DL/Bentrok.
 * - Satu tanggal tidak pernah memotong lebih dari 1 hari (prioritas: weekend > libur > cuti > dinas_luar > overlap_paid > overlap_unpaid).
 * - Tumpang tindih dengan ST yang sudah 'dibayar' otomatis memotong tanggal yang dibayarkan di surat lawan (double_penugasan Merah).
 * - Tumpang tindih dengan ST yang belum 'dibayar' ditandai 'overlap_unpaid' (tidak dipotong otomatis, menunggu pilihan Admin).
 * - Hari netto dibatasi maksimal sebesar hari_bruto tertulis personil (cap).
 */
export function evaluateSuratPembayaran(
  params: EvaluateSuratPembayaranParams
): EvaluatedSuratPembayaran {
  const {
    surat,
    penugasanSurat,
    allSurats,
    allPenugasan,
    pegawaiById,
    ketidakhadiran,
    hariLibur,
    ujiPembayaranList,
    overridesByPegawai = {},
    catatanByPegawai = {},
  } = params;

  const calendarDates = expandRangeIso(surat.tanggal_mulai, surat.tanggal_selesai);
  const activeDates = getHariAktif(surat.tanggal_mulai, surat.tanggal_selesai, surat.satuan_hari);
  const activeDateSet = new Set(activeDates);

  const holidayMap = new Map<string, HariLibur>();
  const holidayByDateRecord: Record<string, HariLibur> = {};
  const calendarDateSet = new Set(calendarDates);
  for (const h of hariLibur) {
    if (calendarDateSet.has(h.tanggal)) {
      holidayMap.set(h.tanggal, h);
      holidayByDateRecord[h.tanggal] = h;
    }
  }

  const redDateList: string[] = [];
  for (const tgl of calendarDates) {
    if (isWeekendIso(tgl) || holidayMap.has(tgl)) {
      redDateList.push(tgl);
    }
  }

  const ujiBySuratId = new Map<string, UjiPembayaranRecord>();
  for (const u of ujiPembayaranList) {
    ujiBySuratId.set(u.surat_id, u);
  }
  const currentUji = ujiBySuratId.get(surat.id);
  const status: StatusUjiPembayaran = currentUji ? currentUji.status : 'belum_diuji';

  const activeSuratMap = new Map<string, SuratTugas>();
  for (const s of allSurats) {
    if (s.is_deleted || s.id === surat.id) continue;
    activeSuratMap.set(s.id, s);
  }

  const otherPgByPegawai = new Map<string, { surat: SuratTugas; pg: Penugasan }[]>();
  for (const pg of allPenugasan) {
    const otherSurat = activeSuratMap.get(pg.surat_id);
    if (!otherSurat) continue;
    if (otherSurat.tanggal_selesai < surat.tanggal_mulai || otherSurat.tanggal_mulai > surat.tanggal_selesai) {
      continue;
    }
    const list = otherPgByPegawai.get(pg.id_pegawai);
    if (list) list.push({ surat: otherSurat, pg });
    else otherPgByPegawai.set(pg.id_pegawai, [{ surat: otherSurat, pg }]);
  }

  const absenceByPegawai = new Map<string, Ketidakhadiran[]>();
  for (const k of ketidakhadiran) {
    if (k.tanggal_selesai < surat.tanggal_mulai || k.tanggal_mulai > surat.tanggal_selesai) {
      continue;
    }
    const list = absenceByPegawai.get(k.id_pegawai);
    if (list) list.push(k);
    else absenceByPegawai.set(k.id_pegawai, [k]);
  }

  const sortedPersonil = [...penugasanSurat].sort((a, b) => a.urutan - b.urutan);

  const personilResults: EvaluatedPersonilPembayaran[] = sortedPersonil.map((pg, idx) => {
    const factorsByDate = new Map<string, DayFactor[]>();
    const addRawFactor = (tgl: string, factor: DayFactor) => {
      const list = factorsByDate.get(tgl);
      if (list) list.push(factor);
      else factorsByDate.set(tgl, [factor]);
    };
    const addActiveFactor = (tgl: string, factor: DayFactor) => {
      if (!activeDateSet.has(tgl)) return;
      addRawFactor(tgl, factor);
    };

    // 1. Akhir pekan & Hari libur nasional / cuti bersama pada ST 'kerja'
    if (surat.satuan_hari === 'kerja') {
      for (const tgl of calendarDates) {
        if (isWeekendIso(tgl)) {
          addRawFactor(tgl, {
            kind: 'weekend',
            label: 'Akhir Pekan',
            detail: 'Sabtu/Minggu (ST Hari Kerja)',
            refId: tgl,
          });
        } else {
          const h = holidayMap.get(tgl);
          if (h) {
            addRawFactor(tgl, {
              kind: 'libur',
              label: h.jenis === 'cuti_bersama' ? 'Cuti Bersama' : 'Libur Nasional',
              detail: h.nama,
              refId: tgl,
            });
          }
        }
      }
    }

    // 2. Cuti & Dinas Luar Kota milik pegawai (hanya pada tanggal aktif ST)
    const pegAbsences = absenceByPegawai.get(pg.id_pegawai) ?? [];
    for (const abs of pegAbsences) {
      const dates = expandRangeIso(abs.tanggal_mulai, abs.tanggal_selesai);
      const isDl = abs.kategori === 'dinas_luar';
      const detailParts = [abs.jenis];
      if (abs.keterangan) detailParts.push(abs.keterangan);
      if (abs.nomor_referensi) detailParts.push(`Ref: ${abs.nomor_referensi}`);
      for (const d of dates) {
        addActiveFactor(d, {
          kind: isDl ? 'dinas_luar' : 'cuti',
          label: isDl ? 'Dinas Luar' : 'Cuti',
          detail: detailParts.join(' · '),
          refId: abs.id,
        });
      }
    }

    // 3. Tumpang tindih surat tugas lain (hanya pada tanggal aktif ST)
    const peerList = otherPgByPegawai.get(pg.id_pegawai) ?? [];
    for (const { surat: otherSurat } of peerList) {
      const otherUji = ujiBySuratId.get(otherSurat.id);
      if (otherUji?.status === 'dibayar') {
        const snap = otherUji.detail?.personil?.find((p) => p.id_pegawai === pg.id_pegawai);
        let paidDates: string[];
        if (snap) {
          paidDates =
            snap.tanggal_dibayar.length > 0 || snap.hari_netto === 0
              ? snap.tanggal_dibayar
              : getHariAktif(otherSurat.tanggal_mulai, otherSurat.tanggal_selesai, otherSurat.satuan_hari);
        } else {
          paidDates = getHariAktif(
            otherSurat.tanggal_mulai,
            otherSurat.tanggal_selesai,
            otherSurat.satuan_hari
          );
        }
        const tglBayarInfo = otherUji.tanggal_bayar
          ? ` (dibayar ${formatTanggalDmy(otherUji.tanggal_bayar)})`
          : ' (sudah dibayar)';
        for (const d of paidDates) {
          addActiveFactor(d, {
            kind: 'overlap_paid',
            label: 'Bentrok (Dibayar)',
            detail: `${otherSurat.nomor_surat}${tglBayarInfo}`,
            refId: otherSurat.id,
          });
        }
      } else {
        const otherActive = getHariAktif(
          otherSurat.tanggal_mulai,
          otherSurat.tanggal_selesai,
          otherSurat.satuan_hari
        );
        for (const d of otherActive) {
          addActiveFactor(d, {
            kind: 'overlap_unpaid',
            label: 'Bentrok (Belum Dibayar)',
            detail: `${otherSurat.nomor_surat} (status: ${otherUji?.status === 'draft' ? 'Draft Uji' : 'Belum Diuji'})`,
            refId: otherSurat.id,
          });
        }
      }
    }

    const pegOverrides = overridesByPegawai[pg.id_pegawai] ?? {};
    let potong_libur = 0;
    let potong_tumpang_tindih = 0;
    let potong_cuti = 0;
    let potong_dinas_luar = 0;
    let potong_manual = 0;
    let unresolvedOverlapCount = 0;
    const nonDeductedDates: string[] = [];

    const draftDays: Omit<EvaluatedDay, 'ganttColor'>[] = calendarDates.map((tgl) => {
      const isWeekend = isWeekendIso(tgl);
      const isHoliday = holidayMap.has(tgl);
      const isRedDate = isWeekend || isHoliday;
      const factors = factorsByDate.get(tgl) ?? [];
      const primaryKind = pickPrimaryKind(factors);
      const defaultDeduct =
        primaryKind === 'weekend' ||
        primaryKind === 'libur' ||
        primaryKind === 'cuti' ||
        primaryKind === 'dinas_luar' ||
        primaryKind === 'overlap_paid';
      const override = pegOverrides[tgl];
      const isDeducted = override === 'pay' ? false : override === 'deduct' ? true : defaultDeduct;

      if (primaryKind === 'overlap_unpaid' && !override) {
        unresolvedOverlapCount += 1;
      }

      let effectiveCategory: EffectiveDayCategory = 'paid';
      if (isDeducted) {
        effectiveCategory = categoryForDeducted(primaryKind);
        if (effectiveCategory === 'libur') potong_libur += 1;
        else if (effectiveCategory === 'cuti') potong_cuti += 1;
        else if (effectiveCategory === 'dinas_luar') potong_dinas_luar += 1;
        else if (effectiveCategory === 'tumpang_tindih') potong_tumpang_tindih += 1;
        else if (effectiveCategory === 'manual') potong_manual += 1;
      } else {
        nonDeductedDates.push(tgl);
      }

      return {
        tanggal: tgl,
        isWeekend,
        isHoliday,
        isRedDate,
        factors,
        primaryKind,
        defaultDeduct,
        isDeducted,
        override,
        effectiveCategory,
      };
    });

    const total_potongan =
      potong_libur + potong_tumpang_tindih + potong_cuti + potong_dinas_luar + potong_manual;
    const hari_bruto = pg.jumlah_hari > 0 ? pg.jumlah_hari : surat.jumlah_hari;
    const hari_efektif_kalender = nonDeductedDates.length;
    const hari_netto = Math.max(0, Math.min(hari_bruto, hari_efektif_kalender));
    const terkena_cap = hari_efektif_kalender > hari_bruto;
    const tanggal_dibayar = nonDeductedDates.slice(0, hari_netto);
    const paidDateSet = new Set(tanggal_dibayar);

    const days: EvaluatedDay[] = draftDays.map((d) => {
      let ganttColor: GanttCellColor = 'kosong';
      if (!d.isDeducted && paidDateSet.has(d.tanggal)) {
        ganttColor = d.isRedDate ? 'holiday_uh' : 'normal_uh';
      } else if (
        d.isDeducted &&
        (d.effectiveCategory === 'cuti' || d.effectiveCategory === 'dinas_luar')
      ) {
        ganttColor = 'tidak_hadir';
      } else if (d.isDeducted && d.effectiveCategory === 'tumpang_tindih') {
        ganttColor = 'double_penugasan';
      }
      return { ...d, ganttColor };
    });

    const master = pegawaiById.get(pg.id_pegawai);
    const digitsOnly = String(pg.id_pegawai || '').replace(/\D/g, '');
    const jenis_id: JenisId = master?.jenis_id || (digitsOnly.length === 16 ? 'NIK' : 'NIP');

    return {
      id_pegawai: pg.id_pegawai,
      jenis_id,
      urutan: pg.urutan || idx + 1,
      nama_snapshot: pg.nama_snapshot,
      nama_tampil: master?.nama_lengkap || pg.nama_snapshot || pg.id_pegawai,
      peran: pg.peran,
      hari_bruto,
      hari_kalender: activeDates.length,
      potong_libur,
      potong_tumpang_tindih,
      potong_cuti,
      potong_dinas_luar,
      potong_manual,
      total_potongan,
      hari_efektif_kalender,
      hari_netto,
      terkena_cap,
      unresolvedOverlapCount,
      tanggal_dibayar,
      days,
      overrides: { ...pegOverrides },
      catatan_personil: catatanByPegawai[pg.id_pegawai] ?? '',
    };
  });

  const totals = personilResults.reduce(
    (acc, p) => ({
      hari_bruto: acc.hari_bruto + p.hari_bruto,
      hari_kalender: acc.hari_kalender + p.hari_kalender,
      potong_libur: acc.potong_libur + p.potong_libur,
      potong_tumpang_tindih: acc.potong_tumpang_tindih + p.potong_tumpang_tindih,
      potong_cuti: acc.potong_cuti + p.potong_cuti,
      potong_dinas_luar: acc.potong_dinas_luar + p.potong_dinas_luar,
      potong_manual: acc.potong_manual + p.potong_manual,
      hari_netto: acc.hari_netto + p.hari_netto,
      unresolved_overlaps: acc.unresolved_overlaps + p.unresolvedOverlapCount,
    }),
    {
      hari_bruto: 0,
      hari_kalender: 0,
      potong_libur: 0,
      potong_tumpang_tindih: 0,
      potong_cuti: 0,
      potong_dinas_luar: 0,
      potong_manual: 0,
      hari_netto: 0,
      unresolved_overlaps: 0,
    }
  );

  return {
    surat,
    status,
    calendarDates,
    redDateSet: redDateList,
    holidayByDate: holidayByDateRecord,
    personil: personilResults,
    totals,
  };
}

export function toUjiPembayaranDetail(evaluated: EvaluatedSuratPembayaran): UjiPembayaranDetail {
  return {
    personil: evaluated.personil.map((p) => ({
      id_pegawai: p.id_pegawai,
      nama_snapshot: p.nama_snapshot,
      peran: p.peran,
      hari_bruto: p.hari_bruto,
      hari_kalender: p.hari_kalender,
      potong_libur: p.potong_libur,
      potong_tumpang_tindih: p.potong_tumpang_tindih,
      potong_cuti: p.potong_cuti,
      potong_dinas_luar: p.potong_dinas_luar,
      potong_manual: p.potong_manual,
      hari_netto: p.hari_netto,
      terkena_cap: p.terkena_cap,
      tanggal_dibayar: p.tanggal_dibayar,
      overrides: p.overrides,
      catatan_personil: p.catatan_personil || undefined,
    })),
  };
}
