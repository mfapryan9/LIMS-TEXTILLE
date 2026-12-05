# LIMS Textile Application

Aplikasi Web LIMS (Laboratory Information Management System) untuk pengujian sampel warna kain (Dyeing & Finishing)
PT Nagasakti Kurnia Textile Mills. Next.js 14 · Prisma · Neon PostgreSQL · Vercel.

## Struktur

```
app/page.tsx              dashboard (server): ambil data → hitung CR hari ini → urutkan → riwayat uji
app/actions.ts            server actions: uji, approve/reject, tambah/edit SPK, due date, urgent (assertCan + audit log)
app/login/                login username + password
components/dashboard/     DashboardClient (tab Antrean / Hasil uji selesai), SampleTable, ResultsTable,
                          SampleForm (kamera + OCR + edit), header-parts, badges
lib/cr.ts                 Critical Ratio, urgensi, sortByPriority
lib/spk-parse.ts          teks OCR kartu SPK → isian form
lib/roles.ts              role, guard assertCan, notifikasi
prisma/schema.prisma      skema database; prisma/migrations: riwayat migrasi
prisma/data/excel-history.json  32 sampel dari "SAMPLE ORDERAN SPK.xlsx" (satu per nilai CR berbeda tiap sheet)
prisma/seed.ts            role, akun, master dari Excel, riwayat Excel, contoh antrean aktif
```

## Alur & hak akses

Login memakai **username**. Password awal akun hasil seed: `lims12345` (atau `SEED_PASSWORD`).

| Username | Peran | Hak (aktor Sprint 4) |
|---|---|---|
| kepala.produksi.df | Kepala Produksi DF | Memantau, laporan kinerja, intervensi (batalkan) urgent. Notifikasi urgent |
| kepala.ppic | Kepala PPIC | Memantau, laporan kinerja, intervensi (batalkan) urgent, atur urutan urgent, **hapus data pengajuan**. Notifikasi urgent |
| kasi.lab | Kepala Seksi Laboratorium | Memantau, laporan kinerja, **Kelola pengguna**. Notifikasi urgent (tanpa intervensi urgent) |
| kasi.ppic | Kepala Seksi PPIC | Mengoperasikan PPIC: mengajukan ke lab (termasuk urgent, scan SPK), atur urutan urgent, minta edit/hapus + laporan kinerja |
| kaur.ppic | Kepala Urusan PPIC | Mengoperasikan PPIC (sama dengan Kasi PPIC) + laporan kinerja |
| kaur.lab | Kepala Urusan Laboratorium | Mengoperasikan lab: Proses (pilih grup), Selesai + foto, validasi edit/hapus + laporan kinerja |
| admin.lab | Admin Lab | Mengoperasikan lab (sama dengan Kaur Lab), **tanpa** laporan kinerja |

Grup pelaksana: ALNI, ATYKAH, SELA · ALFATH, KASIM, NOPAL · PIO, NURJANAH, JELYN · RAHMA, SYIFA, CAHYONO (`lib/processors.ts`).

Semua peran memiliki menu **Laporan kinerja** (rentang tanggal pengajuan dari–sampai: jumlah pengajuan, tepat waktu,
lama menunggu & lama proses, per grup pelaksana dan kelompok mesin, order terlama yang belum selesai) dan tombol
**Unduh Excel** di daftar pengajuan, hasil uji, dan laporan. Pencarian bisa diurutkan: terlama belum diproses,
diproses paling lama, dan selesai paling lama.

Semua akun bisa **Ganti Password** sendiri (ikon kunci di kartu profil). Ganti / reset password otomatis mengeluarkan sesi lama akun itu dari perangkat lain.

Setiap sampel menampilkan berapa kali sudah diuji/matching dengan master, jumlah rework (beserta alasan terakhir),
dan lama di lab. Sampel yang di-ACC mencatat **ACC pada uji ke-n**, tanggal ACC, approver, dan durasi sejak masuk lab
(tanggal terima, atau mulai uji pertama bila lebih awal).

## Critical Ratio

`CR = (due date − hari ini) / p` dengan hari dihitung per tanggal kalender WIB dan `p` = processing time per
kelompok proses/mesin (satu sheet Excel = satu mesin: Thermosol, CPB, Stenter, Washing, Jet Dyeing).
Urutan antrean: **URGENT selalu paling atas** (latar fuchsia mencolok), lalu CR terkecil, lalu sampel tanpa p, lalu yang sudah ACC.
Dashboard memuat ulang data tiap 5 menit dan saat tab dibuka kembali, jadi CR mengikuti pergantian tanggal.

Validasi terhadap Excel: Excel menghitung `CR = (DUE DATE − TGL ORDER) / p`. `lib/cr.excel.test.ts` memastikan
`calculateCR` dengan "hari ini" = TGL ORDER menghasilkan angka yang sama untuk ke-32 sampel (`npm test`).
Nilai ini juga tampil sebagai **CR awal** di tab Hasil uji selesai.

## Tambah / edit SPK dengan kamera

Tombol *Tambah SPK* membuka form dengan kamera atau unggah foto kartu SPK cetak. Foto dibaca di browser dengan
Tesseract.js (`ind+eng`, data bahasa diunduh dari CDN saat pertama kali), lalu `lib/spk-parse.ts` memetakan teks ke
kolom form. Kolom hasil foto ditandai "dari foto" dan semuanya bisa diedit sebelum disimpan. Memilih proses mengisi mesin otomatis.
Label yang dikenali: `No. Order`, `Tgl Order`, `No. SPK`, `Proses Lab`, `Tgl Terima`, `Due Date` (juga `Customer`,
`Motif`, `Kode Warna`, `Arah Warna`, `Mesin`); `Tgl Mulai` / `Tgl Selesai` diabaikan.

## Menjalankan

Environment variable: `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon unpooled, untuk migrasi), `AUTH_SECRET` (acak, ≥ 32 karakter).

```bash
npm install
npm run db:migrate          # terapkan migrasi ke Neon (tidak otomatis saat build Vercel)
npx prisma db seed          # isi role, akun, master; sampel hanya bila tabel kosong
SEED_RESET=1 npx prisma db seed   # HAPUS semua sampel/uji/audit/master lalu isi ulang dari Excel + contoh
npm run dev
npm test
```

Deploy: setiap push ke `main` di GitHub otomatis di-deploy oleh Vercel (env di atas sudah diatur di project Vercel).
