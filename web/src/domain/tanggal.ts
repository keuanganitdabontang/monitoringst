const MS_PER_DAY = 86_400_000;

const BULAN_MAP: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agu: 8,
  agt: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
  dec: 12,
};

export const NAMA_BULAN_PANJANG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const NAMA_BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const NAMA_HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Konversi YYYY-MM-DD ke nomor hari epoch UTC bulat.
 * Menghindari bug pergeseran zona waktu lokal.
 */
export function isoToUtcDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/**
 * Konversi nomor hari epoch UTC bulat ke YYYY-MM-DD.
 */
export function utcDayToIso(day: number): string {
  const dt = new Date(day * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Hari dalam minggu dari nomor hari UTC:
 * 0 = Minggu, 1 = Senin, ..., 5 = Jumat, 6 = Sabtu.
 * (1970-01-01 adalah Kamis = 4).
 */
export function utcDayOfWeek(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function isWeekdayUtcDay(day: number): boolean {
  const dow = utcDayOfWeek(day);
  return dow >= 1 && dow <= 5;
}

export function isWeekendIso(iso: string): boolean {
  if (!isValidIsoDate(iso)) return false;
  return !isWeekdayUtcDay(isoToUtcDay(iso));
}

export function parseTanggalIndonesia(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const m = cleaned.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const monthKey = m[2].toLowerCase();
  const year = Number(m[3]);
  const month = BULAN_MAP[monthKey];
  if (!month) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function todayJakartaIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
    const wib = new Date(utcMs + 7 * 3_600_000);
    return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, '0')}-${String(
      wib.getUTCDate()
    ).padStart(2, '0')}`;
  }
}

export function formatTanggalDmy(iso: string): string {
  if (!isValidIsoDate(iso)) return iso || '-';
  const [y, m, d] = iso.split('-');
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

export function parseTanggalDmy(raw: string): string | null {
  const cleaned = raw.trim();
  const m = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function formatTanggalPendek(iso: string): string {
  return formatTanggalDmy(iso);
}

export function formatTanggalPanjang(iso: string): string {
  return formatTanggalDmy(iso);
}

export function formatRentangTanggal(mulai: string, selesai: string): string {
  if (!isValidIsoDate(mulai) || !isValidIsoDate(selesai)) {
    return `${mulai || '?'} – ${selesai || '?'}`;
  }
  if (mulai === selesai) {
    return formatTanggalDmy(mulai);
  }
  return `${formatTanggalDmy(mulai)} – ${formatTanggalDmy(selesai)}`;
}

export function formatDateTimeJakarta(isoDateTime: string): string {
  if (!isoDateTime) return '-';
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return isoDateTime;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(dt)
      .replace(',', '');
  } catch {
    return isoDateTime;
  }
}

export function getMonthDaysIso(year: number, month1To12: number): string[] {
  const days: string[] = [];
  const nextMonth = month1To12 === 12 ? { y: year + 1, m: 1 } : { y: year, m: month1To12 + 1 };
  const start = isoToUtcDay(`${year}-${String(month1To12).padStart(2, '0')}-01`);
  const end = isoToUtcDay(`${nextMonth.y}-${String(nextMonth.m).padStart(2, '0')}-01`) - 1;
  for (let d = start; d <= end; d += 1) {
    days.push(utcDayToIso(d));
  }
  return days;
}
