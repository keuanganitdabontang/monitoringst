# Panduan Setup Manual — Aplikasi Monitoring Surat Tugas

Panduan ini mengikuti **PRD v1.2 Bagian 12** dengan penyesuaian bahwa **file PDF surat tugas hanya dibaca di browser (`pdf.js`) untuk ekstraksi data dan tidak disimpan ke Google Drive**. Tidak ada akun Google maupun ID Spreadsheet yang ditulis di dalam kode sumber.

> [!NOTE]
> Karena file PDF tidak disimpan ke Google Drive, aplikasi ini hanya membutuhkan **Google Sheets** (tanpa folder Drive, tanpa `DRIVE_FOLDER_ID`, dan tanpa izin OAuth Drive). Untuk pencadangan data tabel, gunakan **Histori versi bawaan Google Sheets** (*File → Histori versi → Lihat histori versi*).

---

## Prasyarat
- Akun Google pemilik aplikasi (disarankan **akun dinas khusus aplikasi**, bukan akun pribadi).
- Repository GitHub **private** berisi monorepo ini.
- Akun **Cloudflare Pages** (gratis) yang terhubung ke GitHub.

---

## Langkah 1 — Siapkan Akun Google Pemilik
Login ke browser menggunakan akun Google pemilik aplikasi yang akan memegang Google Spreadsheet dan Google Apps Script.

## Langkah 2 — Buat Google Spreadsheet dari Template
1. Buka Google Sheets / Google Drive → unggah `docs/template-spreadsheet.xlsx`, lalu buka dengan **Google Sheets** dan pilih **File → Simpan sebagai Google Sheets**.
2. Pastikan terdapat 5 sheet utama:
   - `surat_tugas` (15 kolom, tanpa `file_id`/`file_url`)
   - `penugasan`
   - `pegawai`
   - `ref_unit`
   - `riwayat_revisi` (5 kolom, tanpa `file_id`)
   *(Sheet `PETUNJUK_IMPOR` boleh dibiarkan atau dihapus setelah selesai.)*
3. Salin **ID Spreadsheet** dari URL browser:
   `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`

> [!IMPORTANT]
> - Kolom `id_pegawai` pada sheet `pegawai` (kolom A) dan `penugasan` (kolom C) sudah diformat sebagai **Teks biasa (`@`)**. Jangan ubah format kolom tersebut agar NIP (18 digit) dan NIK (16 digit) tidak berubah menjadi notasi ilmiah (`E+`).
> - Kolom `tanggal_terbit`, `tanggal_mulai`, dan `tanggal_selesai` pada sheet `surat_tugas` (kolom D, F, G) sudah diformat sebagai **`dd/mm/yyyy`** (contoh: `13/07/2026`).

## Langkah 3 — Buat Proyek Google Apps Script
1. Buka `https://script.google.com` → **Proyek Baru** (beri nama mis. `Monitoring Surat Tugas API`).
2. Salin seluruh file dari folder `/apps-script`:
   - Buka **Setelan Proyek** → centang **Tampilkan file manifes "appsscript.json" di editor**.
   - Timpa isi `appsscript.json` dengan `/apps-script/appsscript.json` (hanya memerlukan scope Google Sheets).
   - Buat file skrip untuk: `Config`, `Utils`, `Auth`, `Cache`, `Repository`, `Api`, `Validasi`, dan `Setup`, lalu tempel isi masing-masing file `.gs`.
   - *(Alternatif CLI)*: Salin `apps-script/.clasp.json.example` menjadi `apps-script/.clasp.json`, isi `scriptId`, lalu jalankan `clasp login` dan `clasp push`.

## Langkah 4 — Isi Script Properties
Di Apps Script, buka **Setelan Proyek → Properti Skrip → Tambahkan properti skrip**:

| Kunci | Nilai |
|---|---|
| `ADMIN_PIN` | PIN bersama admin (mis. 6–10 karakter rahasia, jangan pakai `123456`) |
| `TOKEN_SECRET` | String acak minimal 32 karakter (untuk tanda tangan HMAC-SHA256) |
| `SPREADSHEET_ID` | ID Spreadsheet dari Langkah 2 |
| `MASK_IDENTITAS_PUBLIC` | `false` (ubah menjadi `true` jika ingin menyamarkan NIP/NIK di tampilan publik) |

