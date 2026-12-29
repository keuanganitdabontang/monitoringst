import type {
  OverlapCase,
  OverlapIndex,
  Pegawai,
  Penugasan,
  SuratInputPayload,
  SuratTugas,
} from '../types/models';
import { getHariAktifDays } from './hariAktif';
import { isValidIsoDate, isoToUtcDay, utcDayToIso } from './tanggal';

interface Entry {
  surat: SuratTugas;
  penugasan: Penugasan;
  startDay: number;
  endDay: number;
}

function getIntersectionActiveDays(a: SuratTugas, b: SuratTugas): number[] {
  const startA = isoToUtcDay(a.tanggal_mulai);
  const endA = isoToUtcDay(a.tanggal_selesai);
  const startB = isoToUtcDay(b.tanggal_mulai);
  const endB = isoToUtcDay(b.tanggal_selesai);

  const ovStart = Math.max(startA, startB);
  const ovEnd = Math.min(endA, endB);
  if (ovStart > ovEnd) return [];

  // Jika salah satu surat bertipe 'kerja', irisan hanya terjadi pada Senin–Jumat.
  const mode = a.satuan_hari === 'kerja' || b.satuan_hari === 'kerja' ? 'kerja' : 'kalender';
  return getHariAktifDays(utcDayToIso(ovStart), utcDayToIso(ovEnd), mode);
}

/**
 * Deteksi tumpang tindih berbasis hari aktif (PRD F6).
 * Dikelompokkan per id_pegawai, diurutkan berdasarkan mulai, dibandingkan dengan early break.
 */
export function computeOverlaps(
  surats: SuratTugas[],
  penugasans: Penugasan[],
  pegawais: Pegawai[] = []
): OverlapIndex {
  const suratMap = new Map<string, SuratTugas>();
  for (const s of surats) {
    if (s.is_deleted) continue;
    if (!isValidIsoDate(s.tanggal_mulai) || !isValidIsoDate(s.tanggal_selesai)) continue;
    suratMap.set(s.id, s);
  }

  const pegawaiMap = new Map<string, Pegawai>();
  for (const p of pegawais) {
    pegawaiMap.set(p.id_pegawai, p);
  }

  const grouped = new Map<string, Entry[]>();
  for (const pg of penugasans) {
    if (!pg.id_pegawai) continue;
    const surat = suratMap.get(pg.surat_id);
    if (!surat) continue;
    const entry: Entry = {
      surat,
      penugasan: pg,
      startDay: isoToUtcDay(surat.tanggal_mulai),
      endDay: isoToUtcDay(surat.tanggal_selesai),
    };
    const list = grouped.get(pg.id_pegawai);
    if (list) {
      list.push(entry);
    } else {
      grouped.set(pg.id_pegawai, [entry]);
    }
  }

  const cases: OverlapCase[] = [];
  const bySuratId = new Map<string, OverlapCase[]>();
  const byPegawaiId = new Map<string, OverlapCase[]>();
  const overlappingSuratIds = new Set<string>();

  const pushToMap = (map: Map<string, OverlapCase[]>, key: string, item: OverlapCase) => {
    const existing = map.get(key);
    if (existing) {
      existing.push(item);
    } else {
      map.set(key, [item]);
    }
  };

  for (const [idPegawai, entries] of grouped.entries()) {
    if (entries.length < 2) continue;
    entries.sort((a, b) => a.startDay - b.startDay || a.endDay - b.endDay || a.surat.id.localeCompare(b.surat.id));

    for (let i = 0; i < entries.length; i += 1) {
      const a = entries[i];
      for (let j = i + 1; j < entries.length; j += 1) {
        const b = entries[j];
        // Early break karena daftar sudah terurut menurut startDay
        if (b.startDay > a.endDay) break;
        if (a.surat.id === b.surat.id) continue;

        const irisanDays = getIntersectionActiveDays(a.surat, b.surat);
        if (irisanDays.length === 0) continue;

        const tanggalIrisan = irisanDays.map(utcDayToIso);
        const master = pegawaiMap.get(idPegawai);
        const namaPegawai = master?.nama_lengkap || a.penugasan.nama_snapshot || b.penugasan.nama_snapshot || idPegawai;

        const overlapCase: OverlapCase = {
          id: `${idPegawai}__${a.surat.id}__${b.surat.id}`,
          id_pegawai: idPegawai,
          nama_pegawai: namaPegawai,
          surat_a_id: a.surat.id,
          nomor_a: a.surat.nomor_surat,
          perihal_a: a.surat.perihal,
          surat_b_id: b.surat.id,
          nomor_b: b.surat.nomor_surat,
          perihal_b: b.surat.perihal,
          tanggal_irisan: tanggalIrisan,
          irisan_mulai: tanggalIrisan[0],
          irisan_selesai: tanggalIrisan[tanggalIrisan.length - 1],
          jumlah_hari_irisan: tanggalIrisan.length,
        };

        cases.push(overlapCase);
        pushToMap(bySuratId, a.surat.id, overlapCase);
        pushToMap(bySuratId, b.surat.id, overlapCase);
        pushToMap(byPegawaiId, idPegawai, overlapCase);
        overlappingSuratIds.add(a.surat.id);
        overlappingSuratIds.add(b.surat.id);
      }
    }
  }

  cases.sort((a, b) => b.irisan_mulai.localeCompare(a.irisan_mulai) || a.nama_pegawai.localeCompare(b.nama_pegawai));

  return {
    cases,
    bySuratId,
    byPegawaiId,
    overlappingSuratIds,
  };
}

