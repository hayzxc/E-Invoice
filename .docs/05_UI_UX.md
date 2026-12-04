# 05. UI/UX

Antarmuka alat kerja internal: tenang, padat tapi lega, tanpa dekorasi. Tujuan satu layar: mengisi form, melihat hasil, mengunduh.

## 1. Keputusan Desain (deklarasikan di awal, pakai ulang bila project sudah punya token)

- Aksen: `#0B6B8A`, satu-satunya warna merek. Warna lain hanya untuk makna (error, peringatan).
- Font UI: IBM Plex Sans (via `next/font`), angka dengan `font-variant-numeric: tabular-nums`.
- Densitas: compact (body 14 px, label dan meta 12 sampai 13 px).
- Radius: 6 px. Kartu: permukaan putih, border 1 px, tanpa bayangan. Bayangan hanya untuk dropdown dan dialog.
- App shell: top bar saja (tanpa sidebar). Menu: `Invoice`, `Pengaturan`.
- Dilarang: gradien, glassmorphism, emoji sebagai ikon, animasi dekoratif, kartu berbayang besar. Ikon memakai Lucide dengan stroke konsisten.

Token awal (CSS variables): `--bg #F7F8FA`, `--surface #FFFFFF`, `--border #E3E6EB`, `--text #1B2430`, `--muted #5B6675`, `--accent #0B6B8A`, `--danger #C0392B`, `--warn-bg #FFF8E6`, `--warn-text #7A5200`. Kontras teks minimal 4,5:1.

## 2. Layar Editor

### Desktop (lebar 1024 px ke atas)

Dua kolom: form di kiri (lebar maksimal 560 px, scroll sendiri) dan preview PDF di kanan (mengisi sisa lebar, tinggi penuh).

```
Top bar:  E-Invoice   Invoice | Pengaturan                  Draft tersimpan 14:32
Toolbar:  [Invoice baru] [Muat contoh v]                                [Unduh PDF]
+-----------------------------+--------------------------------------+
| Form (scroll)               | Preview PDF                          |
|  1 Header invoice           |                                      |
|  2 Kepada (Messrs)          |                                      |
|  3 Pengiriman               |                                      |
|  4 Fumigasi dan sertifikat  |                                      |
|  5 Rincian biaya            |                                      |
|  6 Pembayaran               |                                      |
|-----------------------------|                                      |
|  Panel total (sticky bawah) |                                      |
+-----------------------------+--------------------------------------+
```

### Mobile (di bawah 1024 px)

Segmented control `Form` / `Preview` di bawah top bar. Bar bawah sticky berisi total dan tombol `Unduh PDF`. Form satu kolom. Aksi penting tidak disembunyikan; aksi sekunder masuk menu overflow.

## 3. Seksi Form

Semua seksi berupa kartu dengan judul. Seksi 1 sampai 5 terbuka; seksi 6 tertutup secara default karena berisi nilai bawaan dari Pengaturan.

### 3.1 Header invoice

| Field | Kontrol | Catatan |
|---|---|---|
| Nomor invoice | input teks | placeholder `25015040` |
| Tanggal invoice | input tanggal | di bawahnya teks kecil `Tercetak: January 16, 2025` |
| Kota | input teks | default `Surabaya` |

### 3.2 Kepada (Messrs)

Satu textarea, satu baris teks sama dengan satu baris cetak tebal. Helper: "Maksimal 5 baris." Placeholder: `CV. ALPHA AGRO INDONESIA`.

### 3.3 Pengiriman