> **Catatan keamanan:** Mengganti `TOKEN_SECRET` otomatis membatalkan seluruh sesi login admin yang sedang aktif.

## Langkah 5 — Jalankan `setup()` Sekali
1. Di editor Apps Script, buka file `Setup.gs` → pilih fungsi **`setup`** → klik **Jalankan**.
2. Setujui layar izin OAuth (*Lanjutkan → Izinkan*) untuk akses **Google Sheets** saja.
3. Fungsi `setup()` akan:
   - Memastikan semua sheet dan header tersedia,
   - Memastikan format teks `@` pada `id_pegawai`, format tanggal **`dd/mm/yyyy`** pada kolom tanggal `surat_tugas`, dan dropdown validasi data aktif.

## Langkah 6 — Deploy sebagai Web App
1. Klik **Terapkan → Deployment baru → Jenis: Aplikasi Web**.
2. Atur konfigurasi:
   - **Jalankan sebagai (*Execute as*)**: **Saya (*Me*)**
   - **Yang memiliki akses (*Who has access*)**: **Siapa saja (*Anyone*)**
3. Klik **Terapkan** lalu salin **URL Aplikasi Web** berakhiran **`/exec`**.

## Langkah 7 — Deploy Frontend ke Cloudflare Pages
1. Buka dashboard **Cloudflare Pages** → **Create a project → Connect to Git**.
2. Pilih repository GitHub **private** ini.
3. Atur konfigurasi build:
   - **Framework preset**: `Vite`
   - **Root directory**: `web`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Pada **Environment variables**, tambahkan:
   - `VITE_API_URL` = URL `/exec` dari Langkah 6.
5. Deploy! Aplikasi akan aktif di domain `<nama-proyek>.pages.dev`.

## Langkah 8 — Isi Data Awal (`ref_unit` & `pegawai`) & Validasi Data Historis
1. Sesuaikan daftar unit kerja baku pada sheet `ref_unit` (jika kosong, filter unit di dashboard otomatis disembunyikan).
2. Tempel master pegawai di sheet `pegawai`:
   - PNS/PPPK: `id_pegawai` = NIP 18 digit, `jenis_id` = `NIP`.
   - Non-PNS: `id_pegawai` = NIK 16 digit, `jenis_id` = `NIK` (input manual).
3. Jika mengimpor data historis ke `surat_tugas` dan `penugasan`:
   - Tutup dan buka kembali Spreadsheet agar menu **`Monitoring ST`** muncul.
   - Klik **`Monitoring ST → Validasi Data`**.
   - Script otomatis mengisi `id`, `created_at`, `revisi_ke = 0`, `sumber_input = impor`, menormalisasi nomor surat, menyorot sel bermasalah, dan menulis laporan di sheet `_validasi`.

## Langkah 9 — (Opsional) Deploy Otomatis Apps Script via GitHub Actions
Jika ingin setiap perubahan di `/apps-script` otomatis ter-push ke Apps Script:
1. Setelah `clasp login` lokal di komputer pemilik, buka `~/.clasprc.json`.
2. Di GitHub Repo → **Settings → Secrets and variables → Actions**, tambahkan:
   - `CLASPRC_JSON`: isi lengkap `~/.clasprc.json`.
   - `CLASP_SCRIPT_ID`: Script ID proyek Apps Script.
3. Workflow `.github/workflows/deploy-apps-script.yml` akan otomatis aktif.

---

## Mengganti Akun Google Pemilik di Kemudian Hari
1. Ulangi Langkah 2–7 menggunakan akun Google baru (salin isi Spreadsheet ke akun baru).
2. Perbarui environment variable `VITE_API_URL` di Cloudflare Pages ke URL `/exec` yang baru lalu lakukan redeploy.

## Pemulihan Surat Terhapus (Soft Delete)
Aplikasi tidak menghapus baris dari Spreadsheet. Untuk memulihkan surat yang terhapus, buka sheet `surat_tugas`, ubah kolom `is_deleted` dari `TRUE` menjadi `FALSE`, kosongkan `deleted_at`, lalu refresh dashboard (tunggu cache maksimal 10 menit atau jalankan `invalidateDashboardCache_` dari editor Apps Script).
