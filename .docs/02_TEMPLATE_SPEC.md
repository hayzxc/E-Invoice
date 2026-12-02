# 02. Template Spec

Dokumen ini adalah hasil bedah dua template Excel. PDF dan preview harus mengikuti spesifikasi ini.

## 1. Perbedaan Dua Template

| Aspek | Alpha Agro (non-PPN) | Arsanta Cafam (PPN) |
|---|---|---|
| Blok Messrs | 3 baris | 4 baris (alamat) |
| Baris biaya | 1 (Fumigation 1 X 20') | 9 baris + baris PPN |
| Baris PPN | tidak ada | `PPN 11%` = 11% x jumlah semua baris kecuali PNBP |
| PNBP | tidak ada | baris terakhir, di luar basis PPN |
| Label tanggal | `DATE/PLACE OF FUMIGATION` | `DATE/PLACE` |
| Lokasi | `DEPO - PATRIOTS` | `DEPO PATRIOTS` |
| Tanggal sertifikat | `JANUARY 10, 2025` | `OKTOBER 18, 2024` (bulan Indonesia) |
| Terbilang | satu baris di sebelah `Say :` | mulai satu baris di bawah `Say :` karena panjang |
| Kode dokumen | `659687/PACS/025` | `659070/PACS/024` |

Bagian yang sama persis: urutan field, blok pembayaran, blok tanda tangan, gaya angka, format tanggal.

## 2. Halaman

- Orientasi portrait; kertas default Legal (setting asli template: paperSize 5). Pilihan lain: A4.
- Font: Calibri pada template. Gunakan **Carlito** (metrik setara Calibri) yang di-embed pada PDF.
- Satu unit baris = 15 pt (tinggi default Excel untuk Calibri 11). Spasi vertikal dinyatakan dalam unit baris.
- Template dimulai dari baris 5; baris 1 sampai 4 kosong untuk kop surat cetak. Sisakan 4 unit baris di atas (dapat dimatikan di pengaturan).
- Margin kiri dan kanan 0,7 in, atas dan bawah 0,75 in.

## 3. Grid Kolom

Lebar kolom Excel (Arsanta) hampir tepat berjumlah 100, jadi dipakai langsung sebagai persentase lebar konten.

| Kolom | Lebar % | Mulai % | Fungsi |
|---|---|---|---|
| A | 8,43 | 0,00 | Label (bagian 1) |
| B | 8,43 | 8,43 | Label (bagian 2), baris bank |
| C | 6,90 | 16,86 | Label (bagian 3), kata `Say` |
| D | 1,40 | 23,76 | Tanda `:` |
| E | 18,30 | 25,16 | Awal nilai, deskripsi biaya |
| F | 2,10 | 43,46 | Qty |
| G | 2,60 | 45,56 | Huruf `X` (rata tengah) |
| H | 5,00 | 48,16 | Ukuran (`40'`), lokasi fumigasi, blok tanda tangan |
| I | 12,90 | 53,16 | Harga satuan |
| J | 6,10 | 66,06 | Label `DUE TO US` |
| K | 9,40 | 72,16 | `NO.`, `Surabaya,` |
| L | 18,30 | 81,56 | Jumlah, tanggal invoice |

Label memakai ruang A sampai C (23,76%). Nilai teks mulai di E dan boleh meluas sampai tepi kanan (74,7% lebar) lalu wrap.

## 4. Urutan Baris dan Field Map

Setiap baris label-nilai diikuti 1 unit baris kosong, kecuali pasangan yang ditandai "rapat".

| Unit | Label (tetap) | Field | Aturan cetak |
|---|---|---|---|
| 1 sampai n | `Messrs .` (A) | `messrs[]` | Setiap baris tebal 12 pt mulai kolom B. n = max(4, jumlah baris). |
| 1 | (K) `NO. {invoiceNumber}` | `invoiceNumber` | Tebal 12 pt. |
| 2 | (K) `Surabaya,` + (L) tanggal | `invoicePlace`, `invoiceDate` | Tanggal `January 16, 2025`, rata kiri di L. |
| kosong | | | |
| 1 | `REFERENCE NUMBER` | `referenceNumber` | Rata kiri. |
| kosong | | | |
| 1 | `CONSIGMENT` (12 pt) | `containerCount` + `containerSize` | Tercetak `1X20'` (huruf X besar tanpa spasi). Bisa di-override teks bebas. |
| 1 (rapat) | | `commodity` | Mulai kolom E, multi baris. |
| kosong | | | |
| 1+ | `CONTAINER / SEAL NUMBER` | `containerSealNumber` | Multi baris. |
| kosong | | | |
| 1 | `SHIPPER` | `shipper` | |
| kosong | | | |
| 1 | `CONSIGNEE` | `consignee` | |
| kosong | | | |
| 1 | `VESSEL` | `vessel` | |
| kosong | | | |
| 1 | `DESTINATION` | `destination` | Pada template, label diikuti `: ` (colon plus spasi); tampilan sama. |
| kosong | | | |
| 1 | `DATE/PLACE OF FUMIGATION` (10 pt) | `fumigationDate` (E), `fumigationPlace` (H) | Tanggal di E, lokasi mulai di kolom H pada baris yang sama. |
| 1 (rapat) | `CERTIFICATE NO` | `certificateNumbers[]`, `certificateDate` | `nomor1, nomor2 DATED MONTH D, YYYY` huruf besar. 11 pt; turun ke 10 pt bila lebih dari 45 karakter. |
| kosong | | | |
| 1 | `OUR FEE` | `lines[]` | Lihat bagian 5. |
| kosong | | | |
| 1 | (J) `DUE TO US` (12 pt, tebal) + (L) total | hasil hitung | L: border atas tipis, border bawah ganda, 12 pt. |
| kosong | | | |
| 1+ | (C) `Say` + (D) `:` + (E) terbilang | hasil hitung | 10 pt; wrap dalam lebar E sampai tepi kanan. |
| 2 kosong | | | |
| 2 | (A) `{documentCode}` / `{preparerInitials}`; (H) `PRANA ARGENTUM CORPORATION` / `SURABAYA` | | Blok kanan tebal 12 pt. Inisial default `ev` di bawah kode dokumen. |
| kosong | | | |
| 4 | (B) `Payment sent to`; `Bank Name`, `Account Name`, `Account No` | `bank.*` | Label di B, `:` di D, nilai di E. |

Label tetap di sisi kiri tidak bisa diedit di form. Hanya nilai setelah `:` yang diisi lewat form.

## 5. Pencetakan Baris Biaya

Baris pertama pada kedua sample (Fumigation) memakai qty:

```
E: Fumigation   F: 1   G: X   H: 40'   I: Rp 1.800.000   L: Rp 1.800.000
```

Baris lain hanya deskripsi dan harga:

```
E: Jasa Phyto   I: Rp 750.000   L: Rp 750.000
```

Aturan:

1. Jika `showQty` true, cetak `quantity` di F, `X` di G, `unitLabel` di H.
2. Kolom I (harga satuan) dan L (jumlah) selalu keduanya tercetak, mengikuti template. Pada baris tanpa qty, nilainya sama.
3. Angka memakai format akuntansi: `Rp` rata kiri dalam sel, digit rata kanan, pemisah ribuan titik (`Rp 5.988.850`), tanpa desimal.
4. Baris `PPN {rate}%` dibentuk otomatis (bukan input), dicetak setelah semua baris taxable dan sebelum baris non-taxable. Jika PPN nonaktif baris ini tidak ada.
5. Urutan cetak saat PPN aktif: baris taxable (urutan input), baris PPN, baris non-taxable (urutan input). Saat PPN nonaktif: semua baris sesuai urutan input.

## 6. Sample Data (dipakai sebagai seed dan test fixture)

### 6.1 Alpha Agro (non-PPN)

```json
{
  "invoiceNumber": "25015040",
  "invoiceDate": "2025-01-16",
  "invoicePlace": "Surabaya",
  "messrs": ["CV. ALPHA AGRO INDONESIA", "QQ. TIGA JUANA", "SURABAYA"],
  "referenceNumber": "659687",
  "containerCount": 1,
  "containerSize": "20",
  "commodity": "102 BAGS OF CLOVES SYZYGIUM AROMATICUM",
  "containerSealNumber": "WHSU2443494/WHA1859629",
  "shipper": "CV. ALPHA AGRO INDONESIA",
  "consignee": "VARDHMAN EXOTIC HERBS AND SPICES",
  "vessel": "WAN HAI 309 W029",
  "destination": "NHAVA SHEVA, INDIA",
  "fumigationDate": "2025-01-09",
  "fumigationPlace": "DEPO - PATRIOTS",
  "certificateNumbers": ["0100839", "0058357"],
  "certificateDate": "2025-01-10",
  "certificateDateLocale": "en",
  "ppnEnabled": false,
  "lines": [
    { "description": "Fumigation", "showQty": true, "quantity": 1, "unitLabel": "20'", "unitPrice": 950000, "taxable": true }
  ]
}
```

Hasil: total `Rp 950.000`; Say: `sembilan ratus lima puluh ribu rupiah`; kode dokumen `659687/PACS/025`.

### 6.2 Arsanta Cafam (PPN)

```json
{
  "invoiceNumber": "24100074",
  "invoiceDate": "2024-10-21",
  "invoicePlace": "Surabaya",
  "messrs": [
    "PT. ARSANTA MITRA LOGISTIK",
    "Sutera Flamboyan Blok VII No.42 RT.00/RW00",
    "Kel. Pondok Jagung Kec. Serpong Utara",
    "Tangerang Selatan Banten 15337"
  ],
  "referenceNumber": "659070",
  "containerCount": 1,
  "containerSize": "40",
  "commodity": "609 BOXES OF DRIED TARO LEAVES",
  "containerSealNumber": "TLLU6874036/40'HC/OOLJCB0997",
  "shipper": "PT. CAFAM BLESSING INDONESIA",
  "consignee": "LAM HY IMPORTS AND EXPORTS PTY LTD",
  "vessel": "XIN TAI CANG 302N",
  "destination": "MELBOURNE, AUSTRALIA",
  "fumigationDate": "2024-10-17",
  "fumigationPlace": "DEPO PATRIOTS",
  "certificateNumbers": ["0100233", "0057559", "0057560", "0057561", "0057562"],
  "certificateDate": "2024-10-18",
  "certificateDateLocale": "id",
  "ppnEnabled": true,
  "ppnRateBps": 1100,
  "lines": [
    { "description": "Fumigation", "showQty": true, "quantity": 1, "unitLabel": "40'", "unitPrice": 1800000, "taxable": true },
    { "description": "Jasa Phyto", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 750000, "taxable": true },
    { "description": "Biaya Depo Patriot", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 1300000, "taxable": true },
    { "description": "Biaya Gudang", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 5988850, "taxable": true },
    { "description": "Health Certificate", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 1000000, "taxable": true },
    { "description": "Tally Unstuffing", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 250000, "taxable": true },
    { "description": "Tally Stuffing", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 250000, "taxable": true },
    { "description": "Self Heat Treatment", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 500000, "taxable": true },
    { "description": "PNBP", "showQty": false, "quantity": 1, "unitLabel": "", "unitPrice": 500000, "taxable": false }
  ]
}
```

Hasil:

| Komponen | Nilai |
|---|---|
| Subtotal taxable | Rp 11.838.850 |
| PPN 11% | Rp 1.302.274 (asli Excel 1.302.273,5) |
| Non-taxable (PNBP) | Rp 500.000 |
| DUE TO US | Rp 13.641.124 |
| Say | `tigabelas juta enam ratus empat puluh satu ribu seratus dua puluh empat rupiah` |
| Kode dokumen | `659070/PACS/024` |
| CERTIFICATE NO | `0100233, 0057559, 0057560, 0057561, 0057562 DATED OKTOBER 18, 2024` |

## 7. Konstanta Teks (satu file `constants.ts`)

```
labels: Messrs ., REFERENCE NUMBER, CONSIGMENT, CONTAINER / SEAL NUMBER, SHIPPER, CONSIGNEE,
        VESSEL, DESTINATION, DATE/PLACE OF FUMIGATION, CERTIFICATE NO, OUR FEE, DUE TO US, Say,
        Payment sent to, Bank Name, Account Name, Account No
signer: PRANA ARGENTUM CORPORATION / SURABAYA
documentCodeMiddle: PACS
```

Default bank (dapat diubah di Pengaturan): <BANK_NAME>, <ACCOUNT_NAME>, <ACCOUNT_NUMBER>.
