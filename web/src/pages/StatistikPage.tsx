import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from 'chart.js';
import { useMemo, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { useDashboard } from '../context/DashboardContext';
import { computeStatistik } from '../domain/rekap';
import { todayJakartaIso } from '../domain/tanggal';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend, Title);

const DOUGHNUT_COLORS = [
  '#0F2942',
  '#0E6BA8',
  '#0D9488',
  '#D97706',
  '#475569',
  '#0284C7',
  '#64748B',
];

export function StatistikPage() {
  const { data, isLoading, overlapIndex } = useDashboard();
  const currentYear = Number(todayJakartaIso().slice(0, 4));
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [rankBy, setRankBy] = useState<'hari' | 'surat'>('hari');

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

  const totalPeran = stats.distribusiPeran.reduce((acc, item) => acc + item.jumlah, 0);
  const topList = rankBy === 'hari' ? stats.topPersonilByHari : stats.topPersonilBySurat;

  const monthlyChartData = {
    labels: stats.perBulan.map((b) => b.bulan),
    datasets: [
      {
        label: 'Jumlah Surat Tugas',
        data: stats.perBulan.map((b) => b.jumlahSurat),
        backgroundColor: '#0F2942',
        borderRadius: 5,
      },
      {
        label: 'Total Penugasan Personil',
        data: stats.perBulan.map((b) => b.jumlahPenugasan),
        backgroundColor: '#0E6BA8',
        borderRadius: 5,
      },
    ],
  };

  const topChartData = {
    labels: topList.map((p) => (p.nama.length > 26 ? `${p.nama.slice(0, 26)}…` : p.nama)),
    datasets: [
      {
        label: rankBy === 'hari' ? 'Hari Tugas (Unik)' : 'Jumlah Surat Tugas',
        data: topList.map((p) => (rankBy === 'hari' ? p.hari : p.surat)),
        backgroundColor: rankBy === 'hari' ? '#0E6BA8' : '#0F2942',
        borderRadius: 5,
      },
    ],
  };

  const roleChartData = {
    labels: stats.distribusiPeran.map((r) => r.peran),
    datasets: [
      {
        data: stats.distribusiPeran.map((r) => r.jumlah),
        backgroundColor: stats.distribusiPeran.map(
          (_, idx) => DOUGHNUT_COLORS[idx % DOUGHNUT_COLORS.length]
        ),
        borderWidth: 2,
        borderColor: '#ffffff',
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
            Tren bulanan, personil paling sering ditugaskan, dan distribusi peran dalam tim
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
            Perbandingan jumlah surat aktif dan total penugasan personil setiap bulan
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
                Peringkat berdasarkan beban penugasan pada tahun {selectedYear}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRankBy('hari')}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  rankBy === 'hari' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500'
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

        {/* Distribusi Peran */}
        <section className="card p-5 xl:col-span-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-navy-900">Distribusi Peran dalam Tim</h2>
            <p className="text-xs text-slate-500">
              Proporsi {totalPeran} penugasan pada tahun {selectedYear}
            </p>
          </div>

          {stats.distribusiPeran.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">Belum ada data peran.</p>
          ) : (
            <div className="flex flex-col items-center gap-5">
              <div className="h-52 w-52">
                <Doughnut
                  data={roleChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                  }}
                />
              </div>

              <div className="w-full divide-y divide-slate-100 rounded-lg border border-slate-100 text-xs">
                {stats.distribusiPeran.map((item, idx) => {
                  const pct = totalPeran > 0 ? ((item.jumlah / totalPeran) * 100).toFixed(1) : '0.0';
                  return (
                    <div
                      key={item.peran}
                      className="flex items-center justify-between px-3 py-2"
                    >
                      <span className="inline-flex items-center gap-2 text-slate-700">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{
                            backgroundColor: DOUGHNUT_COLORS[idx % DOUGHNUT_COLORS.length],
                          }}
                        />
                        {item.peran}
                      </span>
                      <span className="font-semibold text-navy-900 tabular-nums">
                        {item.jumlah}{' '}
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
