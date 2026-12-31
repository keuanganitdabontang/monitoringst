import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { AdminPembayaranData, UjiPembayaranRecord } from '../types/models';

export function useAdminPembayaran() {
  const { isAdmin, token } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery<AdminPembayaranData, Error>({
    queryKey: ['adminPembayaran', token],
    queryFn: async () => {
      if (!token) throw new Error('Sesi admin tidak aktif.');
      const res = await apiClient.getAdminPembayaranData(token);
      if (!res.ok || !res.data) {
        throw new Error(res.error?.message || 'Gagal memuat data uji pembayaran.');
      }
      return res.data;
    },
    enabled: isAdmin && Boolean(token),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const invalidatePembayaran = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['adminPembayaran'] });
  }, [queryClient]);

  const ujiBySuratId = useMemo(() => {
    const map = new Map<string, UjiPembayaranRecord>();
    for (const u of query.data?.uji_pembayaran ?? []) {
      map.set(u.surat_id, u);
    }
    return map;
  }, [query.data?.uji_pembayaran]);

  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ?? null,
    refetch: query.refetch,
    invalidatePembayaran,
    ujiBySuratId,
  };
}
