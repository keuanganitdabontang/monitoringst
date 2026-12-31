import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { apiClient, detectClientPegawaiAnomalies } from '../api/client';
import { diffPegawaiLists } from '../domain/bulkQueue';
import { computeOverlaps } from '../domain/overlap';
import type {
  DashboardData,
  OverlapIndex,
  Pegawai,
  Penugasan,
  RefUnit,
  SuratTugas,
  SyncMasterPegawaiResult,
} from '../types/models';

interface DashboardContextValue {
  data: DashboardData | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  invalidate: () => Promise<void>;
  isSyncingMaster: boolean;
  lastSyncResult: SyncMasterPegawaiResult | null;
  lastSyncedAt: string | null;
  syncError: string;
  syncMasterPegawai: (token: string) => Promise<SyncMasterPegawaiResult>;
  clearLastSyncResult: () => void;
  suratById: Map<string, SuratTugas>;
  pegawaiById: Map<string, Pegawai>;
  penugasanBySuratId: Map<string, Penugasan[]>;
  activeUnits: RefUnit[];
  perangkatDaerahOptions: string[];
  unitKerjaOptions: string[];
  overlapIndex: OverlapIndex;
}

const EMPTY_OVERLAPS: OverlapIndex = {
  cases: [],
  bySuratId: new Map(),
  byPegawaiId: new Map(),
  overlappingSuratIds: new Set(),
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [isSyncingMaster, setIsSyncingMaster] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<SyncMasterPegawaiResult | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState('');

  const query = useQuery<DashboardData, Error>({
    queryKey: ['dashboardData'],
    queryFn: () => apiClient.getDashboardData(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['dashboardData'] });
  }, [queryClient]);

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  const clearLastSyncResult = useCallback(() => {
    setLastSyncResult(null);
    setSyncError('');
  }, []);

  const syncMasterPegawai = useCallback(
    async (token: string): Promise<SyncMasterPegawaiResult> => {
      setIsSyncingMaster(true);
      setSyncError('');
      try {
        const prevPegawai = queryClient.getQueryData<DashboardData>(['dashboardData'])?.pegawai ?? [];
        const serverRes = await apiClient.syncMasterPegawai(token);
        if (!serverRes.ok || !serverRes.data) {
          throw new Error(serverRes.error?.message || 'Gagal menyinkronkan Master Pegawai.');
        }

        const isFallbackOldGas = serverRes.error?.code === 'FALLBACK_OLD_GAS';
        const freshData = await apiClient.getDashboardData(undefined, true);
        queryClient.setQueryData(['dashboardData'], freshData);

        const diff = diffPegawaiLists(prevPegawai, freshData.pegawai);
        const aktifCount = freshData.pegawai.filter((p) => p.aktif).length;
        const anomalies =
          !isFallbackOldGas && serverRes.data.server_cache_cleared
            ? serverRes.data.anomalies
            : detectClientPegawaiAnomalies(freshData.pegawai);

        const result: SyncMasterPegawaiResult = {
          total_pegawai: freshData.pegawai.length,
          aktif_pegawai: aktifCount,
          total_unit: freshData.ref_unit.length,
          anomalies,
          synced_at: serverRes.data.synced_at || new Date().toISOString(),
          server_cache_cleared: serverRes.data.server_cache_cleared,
          added_count: diff.added_count,
          removed_count: diff.removed_count,
          updated_count: diff.updated_count,
          notice: isFallbackOldGas
            ? 'Apps Script belum diperbarui (action syncMasterPegawai belum aktif). Data tetap dimuat ulang di browser; perbarui Api.gs & Deploy New Version di Apps Script agar cache server 10 menit langsung terhapus.'
            : undefined,
        };

        setLastSyncResult(result);
        setLastSyncedAt(result.synced_at);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan Master Pegawai.';
        setSyncError(msg);
        throw err;
      } finally {
        setIsSyncingMaster(false);
      }
    },
    [queryClient]
  );

  const derived = useMemo(() => {
    const data = query.data;
    if (!data) {
      return {
        suratById: new Map<string, SuratTugas>(),
        pegawaiById: new Map<string, Pegawai>(),
        penugasanBySuratId: new Map<string, Penugasan[]>(),
        activeUnits: [] as RefUnit[],
        perangkatDaerahOptions: [] as string[],
        unitKerjaOptions: [] as string[],
        overlapIndex: EMPTY_OVERLAPS,
      };
    }

    const suratById = new Map<string, SuratTugas>(data.surat.map((s) => [s.id, s]));
    const pegawaiById = new Map<string, Pegawai>(data.pegawai.map((p) => [p.id_pegawai, p]));
    const penugasanBySuratId = new Map<string, Penugasan[]>();
    for (const pg of data.penugasan) {
      const list = penugasanBySuratId.get(pg.surat_id);
      if (list) list.push(pg);
      else penugasanBySuratId.set(pg.surat_id, [pg]);
    }
    for (const list of penugasanBySuratId.values()) {
      list.sort((a, b) => a.urutan - b.urutan);
    }

    const activeUnits = data.ref_unit
      .filter((u) => u.aktif && (u.unit_kerja.trim() !== '' || u.perangkat_daerah.trim() !== ''))
      .sort((a, b) => a.urutan - b.urutan || a.unit_kerja.localeCompare(b.unit_kerja, 'id'));

    const pdSet = new Set<string>();
    const ukSet = new Set<string>();
    for (const u of activeUnits) {
      const pd = u.perangkat_daerah.trim();
      const uk = u.unit_kerja.trim();
      if (pd) pdSet.add(pd);
      if (uk) ukSet.add(uk);
    }
    const extraPd: string[] = [];
    const extraUk: string[] = [];
    for (const p of data.pegawai) {
      const pd = p.perangkat_daerah.trim();
      const uk = p.unit_kerja.trim();
      if (pd && !pdSet.has(pd)) {
        pdSet.add(pd);
        extraPd.push(pd);
      }
      if (uk && !ukSet.has(uk)) {
        ukSet.add(uk);
        extraUk.push(uk);
      }
    }
    for (const s of data.surat) {
      const uk = (s.unit_kerja || '').trim();
      if (uk && !ukSet.has(uk)) {
        ukSet.add(uk);
        extraUk.push(uk);
      }
    }
    const orderedPd = activeUnits.map((u) => u.perangkat_daerah.trim()).filter(Boolean);
    const orderedUk = activeUnits.map((u) => u.unit_kerja.trim()).filter(Boolean);
    const perangkatDaerahOptions = [
      ...Array.from(new Set(orderedPd)),
      ...extraPd.sort((a, b) => a.localeCompare(b, 'id')),
    ];
    const unitKerjaOptions = [
      ...Array.from(new Set(orderedUk)),
      ...extraUk.sort((a, b) => a.localeCompare(b, 'id')),
    ];

    const overlapIndex = computeOverlaps(data.surat, data.penugasan, data.pegawai);

    return {
      suratById,
      pegawaiById,
      penugasanBySuratId,
      activeUnits,
      perangkatDaerahOptions,
      unitKerjaOptions,
      overlapIndex,
    };
  }, [query.data]);

  const value = useMemo<DashboardContextValue>(
    () => ({
      data: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      error: query.error ?? null,
      refetch,
      invalidate,
      isSyncingMaster,
      lastSyncResult,
      lastSyncedAt,
      syncError,
      syncMasterPegawai,
      clearLastSyncResult,
      ...derived,
    }),
    [
      query.data,
      query.isLoading,
      query.isError,
      query.error,
      refetch,
      invalidate,
      isSyncingMaster,
      lastSyncResult,
      lastSyncedAt,
      syncError,
      syncMasterPegawai,
      clearLastSyncResult,
      derived,
    ]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard harus digunakan di dalam DashboardProvider.');
  return ctx;
}
