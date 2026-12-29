# PRD — Aplikasi Monitoring Surat Tugas

| Atribut | Nilai |
|---|---|
| Versi dokumen | **1.2** (final untuk pengembangan) |
| Tanggal | 28 Desember 2026 |
| Instansi | Inspektorat Daerah Kota Bontang |
| Stack | React + Vite + pdf.js (Cloudflare Pages) · Google Apps Script (API) · Google Sheet (database) · Google Drive (arsip PDF) · GitHub (repo) |

### Riwayat Perubahan

| Versi | Perubahan |
|---|---|
| 1.0 | Draf awal hasil wawancara |
| 1.1 | Berdasarkan 6 contoh PDF: (a) ekstraksi diganti dari OCR Drive menjadi **pdf.js berbasis koordinat di browser**; (b) spesifikasi template & pola parsing nyata; (c) identitas personil **NIP atau NIK**; (d) nomor surat sama = **revisi**; (e) konsep **hari aktif** (hari kerja Senin–Jumat / hari kalender) untuk tumpang tindih & rekap; (f) field baru: satuan hari, jumlah hari, peran dalam tim; (g) NIP publik disetujui; (h) PIN bersama dikonfirmasi |
| 1.2 | NIK diinput manual (parser hanya NIP); sheet `ref_unit` (diisi manual) + filter unit; domain `*.pages.dev`; repo private; akun Google pemilik disiapkan manual (§12) + mock API untuk pengembangan; pertanyaan terbuka ditutup (§13) |

---

## 1. Latar Belakang & Tujuan

Surat tugas yang sudah terbit sulit dipantau: tidak ada tampilan terpusat untuk melihat **siapa ditugaskan ke mana dan kapan**, sehingga **penugasan yang tumpang tindih** (satu personil punya ≥2 surat tugas dengan hari aktif yang beririsan) baru ketahuan belakangan.

**Tujuan:**
1. Mencatat seluruh surat tugas yang sudah terbit dalam satu basis data (Google Sheet).
2. Menampilkan penugasan per personil (jumlah surat, jumlah hari tugas, riwayat).
3. Mendeteksi dan menandai tumpang tindih penugasan secara otomatis.

**Bukan tujuan (out of scope):**
- Proses pengajuan/persetujuan/penerbitan surat tugas (aplikasi hanya memonitor surat yang **sudah terbit**).
- Alur tindak lanjut tumpang tindih (status, catatan). Tumpang tindih **hanya ditampilkan**.
- Biaya perjalanan dinas / anggaran.
- Akun pengguna individual.
- Pengurangan hari libur nasional/cuti bersama dari hitungan hari kerja.

## 2. Pengguna & Hak Akses

| Peran | Akses | Autentikasi |
|---|---|---|
| **Publik / Viewer** | Melihat seluruh dashboard termasuk NIP/NIK (daftar surat, rekap, detail personil, penanda tumpang tindih). **Tidak** dapat melihat tautan PDF. | Tanpa login |
| **Admin** | Input (manual / upload PDF), edit, revisi, hapus (soft delete) surat tugas; tambah pegawai ke master; melihat tautan PDF. | **Satu PIN bersama** |

> [!NOTE]
> Penayangan NIP secara publik **telah disetujui** pemilik produk. Flag `MASK_IDENTITAS_PUBLIC` tetap disediakan (default `false`) agar NIP/NIK bisa disamarkan kapan saja tanpa mengubah kode.

## 3. Ruang Lingkup Fitur

### 3.1 Fase 1: MVP

| ID | Fitur |
|---|---|
| F1 | Login admin dengan PIN bersama |
| F2 | Input surat tugas manual (form) |
| F3 | Upload PDF → ekstraksi di browser (pdf.js, berbasis koordinat) → tinjau & koreksi → simpan |
| F4 | Arsip PDF di Google Drive + tautan di Sheet |
| F5 | Master pegawai (NIP/NIK) + pencocokan + tambah pegawai dari form |
| F6 | Deteksi tumpang tindih berbasis hari aktif + peringatan saat input (tidak memblokir) |
| F7 | Nomor surat unik + alur **revisi** untuk nomor yang sama |
| F8 | Edit & soft delete |
| F9 | Beranda: kartu ringkasan (termasuk jumlah tumpang tindih) |
| F10 | Daftar surat tugas (tabel, pencarian, filter) |
| F11 | Rekap per personil (jumlah surat & hari tugas per periode) |
| F12 | Detail personil (riwayat) |
| F13 | Penanda tumpang tindih (badge merah) di semua tampilan |
| F14 | Menu validasi di Google Sheet untuk data historis yang diimpor manual |

### 3.2 Fase 2

| ID | Fitur |
|---|---|
| F15 | Timeline/Gantt penugasan per personil (hari tumpang tindih diwarnai merah; akhir pekan pada surat "hari kerja" diarsir) |
| F16 | Grafik statistik: penugasan per bulan, personil paling sering ditugaskan, distribusi peran |
| F17 | Ekspor tabel/rekap ke Excel (.xlsx) dan PDF |

