# 06. AGENTS

Panduan kerja untuk AI coding agent yang membangun E-Invoice Website. Baca `00_README.md` sampai `05_UI_UX.md` sebelum menulis kode.

## 1. Aturan Utama

1. Sumber kebenaran angka adalah `03_BUSINESS_RULES.md`. Sumber kebenaran tampilan dokumen adalah `02_TEMPLATE_SPEC.md`. Jika dua dokumen bertentangan, hentikan dan laporkan, jangan menebak.
2. Bangun hanya fitur yang tertulis di PRD. Jangan menambah fitur, halaman, atau dependensi di luar spec. Fase 2 tidak dikerjakan sampai diminta.
3. Baca dokumentasi resmi library (Next.js, `@react-pdf/renderer`, react-hook-form, zod) sebelum memakainya. Jangan mengandalkan ingatan untuk API yang berubah antar versi.
4. Efisien: tidak ada loop yang tidak perlu, tidak ada abstraksi yang belum dibutuhkan, tidak ada library baru untuk hal yang cukup ditulis 20 baris.
5. Logic (`features/invoice/logic`) harus fungsi murni, bebas React, dan punya test.
6. Semua uang adalah integer. Dilarang memakai float, `toFixed`, atau `parseFloat` pada perhitungan uang.
7. Komponen PDF tidak boleh menghitung atau memformat apa pun; semuanya datang dari `buildInvoiceView`.

## 2. Standar Kode

- TypeScript `strict: true`, tanpa `any`, tanpa `@ts-ignore`.
- Nama fungsi dan variabel jelas dan spesifik (`computeTotals`, `roundedPercentOf`, bukan `calc`, `helper`).
- Tidak ada komentar blok atau JSDoc (`/** */`). Komentar hanya bila alasan tidak terlihat dari kode, satu baris.
- Tidak ada `console.log` tertinggal.
- Satu komponen satu file; komponen form dipecah per seksi (lihat struktur di `04_ARCHITECTURE.md`).
- Tailwind memakai token dari `05_UI_UX.md`; tidak ada nilai warna atau ukuran sembarangan.
- ESLint dan `tsc --noEmit` harus bersih sebelum menyatakan selesai.

## 3. Urutan Task

Kerjakan berurutan. Setiap task selesai hanya jika kriteria selesainya terpenuhi.

| Task | Pekerjaan | Selesai bila |
|---|---|---|
| T1 | Inisialisasi project Next.js + TypeScript strict + Tailwind + Vitest + ESLint. Struktur folder sesuai `04_ARCHITECTURE.md`. | `npm run dev`, `npm run lint`, `npm test` berjalan |
| T2 | `types.ts`, `constants.ts`, `schema.ts` (zod), `defaults.ts`, `presets.ts`, `samples.ts` (dua sample dari `02_TEMPLATE_SPEC.md`) | Kedua sample lolos `invoiceSchema` |
| T3 | `money.ts`, `totals.ts` | Test C1 sampai C13 lulus |
| T4 | `terbilang.ts` | Seluruh tabel 10.2 lulus; sample Arsanta menghasilkan teks yang sama dengan file Excel asli |
| T5 | `dates.ts`, `formatRupiah.ts`, `codes.ts` | Seluruh tabel 10.3 lulus; format tanggal tidak bergeser pada zona waktu apa pun (uji dengan `TZ=Asia/Jakarta` dan `TZ=America/Los_Angeles`) |
| T6 | `viewModel.ts` (`buildInvoiceView`) | Test snapshot untuk dua sample; urutan cetak taxable, PPN, non-taxable benar; peringatan tinggi konten dan tanpa basis PPN muncul |
| T7 | `pdf/columns.ts`, `pdf/fonts.ts`, `pdf/InvoiceDocument.tsx` | PDF dua sample sesuai `02_TEMPLATE_SPEC.md`: kolom sejajar, `Rp` kiri dan digit kanan, kotak total dengan border atas tipis dan bawah ganda |
| T8 | Form: seksi 1 sampai 4 dan 6, input chip nomor sertifikat, teks "Tercetak" | Semua field dari field map bisa diisi; validasi tampil sesuai bagian 8 `03_BUSINESS_RULES.md` |
| T9 | `LineItemsEditor`, preset chip, `PpnToggle`, `TotalsPanel` | Toggle PPN mengubah total dan baris PPN seketika; data Arsanta menghasilkan 13.641.124; PNBP tidak ikut PPN |
| T10 | `PreviewPane`, unduh PDF, nama file, fallback mobile | Preview terbarui 500 ms setelah berhenti mengetik; file terunduh bernama `Invoice_{no}_{ref}.pdf` |
| T11 | Draft storage dan settings storage, halaman Pengaturan, Invoice baru, Muat contoh | Refresh tidak menghilangkan draft; data localStorage rusak tidak membuat crash |
| T12 | Polesan state dan aksesibilitas sesuai `05_UI_UX.md` bagian 8 dan 9 | Seluruh state di tabel bagian 8 ada; seluruh alur bisa dilakukan dengan keyboard |

## 4. Uji Wajib

- Unit test untuk semua modul `logic` dari test vector.
- Test snapshot `buildInvoiceView` untuk sample Alpha dan Arsanta.
- Test properti sederhana: untuk 200 invoice acak, `grandTotal` sama dengan `taxableSubtotal + ppnAmount + nonTaxableSubtotal`, dan `ppnAmount` selalu integer.
- Test bahwa mematikan PPN pada sample Arsanta menghasilkan 12.338.850 dan tidak ada baris PPN pada view model.
- Pemeriksaan manual: unduh PDF kedua sample dan bandingkan dengan file Excel asli yang dicetak.

## 5. Definition of Done

- Semua task T1 sampai T12 selesai dan kriteria tiap task terpenuhi.
- `npm run lint`, `tsc --noEmit`, dan `npm test` bersih.
- Total, PPN, dan terbilang kedua sample sama dengan nilai pada `02_TEMPLATE_SPEC.md`.
- Tidak ada fitur di luar PRD.
- README project singkat: cara menjalankan, struktur folder, cara menambah preset.

## 6. Yang Tidak Boleh Dilakukan

- Menghitung PPN dengan float atau membiarkan pengguna mengetik nilai PPN.
- Mengubah teks label tetap pada dokumen tanpa instruksi (termasuk ejaan `CONSIGMENT`; perubahan ejaan dilakukan di `constants.ts` hanya jika diminta).
- Mengirim data invoice ke server atau layanan pihak ketiga pada Fase 1.
- Menambah library UI besar, library uang, atau library terbilang.
- Menggunakan gradien, emoji, atau animasi dekoratif.
- Mengerjakan database, login, atau riwayat invoice sebelum Fase 2 diminta.

## 7. Jika Spec Kurang Jelas

Pilih opsi paling sederhana yang konsisten dengan template, catat keputusan di bagian "Keputusan Implementasi" pada README project, dan lanjutkan. Hentikan dan laporkan hanya bila keputusan itu memengaruhi angka pada invoice.
