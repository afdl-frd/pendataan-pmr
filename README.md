# SIAMO Fasilitator PMR — PMI Kota Pontianak (Terintegrasi Code.gs)

Sistem pendataan fasilitator & asisten fasilitator PMR Kota Pontianak yang sudah disesuaikan penuh dengan **Google Apps Script (`Code.gs`)** dan **Google Sheets**.

## Struktur File
- `Code.gs` — Backend Google Apps Script (`doGet` & `doPost`) untuk menyimpan data ke sheet `facilitators` dan `books`.
- `index.html` — Halaman publik: statistik anggota aktif, laki-laki, perempuan, asisten fasil; peta 6 kecamatan Kota Pontianak; sekolah tanpa PMR berwarna merah; modal profil fasil; dan pustaka Buku PMR.
- `login.html` — Halaman login admin terpisah (`admin_pmi` / `pontianak2026`).
- `admin.html` — Dashboard admin modern dengan grafik Chart.js, verifikasi pendaftaran, dan kelola Buku PMR.
- `js/api.js` — Modul sinkronisasi data antara `public.js`, `admin.js`, dan `Code.gs`.
- `js/config.js` — Tempat menempelkan URL Web App `Code.gs` (`GAS_URL`).

## Cara Deploy Backend `Code.gs`
1. Buat Google Spreadsheet baru.
2. Buka **Extensions > Apps Script**, hapus kode default, lalu tempel isi file `Code.gs`.
3. Klik **Deploy > New deployment > Web app** (`Execute as: Me`, `Who has access: Anyone`).
4. Salin URL Web App yang dihasilkan dan tempel ke `GAS_URL` di dalam file `js/config.js`.