| Field | Kontrol | Catatan |
|---|---|---|
| Nomor referensi | input teks | placeholder `659687` |
| Jumlah kontainer | input angka | default 1 |
| Ukuran kontainer | segmented `20'` `40'` `45'` `LCL` `Lainnya` `Tidak diisi` | `Lainnya` memunculkan input teks; `Tidak diisi` mengosongkan ukuran (shipper dengan rekapan kontainer terpisah), menyembunyikan jumlah & kontainer tambahan; nilai consignment tidak dicetak kecuali diisi manual (label CONSIGMENT pindah ke baris komoditas bila komoditas terisi) |
| Consignment (tercetak) | teks baca-saja `1X20'` + tautan "Ubah manual" | Ubah manual membuka input override |
| Komoditas | textarea | placeholder `102 BAGS OF CLOVES SYZYGIUM AROMATICUM` |
| Container / seal | textarea | placeholder `WHSU2443494/WHA1859629` |
| Shipper | input teks | |
| Consignee | input teks | |
| Vessel | input teks | placeholder `WAN HAI 309 W029` |
| Destination | input teks | placeholder `NHAVA SHEVA, INDIA` |

### 3.4 Fumigasi dan sertifikat

| Field | Kontrol | Catatan |
|---|---|---|
| Tanggal fumigasi | input tanggal | teks kecil `Tercetak: January 9, 2025` |
| Lokasi | input teks | placeholder `DEPO PATRIOTS` |
| Nomor sertifikat | input chip | ketik nomor lalu Enter atau koma untuk menambah; tempel beberapa nomor sekaligus (pisah koma, spasi, atau baris baru) akan dipecah; Backspace pada input kosong menghapus chip terakhir; setiap chip punya tombol hapus |
| Tanggal sertifikat | input tanggal | |
| Bahasa bulan sertifikat | segmented `English` `Indonesia` | default English; teks kecil `Tercetak: DATED OKTOBER 18, 2024` |

### 3.5 Rincian biaya

Header seksi: judul di kiri, **toggle PPN** di kanan.

**Toggle PPN**: switch berlabel `Tambahkan PPN 11%` (angka mengikuti tarif di Pengaturan). Helper di bawah: "PPN dihitung dari baris bertanda Kena PPN. PNBP tidak dikenai PPN." Perubahan toggle langsung memperbarui panel total dan preview.

**Preset cepat**: deretan chip `+ Fumigation`, `+ Jasa Phyto`, `+ Biaya Depo Patriot`, `+ Biaya Gudang`, `+ Health Certificate`, `+ Tally Unstuffing`, `+ Tally Stuffing`, `+ Self Heat Treatment`, `+ PNBP`, `+ Baris kosong`. Klik menambah satu baris di akhir dengan nilai dari preset. Fumigation mengambil ukuran dari ukuran kontainer dan harga saran sesuai ukuran.

**Tabel baris biaya** (desktop):

| Kolom | Kontrol |
|---|---|
| Deskripsi | input teks |
| Qty | checkbox "Tampilkan qty x ukuran"; bila aktif muncul input qty dan input ukuran |
| Harga | input angka, ditampilkan dengan pemisah ribuan `id-ID` saat blur |
| Jumlah | baca-saja, rata kanan |
| Kena PPN | checkbox, hanya tampil saat toggle PPN aktif |
| Aksi | naikkan, turunkan, hapus (ikon dengan label aksesibel, mis. "Naikkan baris 3") |

Pada mobile, setiap baris menjadi kartu bertumpuk dengan field yang sama.

Tombol `Tambah baris` di bawah tabel. Maksimal 20 baris; pada batas, tombol dinonaktifkan dengan keterangan.

### 3.6 Pembayaran dan penandatangan (tertutup default)

Bank, nama rekening, nomor rekening (nilai awal dari Pengaturan), inisial pembuat (default `ev`), dan kode dokumen. Kode dokumen tampil baca-saja `659687/PACS/025` dengan tautan "Ubah manual".

## 4. Panel Total (sticky di bawah kolom form)

Tampil real time (tanpa debounce).

| Baris | Tampil saat |
|---|---|
| Subtotal kena PPN | PPN aktif |
| PPN 11% | PPN aktif dan ada basis |
| Tidak kena PPN | PPN aktif dan ada baris non-taxable |
| **DUE TO US** (total) | selalu |
| Terbilang | selalu, teks kecil |

Angka rata kanan, tabular. Nilai PPN tidak bisa diedit; ikon gembok kecil dan keterangan "Otomatis".

Jika PPN aktif dan tidak ada baris kena PPN: peringatan netral "Tidak ada baris kena PPN, PPN tidak ditambahkan."

