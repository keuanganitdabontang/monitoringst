import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { apiClient } from '../api/client';
import { computeOverlaps } from '../domain/overlap';
import type { DashboardData, OverlapIndex, Pegawai, Penugasan, RefUnit, SuratTugas } from '../types/models';

interface DashboardContextValue {
  data: DashboardData | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  invalidate: () => Promise<void>;
  suratById: Map<string, SuratTugas>;
  pegawaiById: Map<string, Pegawai>;
  penugasanBySuratId: Map<string, Penugasan[]>;
  activeUnits: RefUnit[];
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

  const derived = useMemo(() => {
    const data = query.data;
    if (!data) {
      return {
        suratById: new Map<string, SuratTugas>(),
        pegawaiById: new Map<string, Pegawai>(),
        penugasanBySuratId: new Map<string, Penugasan[]>(),
        activeUnits: [] as RefUnit[],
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
      .filter((u) => u.aktif && u.nama_unit.trim() !== '')
      .sort((a, b) => a.urutan - b.urutan || a.nama_unit.localeCompare(b.nama_unit, 'id'));

    const overlapIndex = computeOverlaps(data.surat, data.penugasan, data.pegawai);

    return { suratById, pegawaiById, penugasanBySuratId, activeUnits, overlapIndex };
  }, [query.data]);

  const value = useMemo<DashboardContextValue>(
    () => ({
      data: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      error: query.error ?? null,
      refetch,
      invalidate,
      ...derived,
    }),
    [query.data, query.isLoading, query.isError, query.error, refetch, invalidate, derived]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard harus digunakan di dalam DashboardProvider.');
  return ctx;
}
