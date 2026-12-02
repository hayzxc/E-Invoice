# 04. Architecture

## 1. Stack

| Lapisan | Pilihan |
|---|---|
| Framework | Next.js (App Router) + React + TypeScript strict |
| Styling | Tailwind CSS |
| Form | react-hook-form + zod (`@hookform/resolvers/zod`) |
| PDF (preview dan unduh) | `@react-pdf/renderer`, satu komponen `InvoiceDocument` untuk keduanya |
| Font PDF | Carlito Regular dan Bold (file TTF lokal di `public/fonts`, lisensi OFL) |
| Test | Vitest |
| Lint | ESLint + `typescript-eslint` strict, Prettier |
| Fase 2 | PostgreSQL + Prisma, auth sederhana |

Fase 1 sepenuhnya client-side. Tidak ada data invoice yang dikirim ke server. Tidak ada library uang atau terbilang pihak ketiga: logic ditulis sendiri sesuai `03_BUSINESS_RULES.md`.

Dependensi inti: `next`, `react`, `react-dom`, `typescript`, `tailwindcss`, `react-hook-form`, `zod`, `@hookform/resolvers`, `@react-pdf/renderer`, `lucide-react`, `vitest`. Tambahkan lainnya hanya jika benar-benar dibutuhkan.

## 2. Struktur Folder

```
src/
  app/
    layout.tsx
    page.tsx                      editor invoice
    settings/page.tsx
  features/invoice/
    constants.ts                  label template, signer, PACS
    types.ts
    schema.ts                     zod
    defaults.ts                   invoice kosong, setting default
    presets.ts
    samples.ts                    sample Alpha dan Arsanta (fixture)
    logic/
      money.ts                    lineAmount, roundedPercentOf
      totals.ts                   computeTotals
      terbilang.ts
      codes.ts                    yearCode, documentCode, consignmentText, certificateText
      dates.ts                    parse ISO, formatLongDate, nama bulan
      formatRupiah.ts
      viewModel.ts                buildInvoiceView
    pdf/
      columns.ts                  grid kolom A sampai L (persen)
      fonts.ts                    Font.register
      InvoiceDocument.tsx
    components/
      InvoiceForm.tsx
      sections/                   satu file per seksi form
      LineItemsEditor.tsx
      PpnToggle.tsx
      TotalsPanel.tsx
      PreviewPane.tsx
      CertificateNumbersInput.tsx
    storage/
      draftStorage.ts
      settingsStorage.ts
public/fonts/Carlito-Regular.ttf, Carlito-Bold.ttf
```

Test diletakkan di samping file (`terbilang.test.ts`, dan seterusnya).

## 3. Tipe Data

```ts
type InvoiceLine = {
  id: string
  description: string
  showQty: boolean
  quantity: number
  unitLabel: string
  unitPrice: number
  taxable: boolean
}

type BankInfo = { bankName: string; accountName: string; accountNumber: string }

type InvoiceDraft = {
  invoiceNumber: string
  invoiceDate: string
  invoicePlace: string
  messrs: string[]
  referenceNumber: string
  containerCount: number
  containerSize: string
  consignmentOverride: string
  commodity: string
  containerSealNumber: string
  shipper: string
  consignee: string
  vessel: string
  destination: string
  fumigationDate: string
  fumigationPlace: string
  certificateNumbers: string[]
  certificateDate: string
  certificateDateLocale: 'en' | 'id'
  lines: InvoiceLine[]
  ppnEnabled: boolean
  ppnRateBps: number
  documentCodeOverride: string
  preparerInitials: string
  bank: BankInfo
}

type AppSettings = {
  defaultBank: BankInfo
  defaultPreparerInitials: string
  ppnRateBps: number
  paperSize: 'LEGAL' | 'A4'
  letterheadUnits: number
  presets: ChargePreset[]
}

type ChargePreset = {
  id: string
  label: string
  showQty: boolean
  unitLabelFromContainer: boolean
  suggestedPrice: number | null
  suggestedPriceByContainer?: Record<string, number>
  taxable: boolean
}
```

Tanggal kosong disimpan sebagai string kosong, bukan null, agar kompatibel dengan input form.

## 4. Totals

```ts
type InvoiceTotals = {
  lineAmounts: Record<string, number>
  taxableSubtotal: number
  nonTaxableSubtotal: number
  ppnAmount: number
  grandTotal: number
  hasTaxableBase: boolean
}

computeTotals(draft: InvoiceDraft): InvoiceTotals
```

Dipakai oleh `TotalsPanel` (real time, tanpa debounce) dan `buildInvoiceView`.

## 5. View Model (satu sumber untuk PDF dan tes)

`buildInvoiceView(draft, settings): InvoiceView` adalah fungsi murni yang menghasilkan struktur siap cetak. Komponen PDF tidak boleh menghitung atau memformat apa pun sendiri.

