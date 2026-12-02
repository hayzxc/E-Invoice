# 01. PRD: E-Invoice Website

## 1. Latar Belakang

Invoice jasa fumigasi dan layanan terkait saat ini dibuat dengan mengedit file Excel satu per satu: mengganti nomor, tanggal, data kontainer, baris biaya, lalu menghitung PPN dan terbilang lewat rumus. Proses ini lambat dan rawan salah ketik, terutama pada total, PPN, dan terbilang.

Website ini menggantikan proses tersebut dengan form isian dan hasil PDF yang tampilannya sama dengan template Excel.

## 2. Tujuan

1. Membuat invoice dari form dalam kurang dari 3 menit.
2. Tampilan PDF identik dengan template Alpha Agro (non-PPN) dan Arsanta Cafam (PPN).
3. Total, PPN 11%, dan terbilang selalu benar dan konsisten dengan angka yang tercetak.
4. Semua isian setelah tanda `:` pada template bisa diubah bebas.

## 3. Pengguna

Staf admin Prana Argentum Corporation yang menyiapkan invoice untuk forwarder dan eksportir. Satu pengguna sekaligus, tanpa login di Fase 1.

## 4. Scope

### In scope (Fase 1)

- Form invoice dengan live preview PDF
- Toggle PPN 11% otomatis
- Editor baris biaya (tambah, hapus, urut, preset)
- Terbilang Indonesia otomatis
- Kode dokumen otomatis (`{ref}/PACS/{3 digit tahun}`)
- Download PDF
- Draft tersimpan otomatis di browser
- Pengaturan default (bank, penandatangan, preset biaya, tarif PPN, ukuran kertas)
- Tombol "Muat contoh" untuk dua sample

### In scope (Fase 2)

- Simpan invoice ke PostgreSQL, daftar riwayat, cari, duplikat invoice
- Saran nomor invoice berikutnya
- Daftar customer (blok Messrs) yang bisa dipilih ulang
- Login sederhana

### Out of scope

- Faktur Pajak, e-Faktur, atau integrasi DJP. Website ini hanya membuat dokumen invoice.
- Pembayaran online, rekonsiliasi, multi-mata uang
- Ekspor XLSX (bisa dipertimbangkan setelah Fase 2)

## 5. Fitur dan Acceptance Criteria

| ID | Fitur | Acceptance criteria |
|---|---|---|
| F1 | Form header invoice | Field No. invoice, tanggal, kota (default `Surabaya`). Tanggal tampil `January 16, 2025`. |
| F2 | Blok Messrs | Textarea 1 sampai 5 baris; setiap baris tercetak tebal sesuai template. |
| F3 | Form pengiriman | Reference number, jumlah x ukuran kontainer, komoditas (multi baris), container/seal (multi baris), shipper, consignee, vessel, destination. |
| F4 | Form fumigasi | Tanggal fumigasi, lokasi (teks bebas), daftar nomor sertifikat, tanggal sertifikat. Baris `CERTIFICATE NO` tercetak `nomor1, nomor2 DATED MONTH D, YYYY`. |
| F5 | Editor baris biaya | Tambah, hapus, naikkan, turunkan baris. Setiap baris punya deskripsi, harga, dan opsional qty x ukuran. Jumlah baris dihitung otomatis. |
| F6 | Preset biaya | Chip cepat: Fumigation, Jasa Phyto, Biaya Depo Patriot, Biaya Gudang, Health Certificate, Tally Unstuffing, Tally Stuffing, Self Heat Treatment, PNBP. Klik menambah baris. |
| F7 | Toggle PPN 11% | Saat aktif, baris `PPN 11%` muncul otomatis dan total ikut berubah. Saat nonaktif, baris hilang dan total kembali tanpa PPN. Tidak ada input manual untuk nilai PPN. |
| F8 | Baris non-taxable | Setiap baris punya flag kena PPN. PNBP default tidak kena PPN. Dengan data Arsanta, hasil harus 13.641.124. |
| F9 | Terbilang | Baris `Say :` terisi otomatis dari total akhir dengan gaya template. |
| F10 | Kode dokumen | Terisi otomatis dari reference number dan tahun invoice; bisa di-override. |
| F11 | Preview dan PDF | Preview diperbarui maksimal 500 ms setelah berhenti mengetik. Download menghasilkan PDF dengan nama `Invoice_{noInvoice}_{reference}.pdf`. |
| F12 | Draft otomatis | Isian tersimpan di localStorage dan pulih setelah refresh. Tombol "Invoice baru" mengosongkan form (dengan konfirmasi). |
| F13 | Pengaturan | Default bank, penandatangan, inisial pembuat, tarif PPN, preset biaya (nama, harga, taxable), ukuran kertas, ruang kop surat. |
| F14 | Contoh data | Tombol memuat sample Alpha Agro atau Arsanta Cafam ke form. |

## 6. User Story Utama

1. Sebagai admin, saya memilih "Muat contoh Arsanta", mengganti data kontainer dan harga, lalu mengunduh PDF tanpa menghitung PPN sendiri.
2. Sebagai admin, saya membuat invoice non-PPN dengan mematikan toggle PPN, dan baris PPN hilang dari dokumen.
3. Sebagai admin, saya menambahkan baris PNBP dan yakin nilainya tidak ikut dikenai PPN.
4. Sebagai admin, saya menutup tab lalu membuka kembali dan draft saya masih ada.

## 7. Kriteria Keberhasilan

- Dua sample di `02_TEMPLATE_SPEC.md` menghasilkan total 950.000 dan 13.641.124 dengan terbilang yang sama persis dengan file asli.
- Semua test vector di `03_BUSINESS_RULES.md` lulus.
- Perbandingan visual PDF dengan template Excel yang dicetak tidak menunjukkan pergeseran kolom yang terlihat.

## 8. Risiko

| Risiko | Mitigasi |
|---|---|
| Layout PDF melenceng dari Excel | Grid kolom proporsional dari lebar kolom Excel (lihat `02_TEMPLATE_SPEC.md`) dan font Carlito yang metriknya setara Calibri |
| Salah hitung karena floating point | Semua rupiah integer, PPN dihitung dengan aritmetika integer |
| Terbilang berbeda dari template | Test vector dari rumus Excel asli |
| Aturan PPN berbeda dari praktik sebenarnya | Basis PPN lewat flag `taxable` per baris; konfirmasi asumsi #1 di README |
