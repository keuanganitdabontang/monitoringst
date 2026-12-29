# Aplikasi Monitoring Surat Tugas — Inspektorat Daerah Kota Bontang

Aplikasi web untuk mencatat surat tugas yang sudah terbit, menampilkan rekap penugasan per personil, serta mendeteksi tumpang tindih penugasan berbasis **hari aktif** secara otomatis. Dibangun berdasarkan **PRD v1.2** (`docs/PRD_Monitoring_Surat_Tugas.md`), dengan penyesuaian bahwa **file PDF surat tugas hanya dibaca di browser (`pdf.js`) untuk ekstraksi data dan tidak disimpan ke Google Drive**.

## Fitur yang Tersedia

### Fase 1 (MVP — F1 s.d. F14)
- **F1 Login Admin**: PIN bersama divalidasi di backend (Apps Script / Mock API), token HMAC-SHA256 8 jam, lockout 15 menit setelah 5 kali salah.
- **F2 Input Manual**: Validasi nomor surat ternormalisasi, tanggal, satuan hari (`kerja`/`kalender`), autocomplete NIP/NIK pegawai aktif, pencegahan personil ganda.
- **F3 Upload PDF & Ekstraksi Koordinat (pdf.js)**: Ekstraksi berbasis koordinat `(x, y)` langsung di browser (tahan terhadap urutan stream teks PDF yang acak & label terpecah), mengabaikan `NIP.` penandatangan, deteksi PDF scan kosong, pratinjau PDF berdampingan, sorotan kuning untuk field kosong/peringatan. **PDF hanya dibaca secara lokal dan tidak diunggah/disimpan ke Google Drive.**
- **F4 Penyimpanan Data Saja (Tanpa Arsip Drive)**: Hanya metadata surat tugas, daftar penugasan, dan riwayat revisi yang disimpan di Google Sheet (tanpa izin OAuth Google Drive).
- **F5 Master Pegawai**: Kunci NIP (18 digit) / NIK (16 digit, input manual), tambah pegawai inline tanpa meninggalkan form surat.
- **F6 Deteksi Tumpang Tindih**: Berbasis irisan hari aktif (`kerja` = Senin–Jumat, `kalender` = semua hari), dialog peringatan non-blokir (*Simpan Tetap*).
- **F7 Nomor Surat Unik & Alur Revisi**: Layar perbandingan berdampingan (data lama vs baru), snapshot versi lama di `riwayat_revisi`.
- **F8 Edit & Soft Delete**: Koreksi langsung tidak menambah `revisi_ke`; hapus = `is_deleted = TRUE` sehingga nomor dapat dipakai kembali.
- **F9–F13 Dashboard Publik**: Beranda (KPI + kartu tumpang tindih yang bisa diklik), Daftar Surat Tugas (TanStack Table, paginasi 25/50/100, filter), Rekap per Personil (hari aktif unik gabungan tanpa hitung ganda, filter unit otomatis tersembunyi bila `ref_unit` kosong), Detail Surat, Detail Personil (baris bentrok disorot merah muda), badge tumpang tindih konsisten.
- **F14 Menu Validasi Data Historis**: Custom menu Google Sheets **`Monitoring ST → Validasi Data`** (`apps-script/Validasi.gs`).

### Fase 2 (F15 s.d. F17)
- **F15 Timeline / Gantt Penugasan**: Matriks harian per personil; akhir pekan pada surat hari kerja diarsir; irisan aktif berwarna merah.
- **F16 Statistik Penugasan**: Grafik Chart.js (penugasan per bulan, top 10 personil, distribusi peran).
- **F17 Ekspor Data**: Ekspor Daftar Surat Tugas dan Rekap Personil ke **Excel (.xlsx)** dan **PDF**.

---

## Struktur Monorepo

```text
/web                 Frontend React 18 + Vite + TypeScript + Tailwind CSS + pdf.js
  src/domain/        Logika domain murni: normalisasi, tanggal UTC, hariAktif, overlap, rekap (+ test)
  src/parser/        Parser pdf.js berbasis koordinat (x,y) + 6 fixture Lampiran B (+ test)
  src/api/           Client API ringkas, gasApi (text/plain POST), dan mockApi lokal (+ test)
  src/components/    Layout, SuratForm, RevisionDiffModal, OverlapWarningModal, AddPegawaiModal, PdfPreview
  src/pages/         Halaman publik & admin (F1–F17)
  scripts/           Script Node/ExcelJS generator template spreadsheet
/apps-script         Backend Google Apps Script (Config, Utils, Auth, Cache, Repository, Api, Validasi, Setup)
/docs                PRD v1.2, panduan setup (SETUP.md), dan template impor (template-spreadsheet.xlsx)
.github/workflows/   Workflow opsional deploy Apps Script via clasp
```

---

## Menjalankan Secara Lokal (Mode Mock)

> Mode default menggunakan `VITE_API_URL=mock` dengan penyimpanan `localStorage` sehingga tidak membutuhkan akun Google selama pengembangan.
> **PIN Demo Admin:** `123456`

```bash
cd web
npm install
cp .env.example .env
npm run dev
```

Pengujian dan build:
```bash
npm test            # Menjalankan seluruh unit test Vitest (domain, parser 6 fixture, mock API)
npm run typecheck   # Validasi TypeScript (strict, noUnusedLocals, noUnusedParameters)
npm run build       # Production build untuk Cloudflare Pages (dist/)
```

Pada tab **Admin → Input / Upload PDF**, tersedia tombol **Muat Contoh PDF Uji** (File 4.1 Revisi, File 7 Perihal Bernomor, File 8 Spasi Nomor, dan PDF Scan Kosong) yang menghasilkan file PDF biner nyata di memori browser untuk langsung menguji ekstraksi `pdf.js`, pratinjau berdampingan, dan alur revisi.

---

## Deployment Produksi
Lihat panduan lengkap langkah demi langkah di **[docs/SETUP.md](docs/SETUP.md)** (setup Google Sheets dari `docs/template-spreadsheet.xlsx`, Apps Script Web App tanpa Drive, Script Properties, dan Cloudflare Pages).
