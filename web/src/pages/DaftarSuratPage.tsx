import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { OverlapBadge } from '../components/OverlapBadge';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { formatRentangTanggal, formatTanggalPendek } from '../domain/tanggal';
import { useAdminPembayaran } from '../hooks/useAdminPembayaran';
import type { SuratTugas } from '../types/models';
import { exportDaftarSuratExcel, exportDaftarSuratPdf } from '../utils/exportData';

const columnHelper = createColumnHelper<SuratTugas>();

export function DaftarSuratPage() {
  const { isAdmin } = useAuth();
  const { ujiBySuratId } = useAdminPembayaran();
  const { data, isLoading, penugasanBySuratId, overlapIndex } = useDashboard();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [satuanFilter, setSatuanFilter] = useState<'ALL' | 'kerja' | 'kalender'>('ALL');
  const [tahunFilter, setTahunFilter] = useState<string>('ALL');
  const [tglMulai, setTglMulai] = useState('');
  const [tglSelesai, setTglSelesai] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'tanggal_mulai', desc: true }]);

  const onlyOverlap = searchParams.get('overlap') === '1';

  const setOnlyOverlap = (val: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set('overlap', '1');
    else next.delete('overlap');
    setSearchParams(next, { replace: true });
  };

  const tahunOptions = useMemo(() => {
    return (data?.tahun_tersedia ?? []).slice().sort((a, b) => b - a);
  }, [data?.tahun_tersedia]);

  const filteredData = useMemo(() => {
    const list = data?.surat ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (onlyOverlap && !overlapIndex.overlappingSuratIds.has(s.id)) return false;
      if (satuanFilter !== 'ALL' && s.satuan_hari !== satuanFilter) return false;
      if (tahunFilter !== 'ALL' && String(s.tahun) !== tahunFilter) return false;
      if (tglMulai && s.tanggal_selesai < tglMulai) return false;
      if (tglSelesai && s.tanggal_mulai > tglSelesai) return false;
      if (q) {
        const hitSurat =
          s.nomor_surat.toLowerCase().includes(q) || s.perihal.toLowerCase().includes(q);
        if (!hitSurat) {
          const pgs = penugasanBySuratId.get(s.id) ?? [];
          const hitPersonil = pgs.some(
            (pg) =>
              pg.nama_snapshot.toLowerCase().includes(q) ||
              pg.id_pegawai.toLowerCase().includes(q)
          );
          if (!hitPersonil) return false;
        }
      }
      return true;
    });
  }, [
    data?.surat,
    search,
    onlyOverlap,
    satuanFilter,
    tahunFilter,
    tglMulai,
    tglSelesai,
    overlapIndex,
    penugasanBySuratId,
  ]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('nomor_surat', {
        header: 'Nomor Surat',
        cell: (info) => {
          const s = info.row.original;
          const ov = overlapIndex.bySuratId.get(s.id) ?? [];
          const isDibayar = isAdmin && ujiBySuratId.get(s.id)?.status === 'dibayar';
          return (
            <div className="min-w-[175px]">
              <Link
                to={`/surat/${encodeURIComponent(s.id)}`}
                className="font-mono text-xs font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
              >
                {s.nomor_surat}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {s.revisi_ke > 0 && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Rev. {s.revisi_ke}
                  </span>
                )}
                {isDibayar && (
                  <Link
                    to={`/admin/pembayaran/${encodeURIComponent(s.id)}`}
                    className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"
                    title="Buka hasil uji pembayaran"
                  >
                    Sudah Dibayar
                  </Link>
                )}
                {ov.length > 0 && <OverlapBadge cases={ov} compact label={`${ov.length} bentrok`} />}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor('tanggal_terbit', {
        header: 'Tgl Terbit',
        cell: (info) => (
          <span className="whitespace-nowrap text-xs text-slate-600 tabular-nums">
            {formatTanggalPendek(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor('perihal', {
        header: 'Perihal',
        cell: (info) => {
          const text = info.getValue();
          return (
            <p className="line-clamp-2 max-w-md text-xs text-slate-700" title={text}>
              {text.replace(/\n/g, ' ')}
            </p>
          );
        },
      }),
      columnHelper.accessor('tanggal_mulai', {
        header: 'Periode',
        cell: (info) => {
          const s = info.row.original;
          return (
            <span className="whitespace-nowrap text-xs text-slate-700 tabular-nums">
              {formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai)}
            </span>
          );
        },
      }),
      columnHelper.accessor('jumlah_hari', {
        header: 'Durasi',
        cell: (info) => {
          const s = info.row.original;
          return (
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs tabular-nums">
              <strong className="text-slate-900">{s.jumlah_hari} hr</strong>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  s.satuan_hari === 'kalender'
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {s.satuan_hari}
              </span>
            </span>
          );
        },
      }),
      columnHelper.display({
        id: 'personil_count',
        header: 'Personil',
        cell: (info) => {
          const count = (penugasanBySuratId.get(info.row.original.id) ?? []).length;
          return (
            <span className="rounded-full bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy-800 tabular-nums">
              {count} org
            </span>
          );
        },
      }),
    ],
    [isAdmin, overlapIndex, penugasanBySuratId, ujiBySuratId]
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Daftar Surat Tugas</h1>
          <p className="mt-1 text-sm text-slate-500">
            Menampilkan {filteredData.length} surat aktif · klik nomor surat untuk detail penugasan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportDaftarSuratExcel(filteredData, penugasanBySuratId, overlapIndex)
            }
            disabled={filteredData.length === 0}
            className="btn-secondary py-1.5 text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportDaftarSuratPdf(filteredData, penugasanBySuratId, overlapIndex)
            }
            disabled={filteredData.length === 0}
            className="btn-secondary py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-overlap-600" />
            Ekspor PDF
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              id="surat-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor, perihal, nama, atau NIP/NIK..."
              className="input-field pl-9 text-xs"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={tahunFilter}
              onChange={(e) => setTahunFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter tahun"
            >
              <option value="ALL">Semua Tahun</option>
              {tahunOptions.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={satuanFilter}
              onChange={(e) => setSatuanFilter(e.target.value as 'ALL' | 'kerja' | 'kalender')}
              className="input-field text-xs"
              aria-label="Filter satuan hari"
            >
              <option value="ALL">Semua Satuan</option>
              <option value="kerja">Hari Kerja</option>
              <option value="kalender">Hari Kalender</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 md:col-span-4">
            <DateInput
              value={tglMulai}
              onChange={setTglMulai}
              className="input-field text-xs tabular-nums"
              title="Dari tanggal (dd/mm/yyyy)"
            />
            <span className="text-xs text-slate-400">–</span>
            <DateInput
              value={tglSelesai}
              onChange={setTglSelesai}
              className="input-field text-xs tabular-nums"
              title="Sampai tanggal (dd/mm/yyyy)"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              id="filter-only-overlap"
              checked={onlyOverlap}
              onChange={(e) => setOnlyOverlap(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-overlap-600 focus:ring-overlap-600"
            />
            <AlertTriangle className="h-3.5 w-3.5 text-overlap-600" />
            <span>Hanya surat dengan tumpang tindih</span>
          </label>

          {(search || satuanFilter !== 'ALL' || tahunFilter !== 'ALL' || tglMulai || tglSelesai || onlyOverlap) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSatuanFilter('ALL');
                setTahunFilter('ALL');
                setTglMulai('');
                setTglSelesai('');
                setOnlyOverlap(false);
              }}
              className="text-xs font-medium text-maritime-600 hover:underline"
            >
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* Tabel */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id} className="whitespace-nowrap px-4 py-3">
                      {header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 hover:text-navy-900"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown className="h-3 w-3 opacity-60" />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                    Memuat data surat tugas...
                  </td>
                </tr>
              ) : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                    Tidak ada surat tugas yang sesuai filter.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const hasOv = overlapIndex.overlappingSuratIds.has(row.original.id);
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        hasOv ? 'bg-overlap-50/35 hover:bg-overlap-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3 align-top">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginasi 25 / 50 / 100 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>Tampilkan</span>
            <select
              value={table.getState().pagination.pageSize}
              onChange={(e) => table.setPageSize(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              {[25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span>baris</span>
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <span>
              Hal {table.getState().pagination.pageIndex + 1} / {Math.max(1, table.getPageCount())}
            </span>
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="rounded border border-slate-300 bg-white p-1 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="rounded border border-slate-300 bg-white p-1 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
