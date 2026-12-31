import type { OverlapCase, OverlapIndex, Pegawai, Penugasan, SuratTugas } from '../types/models';
import { getHariAktifDays, isAktifPadaTanggal } from './hariAktif';
import { isValidIsoDate, isoToUtcDay, NAMA_BULAN_PENDEK } from './tanggal';

export interface PeriodeFilter {
  mulai: string; // YYYY-MM-DD (inklusif)
  selesai: string; // YYYY-MM-DD (inklusif)
}

export const UNASSIGNED_UNIT_KERJA = 'Lainnya / Belum Ditentukan';

export function isWakilPenanggungJawab(peran: string): boolean {
  return /^wakil\s+penanggung\s*jawab\b|^wpj$/i.test((peran || '').trim());
}

export function detectWpjUnitKerja(
  personil: { id_pegawai: string; peran: string; urutan?: number }[],
  pegawaiById: Map<string, Pegawai>
): string {
  const sorted = [...personil].sort((a, b) => (a.urutan ?? 0) - (b.urutan ?? 0));
  for (const p of sorted) {
    if (!isWakilPenanggungJawab(p.peran)) continue;
    const uk = (pegawaiById.get((p.id_pegawai || '').trim())?.unit_kerja || '').trim();
    if (uk) return uk;
  }
  return '';
}

export function resolveSuratUnitKerja(
  surat: Pick<SuratTugas, 'unit_kerja'>,
  penugasanSurat: { id_pegawai: string; peran: string; urutan?: number }[],
  pegawaiById: Map<string, Pegawai>
): { unit_kerja: string; source: 'manual' | 'wpj' | 'none' } {
  const manual = (surat.unit_kerja || '').trim();
  if (manual) return { unit_kerja: manual, source: 'manual' };
  const wpjUnit = detectWpjUnitKerja(penugasanSurat, pegawaiById);
  if (wpjUnit) return { unit_kerja: wpjUnit, source: 'wpj' };
  return { unit_kerja: '', source: 'none' };
}

export interface RekapPersonilRow {
  id_pegawai: string;
  jenis_id: string;
  nama: string;
  nama_lengkap: string;
  jabatan: string;
  perangkat_daerah: string;
  unit_kerja: string;
  aktif: boolean;
  jumlah_surat: number;
  jumlah_hari_tugas: number; // Gabungan hari aktif unik (tidak hitung ganda!)
  jumlah_hari_aktual: number; // Total hari penugasan aktual (tumpang tindih dihitung semua)
  jumlah_tumpang_tindih: number;
  peran_terbanyak: string;
  overlaps: OverlapCase[];
}

export interface BerandaStats {
  total_surat: number;
  personil_unik: number;
  sedang_bertugas_hari_ini: number;
  jumlah_tumpang_tindih: number;
  personil_hari_ini: {
    id_pegawai: string;
    nama_lengkap: string;
    perangkat_daerah: string;
    unit_kerja: string;
    surat_list: { id: string; nomor_surat: string; peran: string; tanggal_selesai: string }[];
  }[];
  kasus_tumpang_tindih: OverlapCase[];
}

export interface DetailPersonilRiwayatRow {
  surat: SuratTugas;
  penugasan: Penugasan;
  overlaps: {
    case: OverlapCase;
    lawan_id: string;
    lawan_nomor: string;
    lawan_perihal: string;
  }[];
}

export interface RingkasanTahunan {
  tahun: number;
  jumlah_surat: number;
  jumlah_hari_tugas: number;
  distribusi_peran: { peran: string; jumlah: number }[];
}

export interface TopPersonilStat {
  id_pegawai: string;
  nama: string;
  unit_kerja: string;
  hariAktual: number;
  hariUnik: number;
  surat: number;
}

export interface StatistikData {
  perBulan: { bulan: string; jumlahSurat: number }[];
  topPersonilByHariAktual: TopPersonilStat[];
  topPersonilByHariUnik: TopPersonilStat[];
  topPersonilBySurat: TopPersonilStat[];
  suratPerUnitKerja: { unitKerja: string; jumlahSurat: number; isUnassigned: boolean }[];
}

