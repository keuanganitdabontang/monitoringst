import { useMemo, useState } from 'react';
import { cleanDigits } from '../domain/normalize';
import type { Pegawai } from '../types/models';

interface PegawaiComboboxProps {
  value: string;
  pegawais: Pegawai[];
  onChangeId: (id: string) => void;
  onSelectPegawai: (pegawai: Pegawai) => void;
  highlightWarning?: boolean;
  placeholder?: string;
}

export function PegawaiCombobox({
  value,
  pegawais,
  onChangeId,
  onSelectPegawai,
  highlightWarning = false,
  placeholder = 'Cari NIP/NIK atau nama...',
}: PegawaiComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Hanya pegawai aktif yang muncul di autocomplete (PRD F5)
  const activePegawai = useMemo(() => pegawais.filter((p) => p.aktif), [pegawais]);

  const suggestions = useMemo(() => {
    const q = (open ? query || value : value).trim().toLowerCase();
    if (!q) return activePegawai.slice(0, 8);
    return activePegawai
      .filter(
        (p) =>
          p.id_pegawai.includes(q) ||
          p.nama.toLowerCase().includes(q) ||
          p.nama_lengkap.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activePegawai, open, query, value]);

  return (
    <div className="relative">
      <input
        type="text"
        value={open ? query : value}
        onFocus={() => {
          setQuery(value);
          setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 160);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setQuery(raw);
          setOpen(true);
          // Jika admin mengetik angka murni, simpan digitnya ke value
          if (/^[\d\s]+$/.test(raw)) {
            onChangeId(cleanDigits(raw).slice(0, 18));
          } else {
            onChangeId(raw.trim());
          }
        }}
        placeholder={placeholder}
        className={`input-field font-mono text-xs tabular-nums ${
          highlightWarning ? 'input-highlight-warning' : ''
        }`}
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
          {suggestions.map((p) => (
            <li key={p.id_pegawai}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelectPegawai(p);
                  setQuery(p.id_pegawai);
                  setOpen(false);
                }}
                className="flex w-full flex-col px-3 py-1.5 text-left text-xs hover:bg-maritime-50"
              >
                <span className="font-medium text-slate-900">{p.nama_lengkap}</span>
                <span className="flex items-center gap-2 font-mono text-[11px] text-slate-500 tabular-nums">
                  <span
                    className={`rounded px-1 py-0.2 font-sans text-[10px] font-semibold ${
                      p.jenis_id === 'NIK'
                        ? 'bg-teal-50 text-teal-800'
                        : 'bg-navy-50 text-navy-800'
                    }`}
                  >
                    {p.jenis_id}
                  </span>
                  <span>{p.id_pegawai}</span>
                  {(p.unit_kerja || p.perangkat_daerah) && (
                    <span className="font-sans text-slate-400">
                      · {p.unit_kerja || p.perangkat_daerah}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