## 4. Konsep Kunci

### 4.1 Identitas Personil
- **NIP**: 18 digit (PNS/PPPK). **NIK**: 16 digit (personil tanpa NIP).
- Disimpan sebagai teks pada kolom `id_pegawai` dengan `jenis_id` = `NIP` | `NIK`. Jenis ditentukan otomatis dari panjang digit (18 = NIP, 16 = NIK) dan bisa dikoreksi manual.
- **NIK selalu diinput manual** (di master pegawai dan form surat). Ekstraksi PDF hanya mengenali NIP.
- `id_pegawai` menjadi kunci unik master pegawai dan kunci pencocokan personil.

### 4.2 Hari Aktif
Setiap surat memiliki **satuan hari**, yang terbaca dari kolom *Waktu* pada surat:

| Satuan | Hari aktif dalam rentang `tanggal_mulai`–`tanggal_selesai` |
|---|---|
| `kerja` | Senin–Jumat saja (libur nasional **tidak** dikurangi) |
| `kalender` | Semua hari |

Dipakai untuk:
- **Tumpang tindih**: irisan hari aktif dua penugasan tidak kosong.
- **Jumlah hari tugas** di rekap: jumlah hari unik dari **gabungan** hari aktif.
- **Validasi**: `jumlah_hari` yang tertulis di surat dibandingkan dengan hitungan hari aktif. Jika berbeda, muncul peringatan kuning (tidak memblokir).

> [!NOTE]
> Verifikasi pada contoh: 16–31 Mar 2026 = 12 hari kerja ✔ / 16 hari kalender ✔ · 11–26 Mei = 12 ✔ · 13–24 Jul = 10 ✔ · 26 Agu–29 Sep = 25 ✔ · 5–14 Okt = 8 ✔.

### 4.3 Revisi Surat
Surat dengan **nomor yang sama** dianggap **revisi** dari surat yang sudah ada (contoh: file 4 "12 hari kerja" dan file 4.1 "16 hari kalender", keduanya bernomor `700/051-2026/ITDA.01`). Hanya **satu data aktif per nomor**. Versi sebelumnya disimpan di riwayat (lihat F7).

## 5. Spesifikasi Template Surat Tugas

Semua contoh berasal dari **satu template baku** (PDF digital, 1 halaman, hasil sistem aplikasi). Struktur dan pola parsing:

| Elemen | Contoh nyata | Pola / aturan |
|---|---|---|
| Nomor surat | `No Surat:700/051-2026/ITDA.01` · `No Surat:700/135 - 2026/ITDA.01` | `No\s*Surat\s*:\s*(.+?)\s+Tahun` → **normalisasi**: hapus spasi di sekitar `/` dan `-`, trim → `700/135-2026/ITDA.01` |
| Tahun | `Tahun:2026` | `Tahun\s*:\s*(\d{4})` (untuk validasi silang) |
| Header tabel | `No · Nama · Jabatan · Jumlah hari` | Penanda awal tabel; posisi x tiap judul kolom menjadi batas kolom |
| Nama personil | `Enik Ruswati , S.E., M.M., Ak., CA, ...` | Baris di kolom *Nama* yang diawali nomor urut `^\d+\.` (gelar ikut disimpan sebagai `nama_snapshot`) |
| NIP personil | `NIP, 196810291990032005` | `NIP\s*,\s*(\d{18})`, tepat di bawah nama. **NIK tidak diparsing**; diinput manual |
| Peran dalam tim | `Penanggung Jawab`, `Wakil Penanggung Jawab`, `Pengendali Teknis`, `Ketua Tim`, `Anggota` | Teks di kolom *Jabatan* pada baris yang sama dengan nama. Dikenali terhadap daftar baku (teks lain tetap diterima) |
| Jumlah hari per personil | `12 hari` | `(\d+)\s*hari` di kolom *Jumlah hari* |
| Perihal | `Untuk Melaksanakan: Reviu Laporan Keuangan ...` (bisa multi-baris & daftar bernomor) | Semua baris di **kolom nilai** (x ≈ sejajar nilai *Waktu*) antara akhir tabel dan baris *Waktu*; baris baru dipertahankan |
| Waktu | `12 hari kerja pada tanggal 16 Maret 2026-31 Maret 2026` | `(\d+)\s*hari\s+(kerja\|kalender)\s+pada\s+tanggal\s+(\d{1,2}\s+\w+\s+\d{4})\s*[-–]\s*(\d{1,2}\s+\w+\s+\d{4})` |
| Tanggal terbit | `Pada Tanggal : 16 Maret 2026` | `Pada\s+Tanggal\s*:\s*(\d{1,2}\s+\w+\s+\d{4})` |
| Penandatangan | `INSPEKTUR` / nama / `NIP.196810291990032005` | **Diabaikan.** Ditandai dengan `NIP.` (titik, bukan koma) dan posisinya di bawah *Pada Tanggal*. Tidak boleh terbaca sebagai personil |
| Footer | `Pemeriksa Inspektorat DILARANG ...` | Diabaikan |

