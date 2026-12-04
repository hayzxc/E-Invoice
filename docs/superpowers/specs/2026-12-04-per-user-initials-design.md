# Inisial pembuat per user — desain singkat

## Tujuan
Inisial pembuat di invoice baru terisi otomatis sesuai akun yang login (4 akun: eva, hari, ana, dila),
tidak lagi bergantung pada pengaturan browser. Contoh target: eva → `ev`, hari → `hr`, ana → `an`, dila → `dl`.

## Bukan tujuan
- Pengaturan lain per user (bank, penandatang, PPN, kertas, preset) — tetap seperti sekarang.
- Halaman manajemen user untuk admin.
- Mengubah inisial pada invoice tersimpan atau draft yang sedang dikerjakan.

## Approaches
1. **Kolom `preparerInitials` di tabel `User` (dipilih).** Ikut akun di komputer mana pun.
2. localStorage per username — ditolak: tidak ikut akun saat pindah komputer.
3. Kolom JSON preferensi user generik — ditolak: berlebihan, kebutuhan hanya inisial.

## Desain
- **Database:** kolom `User.preparerInitials String?` (nullable), migrasi Prisma baru.
- **Inisial efektif:** `preparerInitials` jika terisi; jika kosong → 2 huruf pertama username login (huruf kecil).
  Contoh: username `eva` → `ev`, `hari` → `ha` (Hari perlu mengisi `hr` sekali).
- **API:** `/api/auth/me` mengembalikan `preparerInitials` (nilai tersimpan, boleh null) dan inisial efektif.
  Endpoint baru untuk user mengubah inisialnya sendiri (PATCH, dilindungi sesi + CSRF seperti route lain).
  Validasi: maks 10 karakter (sama dengan schema invoice); string kosong = kembali ke otomatis.
- **Pengaturan:** isian "Inisial pembuat" (localStorage) diganti "Inisial saya" yang menyimpan ke akun.
  Placeholder menampilkan inisial otomatis bila kosong.
- **Draft baru:** `preparerInitials` draft diisi dari inisial efektif user login, bukan dari
  `settings.defaultPreparerInitials`. Kolom tetap bisa diubah manual per invoice.
- `defaultPreparerInitials` di AppSettings tidak lagi dipakai untuk draft baru (field lama di localStorage diabaikan, tidak merusak parsing).

## Diserahkan ke builder
Nama endpoint, letak helper inisial efektif, dan bentuk state di client.
