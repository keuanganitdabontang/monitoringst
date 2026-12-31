import type {
  AddPegawaiInput,
  AdminPembayaranData,
  ApiResponse,
  BulkAddPegawaiResult,
  DashboardCompactPayload,
  HariLibur,
  JenisHariLibur,
  JenisId,
  KategoriKetidakhadiran,
  Ketidakhadiran,
  LoginResult,
  Pegawai,
  SaveSuratResult,
  SuratInputPayload,
  SuratTugasAdmin,
  SyncMasterPegawaiServerResult,
  UjiPembayaranDetail,
  UjiPembayaranRecord,
} from '../types/models';

async function postGas<T>(apiUrl: string, body: Record<string, unknown>): Promise<ApiResponse<T>> {
  // PRD §7.2: Content-Type: text/plain menghindari CORS preflight OPTIONS pada Google Apps Script
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    return {
      ok: false,
      error: {
        code: `HTTP_${res.status}`,
        message: `Gagal terhubung ke server Apps Script (HTTP ${res.status}).`,
      },
    };
  }
  return (await res.json()) as ApiResponse<T>;
}

export function createGasApi(apiUrl: string) {
  const baseUrl = apiUrl.trim();
  return {
    async getDashboardCompact(
      tahun?: number,
      forceFresh = false
    ): Promise<ApiResponse<DashboardCompactPayload>> {
      const qs = new URLSearchParams({ action: 'getDashboardData' });
      if (tahun) qs.set('tahun', String(tahun));
      if (forceFresh) {
        qs.set('fresh', '1');
        qs.set('_ts', String(Date.now()));
      }
      const res = await fetch(`${baseUrl}?${qs.toString()}`, { method: 'GET' });
      if (!res.ok) {
        return {
          ok: false,
          error: {
            code: `HTTP_${res.status}`,
            message: `Gagal memuat data dashboard (HTTP ${res.status}).`,
          },
        };
      }
      return (await res.json()) as ApiResponse<DashboardCompactPayload>;
    },

    async login(pin: string): Promise<ApiResponse<LoginResult>> {
      return postGas<LoginResult>(baseUrl, { action: 'login', pin });
    },

    async getSuratAdmin(token: string, suratId: string): Promise<ApiResponse<SuratTugasAdmin>> {
      return postGas<SuratTugasAdmin>(baseUrl, { action: 'getSuratAdmin', token, id: suratId });
    },

    async syncMasterPegawai(token: string): Promise<ApiResponse<SyncMasterPegawaiServerResult>> {
      return postGas<SyncMasterPegawaiServerResult>(baseUrl, {
        action: 'syncMasterPegawai',
        token,
      });
    },

    async saveSurat(
      token: string,
      payload: { data: SuratInputPayload; mode: 'baru' | 'revisi' }
    ): Promise<ApiResponse<SaveSuratResult>> {
      return postGas<SaveSuratResult>(baseUrl, { action: 'saveSurat', token, ...payload });
    },

    async updateSurat(
      token: string,
      payload: { id: string; data: SuratInputPayload }
    ): Promise<ApiResponse<SaveSuratResult>> {
      return postGas<SaveSuratResult>(baseUrl, { action: 'updateSurat', token, ...payload });
    },

    async deleteSurat(token: string, suratId: string): Promise<ApiResponse<{ id: string }>> {
      return postGas<{ id: string }>(baseUrl, { action: 'deleteSurat', token, id: suratId });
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
      return postGas<Pegawai>(baseUrl, { action: 'addPegawai', token, ...payload });
    },

    async addPegawaiBulk(
      token: string,
      records: AddPegawaiInput[]
    ): Promise<ApiResponse<BulkAddPegawaiResult>> {
      return postGas<BulkAddPegawaiResult>(baseUrl, {
        action: 'addPegawaiBulk',
        token,
        records,
      });
    },

    async getAdminPembayaranData(token: string): Promise<ApiResponse<AdminPembayaranData>> {
      return postGas<AdminPembayaranData>(baseUrl, {
        action: 'getAdminPembayaranData',
        token,
      });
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
      return postGas<Ketidakhadiran>(baseUrl, {
        action: 'saveKetidakhadiran',
        token,
        data,
      });
    },

    async deleteKetidakhadiran(token: string, id: string): Promise<ApiResponse<{ id: string }>> {
      return postGas<{ id: string }>(baseUrl, {
        action: 'deleteKetidakhadiran',
        token,
        id,
      });
    },

    async saveHariLibur(
      token: string,
      data: { tanggal: string; nama: string; jenis: JenisHariLibur }
    ): Promise<ApiResponse<HariLibur>> {
      return postGas<HariLibur>(baseUrl, {
        action: 'saveHariLibur',
        token,
        data,
      });
    },

    async saveHariLiburBulk(
      token: string,
      records: { tanggal: string; nama: string; jenis: JenisHariLibur }[]
    ): Promise<ApiResponse<{ added: HariLibur[]; skipped: string[] }>> {
      return postGas<{ added: HariLibur[]; skipped: string[] }>(baseUrl, {
        action: 'saveHariLiburBulk',
        token,
        records,
      });
    },

    async deleteHariLibur(token: string, tanggal: string): Promise<ApiResponse<{ tanggal: string }>> {
      return postGas<{ tanggal: string }>(baseUrl, {
        action: 'deleteHariLibur',
        token,
        tanggal,
      });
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
      return postGas<UjiPembayaranRecord>(baseUrl, {
        action: 'saveUjiPembayaran',
        token,
        data,
      });
    },

    async deleteUjiPembayaran(
      token: string,
      suratId: string
    ): Promise<ApiResponse<{ surat_id: string; deleted?: boolean }>> {
      return postGas<{ surat_id: string; deleted?: boolean }>(baseUrl, {
        action: 'deleteUjiPembayaran',
        token,
        surat_id: suratId,
      });
    },
  };
}