Nama bulan: `Januari … Desember` (tidak peka huruf besar; juga menerima singkatan `Jan, Feb, Mar, Apr, Mei, Jun, Jul, Agu/Agt, Sep, Okt, Nov, Des`).

> [!IMPORTANT]
> **Urutan teks di dalam PDF tidak dapat diandalkan.** Pada file 4.1, teks kolom *Jabatan/Jumlah hari* tersimpan setelah seluruh nama, dan label "Untuk Melaksanakan"/"Waktu" terpecah menjadi huruf acak. Karena itu parser **wajib** bekerja berdasarkan **koordinat (x, y)** teks, bukan urutan teks mentah.

## 6. Kebutuhan Fungsional Rinci

### F1 — Login Admin (PIN Bersama)
- Halaman `/admin` menampilkan form PIN. PIN dicocokkan **di Apps Script** dengan Script Properties `ADMIN_PIN`, tidak pernah di frontend.
- Jika benar, server mengembalikan **token HMAC-SHA256** (payload `exp`, secret `TOKEN_SECRET`) yang berlaku **8 jam** dan disimpan di `sessionStorage`. Token wajib disertakan di setiap request tulis.
- **5 kali salah → dikunci 15 menit** (penghitung global di `CacheService`).
- Ganti PIN = ubah `ADMIN_PIN`. Ganti `TOKEN_SECRET` = semua sesi aktif batal.
- Karena PIN dipakai bersama, tidak tercatat siapa yang mengubah data. Pengamannya: soft delete, riwayat revisi, `updated_at`, version history Sheet, dan backup mingguan.

### F2 — Input Manual
| Field | Tipe | Wajib | Validasi |
|---|---|---|---|
| Nomor surat tugas | teks | ✔ | Dinormalisasi; jika sudah ada → alur revisi (F7) |
| Tanggal terbit | tanggal | ✔ | Jika > tanggal mulai: info (tidak memblokir; contoh file 8 terbit 31 Agu untuk tugas mulai 26 Agu) |
| Perihal / maksud penugasan | teks panjang | ✔ | — |
| Tanggal mulai / selesai | tanggal | ✔ | selesai ≥ mulai |
| Satuan hari | `kerja` / `kalender` | ✔ | Default `kerja` |
| Jumlah hari | angka | ✔ | Dibandingkan dengan hitungan hari aktif (§4.2), peringatan jika beda |
| Daftar personil | daftar dinamis | ✔ (min. 1) | Lihat di bawah |

Setiap baris personil: **NIP/NIK** (autocomplete dari master, cari berdasarkan nomor atau nama) → nama terisi otomatis; **peran dalam tim** (dropdown daftar baku + teks bebas); **jumlah hari** (default = jumlah hari surat). Personil yang sama tidak boleh muncul dua kali dalam satu surat.

### F3 — Upload PDF & Ekstraksi (pdf.js di Browser)

```mermaid
sequenceDiagram
    participant A as Admin (Browser + pdf.js)
    participant S as Apps Script
    participant D as Google Drive
    A->>A: Pilih PDF (maks. 5 MB)
    A->>A: pdf.js: ambil text items + koordinat
    A->>A: Susun baris & kolom, parsing (§5)
    A->>A: Cocokkan NIP/NIK ke master (data sudah di-cache)
    A->>A: Cek nomor (revisi?) & tumpang tindih (lokal)
    A->>A: Tampilkan form tinjauan
    A->>S: POST saveSurat (data + PDF base64, token)
    S->>D: Simpan PDF ke folder arsip
    S-->>A: OK + id surat
```

**Algoritma parser (modul `web/src/parser/`):**
1. `pdfjs.getDocument()` → `page.getTextContent()` → daftar item `{str, x, y, width}`.
2. **Kelompokkan baris** berdasarkan `y` (toleransi ±3 pt), urutkan per baris berdasarkan `x`. Tumpukan item yang menimpa (label "Untuk"/"Waktu" yang bertumpuk) diabaikan karena parser memakai kolom nilai, bukan label.
3. **Temukan header tabel** (`No`, `Nama`, `Jabatan`, `Jumlah hari`) → tentukan batas x keempat kolom.
4. **Baris personil**: baris yang item di kolom *No* cocok dengan `^\d+\.$`. Nama = gabungan item kolom *Nama*; peran = item kolom *Jabatan*; jumlah hari = item kolom *Jumlah hari* pada `y` yang sama; NIP/NIK = baris berikutnya di kolom *Nama*.
5. **Akhir tabel** = baris personil terakhir. **Perihal** = baris-baris di kolom nilai di bawah tabel sampai baris yang cocok dengan pola *Waktu*.
6. **Waktu, tanggal terbit, nomor**: regex §5 pada teks per baris. Cadangan: jika tidak ketemu, regex dijalankan pada seluruh teks yang digabung.
7. **Pemeriksaan konsistensi** (hasilnya jadi peringatan di form):
   - Jumlah personil = nomor urut terbesar, tanpa nomor yang terlewat.
   - Setiap personil punya NIP 18 digit. Baris personil tanpa NIP ditandai **"Isi NIK manual"** dan admin wajib memilih/menginput NIK sebelum menyimpan.
   - `jumlah_hari` surat = hitungan hari aktif.
   - `Tahun` = tahun pada nomor surat / tanggal terbit.
   - NIP penandatangan tidak masuk daftar personil (kecuali muncul juga di tabel, misalnya Inspektur sebagai Penanggung Jawab).

