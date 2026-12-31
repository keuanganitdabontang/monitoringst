import { detectJenisId, normalizeNomorSurat, validateIdPegawai } from '../domain/normalize';
import { isValidIsoDate } from '../domain/tanggal';
import type {
  AddPegawaiInput,
  AdminPembayaranData,
  ApiResponse,
  BulkAddPegawaiResult,
  DashboardCompactPayload,
  DashboardData,
  HariLibur,
  JenisHariLibur,
  JenisId,
  KategoriKetidakhadiran,
  Ketidakhadiran,
  LoginResult,
  Pegawai,
  PegawaiSyncAnomaly,
  Penugasan,
  SaveSuratResult,
  SuratInputPayload,
  SuratTugasAdmin,
  SyncMasterPegawaiServerResult,
  UjiPembayaranDetail,
  UjiPembayaranRecord,
} from '../types/models';
import { encodeDashboardCompact } from './codec';
import { createInitialMockDb, type MockDb, type MockSuratRecord } from './mockSeed';

const DB_KEY = 'mst_mock_db_v1';
const LOCK_KEY = 'mst_mock_lockout_v1';
const TOKEN_KEY = 'mst_mock_tokens_v1';

export const MOCK_ADMIN_PIN = '123456';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

interface LockoutState {
  attempts: number;
  lockedUntil: number;
}

// Memory fallback saat dijalankan di environment Node (Vitest)
const memoryStore = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch {
    // ignore
  }
  return memoryStore.get(key) ?? null;
}