```ts
type InvoiceView = {
  page: { size: 'LEGAL' | 'A4'; letterheadUnits: number }
  header: { messrs: string[]; numberText: string; place: string; dateText: string }
  detailRows: Array<{
    key: string
    label: string
    labelSize: 10 | 11 | 12
    valueLines: string[]
    valueSize: 10 | 11
    extra?: { text: string; startsAtColumn: 'H' }
    gapAfter: number
  }>
  feeRows: Array<{
    kind: 'line' | 'ppn'
    description: string
    qtyText: string
    unitLabel: string
    priceText: string
    amountText: string
  }>
  total: { labelText: string; amountText: string }
  say: string
  footer: { documentCode: string; initials: string; signerLines: string[] }
  bank: { rows: Array<{ label: string; value: string }> }
  warnings: string[]
}
```

Tes snapshot dibuat terhadap `InvoiceView` untuk kedua sample (bukan terhadap PDF biner), sehingga perubahan layout mudah ditinjau.

`warnings` berisi peringatan non-fatal (contoh: "Isi melebihi satu halaman", "Tidak ada baris kena PPN").

## 6. Renderer PDF

- `columns.ts` menyimpan lebar kolom A sampai L sebagai persentase (tabel pada `02_TEMPLATE_SPEC.md`). Helper `Row` dan `Cell` menerima rentang kolom, misalnya `from: 'E', to: 'L'`, lalu menghitung lebar dari tabel itu.
- Tinggi baris minimum 15 pt. Sel nilai yang wrap menambah tinggi baris secara otomatis.
- Sel angka memakai dua `Text` dalam satu sel: `Rp` rata kiri dan digit rata kanan (`justifyContent: 'space-between'`).
- Registrasi font di `fonts.ts`, lalu panggil `Font.registerHyphenationCallback((word) => [word])` supaya kata tidak dipotong tanda hubung.
- Teks dari field user harus aman: tidak menggunakan HTML, tidak ada interpretasi markup.
- Ruang kop surat: `letterheadUnits x 15` pt sebagai padding atas halaman.
- Satu halaman. Jika `warnings` berisi peringatan overflow, tetap render, jangan crash.

## 7. Preview dan Unduh

- `PreviewPane` menerima `InvoiceView` yang sudah di-debounce 500 ms. Gunakan `usePDF` dan tampilkan hasil sebelumnya sampai blob baru siap agar tidak berkedip.
- Tampilan lewat `<iframe>` dari URL blob. Pada layar kecil, ganti dengan tombol "Buka preview" yang membuka blob di tab baru (iframe PDF kurang andal di mobile Safari).
- Unduh: `pdf(<InvoiceDocument view={view} />).toBlob()`, lalu anchor dengan `download`. Nama file `Invoice_{invoiceNumber}_{referenceNumber}.pdf`, karakter selain `A-Z a-z 0-9 . _ -` diganti `_`.
- `PreviewPane` dan unduh harus di-import dinamis (`ssr: false`) karena `@react-pdf/renderer` hanya jalan di browser.

## 8. State dan Persistensi

- Form: react-hook-form dengan `zodResolver(invoiceSchema)`. `useWatch` untuk `TotalsPanel` (langsung) dan untuk preview (debounce).
- Autosave draft ke `localStorage` kunci `einvoice:draft:v1` dengan debounce 800 ms. Setting di `einvoice:settings:v1`.
- Saat memuat, data di-parse dengan zod. Jika tidak valid atau versi berbeda, pakai default dan jangan crash.
- Semua akses `localStorage` dibungkus `try/catch` (mode privat, kuota penuh) dan UI tetap berfungsi tanpa penyimpanan, dengan banner "Draft tidak dapat disimpan di browser ini".
- Perubahan setting (misal bank default) tidak mengubah invoice yang sudah berisi data; setting hanya mengisi invoice baru.

## 9. Fase 2 (gambaran, belum dikerjakan di Fase 1)

```prisma
model Invoice {
  id              String   @id @default(cuid())
  invoiceNumber   String   @unique
  referenceNumber String
  customerName    String
  invoiceDate     DateTime @db.Date
  ppnEnabled      Boolean
  grandTotal      BigInt
  payload         Json
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([referenceNumber])
  @@index([invoiceDate])
}

model Customer {
  id          String   @id @default(cuid())
  name        String   @unique
  messrsLines String[]
  createdAt   DateTime @default(now())
}
```

`payload` menyimpan seluruh `InvoiceDraft` sebagai snapshot, sehingga perubahan preset atau tarif di masa depan tidak mengubah invoice lama. Total dihitung ulang dari payload saat ditampilkan; `grandTotal` hanya untuk daftar dan pencarian.

## 10. Non-Functional

- Browser: Chrome, Edge, Safari versi terbaru.
- Preview selesai kurang dari 1 detik untuk invoice 20 baris.
- Aksesibilitas: lihat `05_UI_UX.md`.
- Tidak ada analytics atau pelacakan pihak ketiga.
- Semua teks UI Bahasa Indonesia; teks pada dokumen invoice mengikuti template (Inggris).