**Form tinjauan:**
- Field kosong / gagal dikenali → **sorotan kuning**, wajib dilengkapi manual.
- Personil: **hijau** = cocok master, **oranye** = belum ada di master (tombol "Tambah ke master", F5). Perbedaan penulisan gelar diabaikan karena pencocokan memakai NIP/NIK.
- Pratinjau PDF ditampilkan berdampingan dengan form.
- PDF baru dikirim ke server saat **Simpan**, sehingga tidak ada file yatim jika admin batal.

**Non-target:** PDF hasil scan (tanpa lapisan teks). Jika pdf.js tidak menemukan teks, tampilkan pesan "PDF tidak memiliki teks. Silakan input manual" dan form kosong (PDF tetap bisa dilampirkan).

### F4 — Arsip PDF di Google Drive
- Folder `Arsip Surat Tugas/<tahun>/`, nama file `<nomor-dinormalisasi, '/' → '_'>.pdf`; untuk revisi: `..._rev<N>.pdf`.
- File hanya dapat diakses akun pemilik script. Tautan hanya dikembalikan endpoint admin.
- Cukup `DriveApp`, tanpa Advanced Drive Service atau OCR.

### F5 — Master Pegawai
- Sheet `pegawai` diisi awal lewat salin-tempel/impor.
- Kunci: `id_pegawai` (NIP 18 / NIK 16 digit, disimpan sebagai **teks**).
- Personil hasil ekstraksi/input yang belum ada di master → tombol **"Tambah ke master"** (form mini: id, jenis id, nama tanpa gelar, nama lengkap bergelar, jabatan struktural/fungsional (opsional), unit (dropdown dari `ref_unit`)), tanpa meninggalkan form surat. Nama dari PDF diisikan sebagai nilai awal.
- Kolom `aktif`: pegawai nonaktif tetap muncul di riwayat, tidak muncul di autocomplete.
- Catatan: kolom *Jabatan* di surat tugas adalah **peran dalam tim** (disimpan di `penugasan.peran`), berbeda dengan `pegawai.jabatan`.

### F6 — Deteksi Tumpang Tindih
**Definisi:** dua penugasan milik `id_pegawai` yang sama, dari dua surat **aktif** berbeda (tidak terhapus, versi terbaru), tumpang tindih jika

$$\text{HariAktif}(A) \cap \text{HariAktif}(B) \neq \varnothing$$

- Prafilter cepat: rentang tanggal beririsan (`mulai_A ≤ selesai_B ∧ mulai_B ≤ selesai_A`). Setelah itu dihitung irisan hari aktif.
- Contoh: surat "hari kerja" Senin–Jumat dan surat "hari kalender" yang hanya Sabtu–Minggu → **tidak** tumpang tindih.
- **Jumlah hari irisan** = jumlah hari aktif bersama, ditampilkan beserta tanggal awal–akhir irisan.
- **Saat input/edit/revisi:** dialog peringatan berisi personil, nomor surat yang bentrok, dan hari irisan. Admin tetap dapat **"Simpan tetap"**. Saat revisi, surat tidak dibandingkan dengan versi lamanya sendiri.
- **Di dashboard:** dihitung di browser (kelompokkan per personil → urutkan berdasarkan mulai → bandingkan dengan *early break*).
- Tanpa status tindak lanjut. Tumpang tindih hilang otomatis jika tanggal diubah, direvisi, atau dihapus.

### F7 — Nomor Surat Unik & Revisi
- Normalisasi: trim, huruf besar, hapus spasi di sekitar `/` dan `-`, spasi ganda → satu.
- Jika nomor **sudah ada** (aktif), sistem menampilkan perbandingan berdampingan (data lama vs baru, field yang berubah disorot) dengan pilihan:
  - **"Perbarui sebagai revisi"**: data surat & penugasan diganti, `revisi_ke` +1, snapshot data lama + `file_id` lama disimpan ke sheet `riwayat_revisi`, PDF lama tetap di Drive.
  - **"Batal"**.
- Detail surat menampilkan label "Revisi ke-N" dan daftar riwayat revisi (khusus admin: tautan PDF tiap versi).