/**
 * Deteksi tumpang tindih untuk surat yang sedang diinput/diedit/direvisi.
 * Saat revisi atau edit, surat lama dengan `excludeSuratId` tidak dibandingkan dengan dirinya sendiri.
 */
export function detectDraftOverlaps(
  draft: SuratInputPayload,
  existingSurats: SuratTugas[],
  existingPenugasans: Penugasan[],
  pegawais: Pegawai[] = [],
  excludeSuratId?: string
): OverlapCase[] {
  if (!isValidIsoDate(draft.tanggal_mulai) || !isValidIsoDate(draft.tanggal_selesai)) {
    return [];
  }
  const draftId = '__DRAFT__';
  const filteredSurats = existingSurats.filter((s) => !s.is_deleted && s.id !== excludeSuratId);
  const filteredPenugasans = existingPenugasans.filter((p) => p.surat_id !== excludeSuratId);

  const syntheticSurat: SuratTugas = {
    id: draftId,
    nomor_surat: draft.nomor_surat || 'DRAF',
    tahun: draft.tahun,
    tanggal_terbit: draft.tanggal_terbit,
    perihal: draft.perihal,
    tanggal_mulai: draft.tanggal_mulai,
    tanggal_selesai: draft.tanggal_selesai,
    satuan_hari: draft.satuan_hari,
    jumlah_hari: draft.jumlah_hari,
    revisi_ke: 0,
    sumber_input: draft.sumber_input,
    updated_at: '',
  };

  const syntheticPenugasans: Penugasan[] = draft.personil
    .filter((p) => p.id_pegawai.trim() !== '')
    .map((p, idx) => ({
      id: `__DRAFT_P_${idx}`,
      surat_id: draftId,
      id_pegawai: p.id_pegawai.trim(),
      nama_snapshot: p.nama_snapshot,
      peran: p.peran,
      jumlah_hari: p.jumlah_hari,
      urutan: p.urutan || idx + 1,
    }));

  const result = computeOverlaps(
    [...filteredSurats, syntheticSurat],
    [...filteredPenugasans, ...syntheticPenugasans],
    pegawais
  );

  return result.bySuratId.get(draftId) ?? [];
}
