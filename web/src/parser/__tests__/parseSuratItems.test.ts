import { describe, expect, it } from 'vitest';
import file4 from '../__fixtures__/file4.json';
import file4_1 from '../__fixtures__/file4_1.json';
import file6 from '../__fixtures__/file6.json';
import file7 from '../__fixtures__/file7.json';
import file8 from '../__fixtures__/file8.json';
import file9 from '../__fixtures__/file9.json';
import { parseSuratItems } from '../parseSuratItems';
import type { PdfTextItem } from '../types';

describe('parseSuratItems — All 6 Lampiran B fixtures', () => {
  it('parses file 4 (700/051-2026/ITDA.01, 12 hari kerja, 13 personil)', () => {
    const res = parseSuratItems(file4 as PdfTextItem[]);
    expect(res.rawTextEmpty).toBe(false);
    expect(res.nomor_surat).toBe('700/051-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-03-16');
    expect(res.tanggal_mulai).toBe('2026-03-16');
    expect(res.tanggal_selesai).toBe('2026-03-31');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(12);
    expect(res.personil).toHaveLength(13);
    expect(res.personil[0].id_pegawai).toBe('196810291990032005');
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[4].id_pegawai).toBe('200004182022011003');
    // Penandatangan (NIP.) tidak terduplikasi menjadi baris ke-14
    expect(res.personil.filter((p) => p.id_pegawai === '196810291990032005')).toHaveLength(1);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 4.1 (revisi, SCRAMBLED stream order & broken labels, 16 hari kalender, 13 personil)', () => {
    const res = parseSuratItems(file4_1 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/051-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-03-16');
    expect(res.tanggal_mulai).toBe('2026-03-16');
    expect(res.tanggal_selesai).toBe('2026-03-31');
    expect(res.satuan_hari).toBe('kalender');
    expect(res.jumlah_hari).toBe(16);
    expect(res.personil).toHaveLength(13);
    expect(res.perihal).toContain('Reviu Laporan Keuangan Pemerintah Daerah (LKPD)');
    // Label acak di kolom kiri tidak boleh masuk perihal
    expect(res.perihal).not.toMatch(/k\s*U\s*n/i);
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[0].jumlah_hari).toBe(16);
    expect(res.personil[3].peran).toBe('Ketua Tim');
    expect(res.personil[12].id_pegawai).toBe('199809012022012014');
    expect(res.personil.filter((p) => p.id_pegawai === '196810291990032005')).toHaveLength(1);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 6 (700/077-2026/ITDA.01, 12 hari kerja, 9 personil)', () => {
    const res = parseSuratItems(file6 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/077-2026/ITDA.01');
    expect(res.tanggal_mulai).toBe('2026-05-11');
    expect(res.tanggal_selesai).toBe('2026-05-26');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(12);
    expect(res.personil).toHaveLength(9);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 7 matching Lampiran A exactly (multi-line numbered perihal, 7 personil)', () => {
    const res = parseSuratItems(file7 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/106-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-07-09');
    expect(res.perihal).toBe(
      'Monitoring dan Evaluasi Penerapan Manajemen Risiko Tahun 2026 pada:\n' +
        '1. Sekretariat DPRD\n' +
        '2. Badan Kepegawaian dan Pengembangan Sumber Daya Manusia\n' +
        '3. Dinas Perpustakaan dan Kearsipan\n' +
        '4. Dinas Ketahanan Pangan, Perikanan, dan Pertanian\n' +
        '5. Dinas Pemadam Kebakaran dan Penyelamatan'
    );
    expect(res.tanggal_mulai).toBe('2026-07-13');
    expect(res.tanggal_selesai).toBe('2026-07-24');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(10);
    expect(res.personil).toHaveLength(7);
    expect(res.personil[0]).toMatchObject({
      urutan: 1,
      id_pegawai: '196810291990032005',
      jenis_id: 'NIP',
      nama_snapshot: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE',
      peran: 'Penanggung Jawab',
      jumlah_hari: 10,
    });
    expect(res.personil[1]).toMatchObject({
      urutan: 2,
      id_pegawai: '197312231993011001',
      jenis_id: 'NIP',
      nama_snapshot: 'Drs. Eka Dedy Anshariddin, M.Si.',
      peran: 'Wakil Penanggung Jawab',
      jumlah_hari: 10,
    });
    expect(res.personil[6]).toMatchObject({
      urutan: 7,
      id_pegawai: '200004182022011003',
      jenis_id: 'NIP',
      nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.',
      peran: 'Anggota',
      jumlah_hari: 10,
    });
    expect(res.peringatan).toHaveLength(0);
  });

  it('parses file 8 (spaces in nomor normalized, terbit > mulai emits info warning)', () => {
    const res = parseSuratItems(file8 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/135-2026/ITDA.01');
    expect(res.tanggal_terbit).toBe('2026-08-31');
    expect(res.tanggal_mulai).toBe('2026-08-26');
    expect(res.tanggal_selesai).toBe('2026-09-29');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(25);
    expect(res.personil).toHaveLength(6);
    expect(res.peringatan.some((w) => w.code === 'TERBIT_AFTER_MULAI' && w.level === 'info')).toBe(true);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 9 (19 personil, 8 hari kerja)', () => {
    const res = parseSuratItems(file9 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/160-2026/ITDA.01');
    expect(res.tanggal_mulai).toBe('2026-10-05');
    expect(res.tanggal_selesai).toBe('2026-10-14');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(8);
    expect(res.personil).toHaveLength(19);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });
});

describe('parseSuratItems — edge cases', () => {
  it('handles scanned/empty PDF gracefully', () => {
    const res = parseSuratItems([]);
    expect(res.rawTextEmpty).toBe(true);
    expect(res.peringatan[0].code).toBe('EMPTY_PDF_TEXT');
  });

  it('flags personil without NIP for manual NIK entry and detects jumlah_hari mismatch', () => {
    const items: PdfTextItem[] = [
      { str: 'No Surat:700/999-2026/ITDA.01 Tahun:2026', x: 180, y: 720, width: 220 },
      { str: 'No', x: 52, y: 680, width: 14 },
      { str: 'Nama', x: 86, y: 680, width: 30 },
      { str: 'Jabatan', x: 365, y: 680, width: 36 },
      { str: 'Jumlah hari', x: 486, y: 680, width: 52 },
      { str: '1.', x: 52, y: 655, width: 8 },
      { str: 'Tenaga Ahli Eksternal', x: 86, y: 655, width: 120 },
      { str: 'Anggota', x: 365, y: 655, width: 40 },
      { str: '7 hari', x: 486, y: 655, width: 28 },
      { str: 'Untuk Melaksanakan:', x: 52, y: 615, width: 95 },
      { str: 'Uji tanpa NIP', x: 165, y: 615, width: 80 },
      { str: 'Waktu:', x: 52, y: 585, width: 35 },
      { str: '7 hari kerja pada tanggal 13 Juli 2026 - 24 Juli 2026', x: 165, y: 585, width: 240 },
      { str: 'Pada Tanggal : 10 Juli 2026', x: 340, y: 540, width: 140 },
      { str: 'INSPEKTUR', x: 340, y: 515, width: 60 },
      { str: 'Pejabat Penandatangan', x: 340, y: 470, width: 120 },
      { str: 'NIP.197001011995031009', x: 340, y: 456, width: 130 },
    ];
    const res = parseSuratItems(items);
    expect(res.personil).toHaveLength(1);
    expect(res.personil[0].needsManualNik).toBe(true);
    expect(res.personil[0].id_pegawai).toBe('');
    expect(res.peringatan.some((w) => w.code === 'MISSING_NIP_MANUAL_NIK')).toBe(true);
    expect(res.peringatan.some((w) => w.code === 'JUMLAH_HARI_MISMATCH')).toBe(true);
  });
});