### F8 — Edit & Soft Delete
- Edit langsung (tanpa PDF baru) diperbolehkan untuk koreksi dan **tidak** menambah `revisi_ke`.
- Hapus = `is_deleted = TRUE` + `deleted_at`. Pemulihan lewat Sheet. Nomor surat yang terhapus boleh dipakai lagi.

### F9 — Beranda
Periode default **tahun berjalan** (bisa diubah). Kartu:
- Total surat tugas
- Personil yang ditugaskan (unik)
- Personil **sedang bertugas hari ini** (berdasarkan hari aktif)
- **Jumlah kasus tumpang tindih** (merah, bisa diklik → daftar surat difilter "hanya tumpang tindih")

### F10 — Daftar Surat Tugas
- Kolom: nomor, tanggal terbit, perihal (dipotong, tooltip penuh), periode, jumlah hari + satuan, jumlah personil, badge revisi, badge ⚠ tumpang tindih.
- Pencarian (nomor, perihal, nama, NIP/NIK), filter rentang tanggal, filter satuan hari, filter "hanya tumpang tindih".
- Detail surat: daftar personil + peran + jumlah hari; tombol Edit/Revisi/Hapus/Lihat PDF hanya untuk admin.
- Paginasi di klien (25/50/100).

### F11 — Rekap per Personil
- Kolom: NIP/NIK, nama, unit, **jumlah surat**, **jumlah hari tugas**, **jumlah tumpang tindih**, peran terbanyak.
- Filter **unit kerja** (dari `ref_unit`) dan periode.
- **Jumlah hari tugas** = jumlah hari unik dalam gabungan hari aktif semua penugasan pada periode filter (penugasan yang melewati batas periode dipotong). Hari yang tumpang tindih tidak dihitung ganda.
- Bisa diurutkan dan dicari.

### F12 — Detail Personil
- Profil (nama, NIP/NIK, jabatan, unit).
- Riwayat surat (terbaru di atas) dengan peran & jumlah hari; baris yang bentrok berlatar merah muda beserta nomor surat lawannya.
- Ringkasan per tahun: jumlah surat, jumlah hari tugas, distribusi peran.

### F13 — Penanda Tumpang Tindih
Badge/warna merah yang konsisten di F9–F12 (dan F15). Tooltip berisi detail bentrokan.

### F14 — Validasi Data Historis
Data lama diimpor langsung ke Sheet (tanpa PDF). Custom menu **"Monitoring ST → Validasi Data"** (`onOpen`) yang:
- Mengisi `id`, `created_at`, `revisi_ke = 0` yang kosong, dan `sumber_input = impor`. Juga menormalisasi nomor surat.
- Melaporkan: tanggal tidak valid, selesai < mulai, `satuan_hari` bukan `kerja`/`kalender`, `jumlah_hari` ≠ hitungan hari aktif, nomor duplikat, `id_pegawai` bukan 16/18 digit, `id_pegawai` di `penugasan` yang tidak ada di `pegawai`, `pegawai.unit` yang tidak ada di `ref_unit`, `surat_id` yatim.
- Hasil ditulis ke sheet `_validasi` dan sel bermasalah disorot. **Template impor** tersedia di `/docs`.

## 7. Arsitektur

```mermaid
flowchart LR
    U["Browser: React SPA + pdf.js"] -->|"static assets"| CF["Cloudflare Pages"]
    U -->|"fetch GET/POST JSON"| GAS["Google Apps Script Web App (/exec)"]
    GAS --> GS[("Google Sheet")]
    GAS --> GD[("Google Drive: Arsip PDF")]
    GH["GitHub (monorepo)"] -->|"auto-deploy"| CF
    GH -->|"clasp push via GitHub Actions (opsional)"| GAS
```

### 7.1 Frontend
- **React 18 + Vite + TypeScript + Tailwind CSS**, SPA statis di Cloudflare Pages (`_redirects`: `/* /index.html 200`).
- Library: **pdfjs-dist** (di-*lazy-load* hanya di halaman admin, worker sebagai file statis), **TanStack Table**, **TanStack Query**, **React Router**, **date-fns** (locale `id`). Fase 2: **vis-timeline / frappe-gantt**, **Chart.js**, **SheetJS**, **jsPDF + autotable**.
- Logika domain murni (parser, hari aktif, tumpang tindih, rekap) berada di `web/src/domain/` dan `web/src/parser/` dengan **unit test (Vitest)**.
- Env var: `VITE_API_URL`.
- UI berbahasa Indonesia, responsif (≥ 360 px).

### 7.2 Backend: Google Apps Script Web App
- Deploy: *Execute as: Me*, *Who has access: Anyone*.
- **CORS:** POST memakai `Content-Type: text/plain` (body JSON) agar tidak ada preflight.
- `LockService` untuk semua penulisan. Validasi ulang di server (field wajib, format id, nomor unik/revisi, ukuran PDF ≤ 5 MB).
- `CacheService` untuk `getDashboardData` (TTL 10 menit, dipecah ≤100 KB per key), diinvalidasi setiap penulisan.
- Zona waktu `Asia/Jakarta`; tanggal dipertukarkan sebagai string `YYYY-MM-DD`.
- Script Properties: `ADMIN_PIN`, `TOKEN_SECRET`, `SPREADSHEET_ID`, `DRIVE_FOLDER_ID`, `MASK_IDENTITAS_PUBLIC`.
- Trigger mingguan: salin Spreadsheet ke folder `Backup/`.

