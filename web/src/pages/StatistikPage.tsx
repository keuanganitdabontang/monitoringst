import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from 'chart.js';
import { useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { useDashboard } from '../context/DashboardContext';
import { computeStatistik } from '../domain/rekap';
import { todayJakartaIso } from '../domain/tanggal';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend, Title);

type TopRankMode = 'hariAktual' | 'hariUnik' | 'surat';

export function StatistikPage() {
  const { data, isLoading, overlapIndex } = useDashboard();
  const currentYear = Number(todayJakartaIso().slice(0, 4));
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [rankBy, setRankBy] = useState<TopRankMode>('hariAktual');

  const tahunOptions = useMemo(() => {
    const set = new Set<number>([currentYear, ...(data?.tahun_tersedia ?? [])]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, data?.tahun_tersedia]);

  const stats = useMemo(() => {
    if (!data) return null;
    return computeStatistik(data.surat, data.penugasan, data.pegawai, overlapIndex, selectedYear);
  }, [data, overlapIndex, selectedYear]);

  if (isLoading || !stats) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
        <div className="h-72 animate-pulse rounded-xl bg-slate-200/80" />
      </div>
    );
  }

  const totalSuratUnit = stats.suratPerUnitKerja.reduce((acc, item) => acc + item.jumlahSurat, 0);
  const topList =
    rankBy === 'hariAktual'
      ? stats.topPersonilByHariAktual
      : rankBy === 'hariUnik'
      ? stats.topPersonilByHariUnik
      : stats.topPersonilBySurat;

  const monthlyChartData = {
    labels: stats.perBulan.map((b) => b.bulan),
    datasets: [
      {
        label: 'Jumlah Surat Tugas',
        data: stats.perBulan.map((b) => b.jumlahSurat),
        backgroundColor: '#0F2942',
        borderRadius: 5,
      },
    ],
  };

  const topChartData = {
    labels: topList.map((p) => (p.nama.length > 26 ? `${p.nama.slice(0, 26)}…` : p.nama)),
    datasets: [
      {
        label:
          rankBy === 'hariAktual'
            ? 'Hari Aktual (Tumpang Tindih Dihitung)'
            : rankBy === 'hariUnik'
            ? 'Hari Tugas (Unik)'
            : 'Jumlah Surat Tugas',
        data: topList.map((p) =>
          rankBy === 'hariAktual' ? p.hariAktual : rankBy === 'hariUnik' ? p.hariUnik : p.surat
        ),
        backgroundColor:
          rankBy === 'hariAktual' ? '#0D9488' : rankBy === 'hariUnik' ? '#0E6BA8' : '#0F2942',
        borderRadius: 5,
      },
    ],
  };

  const unitChartData = {
    labels: stats.suratPerUnitKerja.map((u) =>
      u.unitKerja.length > 28 ? `${u.unitKerja.slice(0, 28)}…` : u.unitKerja
    ),
    datasets: [
      {
        label: 'Jumlah Surat Tugas',
        data: stats.suratPerUnitKerja.map((u) => u.jumlahSurat),
        backgroundColor: stats.suratPerUnitKerja.map((u) => (u.isUnassigned ? '#94A3B8' : '#0E6BA8')),
        borderRadius: 5,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Statistik Penugasan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tren bulanan, personil paling aktif, dan distribusi surat tugas per Unit Kerja
          </p>
        </div>

        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="input-field w-auto min-w-[140px] py-1.5 text-xs font-medium"
          aria-label="Pilih tahun statistik"
        >
          {tahunOptions.map((y) => (
            <option key={y} value={y}>
              Tahun {y}
            </option>
          ))}
        </select>
      </div>

      {/* Penugasan per Bulan */}
      <section className="card p-5">
        <div className="mb-4">
          <h2 className="text-sm font-bold text-navy-900">
            Penugasan per Bulan — Tahun {selectedYear}
          </h2>
          <p className="text-xs text-slate-500">
            Jumlah surat tugas aktif pada setiap bulan
          </p>
        </div>
        <div className="h-72 w-full">
          <Bar
            data={monthlyChartData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { position: 'top', labels: { font: { family: 'Plus Jakarta Sans', size: 12 } } },
              },
              scales: {
                y: { beginAtZero: true, ticks: { precision: 0 } },
              },
            }}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Top 10 Personil */}
        <section className="card p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-navy-900">Top 10 Personil Teraktif</h2>
              <p className="text-xs text-slate-500">
                {rankBy === 'hariAktual'
                  ? `Total hari penugasan aktual (tumpang tindih dihitung semua) · ${selectedYear}`
                  : rankBy === 'hariUnik'
                  ? `Gabungan hari aktif unik (tumpang tindih tidak dihitung ganda) · ${selectedYear}`
                  : `Jumlah surat tugas aktif pada tahun ${selectedYear}`}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRankBy('hariAktual')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  rankBy === 'hariAktual' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Hari Aktual
              </button>
              <button
                type="button"
                onClick={() => setRankBy('hariUnik')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  rankBy === 'hariUnik' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Hari Unik
              </button>
              <button
                type="button"
                onClick={() => setRankBy('surat')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  rankBy === 'surat' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Jml Surat
              </button>
            </div>
          </div>

          {topList.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              Belum ada data penugasan pada tahun {selectedYear}.
            </p>
          ) : (
            <div className="h-80 w-full">
              <Bar
                data={topChartData}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: { beginAtZero: true, ticks: { precision: 0 } },
                  },
                }}
              />
            </div>
          )}
        </section>

        {/* Surat Tugas per Unit Kerja */}
        <section className="card p-5 xl:col-span-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-navy-900">Surat Tugas per Unit Kerja</h2>
            <p className="text-xs text-slate-500">
              Distribusi {totalSuratUnit} surat tugas pada tahun {selectedYear} (otomatis dari Wakil
              Penanggung Jawab atau pilihan manual admin)
            </p>
          </div>

          {stats.suratPerUnitKerja.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              Belum ada data surat tugas pada tahun {selectedYear}.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              <div
                className="w-full"
                style={{ height: `${Math.max(180, stats.suratPerUnitKerja.length * 38)}px` }}
              >
                <Bar
                  data={unitChartData}
                  options={{
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: { beginAtZero: true, ticks: { precision: 0 } },
                    },
                  }}
                />
              </div>

              <div className="w-full divide-y divide-slate-100 rounded-lg border border-slate-100 text-xs">
                {stats.suratPerUnitKerja.map((item) => {
                  const pct =
                    totalSuratUnit > 0
                      ? ((item.jumlahSurat / totalSuratUnit) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <div
                      key={item.unitKerja}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2 text-slate-700">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{
                            backgroundColor: item.isUnassigned ? '#94A3B8' : '#0E6BA8',
                          }}
                        />
                        <span className={`truncate ${item.isUnassigned ? 'italic text-slate-500' : ''}`}>
                          {item.unitKerja}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold text-navy-900 tabular-nums">
                        {item.jumlahSurat}{' '}
                        <span className="font-normal text-slate-400">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