function suratIntersectsPeriode(surat: SuratTugas, periode?: PeriodeFilter): boolean {
  if (!periode) return true;
  if (!isValidIsoDate(periode.mulai) || !isValidIsoDate(periode.selesai)) return true;
  const sStart = isoToUtcDay(surat.tanggal_mulai);
  const sEnd = isoToUtcDay(surat.tanggal_selesai);
  const pStart = isoToUtcDay(periode.mulai);
  const pEnd = isoToUtcDay(periode.selesai);
  return sStart <= pEnd && pStart <= sEnd;
}

function clippedActiveDays(surat: SuratTugas, periode?: PeriodeFilter): number[] {
  let mulai = surat.tanggal_mulai;
  let selesai = surat.tanggal_selesai;
  if (periode && isValidIsoDate(periode.mulai) && isValidIsoDate(periode.selesai)) {
    const pStart = isoToUtcDay(periode.mulai);
    const pEnd = isoToUtcDay(periode.selesai);
    const sStart = isoToUtcDay(mulai);
    const sEnd = isoToUtcDay(selesai);
    if (sEnd < pStart || sStart > pEnd) return [];
    if (sStart < pStart) mulai = periode.mulai;
    if (sEnd > pEnd) selesai = periode.selesai;
  }
  return getHariAktifDays(mulai, selesai, surat.satuan_hari);
}

function topPeran(counts: Map<string, number>): string {
  let best = '-';
  let max = 0;
  for (const [peran, count] of counts.entries()) {
    if (count > max) {
      max = count;
      best = peran;
    }
  }
  return best;
}

export function computeRekapPersonil(
  surats: SuratTugas[],
  penugasans: Penugasan[],
  pegawais: Pegawai[],
  overlapIndex: OverlapIndex,
  options?: {
    periode?: PeriodeFilter;
    unit?: string;
    search?: string;
    onlyWithAssignment?: boolean;
  }
): RekapPersonilRow[] {
  const activeSuratMap = new Map<string, SuratTugas>();
  for (const s of surats) {
    if (!s.is_deleted) activeSuratMap.set(s.id, s);
  }

  const pegawaiMap = new Map<string, Pegawai>();
  for (const p of pegawais) {
    pegawaiMap.set(p.id_pegawai, p);
  }

  // Kumpulkan semua id_pegawai dari master maupun penugasan
  const allIds = new Set<string>();
  for (const p of pegawais) allIds.add(p.id_pegawai);
  for (const pg of penugasans) {
    if (pg.id_pegawai && activeSuratMap.has(pg.surat_id)) {
      allIds.add(pg.id_pegawai);
    }
  }

  const byPegawaiPenugasan = new Map<string, Penugasan[]>();
  for (const pg of penugasans) {
    if (!pg.id_pegawai || !activeSuratMap.has(pg.surat_id)) continue;
    const list = byPegawaiPenugasan.get(pg.id_pegawai);
    if (list) list.push(pg);
    else byPegawaiPenugasan.set(pg.id_pegawai, [pg]);
  }

  const pStart = options?.periode && isValidIsoDate(options.periode.mulai) ? isoToUtcDay(options.periode.mulai) : -Infinity;
  const pEnd = options?.periode && isValidIsoDate(options.periode.selesai) ? isoToUtcDay(options.periode.selesai) : Infinity;

  const rows: RekapPersonilRow[] = [];

  for (const idPegawai of allIds) {
    const master = pegawaiMap.get(idPegawai);
    const list = byPegawaiPenugasan.get(idPegawai) ?? [];

    const suratIds = new Set<string>();
    const unionDays = new Set<number>();
    let hariAktual = 0;
    const peranCounts = new Map<string, number>();

    for (const pg of list) {
      const surat = activeSuratMap.get(pg.surat_id);
      if (!surat) continue;
      const days = clippedActiveDays(surat, options?.periode);
      if (days.length === 0) continue;

      suratIds.add(surat.id);
      for (const d of days) unionDays.add(d);
      hariAktual += pg.jumlah_hari > 0 ? Math.min(pg.jumlah_hari, days.length) : days.length;

      const peran = (pg.peran || 'Lainnya').trim();
      peranCounts.set(peran, (peranCounts.get(peran) ?? 0) + 1);
    }

    if (options?.onlyWithAssignment && suratIds.size === 0) continue;

    // Filter overlap yang tanggal irisannya jatuh dalam periode
    const rawOverlaps = overlapIndex.byPegawaiId.get(idPegawai) ?? [];
    const filteredOverlaps = rawOverlaps.filter((ov) => {
      if (!options?.periode) return true;
      return ov.tanggal_irisan.some((iso) => {
        const d = isoToUtcDay(iso);
        return d >= pStart && d <= pEnd;
      });
    });

    const namaLengkap = master?.nama_lengkap || list[0]?.nama_snapshot || idPegawai;
    const nama = master?.nama || namaLengkap;
    const perangkatDaerah = master?.perangkat_daerah || '';
    const unitKerja = master?.unit_kerja || '';

    if (options?.unit && options.unit !== 'ALL' && unitKerja !== options.unit) continue;

    if (options?.search && options.search.trim() !== '') {
      const q = options.search.trim().toLowerCase();
      const hit =
        idPegawai.toLowerCase().includes(q) ||
        nama.toLowerCase().includes(q) ||
        namaLengkap.toLowerCase().includes(q) ||
        unitKerja.toLowerCase().includes(q) ||
        perangkatDaerah.toLowerCase().includes(q) ||
        (master?.jabatan || '').toLowerCase().includes(q);
      if (!hit) continue;
    }

    rows.push({
      id_pegawai: idPegawai,
      jenis_id: master?.jenis_id || (idPegawai.length === 16 ? 'NIK' : 'NIP'),
      nama,
      nama_lengkap: namaLengkap,
      jabatan: master?.jabatan || '',
      perangkat_daerah: perangkatDaerah,
      unit_kerja: unitKerja,
      aktif: master?.aktif ?? true,
      jumlah_surat: suratIds.size,
      jumlah_hari_tugas: unionDays.size,
      jumlah_hari_aktual: hariAktual,
      jumlah_tumpang_tindih: filteredOverlaps.length,
      peran_terbanyak: topPeran(peranCounts),
      overlaps: filteredOverlaps,
    });
  }

  rows.sort(
    (a, b) =>
      b.jumlah_tumpang_tindih - a.jumlah_tumpang_tindih ||
      b.jumlah_hari_tugas - a.jumlah_hari_tugas ||
      a.nama.localeCompare(b.nama, 'id')
  );

  return rows;
}