### 7.3 Endpoint API

| Metode | `action` | Auth | Deskripsi |
|---|---|---|---|
| GET | `getDashboardData` | — | Surat aktif + penugasan + pegawai (tanpa `file_url`) |
| POST | `login` | — | `{pin}` → `{token, exp}` |
| POST | `getSuratAdmin` | token | Detail surat + `file_url` + riwayat revisi |
| POST | `saveSurat` | token | `{data, fileBase64?, mode: "baru" \| "revisi"}`. Mode `baru` ditolak jika nomor sudah ada (respons memuat data yang ada) |
| POST | `updateSurat` | token | Koreksi tanpa revisi |
| POST | `deleteSurat` | token | Soft delete |
| POST | `addPegawai` | token | Tambah ke master |

Format respons: `{ ok, data?, error?: { code, message } }`.

### 7.4 Struktur Repo
```
/web                 React + Vite (root Cloudflare Pages)
  src/parser/        Parser pdf.js + __fixtures__/ (teks/koordinat hasil ekstraksi contoh)
  src/domain/        hariAktif, overlap, rekap (+ test)
/apps-script         .gs + appsscript.json + .clasp.json
/docs                PRD, template impor, panduan setup
.github/workflows/   deploy-apps-script.yml (opsional)
```

> [!NOTE]
> Repo GitHub bersifat **private** (keputusan v1.2), sehingga fixture contoh surat yang memuat nama & NIP asli boleh disimpan di repo. Selama akun Google belum tersedia, frontend dikembangkan dengan **mock API** (`VITE_API_URL=mock`) yang membaca data contoh lokal.

## 8. Model Data (Google Sheet)

**`surat_tugas`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| id | UUID | Kunci utama |
| nomor_surat | teks | Dinormalisasi; unik di antara yang aktif |
| tahun | angka | Dari "Tahun:" |
| tanggal_terbit | tanggal | |
| perihal | teks | Multi-baris |
| tanggal_mulai, tanggal_selesai | tanggal | |
| satuan_hari | `kerja` / `kalender` | |
| jumlah_hari | angka | Sesuai tertulis di surat |
| revisi_ke | angka | 0 = asli |
| file_id, file_url | teks | `file_url` tidak pernah dikirim ke publik |
| sumber_input | `pdf` / `manual` / `impor` | |
| is_deleted | boolean | |
| created_at, updated_at, deleted_at | datetime | |

**`penugasan`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| id | UUID | |
| surat_id | teks | FK → `surat_tugas.id` |
| id_pegawai | teks | NIP/NIK, FK → `pegawai.id_pegawai` |
| nama_snapshot | teks | Nama bergelar sesuai surat |
| peran | teks | Penanggung Jawab / Wakil Penanggung Jawab / Pengendali Teknis / Ketua Tim / Anggota / lainnya |
| jumlah_hari | angka | Per personil |
| urutan | angka | Nomor urut di surat |

**`pegawai`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| id_pegawai | teks | Kunci utama (16/18 digit) |
| jenis_id | `NIP` / `NIK` | |
| nama | teks | Tanpa gelar (untuk pencarian & pengurutan) |
| nama_lengkap | teks | Dengan gelar |
| jabatan | teks | Jabatan struktural/fungsional (opsional) |
| unit | teks | Opsional; nilai harus ada di `ref_unit.nama_unit` (validasi data dropdown di Sheet) |
| aktif | boolean | |
| created_at, updated_at | datetime | |

**`ref_unit`** (daftar baku unit kerja, diisi **manual** di Sheet)

| Kolom | Tipe | Keterangan |
|---|---|---|
| kode_unit | teks | Opsional |
| nama_unit | teks | Unik |
| urutan | angka | Urutan tampil di dropdown/filter |
| aktif | boolean | |

**`riwayat_revisi`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| id | UUID | |
| surat_id | teks | |
| revisi_ke | angka | Nomor versi yang digantikan |
| file_id | teks | PDF versi tersebut |
| snapshot_json | teks | Data surat + penugasan versi tersebut |
| diganti_pada | datetime | |

**`_validasi`**: keluaran F14.

> [!NOTE]
> Estimasi volume: 300 pegawai, 3.000 surat/tahun × rata-rata ~10 personil (contoh: 6–19 personil/surat) ≈ **30.000 baris `penugasan`/tahun**. Masih aman untuk Google Sheet (10 juta sel). Ukuran respons dashboard ~3–4 MB/tahun **sebelum** kompresi, jadi `getDashboardData` diberi parameter `tahun` (default: tahun berjalan + sebelumnya) dan payload dibuat ringkas (array of arrays, bukan objek bernama).

