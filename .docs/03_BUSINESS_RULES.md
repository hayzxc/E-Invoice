# 03. Business Rules

Semua aturan di sini adalah sumber kebenaran untuk logic. Semua modul logic harus berupa fungsi murni tanpa dependensi React, dan wajib punya unit test dari test vector di bagian 9.

## 1. Uang

- Semua nilai rupiah adalah **integer** (satuan rupiah). Tidak ada float pada perhitungan.
- Harga satuan boleh negatif (misalnya diskon). Qty adalah integer 1 sampai 999.
- Batas aman: total akhir dan setiap subtotal berada pada rentang -999.999.999.999 sampai 999.999.999.999. Di luar itu, tampilkan error validasi.

## 2. Jumlah Baris

```
lineAmount = quantity * unitPrice
```

Baris tanpa qty (`showQty` false) memakai `quantity = 1`, sehingga jumlah sama dengan harga.

## 3. Total dan PPN

```
taxableSubtotal    = jumlah lineAmount untuk baris dengan taxable = true
nonTaxableSubtotal = jumlah lineAmount untuk baris dengan taxable = false

ppnAmount   = ppnEnabled ? roundHalfUp(taxableSubtotal * ppnRateBps / 10000) : 0
grandTotal  = taxableSubtotal + ppnAmount + nonTaxableSubtotal
```

Ketentuan:

1. `ppnRateBps` default `1100` (11%). Disimpan dalam basis poin agar tetap integer. Bisa diubah di Pengaturan, dan nilainya disalin ke setiap invoice (snapshot).
2. `roundHalfUp` pada integer, tanpa float:

```
function roundedPercentOf(base: number, rateBps: number): number {
  const sign = base < 0 ? -1 : 1
  const abs = Math.abs(base)
  return sign * Math.floor((abs * rateBps + 5000) / 10000)
}
```

3. Saat `ppnEnabled` false, nilai flag `taxable` diabaikan dan baris PPN tidak dicetak.
4. Saat `ppnEnabled` true dan `taxableSubtotal` sama dengan 0, baris PPN tidak dicetak (nilai 0) dan UI menampilkan peringatan "Tidak ada baris kena PPN".
5. Label baris PPN: `PPN 11%`. Format tarif: bps 1100 jadi `11`, bps 1150 jadi `11,5`.
6. Pembulatan ke rupiah penuh terjadi sekali, pada nilai PPN. Total tidak dibulatkan lagi.
7. PPN tidak pernah diinput manual. Nilainya selalu hasil hitung.

Flag `taxable` default per baris: `true`, kecuali preset PNBP (`false`). Checkbox "Kena PPN" hanya tampil saat toggle PPN aktif.

## 4. Urutan Cetak Baris

- PPN aktif: baris taxable (urutan input), baris `PPN x%`, baris non-taxable (urutan input).
- PPN nonaktif: semua baris sesuai urutan input.

## 5. Terbilang

Fungsi: `terbilangRupiah(n: number): string`. Input integer, output huruf kecil dengan akhiran ` rupiah`.

Aturan (mereplikasi rumus Excel pada template):

1. `0` jadi `nol rupiah`. Negatif diawali `minus `.
2. Pecah angka per 3 digit: trilyun, milyar, juta, ribu, satuan. Ejaan unit mengikuti template: `milyar` dan `trilyun`.
3. Kata untuk grup 0 sampai 999:
   - ratus: `seratus` untuk 1; `{digit} ratus` untuk 2 sampai 9
   - 10 jadi `sepuluh`, 11 jadi `sebelas`
   - 12 sampai 19 jadi `{digit}belas` **tanpa spasi** (`duabelas`, `tigabelas`, `limabelas`, `sembilanbelas`)
   - 20 sampai 99: `{puluhan} puluh` diikuti satuan bila ada (`dua puluh satu`)
   - 1 sampai 9: `satu` sampai `sembilan`
4. Grup ribu dengan nilai tepat 1 jadi `seribu`. Grup lain: `{kata grup} ribu`.
5. Grup juta, milyar, trilyun: `{kata grup} {unit}` (nilai 1 jadi `satu juta`).
6. Gabungkan grup yang tidak nol dengan satu spasi. Tambah ` rupiah`.
7. Input bukan integer atau melebihi 999.999.999.999.999 melempar error.

