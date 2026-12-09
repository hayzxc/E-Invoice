# E-Invoice Website — Prana Argentum Corporation

Website pembuat draft invoice PDF (Fase 1, client-side) untuk Prana Argentum Corporation, Surabaya.

## Cara Menjalankan

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`.

### Login Admin

Semua halaman dan API wajib login. Tidak ada pendaftaran publik; akun admin dikelola lewat CLI (membaca `DATABASE_URL` dari `.env`):

```bash
npm run db:push            # DB lokal tanpa riwayat migrasi (mis. `prisma dev`)
npx prisma migrate deploy  # atau: DB yang dikelola lewat prisma/migrations (produksi)
npm run admin -- create <username> "<Nama Tampilan>"   # password diketik tersembunyi di prompt
npm run admin -- set-password <username>               # ganti password + akhiri semua sesi
npm run admin -- deactivate <username>                 # blokir login + akhiri semua sesi
npm run admin -- activate <username>
npm run admin -- list
```

- Jangan pernah menyimpan token, sesi, atau kredensial autentikasi di `localStorage`, `sessionStorage`, atau kode frontend; sesi diverifikasi sepenuhnya di server melalui cookie `HttpOnly`.
- Produksi wajib HTTPS. Di balik reverse proxy dengan origin publik berbeda, set `APP_ORIGIN` (lihat `.env.example`).

### Memulihkan Invoice yang Terhapus

Aplikasi menghapus invoice secara permanen, tetapi Postgres masih menyimpan baris yang dihapus di disk sampai `VACUUM` (termasuk autovacuum) membersihkannya. Jalankan secepat mungkin setelah penghapusan diketahui. Script membaca `DATABASE_URL` dari `.env`; untuk DB produksi set `DATABASE_URL` ke URL produksi, dan role-nya harus superuser (memakai ekstensi `pageinspect`).

```bash
npm run recover-invoice -- find <nomor-invoice>                       # daftar versi di disk: aktif / dihapus / versi lama
npm run recover-invoice -- dump <nomor-invoice> <file.json> [<hal>,<slot>]  # simpan versi terhapus ke file
npm run recover-invoice -- restore <file.json>                        # masukkan kembali (id, nomor, waktu sama persis)
```

- `find` dan `dump` hanya membaca: ekstensi `pageinspect` dibuat di dalam transaksi yang selalu di-ROLLBACK, jadi tidak tertinggal di database.
- `restore` menolak bila id invoice masih ada, dan baru COMMIT setelah semua kolom terbaca sama dengan file.
- File hasil `dump` berisi data bisnis invoice: jangan di-commit.

### Perintah Verifikasi

- `npm test` — menjalankan unit test & snapshot test (Vitest)
- `npm run typecheck` — memeriksa TypeScript strict (`tsc --noEmit`)
- `npm run lint` — menjalankan ESLint
- `npm run format:check` — memeriksa format Prettier
- `npm run build` — build produksi Next.js

## Struktur Folder

- `src/app/` — halaman Next.js App Router (`/` editor invoice, `/settings` pengaturan)
- `src/features/invoice/logic/` — fungsi murni bebas React (`money.ts`, `totals.ts`, `terbilang.ts`, `dates.ts`, `formatRupiah.ts`, `codes.ts`, `viewModel.ts`)
- `src/features/invoice/pdf/` — renderer `@react-pdf/renderer` (`columns.ts`, `fonts.ts`, `InvoiceDocument.tsx`, `downloadPdf.ts`)
- `src/features/invoice/components/` — form, editor baris biaya, panel total, preview PDF
- `src/features/invoice/storage/` — persistensi `localStorage` (`draftStorage.ts`, `settingsStorage.ts`)
- `public/fonts/` — font lokal `Carlito-Regular.ttf` dan `Carlito-Bold.ttf`

## Cara Menambah Preset

- Melalui UI: buka halaman **Pengaturan**, tambah atau ubah baris di bagian **Preset biaya**, lalu klik **Simpan pengaturan**.
- Secara default kode: tambahkan entri baru pada `DEFAULT_PRESETS` di `src/features/invoice/presets.ts`.

## Keputusan Implementasi

- **Persistensi draft**: `draftStorage.ts` memvalidasi struktur JSON agar draft yang belum lengkap tetap pulih setelah refresh tanpa ditolak sebagai data korup; validasi bisnis penuh (`invoiceSchema`) dijalankan saat blur dan saat mengunduh PDF.
- **Label template**: Label tetap (`CONSIGMENT`, `DATE/PLACE OF FUMIGATION`, dll.) disimpan di `src/features/invoice/constants.ts` sesuai `02_TEMPLATE_SPEC.md`.
- **PPN & pembulatan**: Semua nominal rupiah disimpan dan dihitung sebagai integer; pembulatan half-up hanya dilakukan satu kali pada nilai PPN.
