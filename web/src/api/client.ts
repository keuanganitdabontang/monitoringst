import { validateIdPegawai } from '../domain/normalize';
import type {
  AddPegawaiInput,
  AdminPembayaranData,
  ApiResponse,
  BulkAddPegawaiResult,
  DashboardData,
  HariLibur,
  JenisHariLibur,
  KategoriKetidakhadiran,
  Ketidakhadiran,
  Pegawai,
  PegawaiSyncAnomaly,
  SyncMasterPegawaiServerResult,
  UjiPembayaranDetail,
  UjiPembayaranRecord,
} from '../types/models';
import { decodeDashboardCompact } from './codec';
import { createGasApi } from './gasApi';
import { mockApi, resetMockDb } from './mockApi';

const configuredUrl = (import.meta.env.VITE_API_URL ?? 'mock').trim();
export const IS_MOCK_MODE = !configuredUrl || configuredUrl.toLowerCase() === 'mock';

const impl = IS_MOCK_MODE ? mockApi : createGasApi(configuredUrl);

const OLD_GAS_PAYMENT_MSG =
  'Endpoint Uji Pembayaran belum tersedia di Apps Script Anda. Perbarui kode Apps Script (Config.gs, Repository.gs, Setup.gs, Api.gs) dan lakukan Deploy New Version.';

function mapOldGasPaymentError<T>(res: ApiResponse<T>): ApiResponse<T> {
  if (!res.ok && res.error?.code === 'UNKNOWN_ACTION') {
    return {
      ok: false,
      error: {
        code: 'PAYMENT_ENDPOINT_MISSING',
        message: OLD_GAS_PAYMENT_MSG,
      },
    };
  }
  return res;
}

export function detectClientPegawaiAnomalies(pegawaiList: Pegawai[]): PegawaiSyncAnomaly[] {
  const anomalies: PegawaiSyncAnomaly[] = [];
  const counts = new Map<string, number>();
  for (const p of pegawaiList) {
    const id = String(p.id_pegawai || '').trim();
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (let i = 0; i < pegawaiList.length; i += 1) {
    const p = pegawaiList[i];
    const row = i + 2;
    const id = String(p.id_pegawai || '').trim();
    const nama = String(p.nama || '').trim();
    const namaLengkap = String(p.nama_lengkap || '').trim();
    const displayNama = namaLengkap || nama || '(Tanpa nama)';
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
  return anomalies;
}

export const apiClient = {
  isMock: IS_MOCK_MODE,
  resetMockDb,

  async getDashboardData(tahun?: number, forceFresh = false): Promise<DashboardData> {
    const res = await impl.getDashboardCompact(tahun, forceFresh);
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message || 'Gagal memuat data dashboard.');
    }
    return decodeDashboardCompact(res.data);
  },

  async syncMasterPegawai(token: string): Promise<ApiResponse<SyncMasterPegawaiServerResult>> {
    const res = await impl.syncMasterPegawai(token);
    if (!res.ok && res.error?.code === 'UNKNOWN_ACTION') {
      return {
        ok: true,
        data: {
          total_pegawai: 0,
          aktif_pegawai: 0,
          total_unit: 0,
          anomalies: [],
          synced_at: new Date().toISOString(),
          server_cache_cleared: false,
        },
        error: {
          code: 'FALLBACK_OLD_GAS',
          message: res.error.message,
        },
      };
    }
    return res;
  },

  async addPegawaiBulk(
    token: string,
    records: AddPegawaiInput[]
  ): Promise<ApiResponse<BulkAddPegawaiResult>> {
    const res = await impl.addPegawaiBulk(token, records);
    if (!res.ok && res.error?.code === 'UNKNOWN_ACTION') {
      // Fallback bila Apps Script Web App belum di-deploy ulang
      const added: Pegawai[] = [];
      const skipped: string[] = [];
      const errors: { id_pegawai: string; message: string }[] = [];
      for (const rec of records) {
        const single = await impl.addPegawai(token, rec);
        if (single.ok && single.data) {
          added.push(single.data);
        } else if (single.error?.code === 'DUPLICATE_ID') {
          skipped.push(rec.id_pegawai.trim());
        } else {
          errors.push({
            id_pegawai: rec.id_pegawai.trim(),
            message: single.error?.message || 'Gagal menambahkan pegawai.',
          });
        }
      }
      return { ok: true, data: { added, skipped, errors } };
    }
    return res;
  },

  async getAdminPembayaranData(token: string): Promise<ApiResponse<AdminPembayaranData>> {
    return mapOldGasPaymentError(await impl.getAdminPembayaranData(token));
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
    return mapOldGasPaymentError(await impl.saveKetidakhadiran(token, data));
  },

  async deleteKetidakhadiran(token: string, id: string): Promise<ApiResponse<{ id: string }>> {
    return mapOldGasPaymentError(await impl.deleteKetidakhadiran(token, id));
  },

  async saveHariLibur(
    token: string,
    data: { tanggal: string; nama: string; jenis: JenisHariLibur }
  ): Promise<ApiResponse<HariLibur>> {
    return mapOldGasPaymentError(await impl.saveHariLibur(token, data));
  },

  async saveHariLiburBulk(
    token: string,
    records: { tanggal: string; nama: string; jenis: JenisHariLibur }[]
  ): Promise<ApiResponse<{ added: HariLibur[]; skipped: string[] }>> {
    return mapOldGasPaymentError(await impl.saveHariLiburBulk(token, records));
  },

  async deleteHariLibur(token: string, tanggal: string): Promise<ApiResponse<{ tanggal: string }>> {
    return mapOldGasPaymentError(await impl.deleteHariLibur(token, tanggal));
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
    return mapOldGasPaymentError(await impl.saveUjiPembayaran(token, data));
  },

  async deleteUjiPembayaran(
    token: string,
    suratId: string
  ): Promise<ApiResponse<{ surat_id: string; deleted?: boolean }>> {
    return mapOldGasPaymentError(await impl.deleteUjiPembayaran(token, suratId));
  },

  login: impl.login.bind(impl),
  getSuratAdmin: impl.getSuratAdmin.bind(impl),
  saveSurat: impl.saveSurat.bind(impl),
  updateSurat: impl.updateSurat.bind(impl),
  deleteSurat: impl.deleteSurat.bind(impl),
  addPegawai: impl.addPegawai.bind(impl),
};
