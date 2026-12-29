import type { DashboardData } from '../types/models';
import { decodeDashboardCompact } from './codec';
import { createGasApi } from './gasApi';
import { mockApi, resetMockDb } from './mockApi';

const configuredUrl = (import.meta.env.VITE_API_URL ?? 'mock').trim();
export const IS_MOCK_MODE = !configuredUrl || configuredUrl.toLowerCase() === 'mock';

const impl = IS_MOCK_MODE ? mockApi : createGasApi(configuredUrl);

export const apiClient = {
  isMock: IS_MOCK_MODE,
  resetMockDb,

  async getDashboardData(tahun?: number): Promise<DashboardData> {
    const res = await impl.getDashboardCompact(tahun);
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message || 'Gagal memuat data dashboard.');
    }
    return decodeDashboardCompact(res.data);
  },

  login: impl.login.bind(impl),
  getSuratAdmin: impl.getSuratAdmin.bind(impl),
  saveSurat: impl.saveSurat.bind(impl),
  updateSurat: impl.updateSurat.bind(impl),
  deleteSurat: impl.deleteSurat.bind(impl),
  addPegawai: impl.addPegawai.bind(impl),
};
