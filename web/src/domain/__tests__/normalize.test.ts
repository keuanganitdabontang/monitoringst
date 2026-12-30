import { describe, expect, it } from 'vitest';
import {
  detectJenisId,
  maskIdentitas,
  normalizeNomorSurat,
  normalizePeran,
  stripGelar,
  validateIdPegawai,
} from '../normalize';
import {
  formatRentangTanggal,
  formatTanggalDmy,
  formatTanggalPanjang,
  formatTanggalPendek,
  parseTanggalDmy,
  parseTanggalIndonesia,
} from '../tanggal';

describe('normalizeNomorSurat', () => {
  it('normalizes spaces around slash and dash and uppercases', () => {
    expect(normalizeNomorSurat('  700/135 - 2026/itda.01 ')).toBe('700/135-2026/ITDA.01');
    expect(normalizeNomorSurat('700 / 051 - 2026 / ITDA.01')).toBe('700/051-2026/ITDA.01');
    expect(normalizeNomorSurat('700/106-2026/ITDA.01')).toBe('700/106-2026/ITDA.01');
  });
});

describe('id pegawai helpers', () => {
  it('detects NIP (18 digits) and NIK (16 digits)', () => {
    expect(detectJenisId('196810291990032005')).toBe('NIP');
    expect(detectJenisId('6474011203950001')).toBe('NIK');
    expect(detectJenisId('12345')).toBe('');
  });

  it('validates exact 16 or 18 digit strings', () => {
    expect(validateIdPegawai('196810291990032005')).toBe(true);
    expect(validateIdPegawai('6474011203950001')).toBe(true);
    expect(validateIdPegawai('19681029199003200')).toBe(false);
    expect(validateIdPegawai('19681029199003200A')).toBe(false);
  });

  it('masks identity safely', () => {
    expect(maskIdentitas('196810291990032005')).toBe('196810••••••2005');
  });
});

describe('normalizePeran & stripGelar', () => {
  it('normalizes known roles case-insensitively and preserves custom roles', () => {
    expect(normalizePeran('ketua tim')).toBe('Ketua Tim');
    expect(normalizePeran('Penanggung   Jawab')).toBe('Penanggung Jawab');
    expect(normalizePeran('Narasumber Ahli')).toBe('Narasumber Ahli');
  });

  it('strips academic and front titles for suggested nama', () => {
    expect(stripGelar('Enik Ruswati , S.E., M.M., Ak., CA, CRA')).toBe('Enik Ruswati');
    expect(stripGelar('Drs. Eka Dedy Anshariddin, M.Si.')).toBe('Eka Dedy Anshariddin');
    expect(stripGelar('Fery Hakim Burhanuddin, A.Md.Ak.')).toBe('Fery Hakim Burhanuddin');
  });
});

describe('parseTanggalIndonesia & dd/mm/yyyy helpers', () => {
  it('parses full and abbreviated Indonesian month names', () => {
    expect(parseTanggalIndonesia('16 Maret 2026')).toBe('2026-03-16');
    expect(parseTanggalIndonesia('26 Agu 2026')).toBe('2026-08-26');
    expect(parseTanggalIndonesia('29 agt 2026')).toBe('2026-08-29');
    expect(parseTanggalIndonesia('9 juli 2026')).toBe('2026-07-09');
    expect(parseTanggalIndonesia('14 Okt 2026')).toBe('2026-10-14');
    expect(parseTanggalIndonesia('31 Des 2026')).toBe('2026-12-31');
    expect(parseTanggalIndonesia('32 Maret 2026')).toBeNull();
  });

  it('formats dates and ranges as dd/mm/yyyy', () => {
    expect(formatTanggalDmy('2026-03-16')).toBe('16/03/2026');
    expect(formatTanggalPendek('2026-07-09')).toBe('09/07/2026');
    expect(formatTanggalPanjang('2026-12-29')).toBe('29/12/2026');
    expect(formatRentangTanggal('2026-03-16', '2026-03-16')).toBe('16/03/2026');
    expect(formatRentangTanggal('2026-03-16', '2026-03-31')).toBe('16/03/2026 – 31/03/2026');
    expect(formatRentangTanggal('2026-08-26', '2026-09-29')).toBe('26/08/2026 – 29/09/2026');
  });

  it('parses dd/mm/yyyy input strings safely', () => {
    expect(parseTanggalDmy('16/03/2026')).toBe('2026-03-16');
    expect(parseTanggalDmy('9/7/2026')).toBe('2026-07-09');
    expect(parseTanggalDmy('26-08-2026')).toBe('2026-08-26');
    expect(parseTanggalDmy('31/02/2026')).toBeNull();
    expect(parseTanggalDmy('2026-03-16')).toBeNull();
  });
});
