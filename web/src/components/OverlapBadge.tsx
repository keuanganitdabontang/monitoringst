import { AlertTriangle } from 'lucide-react';
import { formatRentangTanggal } from '../domain/tanggal';
import type { OverlapCase } from '../types/models';

interface OverlapBadgeProps {
  cases: OverlapCase[];
  compact?: boolean;
  label?: string;
}

export function OverlapBadge({ cases, compact = false, label }: OverlapBadgeProps) {
  if (!cases || cases.length === 0) return null;

  const text = label ?? (compact ? `${cases.length}` : `${cases.length} Tumpang Tindih`);

  return (
    <span className="group relative inline-flex items-center">
      <span
        className="inline-flex items-center gap-1 rounded-full border border-overlap-200 bg-overlap-50 px-2 py-0.5 text-xs font-semibold text-overlap-700 tabular-nums"
        title={cases
          .slice(0, 4)
          .map(
            (c) =>
              `${c.nama_pegawai}: ${c.nomor_a} ↔ ${c.nomor_b} (${c.jumlah_hari_irisan} hari: ${formatRentangTanggal(
                c.irisan_mulai,
                c.irisan_selesai
              )})`
          )
          .join('\n')}
      >
        <AlertTriangle className="h-3 w-3 shrink-0 text-overlap-600" />
        <span>{text}</span>
      </span>

      <span className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 hidden w-72 -translate-x-1/2 rounded-lg border border-slate-700 bg-navy-950 p-2.5 text-left text-[11px] leading-relaxed text-slate-100 shadow-xl group-hover:block">
        <span className="mb-1 block font-semibold text-red-300">
          Detail Tumpang Tindih ({cases.length})
        </span>
        {cases.slice(0, 4).map((c) => (
          <span key={c.id} className="mb-1.5 block border-t border-white/10 pt-1.5 first:border-t-0 first:pt-0">
            <span className="block font-medium text-white">{c.nama_pegawai}</span>
            <span className="block font-mono text-[10px] text-slate-300">
              {c.nomor_a} ↔ {c.nomor_b}
            </span>
            <span className="block text-red-200">
              Irisan {c.jumlah_hari_irisan} hari ({formatRentangTanggal(c.irisan_mulai, c.irisan_selesai)})
            </span>
          </span>
        ))}
        {cases.length > 4 && (
          <span className="block pt-1 text-[10px] text-slate-400">
            +{cases.length - 4} kasus lainnya...
          </span>
        )}
      </span>
    </span>
  );
}
