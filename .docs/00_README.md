# E-Invoice Website: Spec Suite

Website pembuat draft invoice (PDF) untuk Prana Argentum Corporation, Surabaya. Format invoice mengikuti dua template Excel:

- `ALPHA_AGRO_659687.xlsx`: contoh invoice **tanpa PPN** (satu baris biaya)
- `ARSANTA-CAFAM_659070.xlsx`: contoh invoice **dengan PPN 11%** (banyak baris biaya, PNBP di luar PPN)

Semua isian setelah tanda `:` pada template menjadi field form yang fleksibel. PPN 11% dapat ditambahkan otomatis lewat satu toggle.

## Daftar Dokumen

| File | Isi | Dibaca oleh |
|---|---|---|
| `01_PRD.md` | Tujuan, scope, fitur, acceptance criteria, fase | Semua |
| `02_TEMPLATE_SPEC.md` | Bedah template: field map, grid kolom, urutan baris, sample data | Agent UI/PDF |
| `03_BUSINESS_RULES.md` | Rumus total, PPN, pembulatan, terbilang, penomoran, validasi, test vector | Agent logic |
| `04_ARCHITECTURE.md` | Stack, struktur folder, tipe data, view model, renderer PDF, persistensi | Semua agent |
| `05_UI_UX.md` | Layout form + preview, line item editor, state, aksesibilitas | Agent UI |
| `06_AGENTS.md` | Aturan kerja agent, urutan task, definition of done | Semua agent |

## Urutan Baca

1. `01_PRD.md`
2. `03_BUSINESS_RULES.md` (angka harus benar sebelum tampilan)
3. `02_TEMPLATE_SPEC.md`
4. `04_ARCHITECTURE.md`
5. `05_UI_UX.md`
6. `06_AGENTS.md`, lalu mulai eksekusi task T1

## Temuan Penting dari Template

1. Basis PPN pada template Arsanta adalah `SUM(L27:L34) * 11%`, yaitu semua baris biaya **kecuali PNBP**. PNBP ditambahkan setelah PPN. Maka PPN otomatis dihitung dari baris yang ditandai `taxable`, bukan dari seluruh total. Cek: 11.838.850 x 11% = 1.302.273,5; ditambah PNBP 500.000 = 13.641.123,5.
2. Nilai PPN pada sample berakhiran `,5`. Spec ini membulatkan PPN ke rupiah penuh (half up) sehingga angka cetak, total, dan terbilang tetap sama dengan sample (13.641.124).
3. Kode dokumen di kiri bawah `659687/PACS/025` = nomor referensi + `/PACS/` + 3 digit akhir tahun invoice (2025 jadi `025`, 2024 jadi `024`). Dibuat otomatis, bisa di-override.
4. Terbilang pada template memakai rumus Excel panjang dengan gaya "tigabelas", "duabelas" (tanpa spasi pada belasan) dan ejaan "milyar"/"trilyun". Spec mereplikasi gaya itu.

## Asumsi yang Perlu Dikonfirmasi

| # | Asumsi dalam spec | Alternatif |
|---|---|---|
| 1 | PPN dihitung dari baris `taxable`; PNBP default non-taxable | PPN dari seluruh baris, termasuk PNBP |
| 2 | Kertas default Legal (sesuai setting template), bisa pilih A4 | Paksa A4 |
| 3 | Label `CONSIGMENT` ditulis persis seperti template | Koreksi menjadi `CONSIGNMENT` (satu konstanta) |
| 4 | Label `DATE/PLACE OF FUMIGATION` dipakai untuk kedua jenis invoice (Arsanta hanya `DATE/PLACE`) | Label bisa diedit per invoice |
| 5 | Fase 1 tanpa database (draft di localStorage); PostgreSQL di Fase 2 | Langsung pakai database |
| 6 | Harga preset diambil dari dua sample, selalu bisa diubah | Preset tanpa harga |
| 7 | Nomor invoice (`NO.`) diisi manual di Fase 1 | Auto-increment sejak awal |

## Stack Singkat

Next.js + TypeScript (strict) + Tailwind + react-hook-form + zod + `@react-pdf/renderer` untuk preview dan PDF. Detail di `04_ARCHITECTURE.md`.
