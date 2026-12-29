import { describe, expect, it } from 'vitest';
import { cekKonsistensiJumlahHari, getHariAktif, hitungHariAktif, isAktifPadaTanggal } from '../hariAktif';

describe('hariAktif (PRD §4.2 verification)', () => {
  it('matches all verified examples from PRD §4.2', () => {
    expect(hitungHariAktif('2026-03-16', '2026-03-31', 'kerja')).toBe(12);
    expect(hitungHariAktif('2026-03-16', '2026-03-31', 'kalender')).toBe(16);
    expect(hitungHariAktif('2026-05-11', '2026-05-26', 'kerja')).toBe(12);
    expect(hitungHariAktif('2026-07-13', '2026-07-24', 'kerja')).toBe(10);
    expect(hitungHariAktif('2026-08-26', '2026-09-29', 'kerja')).toBe(25);
    expect(hitungHariAktif('2026-10-05', '2026-10-14', 'kerja')).toBe(8);
  });

  it('excludes Saturdays and Sundays for kerja mode', () => {
    // 2026-05-15 = Jumat, 16 = Sabtu, 17 = Minggu, 18 = Senin
    const kerja = getHariAktif('2026-05-15', '2026-05-18', 'kerja');
    expect(kerja).toEqual(['2026-05-15', '2026-05-18']);

    const kalender = getHariAktif('2026-05-15', '2026-05-18', 'kalender');
    expect(kalender).toEqual(['2026-05-15', '2026-05-16', '2026-05-17', '2026-05-18']);
  });

  it('checks active status on a specific date', () => {
    const suratKerja = {
      tanggal_mulai: '2026-05-11',
      tanggal_selesai: '2026-05-26',
      satuan_hari: 'kerja' as const,
    };
    expect(isAktifPadaTanggal(suratKerja, '2026-05-15')).toBe(true); // Jumat
    expect(isAktifPadaTanggal(suratKerja, '2026-05-16')).toBe(false); // Sabtu
    expect(isAktifPadaTanggal(suratKerja, '2026-05-17')).toBe(false); // Minggu
    expect(isAktifPadaTanggal(suratKerja, '2026-05-18')).toBe(true); // Senin
  });

  it('detects mismatch between written jumlah_hari and active day count', () => {
    expect(cekKonsistensiJumlahHari('2026-03-16', '2026-03-31', 'kerja', 12)).toEqual({
      sesuai: true,
      hitungan: 12,
      selisih: 0,
    });
    expect(cekKonsistensiJumlahHari('2026-03-16', '2026-03-31', 'kerja', 16)).toEqual({
      sesuai: false,
      hitungan: 12,
      selisih: 4,
    });
  });

  it('returns empty for reversed ranges', () => {
    expect(hitungHariAktif('2026-05-20', '2026-05-10', 'kerja')).toBe(0);
    expect(getHariAktif('2026-05-20', '2026-05-10', 'kalender')).toEqual([]);
  });
});