export function computeBerandaStats(
  surats: SuratTugas[],
  penugasans: Penugasan[],
  pegawais: Pegawai[],
  overlapIndex: OverlapIndex,
  todayIso: string,
  periode?: PeriodeFilter
): BerandaStats {
  const activeSurats = surats.filter((s) => !s.is_deleted);
  const suratsInPeriod = activeSurats.filter((s) => {
    if (!periode) return true;
    return clippedActiveDays(s, periode).length > 0 || suratIntersectsPeriode(s, periode);
  });
  const periodSuratIds = new Set(suratsInPeriod.map((s) => s.id));

  const personilUnik = new Set<string>();
  for (const pg of penugasans) {
    if (pg.id_pegawai && periodSuratIds.has(pg.surat_id)) {
      personilUnik.add(pg.id_pegawai);
    }
  }

  const pegawaiMap = new Map<string, Pegawai>();
  for (const p of pegawais) pegawaiMap.set(p.id_pegawai, p);

  const suratsToday = activeSurats.filter((s) => isAktifPadaTanggal(s, todayIso));
  const suratTodayMap = new Map<string, SuratTugas>(suratsToday.map((s) => [s.id, s]));

  const onDutyMap = new Map<
    string,
    {
      id_pegawai: string;
      nama_lengkap: string;
      perangkat_daerah: string;
      unit_kerja: string;
      surat_list: { id: string; nomor_surat: string; peran: string; tanggal_selesai: string }[];
    }
  >();

  for (const pg of penugasans) {
    const s = suratTodayMap.get(pg.surat_id);
    if (!s || !pg.id_pegawai) continue;
    const master = pegawaiMap.get(pg.id_pegawai);
    let rec = onDutyMap.get(pg.id_pegawai);
    if (!rec) {
      rec = {
        id_pegawai: pg.id_pegawai,
        nama_lengkap: master?.nama_lengkap || pg.nama_snapshot,
        perangkat_daerah: master?.perangkat_daerah || '',
        unit_kerja: master?.unit_kerja || '',
        surat_list: [],
      };
      onDutyMap.set(pg.id_pegawai, rec);
    }
    rec.surat_list.push({
      id: s.id,
      nomor_surat: s.nomor_surat,
      peran: pg.peran,
      tanggal_selesai: s.tanggal_selesai,
    });
  }

  const pStart = periode && isValidIsoDate(periode.mulai) ? isoToUtcDay(periode.mulai) : -Infinity;
  const pEnd = periode && isValidIsoDate(periode.selesai) ? isoToUtcDay(periode.selesai) : Infinity;

  const kasusTumpangTindih = overlapIndex.cases.filter((ov) => {
    if (!periode) return true;
    return ov.tanggal_irisan.some((iso) => {
      const d = isoToUtcDay(iso);
      return d >= pStart && d <= pEnd;
    });
  });

  const personilHariIni = Array.from(onDutyMap.values()).sort((a, b) =>
    a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
  );

  return {
    total_surat: suratsInPeriod.length,
    personil_unik: personilUnik.size,
    sedang_bertugas_hari_ini: personilHariIni.length,
    jumlah_tumpang_tindih: kasusTumpangTindih.length,
    personil_hari_ini: personilHariIni,
    kasus_tumpang_tindih: kasusTumpangTindih,
  };
}