## 9. Kebutuhan Non-Fungsional

| Aspek | Target |
|---|---|
| Kinerja | Dashboard < 3 s (cache hit) / < 6 s (cache miss); filter klien < 200 ms |
| Ekstraksi PDF | < 3 s per file di browser (tanpa panggilan server) |
| Simpan | < 8 s termasuk upload PDF ≤ 5 MB |
| Kuota | Dalam batas Apps Script akun Google (6 menit/eksekusi, 30 eksekusi bersamaan) |
| Keamanan | PIN & secret hanya di Script Properties; token HMAC; HTTPS; `file_url` tidak publik |
| Backup | Version history Sheet + salinan mingguan otomatis |
| Kompatibilitas | Chrome, Edge, Firefox, Safari terbaru |

## 10. Fase & Kriteria Rilis

```mermaid
flowchart LR
    D["Pengembangan & uji (mock API lokal)"] --> S["Setup manual oleh pemilik (lihat bagian 12)"]
    S --> M["Fase 1 - MVP live (F1-F14)"]
    M --> UAT["UAT: data historis + contoh PDF"]
    UAT --> P2["Fase 2 (F15-F17)"]
```

**Kriteria penerimaan MVP:**
1. Login PIN berfungsi; 5 kali salah → terkunci 15 menit.
2. **Parser mengekstrak 100% field dengan benar pada keenam contoh PDF** (nomor ternormalisasi, tanggal terbit, perihal termasuk daftar bernomor, tanggal mulai/selesai, satuan & jumlah hari, seluruh personil dengan NIP, peran, jumlah hari), termasuk file 4.1 yang urutan teksnya acak, dan **tanpa** memasukkan penandatangan sebagai personil kecuali ia ada di tabel.
3. Upload file 4.1 setelah file 4 memicu alur revisi; setelah dikonfirmasi hanya ada 1 surat aktif (`revisi_ke = 1`) dan versi lama tercatat di `riwayat_revisi`.
4. Uji hari aktif & tumpang tindih lulus: irisan 1 hari kerja; surat hari kerja vs akhir pekan (tidak bentrok); rentang bersebelahan; surat terhapus; revisi tidak bentrok dengan versi lamanya.
5. Jumlah hari tugas per personil tidak menghitung ganda hari irisan.
6. `file_url` tidak dapat diperoleh publik dari UI maupun API.
7. Data historis impor lolos Validasi Data dan tampil benar.

## 11. Risiko & Mitigasi

| ID | Risiko | Mitigasi |
|---|---|---|
| R1 | NIP/NIK & riwayat penugasan terbuka publik | Sudah disetujui; flag `MASK_IDENTITAS_PUBLIC`; `noindex` + `robots.txt` |
| R2 | PIN bersama bocor; tidak ada jejak pelaku | Ganti PIN berkala; soft delete; riwayat revisi; backup mingguan |
| R3 | Template surat berubah (tata letak/label) | Parser berbasis koordinat + regex terpusat; test fixture; form tinjauan wajib; field gagal disorot |
| R4 | PDF hasil scan (tanpa teks) | Dideteksi; diarahkan ke input manual |
| R5 | Kuota/latensi Apps Script & payload besar | Cache, parameter tahun, payload ringkas, kalkulasi di klien |
| R6 | Endpoint `/exec` publik di-spam | Endpoint tulis wajib token; lockout; batas ukuran payload |
| R7 | Data historis tidak konsisten | Menu Validasi Data + template impor |
| R8 | Akun pemilik Google belum ditentukan / berganti di kemudian hari | Tidak ada akun atau ID yang ditulis di kode; semua lewat Script Properties & env var; setup manual terdokumentasi (§12); disarankan akun dinas khusus aplikasi |
| R9 | Revisi tak sengaja menimpa surat yang berbeda (salah ketik nomor) | Layar perbandingan berdampingan sebelum konfirmasi; snapshot di `riwayat_revisi` |
| R10 | Referensi unit belum diisi saat go-live | Kolom `unit` opsional; filter unit disembunyikan bila `ref_unit` kosong |

## 12. Setup Manual oleh Pemilik (Akun Google)

Akun Google pemilik **belum tersedia**, sehingga seluruh resource Google dibuat **manual** oleh pemilik setelah akunnya siap. Aplikasi tidak menulis akun, ID Spreadsheet, maupun ID folder di kode. Panduan langkah demi langkah ada di `/docs/SETUP.md`:

1. Login ke akun Google pemilik (disarankan akun dinas khusus aplikasi, bukan akun pribadi).
2. Buat Spreadsheet dari template (`/docs/template-spreadsheet.xlsx` → impor ke Google Sheets). Template berisi sheet `surat_tugas`, `penugasan`, `pegawai`, `ref_unit`, `riwayat_revisi` lengkap dengan header dan validasi data.
3. Buat folder Drive `Arsip Surat Tugas` (dan subfolder `Backup`), lalu catat ID foldernya.
4. Buat proyek Apps Script, lalu tempel kode dari `/apps-script` (atau `clasp login` + `clasp push` dengan `scriptId` milik pemilik).
5. Isi **Script Properties**: `ADMIN_PIN`, `TOKEN_SECRET` (string acak ≥ 32 karakter), `SPREADSHEET_ID`, `DRIVE_FOLDER_ID`, `MASK_IDENTITAS_PUBLIC=false`.
6. Jalankan fungsi `setup()` sekali untuk memberi izin (OAuth consent) dan memasang trigger backup mingguan.
7. Deploy sebagai Web App (*Execute as: Me*, *Anyone*), lalu salin URL `/exec`.
8. Di Cloudflare Pages: hubungkan repo GitHub **private**, set env var `VITE_API_URL` = URL `/exec`, lalu deploy ke alamat `*.pages.dev`.
9. Isi `ref_unit` dan `pegawai` secara manual (NIK untuk personil non-PNS).
10. (Opsional) Untuk deploy Apps Script otomatis dari GitHub Actions: simpan `~/.clasprc.json` milik pemilik sebagai GitHub Secret `CLASPRC_JSON`.

Jika akun pemilik berganti: ulangi langkah 2–8 di akun baru (salin Spreadsheet & folder), lalu perbarui `VITE_API_URL`.

## 13. Keputusan Final (v1.2)

| Topik | Keputusan |
|---|---|
| Akun Google pemilik | Belum ada; setup **manual** oleh pemilik (§12) |
| NIK | Personil tanpa NIP diinput **manual** (master & form). Parser PDF hanya mengenali NIP |
| Unit kerja | Ada daftar baku, diinput **manual** ke sheet `ref_unit` |
| Domain | Cukup `<nama-proyek>.pages.dev` |
| Repo GitHub | **Private** (fixture contoh PDF boleh disimpan apa adanya) |

Tidak ada pertanyaan terbuka yang memblokir pengembangan.

---

## Lampiran A — Contoh Hasil Parsing (file 7)

```json
{
  "nomor_surat": "700/106-2026/ITDA.01",
  "tahun": 2026,
  "tanggal_terbit": "2026-07-09",
  "perihal": "Monitoring dan Evaluasi Penerapan Manajemen Risiko Tahun 2026 pada:\n1. Sekretariat DPRD\n2. Badan Kepegawaian dan Pengembangan Sumber Daya Manusia\n3. Dinas Perpustakaan dan Kearsipan\n4. Dinas Ketahanan Pangan, Perikanan, dan Pertanian\n5. Dinas Pemadam Kebakaran dan Penyelamatan",
  "tanggal_mulai": "2026-07-13",
  "tanggal_selesai": "2026-07-24",
  "satuan_hari": "kerja",
  "jumlah_hari": 10,
  "personil": [
    { "urutan": 1, "id_pegawai": "196810291990032005", "jenis_id": "NIP", "nama_snapshot": "Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE", "peran": "Penanggung Jawab", "jumlah_hari": 10 },
    { "urutan": 2, "id_pegawai": "197312231993011001", "jenis_id": "NIP", "nama_snapshot": "Drs. Eka Dedy Anshariddin, M.Si.", "peran": "Wakil Penanggung Jawab", "jumlah_hari": 10 },
    { "urutan": 7, "id_pegawai": "200004182022011003", "jenis_id": "NIP", "nama_snapshot": "Fery Hakim Burhanuddin, A.Md.Ak.", "peran": "Anggota", "jumlah_hari": 10 }
  ],
  "peringatan": []
}
```
*(daftar personil dipersingkat)*

## Lampiran B — Ringkasan Contoh PDF

| File | Nomor | Periode | Satuan | Personil | Catatan untuk pengujian |
|---|---|---|---|---|---|
| 4 | 700/051-2026/ITDA.01 | 16–31 Mar 2026 | 12 hari kerja | 13 | Versi asli |
| 4.1 | 700/051-2026/ITDA.01 | 16–31 Mar 2026 | 16 hari kalender | 13 | **Revisi**; urutan teks PDF acak |
| 6 | 700/077-2026/ITDA.01 | 11–26 Mei 2026 | 12 hari kerja | 9 | — |
| 7 | 700/106-2026/ITDA.01 | 13–24 Jul 2026 | 10 hari kerja | 7 | Perihal multi-baris bernomor |
| 8 | 700/135 - 2026/ITDA.01 | 26 Agu–29 Sep 2026 | 25 hari kerja | 6 | Spasi di nomor; terbit setelah tanggal mulai |
| 9 | 700/160-2026/ITDA.01 | 5–14 Okt 2026 | 8 hari kerja | 19 | Tabel terpanjang |

Tidak ada tumpang tindih di antara contoh ini, misalnya Fery Hakim Burhanuddin muncul di kelima surat dengan periode yang terpisah. Karena itu fixture uji tumpang tindih perlu ditambah data sintetis.