## 5. Aksi Toolbar

| Aksi | Perilaku |
|---|---|
| Invoice baru | Dialog konfirmasi bila form berisi data. Tombol konfirmasi berwarna merah hanya pada langkah konfirmasi. Mengosongkan form dengan default dari Pengaturan. |
| Muat contoh | Menu: `Alpha Agro (tanpa PPN)`, `Arsanta Cafam (dengan PPN)`. Konfirmasi bila form berisi data. |
| Unduh PDF | Jika ada error validasi: gulir ke field error pertama dan tampilkan ringkasan "3 field perlu diperbaiki". Jika valid: unduh langsung. Tombol menampilkan spinner saat membuat PDF. |

Indikator draft: teks kecil `Draft tersimpan 14:32` di top bar. Jika penyimpanan gagal: `Draft tidak dapat disimpan di browser ini`.

## 6. Layar Pengaturan

Satu halaman, kartu per kelompok, tombol `Simpan pengaturan` di bawah dan `Pulihkan bawaan`.

| Kelompok | Isi |
|---|---|
| Bank default | Nama bank, nama rekening, nomor rekening |
| Dokumen | Inisial pembuat, tarif PPN (persen, default 11), ukuran kertas (`Legal`/`A4`), sisakan ruang kop surat (switch; aktif = 4 unit baris) |
| Preset biaya | Tabel: nama, tampilkan qty, harga saran, kena PPN; tambah, hapus, urutkan; `Pulihkan preset` |

Catatan: mengubah pengaturan hanya memengaruhi invoice baru dan preview kertas/kop surat.

## 7. Validasi dan Pesan

- Validasi saat blur dan saat unduh. Pesan di bawah field, teks merah, plus ikon (jangan hanya warna).
- Contoh pesan: "Nomor invoice wajib diisi", "Baris pertama Messrs wajib diisi", "Harga harus berupa angka bulat", "Maksimal 5 baris".
- Peringatan non-fatal (misalnya isi melebihi satu halaman) tampil di atas preview sebagai kotak netral dengan latar `--warn-bg`, tanpa garis kiri berwarna.

## 8. State yang Harus Dirancang

| State | Perilaku |
|---|---|
| Form kosong | Placeholder berisi data realistis (nomor kontainer, nomor sertifikat), preview menampilkan layout dengan nilai kosong |
| Memuat preview | Pertahankan preview sebelumnya, tampilkan indikator kecil "Memperbarui..." di sudut preview |
| Gagal membuat PDF | Pesan "Preview gagal dibuat" dengan tombol `Coba lagi` |
| Tanpa baris biaya | Pesan kosong pada tabel dengan tombol `Tambah baris` dan chip preset |
| Draft rusak di localStorage | Pakai default, tampilkan satu toast singkat |
| Disabled | Tombol naik pada baris pertama, turun pada baris terakhir, `Tambah baris` pada 20 baris |

## 9. Aksesibilitas

- Semua input punya `<label>` yang terhubung. Tombol ikon punya `aria-label`.
- Fokus terlihat: cincin 2 px warna aksen. Target klik minimal 32 px (36 sampai 40 px untuk kontrol utama).
- Seluruh fitur dapat dipakai dengan keyboard, termasuk input chip, menu `Muat contoh`, dan dialog (fokus terkunci dalam dialog, Esc menutup).
- Status tidak hanya lewat warna.
- `prefers-reduced-motion` dihormati; transisi 120 sampai 180 ms hanya untuk umpan balik (hover, fokus, buka-tutup).
- Perubahan total diumumkan lewat `aria-live="polite"` pada baris DUE TO US, di-debounce agar tidak berisik.

## 10. Copy

Bahasa Indonesia formal-netral, singkat, tanpa tanda seru. Istilah teknis yang sudah dipakai pengguna tetap Inggris (Preview, Draft, Download tidak dipakai; gunakan `Unduh PDF`). Tombol menyebut aksinya: `Unduh PDF`, `Tambah baris`, `Simpan pengaturan`.