Konstanta gaya (`TERBILANG_STYLE`): `fuseBelas: true`, `unitNames: ['', 'ribu', 'juta', 'milyar', 'trilyun']`. Cukup ubah satu tempat bila ingin memakai ejaan baku (`tiga belas`, `miliar`).

## 6. Penomoran dan Kode

- **Nomor invoice (`NO.`)**: teks bebas, wajib, maksimal 20 karakter. Pola yang terlihat pada sample: `YYMM` + 4 digit (`24100074`, `25015040`), tetapi urutan tidak konsisten antar sample, jadi Fase 1 tidak menghasilkannya otomatis. Fase 2 menyarankan nomor berikutnya dari invoice tersimpan dan tetap bisa diubah.
- **Kode dokumen**: `{referenceNumber}/PACS/{yearCode}`, dengan `yearCode = String(year % 1000).padStart(3, '0')` dari tahun `invoiceDate`. Contoh: 2025 jadi `025`, 2024 jadi `024`. Jika `documentCodeOverride` terisi, pakai itu.
- **Consignment**: `{containerCount}X{containerSize}'` (contoh `1X20'`). Jika `consignmentOverride` terisi, pakai itu.
- **Ukuran pada baris Fumigation**: default sama dengan `containerSize` plus tanda petik (`20'`), editable.

## 7. Format Tampilan

| Jenis | Aturan | Contoh |
|---|---|---|
| Tanggal invoice dan fumigasi | Bulan Inggris, `Month D, YYYY` | `January 16, 2025` |
| Tanggal sertifikat | Huruf besar, bulan sesuai `certificateDateLocale` (`en` atau `id`), urutan `MONTH D, YYYY` | `OKTOBER 18, 2024` |
| Rupiah | `Rp` + `Intl.NumberFormat('id-ID')`, tanpa desimal | `Rp 5.988.850` |
| Baris sertifikat | `{nomor dipisah koma+spasi} DATED {tanggal}`; tanpa tanggal jadi hanya nomor | |

Tanggal disimpan sebagai string ISO `YYYY-MM-DD` dan di-parse manual (bukan `new Date(iso)` lalu format lokal) agar tidak bergeser zona waktu. Nama bulan Indonesia: Januari, Februari, Maret, April, Mei, Juni, Juli, Agustus, September, Oktober, November, Desember.

## 8. Validasi

| Field | Aturan |
|---|---|
| `invoiceNumber` | wajib, maks 20 |
| `invoiceDate` | wajib, tanggal valid |
| `invoicePlace` | wajib, maks 30 |
| `messrs` | 1 sampai 5 baris, baris pertama wajib, tiap baris maks 80 |
| `referenceNumber` | wajib, maks 20 |
| `containerCount` | integer 1 sampai 99 |
| `containerSize` | `20`, `40`, `45`, `LCL`, teks bebas maks 6, atau kosong (rekapan kontainer terpisah) |
| `commodity` | maks 3 baris, tiap baris maks 100 |
| `containerSealNumber` | maks 3 baris, tiap baris maks 100 |
| `shipper`, `consignee` | maks 100 |
| `vessel`, `destination`, `fumigationPlace` | maks 60 |
| `fumigationDate`, `certificateDate` | opsional, tanggal valid |
| `certificateNumbers` | tiap item tidak kosong, maks 20 karakter, maks 10 item |
| `lines` | 1 sampai 20 baris |
| `lines[].description` | wajib, maks 60 |
| `lines[].unitPrice` | integer dalam batas bagian 1 |
| `lines[].quantity` | integer 1 sampai 999 |
| `lines[].unitLabel` | maks 6 |
| `grandTotal` | dalam batas bagian 1 |
| tinggi konten | bila perkiraan tinggi melebihi kertas, tampilkan peringatan (bukan error) |

Field opsional kosong: baris label tetap tercetak kosong untuk menjaga bentuk template, kecuali `commodity` (baris rapat) yang dilewati.

Pesan error dalam Bahasa Indonesia, singkat dan spesifik (contoh: "Nomor invoice wajib diisi").