function writeStorage(key: string, val: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, val);
      return;
    }
  } catch {
    // ignore
  }
  memoryStore.set(key, val);
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
      return;
    }
  } catch {
    // ignore
  }
  memoryStore.delete(key);
}

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadDb(): MockDb {
  const raw = readStorage(DB_KEY);
  if (!raw) {
    const initial = createInitialMockDb();
    saveDb(initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MockDb>;
    const rawPegawai = Array.isArray(parsed.pegawai) ? parsed.pegawai : [];
    const pegawai = rawPegawai.map((p) => {
      const legacy = p as Pegawai & { unit?: string };
      return {
        ...legacy,
        perangkat_daerah: legacy.perangkat_daerah ?? 'Inspektorat Daerah',
        unit_kerja: legacy.unit_kerja ?? legacy.unit ?? '',
      };
    });
    const rawRefUnit = Array.isArray(parsed.ref_unit) ? parsed.ref_unit : [];
    const ref_unit = rawRefUnit.map((u) => {
      const legacy = u as typeof u & { nama_unit?: string };
      return {
        kode_unit: legacy.kode_unit ?? '',
        perangkat_daerah: legacy.perangkat_daerah ?? 'Inspektorat Daerah',
        unit_kerja: legacy.unit_kerja ?? legacy.nama_unit ?? '',
        urutan: Number(legacy.urutan ?? 0),
        aktif: Boolean(legacy.aktif),
      };
    });
    const rawSurats = Array.isArray(parsed.surat_tugas) ? parsed.surat_tugas : [];
    const surat_tugas = rawSurats.map((s) => ({
      ...s,
      unit_kerja: s.unit_kerja ?? '',
    }));
    return {
      surat_tugas,
      penugasan: Array.isArray(parsed.penugasan) ? parsed.penugasan : [],
      pegawai,
      ref_unit,
      riwayat_revisi: Array.isArray(parsed.riwayat_revisi) ? parsed.riwayat_revisi : [],
      ketidakhadiran: Array.isArray(parsed.ketidakhadiran) ? parsed.ketidakhadiran : [],
      hari_libur: Array.isArray(parsed.hari_libur) ? parsed.hari_libur : [],
      uji_pembayaran: Array.isArray(parsed.uji_pembayaran) ? parsed.uji_pembayaran : [],
    };
  } catch {
    const initial = createInitialMockDb();
    saveDb(initial);
    return initial;
  }
}

function saveDb(db: MockDb): void {
  writeStorage(DB_KEY, JSON.stringify(db));
}

export function resetMockDb(): void {
  removeStorage(DB_KEY);
  removeStorage(LOCK_KEY);
  removeStorage(TOKEN_KEY);
  saveDb(createInitialMockDb());
}

function loadLock(): LockoutState {
  const raw = readStorage(LOCK_KEY);
  if (!raw) return { attempts: 0, lockedUntil: 0 };
  try {
    return JSON.parse(raw) as LockoutState;
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function saveLock(state: LockoutState): void {
  writeStorage(LOCK_KEY, JSON.stringify(state));
}

function issueToken(): LoginResult {
  const exp = Date.now() + TOKEN_TTL_MS;
  const token = `mock.${btoa(`${exp}.${Math.random().toString(36).slice(2)}`)}`;
  const raw = readStorage(TOKEN_KEY);
  const tokens: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  tokens[token] = exp;
  writeStorage(TOKEN_KEY, JSON.stringify(tokens));
  return { token, exp };
}

function verifyToken(token: string | undefined): boolean {
  if (!token) return false;
  const raw = readStorage(TOKEN_KEY);
  if (!raw) return false;
  try {
    const tokens = JSON.parse(raw) as Record<string, number>;
    const exp = tokens[token];
    if (!exp || Date.now() > exp) return false;
    return true;
  } catch {
    return false;
  }
}

function stripPublicSurat(s: MockSuratRecord) {
  return {
    id: s.id,
    nomor_surat: s.nomor_surat,
    tahun: s.tahun,
    tanggal_terbit: s.tanggal_terbit,
    perihal: s.perihal,
    tanggal_mulai: s.tanggal_mulai,
    tanggal_selesai: s.tanggal_selesai,
    satuan_hari: s.satuan_hari,
    jumlah_hari: s.jumlah_hari,
    revisi_ke: s.revisi_ke,
    sumber_input: s.sumber_input,
    unit_kerja: (s.unit_kerja ?? '').trim(),
    updated_at: s.updated_at,
  };
}

function validateSuratInput(input: SuratInputPayload): string | null {
  if (!input.nomor_surat?.trim()) return 'Nomor surat wajib diisi.';
  if (!isValidIsoDate(input.tanggal_terbit)) return 'Tanggal terbit tidak valid.';
  if (!input.perihal?.trim()) return 'Perihal penugasan wajib diisi.';
  if (!isValidIsoDate(input.tanggal_mulai) || !isValidIsoDate(input.tanggal_selesai)) {
    return 'Tanggal mulai dan selesai tidak valid.';
  }
  if (input.tanggal_selesai < input.tanggal_mulai) {
    return 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
  }
  if (input.satuan_hari !== 'kerja' && input.satuan_hari !== 'kalender') {
    return 'Satuan hari harus kerja atau kalender.';
  }
  if (!Number.isFinite(input.jumlah_hari) || input.jumlah_hari <= 0) {
    return 'Jumlah hari harus lebih dari 0.';
  }
  if (!Array.isArray(input.personil) || input.personil.length === 0) {
    return 'Minimal 1 personil harus dimasukkan.';
  }
  const seen = new Set<string>();
  for (const p of input.personil) {
    const id = (p.id_pegawai || '').trim();
    if (!validateIdPegawai(id)) {
      return `NIP/NIK "${p.id_pegawai || '(kosong)'}" untuk ${p.nama_snapshot || 'personil'} harus 16 atau 18 digit angka.`;
    }
    if (seen.has(id)) {
      return `Personil dengan NIP/NIK ${id} tercantum ganda dalam satu surat.`;
    }
    seen.add(id);
  }
  return null;
}

export const mockApi = {
  async getDashboardCompact(
    tahun?: number,
    _forceFresh = false
  ): Promise<ApiResponse<DashboardCompactPayload>> {
    void _forceFresh;
    const db = loadDb();
    const activeSurats = db.surat_tugas.filter((s) => !s.is_deleted);
    const yearsSet = new Set<number>(activeSurats.map((s) => s.tahun));
    const tahun_tersedia = Array.from(yearsSet).sort((a, b) => b - a);

    const filteredSurats = tahun ? activeSurats.filter((s) => s.tahun === tahun) : activeSurats;
    const suratIds = new Set(filteredSurats.map((s) => s.id));
    const filteredPenugasan = db.penugasan.filter((pg) => suratIds.has(pg.surat_id));

    const data: DashboardData = {
      masked: false,
      tahun_tersedia,
      surat: filteredSurats.map(stripPublicSurat),
      penugasan: filteredPenugasan.map((p) => ({ ...p })),
      pegawai: db.pegawai.map((p) => ({
        id_pegawai: p.id_pegawai,
        jenis_id: p.jenis_id,
        nama: p.nama,
        nama_lengkap: p.nama_lengkap,
        jabatan: p.jabatan,
        perangkat_daerah: p.perangkat_daerah,
        unit_kerja: p.unit_kerja,
        aktif: p.aktif,
      })),
      ref_unit: db.ref_unit.map((u) => ({ ...u })).sort((a, b) => a.urutan - b.urutan),
    };

    return { ok: true, data: encodeDashboardCompact(data) };
  },

  async login(pin: string): Promise<ApiResponse<LoginResult>> {
    const now = Date.now();
    const lock = loadLock();
    if (lock.lockedUntil > now) {
      const minsLeft = Math.ceil((lock.lockedUntil - now) / 60_000);
      return {
        ok: false,
        error: {
          code: 'LOCKED',
          message: `Terlalu banyak percobaan salah. Silakan coba lagi dalam ${minsLeft} menit.`,
        },
      };
    }

    if (pin.trim() !== MOCK_ADMIN_PIN) {
      const nextAttempts = (lock.lockedUntil > 0 ? 0 : lock.attempts) + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        saveLock({ attempts: nextAttempts, lockedUntil: now + LOCKOUT_MS });
        return {
          ok: false,
          error: {
            code: 'LOCKED',
            message: 'PIN salah 5 kali. Akses login dikunci selama 15 menit.',
          },
        };
      }
      saveLock({ attempts: nextAttempts, lockedUntil: 0 });
      return {
        ok: false,
        error: {
          code: 'INVALID_PIN',
          message: `PIN salah. Sisa percobaan: ${MAX_FAILED_ATTEMPTS - nextAttempts} kali.`,
        },
      };
    }

    saveLock({ attempts: 0, lockedUntil: 0 });
    return { ok: true, data: issueToken() };
  },

  async getSuratAdmin(token: string, suratId: string): Promise<ApiResponse<SuratTugasAdmin>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    const surat = db.surat_tugas.find((s) => s.id === suratId && !s.is_deleted);
    if (!surat) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Surat tugas tidak ditemukan.' } };
    }
    const riwayat_revisi = db.riwayat_revisi
      .filter((r) => r.surat_id === suratId)
      .sort((a, b) => b.revisi_ke - a.revisi_ke);

    return {
      ok: true,
      data: {
        ...stripPublicSurat(surat),
        riwayat_revisi,
      },
    };
  },

  async saveSurat(
    token: string,
    payload: { data: SuratInputPayload; mode: 'baru' | 'revisi' }
  ): Promise<ApiResponse<SaveSuratResult>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const err = validateSuratInput(payload.data);
    if (err) return { ok: false, error: { code: 'VALIDATION_ERROR', message: err } };

    const db = loadDb();
    const nowIso = new Date().toISOString();
    const nomorNorm = normalizeNomorSurat(payload.data.nomor_surat);
    const existing = db.surat_tugas.find((s) => !s.is_deleted && s.nomor_surat === nomorNorm);

    if (existing && payload.mode === 'baru') {
      const existingPenugasan = db.penugasan.filter((p) => p.surat_id === existing.id);
      return {
        ok: false,
        error: {
          code: 'DUPLICATE_NOMOR',
          message: `Nomor surat ${nomorNorm} sudah tercatat. Gunakan alur revisi untuk memperbarui.`,
          existing: {
            surat: stripPublicSurat(existing),
            penugasan: existingPenugasan,
          },
        },
      };
    }

    if (existing && payload.mode === 'revisi') {
      const oldPenugasan = db.penugasan.filter((p) => p.surat_id === existing.id);
      const snapshot = {
        surat: stripPublicSurat(existing),
        penugasan: oldPenugasan,
      };
      db.riwayat_revisi.push({
        id: uid('rev'),
        surat_id: existing.id,
        revisi_ke: existing.revisi_ke,
        snapshot_json: JSON.stringify(snapshot),
        diganti_pada: nowIso,
      });

      const nextRev = existing.revisi_ke + 1;
      existing.tahun = Number(payload.data.tahun || payload.data.tanggal_terbit.slice(0, 4));
      existing.tanggal_terbit = payload.data.tanggal_terbit;
      existing.perihal = payload.data.perihal.trim();
      existing.tanggal_mulai = payload.data.tanggal_mulai;
      existing.tanggal_selesai = payload.data.tanggal_selesai;
      existing.satuan_hari = payload.data.satuan_hari;
      existing.jumlah_hari = Number(payload.data.jumlah_hari);
      existing.revisi_ke = nextRev;
      existing.sumber_input = payload.data.sumber_input;
      existing.unit_kerja = (payload.data.unit_kerja ?? '').trim();
      existing.updated_at = nowIso;

      db.penugasan = db.penugasan.filter((p) => p.surat_id !== existing.id);
      const newRows: Penugasan[] = payload.data.personil.map((p, idx) => ({
        id: uid('pg'),
        surat_id: existing.id,
        id_pegawai: p.id_pegawai.trim(),
        nama_snapshot: p.nama_snapshot.trim(),
        peran: p.peran.trim() || 'Anggota',
        jumlah_hari: Number(p.jumlah_hari || payload.data.jumlah_hari),
        urutan: p.urutan || idx + 1,
      }));
      db.penugasan.push(...newRows);
      saveDb(db);
      return {
        ok: true,
        data: { id: existing.id, nomor_surat: existing.nomor_surat, revisi_ke: nextRev },
      };
    }

    // Mode baru
    const newId = uid('st');
    const newSurat: MockSuratRecord = {
      id: newId,
      nomor_surat: nomorNorm,
      tahun: Number(payload.data.tahun || payload.data.tanggal_terbit.slice(0, 4)),
      tanggal_terbit: payload.data.tanggal_terbit,
      perihal: payload.data.perihal.trim(),
      tanggal_mulai: payload.data.tanggal_mulai,
      tanggal_selesai: payload.data.tanggal_selesai,
      satuan_hari: payload.data.satuan_hari,
      jumlah_hari: Number(payload.data.jumlah_hari),
      revisi_ke: 0,
      sumber_input: payload.data.sumber_input,
      unit_kerja: (payload.data.unit_kerja ?? '').trim(),
      is_deleted: false,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: '',
    };

    const newRows: Penugasan[] = payload.data.personil.map((p, idx) => ({
      id: uid('pg'),
      surat_id: newId,
      id_pegawai: p.id_pegawai.trim(),
      nama_snapshot: p.nama_snapshot.trim(),
      peran: p.peran.trim() || 'Anggota',
      jumlah_hari: Number(p.jumlah_hari || payload.data.jumlah_hari),
      urutan: p.urutan || idx + 1,
    }));

    db.surat_tugas.push(newSurat);
    db.penugasan.push(...newRows);
    saveDb(db);

    return { ok: true, data: { id: newId, nomor_surat: nomorNorm, revisi_ke: 0 } };
  },

  async updateSurat(
    token: string,
    payload: { id: string; data: SuratInputPayload }
  ): Promise<ApiResponse<SaveSuratResult>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const err = validateSuratInput(payload.data);
    if (err) return { ok: false, error: { code: 'VALIDATION_ERROR', message: err } };

    const db = loadDb();
    const target = db.surat_tugas.find((s) => s.id === payload.id && !s.is_deleted);
    if (!target) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Surat tugas tidak ditemukan.' } };
    }

    const nomorNorm = normalizeNomorSurat(payload.data.nomor_surat);
    const conflict = db.surat_tugas.find(
      (s) => !s.is_deleted && s.id !== target.id && s.nomor_surat === nomorNorm
    );
    if (conflict) {
      return {
        ok: false,
        error: {
          code: 'DUPLICATE_NOMOR',
          message: `Nomor surat ${nomorNorm} sudah digunakan oleh surat lain.`,
        },
      };
    }

    target.nomor_surat = nomorNorm;
    target.tahun = Number(payload.data.tahun || payload.data.tanggal_terbit.slice(0, 4));
    target.tanggal_terbit = payload.data.tanggal_terbit;
    target.perihal = payload.data.perihal.trim();
    target.tanggal_mulai = payload.data.tanggal_mulai;
    target.tanggal_selesai = payload.data.tanggal_selesai;
    target.satuan_hari = payload.data.satuan_hari;
    target.jumlah_hari = Number(payload.data.jumlah_hari);
    target.unit_kerja = (payload.data.unit_kerja ?? '').trim();
    // Edit langsung TIDAK menambah revisi_ke (PRD F8)
    target.updated_at = new Date().toISOString();

    db.penugasan = db.penugasan.filter((p) => p.surat_id !== target.id);
    db.penugasan.push(
      ...payload.data.personil.map((p, idx) => ({
        id: uid('pg'),
        surat_id: target.id,
        id_pegawai: p.id_pegawai.trim(),
        nama_snapshot: p.nama_snapshot.trim(),
        peran: p.peran.trim() || 'Anggota',
        jumlah_hari: Number(p.jumlah_hari || payload.data.jumlah_hari),
        urutan: p.urutan || idx + 1,
      }))
    );

    saveDb(db);
    return {
      ok: true,
      data: { id: target.id, nomor_surat: target.nomor_surat, revisi_ke: target.revisi_ke },
    };
  },

  async deleteSurat(token: string, suratId: string): Promise<ApiResponse<{ id: string }>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    const target = db.surat_tugas.find((s) => s.id === suratId && !s.is_deleted);
    if (!target) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Surat tugas tidak ditemukan.' } };
    }
    const nowIso = new Date().toISOString();
    target.is_deleted = true;
    target.deleted_at = nowIso;
    target.updated_at = nowIso;
    saveDb(db);
    return { ok: true, data: { id: target.id } };
  },

  async addPegawai(
    token: string,
    payload: {
      id_pegawai: string;
      jenis_id?: JenisId;
      nama: string;
      nama_lengkap: string;
      jabatan?: string;
      perangkat_daerah?: string;
      unit_kerja?: string;
    }
  ): Promise<ApiResponse<Pegawai>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const id = (payload.id_pegawai || '').trim();
    if (!validateIdPegawai(id)) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'NIP harus 18 digit atau NIK harus 16 digit angka.' } };
    }
    if (!payload.nama?.trim() || !payload.nama_lengkap?.trim()) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Nama dan nama lengkap wajib diisi.' } };
    }

    const db = loadDb();
    if (db.pegawai.some((p) => p.id_pegawai === id)) {
      return { ok: false, error: { code: 'DUPLICATE_ID', message: `Pegawai dengan NIP/NIK ${id} sudah ada di master.` } };
    }

    const jenis_id: JenisId = payload.jenis_id || (detectJenisId(id) === 'NIK' ? 'NIK' : 'NIP');
    const nowIso = new Date().toISOString();
    const newPegawai: Pegawai = {
      id_pegawai: id,
      jenis_id,
      nama: payload.nama.trim(),
      nama_lengkap: payload.nama_lengkap.trim(),
      jabatan: (payload.jabatan ?? '').trim(),
      perangkat_daerah: (payload.perangkat_daerah ?? '').trim(),
      unit_kerja: (payload.unit_kerja ?? '').trim(),
      aktif: true,
      created_at: nowIso,
      updated_at: nowIso,
    };
    db.pegawai.push(newPegawai);
    saveDb(db);
    return { ok: true, data: newPegawai };
  },

  async syncMasterPegawai(token: string): Promise<ApiResponse<SyncMasterPegawaiServerResult>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    const counts = new Map<string, number>();
    for (const p of db.pegawai) {
      const id = String(p.id_pegawai || '').trim();
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }

    const anomalies: PegawaiSyncAnomaly[] = [];
    let aktifCount = 0;
    for (let i = 0; i < db.pegawai.length; i += 1) {
      const p = db.pegawai[i];
      const row = i + 2;
      const id = String(p.id_pegawai || '').trim();
      const nama = String(p.nama || '').trim();
      const namaLengkap = String(p.nama_lengkap || '').trim();
      const displayNama = namaLengkap || nama || '(Tanpa nama)';
      if (p.aktif) aktifCount += 1;

      if (!id || !validateIdPegawai(id)) {
        anomalies.push({
          row,
          id_pegawai: id,
          nama: displayNama,
          jenis: 'INVALID_ID',
          message: `Baris ${row}: NIP/NIK tidak valid ("${id || 'kosong'}", wajib 16 atau 18 digit).`,
        });
      } else if ((counts.get(id) ?? 0) > 1) {
        anomalies.push({
          row,
          id_pegawai: id,
          nama: displayNama,
          jenis: 'DUPLICATE_ID',
          message: `Baris ${row}: NIP/NIK ${id} duplikat (${counts.get(id)} baris).`,
        });
      }
      if (!nama || !namaLengkap) {
        anomalies.push({
          row,
          id_pegawai: id,
          nama: displayNama,
          jenis: 'MISSING_NAME',
          message: `Baris ${row}: Kolom nama atau nama_lengkap belum diisi.`,
        });
      }
    }

    return {
      ok: true,
      data: {
        total_pegawai: db.pegawai.length,
        aktif_pegawai: aktifCount,
        total_unit: db.ref_unit.length,
        anomalies,
        synced_at: new Date().toISOString(),
        server_cache_cleared: true,
      },
    };
  },

  async addPegawaiBulk(
    token: string,
    records: AddPegawaiInput[]
  ): Promise<ApiResponse<BulkAddPegawaiResult>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Daftar pegawai tidak boleh kosong.' } };
    }

    const db = loadDb();
    const existingSet = new Set(db.pegawai.map((p) => String(p.id_pegawai || '').trim()));
    const added: Pegawai[] = [];
    const skipped: string[] = [];
    const errors: { id_pegawai: string; message: string }[] = [];
    const nowIso = new Date().toISOString();

    for (const raw of records) {
      const id = String(raw.id_pegawai || '').trim();
      const nama = String(raw.nama || '').trim();
      const namaLengkap = String(raw.nama_lengkap || '').trim();

      if (!validateIdPegawai(id)) {
        errors.push({ id_pegawai: id, message: 'NIP wajib 18 digit atau NIK wajib 16 digit angka.' });
        continue;
      }
      if (!nama || !namaLengkap) {
        errors.push({ id_pegawai: id, message: 'Nama dan nama lengkap wajib diisi.' });
        continue;
      }
      if (existingSet.has(id)) {
        skipped.push(id);
        continue;
      }

      const jenis_id: JenisId = raw.jenis_id || (detectJenisId(id) === 'NIK' ? 'NIK' : 'NIP');
      const newPegawai: Pegawai = {
        id_pegawai: id,
        jenis_id,
        nama,
        nama_lengkap: namaLengkap,
        jabatan: String(raw.jabatan ?? '').trim(),
        perangkat_daerah: String(raw.perangkat_daerah ?? '').trim(),
        unit_kerja: String(raw.unit_kerja ?? '').trim(),
        aktif: true,
        created_at: nowIso,
        updated_at: nowIso,
      };
      db.pegawai.push(newPegawai);
      existingSet.add(id);
      added.push(newPegawai);
    }

    if (added.length > 0) saveDb(db);
    return { ok: true, data: { added, skipped, errors } };
  },

  async getAdminPembayaranData(token: string): Promise<ApiResponse<AdminPembayaranData>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    return {
      ok: true,
      data: {
        ketidakhadiran: db.ketidakhadiran.map((k) => ({ ...k })),
        hari_libur: db.hari_libur.map((h) => ({ ...h })).sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
        uji_pembayaran: db.uji_pembayaran.map((u) => ({ ...u })),
      },
    };
  },

  async saveKetidakhadiran(
    token: string,
    data: {
      id?: string;
      id_pegawai: string;
      kategori: KategoriKetidakhadiran;
      jenis: string;
      tanggal_mulai: string;
      tanggal_selesai: string;
      nomor_referensi?: string;
      keterangan?: string;
    }
  ): Promise<ApiResponse<Ketidakhadiran>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const idPegawai = String(data.id_pegawai || '').trim();
    if (!validateIdPegawai(idPegawai)) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'NIP/NIK wajib 16 atau 18 digit angka.' } };
    }
    if (data.kategori !== 'cuti' && data.kategori !== 'dinas_luar') {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Kategori wajib cuti atau dinas_luar.' } };
    }
    if (!data.jenis?.trim()) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Jenis cuti/dinas luar wajib diisi.' } };
    }
    if (!isValidIsoDate(data.tanggal_mulai) || !isValidIsoDate(data.tanggal_selesai)) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Tanggal mulai/selesai tidak valid.' } };
    }
    if (data.tanggal_selesai < data.tanggal_mulai) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' } };
    }

    const db = loadDb();
    const nowIso = new Date().toISOString();
    const existing = data.id ? db.ketidakhadiran.find((k) => k.id === data.id) : undefined;
    const record: Ketidakhadiran = {
      id: existing ? existing.id : uid('abs'),
      id_pegawai: idPegawai,
      kategori: data.kategori,
      jenis: data.jenis.trim(),
      tanggal_mulai: data.tanggal_mulai,
      tanggal_selesai: data.tanggal_selesai,
      nomor_referensi: (data.nomor_referensi ?? '').trim(),
      keterangan: (data.keterangan ?? '').trim(),
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
    };

    if (existing) {
      Object.assign(existing, record);
    } else {
      db.ketidakhadiran.push(record);
    }
    saveDb(db);
    return { ok: true, data: record };
  },

  async deleteKetidakhadiran(token: string, id: string): Promise<ApiResponse<{ id: string }>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    const idx = db.ketidakhadiran.findIndex((k) => k.id === id);
    if (idx < 0) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Data cuti/dinas luar tidak ditemukan.' } };
    }
    db.ketidakhadiran.splice(idx, 1);
    saveDb(db);
    return { ok: true, data: { id } };
  },

  async saveHariLibur(
    token: string,
    data: { tanggal: string; nama: string; jenis: JenisHariLibur }
  ): Promise<ApiResponse<HariLibur>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    if (!isValidIsoDate(data.tanggal)) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Tanggal hari libur tidak valid.' } };
    }
    if (!data.nama?.trim()) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Nama hari libur wajib diisi.' } };
    }
    const db = loadDb();
    const existing = db.hari_libur.find((h) => h.tanggal === data.tanggal);
    const nowIso = new Date().toISOString();
    const record: HariLibur = {
      tanggal: data.tanggal,
      nama: data.nama.trim(),
      jenis: data.jenis === 'cuti_bersama' ? 'cuti_bersama' : 'libur_nasional',
      created_at: existing?.created_at || nowIso,
    };
    if (existing) {
      Object.assign(existing, record);
    } else {
      db.hari_libur.push(record);
    }
    saveDb(db);
    return { ok: true, data: record };
  },

  async saveHariLiburBulk(
    token: string,
    records: { tanggal: string; nama: string; jenis: JenisHariLibur }[]
  ): Promise<ApiResponse<{ added: HariLibur[]; skipped: string[] }>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Daftar hari libur tidak boleh kosong.' } };
    }
    const db = loadDb();
    const existingSet = new Set(db.hari_libur.map((h) => h.tanggal));
    const added: HariLibur[] = [];
    const skipped: string[] = [];
    const nowIso = new Date().toISOString();

    for (const raw of records) {
      if (!isValidIsoDate(raw.tanggal) || !raw.nama?.trim()) continue;
      if (existingSet.has(raw.tanggal)) {
        skipped.push(raw.tanggal);
        continue;
      }
      const rec: HariLibur = {
        tanggal: raw.tanggal,
        nama: raw.nama.trim(),
        jenis: raw.jenis === 'cuti_bersama' ? 'cuti_bersama' : 'libur_nasional',
        created_at: nowIso,
      };
      db.hari_libur.push(rec);
      existingSet.add(raw.tanggal);
      added.push(rec);
    }
    if (added.length > 0) saveDb(db);
    return { ok: true, data: { added, skipped } };
  },

  async deleteHariLibur(token: string, tanggal: string): Promise<ApiResponse<{ tanggal: string }>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const db = loadDb();
    const idx = db.hari_libur.findIndex((h) => h.tanggal === tanggal);
    if (idx < 0) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Hari libur tidak ditemukan.' } };
    }
    db.hari_libur.splice(idx, 1);
    saveDb(db);
    return { ok: true, data: { tanggal } };
  },

  async saveUjiPembayaran(
    token: string,
    data: {
      surat_id: string;
      nomor_surat: string;
      status: 'draft' | 'dibayar';
      tanggal_bayar: string;
      catatan: string;
      detail: UjiPembayaranDetail;
    }
  ): Promise<ApiResponse<UjiPembayaranRecord>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    if (!data.surat_id?.trim()) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'surat_id wajib diisi.' } };
    }
    if (data.status !== 'draft' && data.status !== 'dibayar') {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Status wajib draft atau dibayar.' } };
    }
    if (data.tanggal_bayar && !isValidIsoDate(data.tanggal_bayar)) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Tanggal bayar tidak valid.' } };
    }

    const db = loadDb();
    const nowIso = new Date().toISOString();
    const existing = db.uji_pembayaran.find((u) => u.surat_id === data.surat_id);
    const record: UjiPembayaranRecord = {
      surat_id: data.surat_id.trim(),
      nomor_surat: normalizeNomorSurat(data.nomor_surat || ''),
      status: data.status,
      tanggal_bayar: data.tanggal_bayar || '',
      catatan: (data.catatan ?? '').trim(),
      detail: data.detail ?? { personil: [] },
      updated_at: nowIso,
    };
    if (existing) {
      Object.assign(existing, record);
    } else {
      db.uji_pembayaran.push(record);
    }
    saveDb(db);
    return { ok: true, data: record };
  },

  async deleteUjiPembayaran(
    token: string,
    suratId: string
  ): Promise<ApiResponse<{ surat_id: string; deleted?: boolean }>> {
    if (!verifyToken(token)) {
      return { ok: false, error: { code: 'UNAUTHORIZED', message: 'Sesi admin berakhir. Silakan login ulang.' } };
    }
    const id = String(suratId || '').trim();
    if (!id) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'surat_id wajib diisi.' } };
    }
    const db = loadDb();
    const before = db.uji_pembayaran.length;
    db.uji_pembayaran = db.uji_pembayaran.filter((u) => u.surat_id !== id);
    const deleted = db.uji_pembayaran.length < before;
    if (deleted) saveDb(db);
    return { ok: true, data: { surat_id: id, deleted } };
  },
};
