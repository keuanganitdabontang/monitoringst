import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { formatTanggalDmy, isValidIsoDate, parseTanggalDmy } from '../domain/tanggal';

interface DateInputProps {
  id?: string;
  value: string; // Canonical YYYY-MM-DD (or '')
  onChange: (iso: string) => void;
  className?: string;
  required?: boolean;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Input tanggal yang selalu menampilkan & menerima format dd/mm/yyyy
 * terlepas dari locale browser/OS, sambil menjaga nilai internal YYYY-MM-DD.
 */
export function DateInput({
  id,
  value,
  onChange,
  className = 'input-field tabular-nums',
  required = false,
  title,
  placeholder = 'dd/mm/yyyy',
  disabled = false,
}: DateInputProps) {
  const [text, setText] = useState<string>(() => (isValidIsoDate(value) ? formatTanggalDmy(value) : ''));
  const pickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setText(isValidIsoDate(value) ? formatTanggalDmy(value) : '');
  }, [value]);

  const handleTextChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    const parsed = parseTanggalDmy(trimmed);
    if (parsed) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (value) onChange('');
      return;
    }
    const parsed = parseTanggalDmy(trimmed);
    if (parsed) {
      setText(formatTanggalDmy(parsed));
      if (parsed !== value) onChange(parsed);
    } else {
      setText(isValidIsoDate(value) ? formatTanggalDmy(value) : '');
    }
  };

  const openPicker = () => {
    if (disabled) return;
    const el = pickerRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // fallback ke click
      }
    }
    el.focus();
    el.click();
  };

  return (
    <div className="relative flex items-center">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        placeholder={placeholder}
        title={title}
        required={required}
        disabled={disabled}
        className={`${className} pr-8`}
      />
      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        tabIndex={-1}
        aria-label="Pilih tanggal dari kalender"
        className="absolute right-2 rounded p-0.5 text-slate-400 transition-colors hover:text-navy-700 disabled:opacity-40"
      >
        <Calendar className="h-3.5 w-3.5" />
      </button>
      <input
        ref={pickerRef}
        type="date"
        value={isValidIsoDate(value) ? value : ''}
        onChange={(e) => {
          const iso = e.target.value;
          onChange(iso);
          setText(isValidIsoDate(iso) ? formatTanggalDmy(iso) : '');
        }}
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        className="pointer-events-none absolute right-0 top-0 h-0 w-0 opacity-0"
      />
    </div>
  );
}