export function computeDetailPersonil(
  idPegawai: string,
  surats: SuratTugas[],
  penugasans: Penugasan[],
  overlapIndex: OverlapIndex
): {
  riwayat: DetailPersonilRiwayatRow[];
  ringkasanTahunan: RingkasanTahunan[];
} {
  const suratMap = new Map<string, SuratTugas>();
  for (const s of surats) {
    if (!s.is_deleted) suratMap.set(s.id, s);
  }

  const pegOverlaps = overlapIndex.byPegawaiId.get(idPegawai) ?? [];
  const list = penugasans.filter((pg) => pg.id_pegawai === idPegawai && suratMap.has(pg.surat_id));

  const riwayat: DetailPersonilRiwayatRow[] = list
    .map((pg) => {
      const surat = suratMap.get(pg.surat_id)!;
      const overlaps = pegOverlaps
        .filter((ov) => ov.surat_a_id === surat.id || ov.surat_b_id === surat.id)
        .map((ov) => {
          const isA = ov.surat_a_id === surat.id;
          return {
            case: ov,
            lawan_id: isA ? ov.surat_b_id : ov.surat_a_id,
            lawan_nomor: isA ? ov.nomor_b : ov.nomor_a,
            lawan_perihal: isA ? ov.perihal_b : ov.perihal_a,
          };
        });
      return { surat, penugasan: pg, overlaps };
    })
    .sort((a, b) => b.surat.tanggal_mulai.localeCompare(a.surat.tanggal_mulai));

  const years = new Set<number>();
  for (const item of riwayat) {
    const yStart = Number(item.surat.tanggal_mulai.slice(0, 4));
    const yEnd = Number(item.surat.tanggal_selesai.slice(0, 4));
    for (let y = yStart; y <= yEnd; y += 1) years.add(y);
  }

  const ringkasanTahunan: RingkasanTahunan[] = Array.from(years)
    .sort((a, b) => b - a)
    .map((tahun) => {
      const periode: PeriodeFilter = { mulai: `${tahun}-01-01`, selesai: `${tahun}-12-31` };
      const unionDays = new Set<number>();
      const suratIds = new Set<string>();
      const peranCounts = new Map<string, number>();

      for (const item of riwayat) {
        const days = clippedActiveDays(item.surat, periode);
        if (days.length === 0) continue;
        suratIds.add(item.surat.id);
        for (const d of days) unionDays.add(d);
        const peran = (item.penugasan.peran || 'Lainnya').trim();
        peranCounts.set(peran, (peranCounts.get(peran) ?? 0) + 1);
      }

      const distribusi_peran = Array.from(peranCounts.entries())
        .map(([peran, jumlah]) => ({ peran, jumlah }))
        .sort((a, b) => b.jumlah - a.jumlah);

      return {
        tahun,
        jumlah_surat: suratIds.size,
        jumlah_hari_tugas: unionDays.size,
        distribusi_peran,
      };
    });

  return { riwayat, ringkasanTahunan };
}

