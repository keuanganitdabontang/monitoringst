import type { SatuanHari, SuratTugas } from '../types/models';
import { isValidIsoDate, isWeekdayUtcDay, isoToUtcDay, utcDayToIso } from './tanggal';

/**
 * Mengembalikan daftar nomor hari epoch UTC aktif dalam rentang [mulai, selesai].
 * - satuan 'kerja': Senin–Jumat saja (libur nasional tidak dikurangi sesuai PRD §1/§4.2)
 * - satuan 'kalender': semua hari
 */
export function getHariAktifDays(
  mulai: string,
  selesai: string,
  satuan: SatuanHari
): number[] {
  if (!isValidIsoDate(mulai) || !isValidIsoDate(selesai)) return [];
  const start = isoToUtcDay(mulai);
  const end = isoToUtcDay(selesai);
  if (end < start) return [];

  const result: number[] = [];
  for (let d = start; d <= end; d += 1) {
    if (satuan === 'kalender' || isWeekdayUtcDay(d)) {
      result.push(d);
    }
  }
  return result;
}

export function getHariAktif(
  mulai: string,
  selesai: string,
  satuan: SatuanHari
): string[] {
  return getHariAktifDays(mulai, selesai, satuan).map(utcDayToIso);
}

export function hitungHariAktif(
  mulai: string,
  selesai: string,
  satuan: SatuanHari
): number {
  if (!isValidIsoDate(mulai) || !isValidIsoDate(selesai)) return 0;
  const start = isoToUtcDay(mulai);
  const end = isoToUtcDay(selesai);
  if (end < start) return 0;

  if (satuan === 'kalender') {
    return end - start + 1;
  }

  let count = 0;
  for (let d = start; d <= end; d += 1) {
    if (isWeekdayUtcDay(d)) count += 1;
  }
  return count;
}

export function isAktifPadaTanggal(
  surat: Pick<SuratTugas, 'tanggal_mulai' | 'tanggal_selesai' | 'satuan_hari'>,
  tanggalIso: string
): boolean {
  if (
    !isValidIsoDate(surat.tanggal_mulai) ||
    !isValidIsoDate(surat.tanggal_selesai) ||
    !isValidIsoDate(tanggalIso)
  ) {
    return false;
  }
  const t = isoToUtcDay(tanggalIso);
  const start = isoToUtcDay(surat.tanggal_mulai);
  const end = isoToUtcDay(surat.tanggal_selesai);
  if (t < start || t > end) return false;
  if (surat.satuan_hari === 'kerja') {
    return isWeekdayUtcDay(t);
  }
  return true;
}

export function cekKonsistensiJumlahHari(
  mulai: string,
  selesai: string,
  satuan: SatuanHari,
  tertulis: number
): { sesuai: boolean; hitungan: number; selisih: number } {
  const hitungan = hitungHariAktif(mulai, selesai, satuan);
  return {
    sesuai: hitungan === tertulis,
    hitungan,
    selisih: tertulis - hitungan,
  };
}
