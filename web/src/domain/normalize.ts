import type { JenisId } from '../types/models';

export const PERAN_BAKU = [
  'Penanggung Jawab',
  'Wakil Penanggung Jawab',
  'Pengendali Teknis',
  'Ketua Tim',
  'Anggota',
] as const;

/**
 * Normalisasi nomor surat (PRD F7):
 * - trim
 * - huruf besar
 * - hapus spasi di sekitar '/' dan '-'
 * - spasi ganda menjadi satu
 */
export function normalizeNomorSurat(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

export function cleanDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function detectJenisId(raw: string): JenisId | '' {
  const digits = cleanDigits(raw);
  if (digits.length === 18) return 'NIP';
  if (digits.length === 16) return 'NIK';
  return '';
}

export function validateIdPegawai(raw: string): boolean {
  return /^(\d{16}|\d{18})$/.test(raw.trim());
}

export function maskIdentitas(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length < 10) return trimmed;
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

/**
 * Mencocokkan teks peran terhadap daftar peran baku (case-insensitive).
 * Teks lain tetap diterima apa adanya (dirapikan).
 */
export function normalizePeran(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  const match = PERAN_BAKU.find((p) => p.toLowerCase() === lower);
  return match ?? cleaned;
}

/**
 * Hapus gelar umum Indonesia untuk saran kolom `nama` (tanpa gelar) saat tambah ke master.
 */
export function stripGelar(namaLengkap: string): string {
  let result = namaLengkap.trim();
  // Hapus teks setelah koma pertama (gelar belakang seperti , S.E., M.M., Ak.)
  const commaIdx = result.indexOf(',');
  if (commaIdx > 0) {
    result = result.slice(0, commaIdx).trim();
  }
  // Hapus awalan gelar depan yang umum
  const prefixRegex = /^(?:(?:Prof|Dr|Drs|Dra|Ir|H|Hj|Apt|Ns|Kombes|AKBP|Mayor|Kapten)\.\s*)+/i;
  result = result.replace(prefixRegex, '').trim();
  return result.replace(/\s+/g, ' ');
}