export function computeStatistik(
  surats: SuratTugas[],
  penugasans: Penugasan[],
  pegawais: Pegawai[],
  overlapIndex: OverlapIndex,
  tahun: number
): StatistikData {
  const activeSurats = surats.filter((s) => !s.is_deleted);
  const yearSurats = activeSurats.filter(
    (s) => s.tahun === tahun || s.tanggal_mulai.startsWith(`${tahun}-`) || s.tanggal_selesai.startsWith(`${tahun}-`)
  );
  const yearSuratIds = new Set(yearSurats.map((s) => s.id));

  const perBulan = NAMA_BULAN_PENDEK.map((bulan, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    const lastDay = new Date(Date.UTC(tahun, idx + 1, 0)).getUTCDate();
    const periode: PeriodeFilter = {
      mulai: `${tahun}-${mm}-01`,
      selesai: `${tahun}-${mm}-${String(lastDay).padStart(2, '0')}`,
    };
    const matchingSuratIds = new Set(
      yearSurats.filter((s) => suratIntersectsPeriode(s, periode)).map((s) => s.id)
    );
    return {
      bulan,
      jumlahSurat: matchingSuratIds.size,
    };
  });

  const rekap = computeRekapPersonil(yearSurats, penugasans, pegawais, overlapIndex, {
    periode: { mulai: `${tahun}-01-01`, selesai: `${tahun}-12-31` },
    onlyWithAssignment: true,
  });

  const toTopRow = (r: RekapPersonilRow): TopPersonilStat => ({
    id_pegawai: r.id_pegawai,
    nama: r.nama,
    unit_kerja: r.unit_kerja || '-',
    hariAktual: r.jumlah_hari_aktual,
    hariUnik: r.jumlah_hari_tugas,
    surat: r.jumlah_surat,
  });

  const topPersonilByHariAktual = [...rekap]
    .sort(
      (a, b) =>
        b.jumlah_hari_aktual - a.jumlah_hari_aktual ||
        b.jumlah_hari_tugas - a.jumlah_hari_tugas ||
        b.jumlah_surat - a.jumlah_surat ||
        a.nama.localeCompare(b.nama, 'id')
    )
    .slice(0, 10)
    .map(toTopRow);

  const topPersonilByHariUnik = [...rekap]
    .sort(
      (a, b) =>
        b.jumlah_hari_tugas - a.jumlah_hari_tugas ||
        b.jumlah_hari_aktual - a.jumlah_hari_aktual ||
        b.jumlah_surat - a.jumlah_surat ||
        a.nama.localeCompare(b.nama, 'id')
    )
    .slice(0, 10)
    .map(toTopRow);

  const topPersonilBySurat = [...rekap]
    .sort(
      (a, b) =>
        b.jumlah_surat - a.jumlah_surat ||
        b.jumlah_hari_aktual - a.jumlah_hari_aktual ||
        b.jumlah_hari_tugas - a.jumlah_hari_tugas ||
        a.nama.localeCompare(b.nama, 'id')
    )
    .slice(0, 10)
    .map(toTopRow);

  const pegawaiById = new Map<string, Pegawai>();
  for (const p of pegawais) pegawaiById.set(p.id_pegawai, p);

  const penugasanBySurat = new Map<string, Penugasan[]>();
  for (const pg of penugasans) {
    if (!yearSuratIds.has(pg.surat_id)) continue;
    const list = penugasanBySurat.get(pg.surat_id);
    if (list) list.push(pg);
    else penugasanBySurat.set(pg.surat_id, [pg]);
  }

  const unitCounts = new Map<string, number>();
  for (const s of yearSurats) {
    const resolved = resolveSuratUnitKerja(s, penugasanBySurat.get(s.id) ?? [], pegawaiById);
    const label = resolved.source === 'none' ? UNASSIGNED_UNIT_KERJA : resolved.unit_kerja;
    unitCounts.set(label, (unitCounts.get(label) ?? 0) + 1);
  }

  const suratPerUnitKerja = Array.from(unitCounts.entries())
    .map(([unitKerja, jumlahSurat]) => ({
      unitKerja,
      jumlahSurat,
      isUnassigned: unitKerja === UNASSIGNED_UNIT_KERJA,
    }))
    .sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      return b.jumlahSurat - a.jumlahSurat || a.unitKerja.localeCompare(b.unitKerja, 'id');
    });

  return {
    perBulan,
    topPersonilByHariAktual,
    topPersonilByHariUnik,
    topPersonilBySurat,
    suratPerUnitKerja,
  };
}
