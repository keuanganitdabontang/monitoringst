import type { JenisId, SatuanHari } from '../types/models';

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  page?: number;
}

export interface ParsedPersonil {
  urutan: number;
  id_pegawai: string;
  jenis_id: JenisId | '';
  nama_snapshot: string;
  peran: string;
  jumlah_hari: number;
  needsManualNik: boolean;
}

export type ParseWarningLevel = 'warning' | 'info' | 'error';

export interface ParseWarning {
  code: string;
  level: ParseWarningLevel;
  field?: string;
  message: string;
}

export interface ParsedSurat {
  nomor_surat: string;
  tahun: number | null;
  tanggal_terbit: string;
  perihal: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  satuan_hari: SatuanHari;
  jumlah_hari: number | null;
  personil: ParsedPersonil[];
  peringatan: ParseWarning[];
  rawTextEmpty: boolean;
}

export interface ParseSuratOptions {
  yTolerance?: number;
  isOcr?: boolean;
}

export type PdfExtractionSource = 'pdf-text' | 'ocr';