## 9. Preset Biaya

Nilai awal diambil dari dua sample. Semuanya editable di Pengaturan.

| Preset | Qty x ukuran | Harga saran | Kena PPN |
|---|---|---|---|
| Fumigation | ya (1 X ukuran kontainer) | 20' = 950.000; 40' = 1.800.000 | ya |
| Jasa Phyto | tidak | 750.000 | ya |
| Biaya Depo Patriot | tidak | 1.300.000 | ya |
| Biaya Gudang | tidak | kosong (nilainya berbeda tiap pengiriman) | ya |
| Health Certificate | tidak | 1.000.000 | ya |
| Tally Unstuffing | tidak | 250.000 | ya |
| Tally Stuffing | tidak | 250.000 | ya |
| Self Heat Treatment | tidak | 500.000 | ya |
| PNBP | tidak | 500.000 | tidak |

## 10. Test Vector

### 10.1 Kalkulasi

| # | Kasus | Hasil yang diharapkan |
|---|---|---|
| C1 | Sample Alpha, PPN nonaktif | ppn 0, total 950.000 |
| C2 | Sample Arsanta, PPN aktif | taxable 11.838.850, ppn 1.302.274, non-taxable 500.000, total 13.641.124 |
| C3 | Sample Arsanta, PPN dimatikan | total 12.338.850, tidak ada baris PPN |
| C4 | PPN aktif, semua baris non-taxable | ppn 0, baris PPN tidak tercetak, total = jumlah baris |
| C5 | Basis 4 | ppn 0 |
| C6 | Basis 5 | ppn 1 |
| C7 | Basis 10 | ppn 1 |
| C8 | Basis 45 | ppn 5 |
| C9 | Basis 50 | ppn 6 |
| C10 | Basis 1.000.000 | ppn 110.000 |
| C11 | qty 2 x 1.800.000 | jumlah baris 3.600.000 |
| C12 | Baris diskon -100.000 taxable pada basis 1.000.000 | basis 900.000, ppn 99.000 |
| C13 | Basis -50 | ppn -6 |

### 10.2 Terbilang

| n | Hasil |
|---|---|
| 0 | `nol rupiah` |
| 1 | `satu rupiah` |
| 10 | `sepuluh rupiah` |
| 11 | `sebelas rupiah` |
| 12 | `duabelas rupiah` |
| 15 | `limabelas rupiah` |
| 19 | `sembilanbelas rupiah` |
| 20 | `dua puluh rupiah` |
| 21 | `dua puluh satu rupiah` |
| 100 | `seratus rupiah` |
| 111 | `seratus sebelas rupiah` |
| 1.000 | `seribu rupiah` |
| 1.100 | `seribu seratus rupiah` |
| 2.000 | `dua ribu rupiah` |
| 11.000 | `sebelas ribu rupiah` |
| 100.000 | `seratus ribu rupiah` |
| 950.000 | `sembilan ratus lima puluh ribu rupiah` |
| 1.000.000 | `satu juta rupiah` |
| 1.001.000 | `satu juta seribu rupiah` |
| 1.000.000.000 | `satu milyar rupiah` |
| 13.641.124 | `tigabelas juta enam ratus empat puluh satu ribu seratus dua puluh empat rupiah` |
| -500 | `minus lima ratus rupiah` |

### 10.3 Kode dan string

| Kasus | Hasil |
|---|---|
| ref `659687`, tanggal 2025-01-16 | `659687/PACS/025` |
| ref `659070`, tanggal 2024-10-21 | `659070/PACS/024` |
| tahun 2030 | yearCode `030` |
| count 1, size `20` | `1X20'` |
| count 2, size `40` | `2X40'` |
| sertifikat Alpha, locale `en` | `0100839, 0058357 DATED JANUARY 10, 2025` |
| sertifikat Arsanta, locale `id` | `0100233, 0057559, 0057560, 0057561, 0057562 DATED OKTOBER 18, 2024` |
| nomor tanpa tanggal | `0100839, 0058357` |
| tarif 1100 bps | label `PPN 11%` |
| tarif 1150 bps | label `PPN 11,5%` |
