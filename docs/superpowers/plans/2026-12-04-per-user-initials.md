# Inisial Pembuat per User Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inisial pembuat di draft baru terisi dari akun yang login (diisi sendiri di Pengaturan, atau 2 huruf pertama username bila kosong).

**Architecture:** Kolom nullable `User.preparerInitials`. Server Component halaman editor/settings membaca nilai itu lewat service kecil dan meneruskannya sebagai prop. Editor menimpa `settings.defaultPreparerInitials` dengan inisial efektif sebelum membuat draft kosong. Pengaturan menyimpan "Inisial saya" lewat `PATCH /api/auth/profile`. `AuthenticatedUser` sengaja TIDAK diubah (16 file test/route bergantung padanya).

**Tech Stack:** Next.js 15 App Router, Prisma 7 (PostgreSQL), zod 3, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-per-user-initials-design.md`

## Global Constraints

- Inisial maksimal 10 karakter (sama dengan `preparerInitials` di `src/features/invoice/schema.ts:150`).
- Inisial otomatis = 2 karakter pertama username, huruf kecil. Contoh: `eva` → `ev`, `hari` → `ha`.
- Nilai tersimpan di-trim; string kosong setelah trim disimpan sebagai `null` (= kembali ke otomatis).
- Teks UI berbahasa Indonesia.
- Invoice tersimpan dan draft yang sedang berjalan di localStorage tidak diubah.

## Review Focus

1. Draft lama di localStorage (milik user lain di browser yang sama) tetap dipakai apa adanya — hanya draft *baru* ("Invoice baru", atau draft rusak/tidak ada) yang memakai inisial akun. Dipastikan oleh Task 3 Step 1 (override hanya ke `settings` yang diberikan ke pembuat draft kosong).
2. Input hanya spasi → disimpan `null`, bukan `"   "`. Test di Task 1.
3. Input > 10 karakter → 400 dari route, pesan Indonesia. Test di Task 2.
4. PATCH lintas-origin → 403 (lewat `requireAuthenticatedUser`). Test di Task 2.
5. Username 1 karakter → inisial otomatis 1 karakter, tidak error. Test di Task 1.

---

### Task 1: Logika inisial efektif + skema input

**Files:**
- Create: `src/features/auth/profile.ts`
- Test: `src/features/auth/profile.test.ts`

**Interfaces:**
- Produces:
  - `autoInitials(username: string): string`
  - `effectivePreparerInitials(saved: string | null, username: string): string`
  - `preparerInitialsInputSchema` — zod: `z.object({ preparerInitials: z.string() })` yang di-transform ke `string | null` (trim; kosong → `null`; > 10 karakter → error `'Inisial maksimal 10 karakter'`).

- [ ] **Step 1: Tulis test gagal**

```ts
describe('autoInitials', () => {
  it('takes the first two letters in lowercase', () => {
    expect(autoInitials('eva')).toBe('ev');
    expect(autoInitials('Hari')).toBe('ha');
  });
  it('handles a one-letter username', () => expect(autoInitials('x')).toBe('x'));
});
describe('effectivePreparerInitials', () => {
  it('prefers the saved value', () => expect(effectivePreparerInitials('hr', 'hari')).toBe('hr'));
  it('falls back to the username', () => expect(effectivePreparerInitials(null, 'dila')).toBe('di'));
});
describe('preparerInitialsInputSchema', () => {
  it('trims', () => expect(preparerInitialsInputSchema.parse({ preparerInitials: ' dl ' })).toEqual({ preparerInitials: 'dl' }));
  it('maps blank to null', () => expect(preparerInitialsInputSchema.parse({ preparerInitials: '   ' })).toEqual({ preparerInitials: null }));
  it('rejects more than 10 chars', () => expect(preparerInitialsInputSchema.safeParse({ preparerInitials: 'abcdefghijk' }).success).toBe(false));
});
```

- [ ] **Step 2:** `npx vitest run src/features/auth/profile.test.ts` → FAIL (module tidak ada).
- [ ] **Step 3:** Implementasi di `src/features/auth/profile.ts`. Cek panjang setelah trim.
- [ ] **Step 4:** Jalankan ulang → PASS.
- [ ] **Step 5:** Commit `feat(auth): derive preparer initials from profile or username`.

### Task 2: Kolom DB, service, dan route PATCH

**Files:**
- Modify: `prisma/schema.prisma` (model `User`: tambah `preparerInitials String?`)
- Create: `prisma/migrations/20261204000000_add_user_preparer_initials/migration.sql` — `ALTER TABLE "User" ADD COLUMN "preparerInitials" TEXT;`
- Create: `src/features/auth/server/profileService.ts`
- Create: `src/app/api/auth/profile/route.ts`
- Test: `src/app/api/auth/profile/route.test.ts` (pola mock seperti `src/app/api/auth/me/route.test.ts`)

**Interfaces:**
- Consumes: `preparerInitialsInputSchema`, `effectivePreparerInitials` (Task 1); `requireAuthenticatedUser` (`src/features/auth/server/guards.ts`).
- Produces:
  - `getSavedPreparerInitials(db: PrismaClient, userId: string): Promise<string | null>`
  - `setSavedPreparerInitials(db: PrismaClient, userId: string, value: string | null): Promise<void>`
  - `PATCH /api/auth/profile` body `{ preparerInitials: string }` → 200 `{ preparerInitials: string | null, effectiveInitials: string }`; 400 `{ error: 'Inisial maksimal 10 karakter' }` / `{ error: 'Input tidak valid.' }`; 401/403 dari guard; 503 `{ error: 'Gagal menyimpan inisial.' }` bila service throw.

- [ ] **Step 1:** Ubah schema + tulis migration SQL; jalankan `npx prisma generate` → sukses, `preparerInitials` ada di tipe `User`.
- [ ] **Step 2: Tulis test route gagal** (mock `authenticateSessionToken` dan `profileService`):
  - valid `{ preparerInitials: 'hr' }` user `hari` → 200, `{ preparerInitials: 'hr', effectiveInitials: 'hr' }`, `setSavedPreparerInitials` dipanggil dengan `('u1', 'hr')` (argumen kedua & ketiga).
  - `{ preparerInitials: '  ' }` user `dila` → 200, `{ preparerInitials: null, effectiveInitials: 'di' }`.
  - `'abcdefghijk'` → 400, service tidak dipanggil.
  - body bukan JSON → 400.
  - header `origin: http://evil.test` → 403 (lihat cara test origin di test route lain yang memakai `assertSameOrigin`).
  - sesi tidak valid → 401.
- [ ] **Step 3:** `npx vitest run src/app/api/auth/profile` → FAIL.
- [ ] **Step 4:** Implementasi service (`db.user.findUnique({ select: { preparerInitials: true } })`, `db.user.update`) dan route (pola error seperti `src/app/api/field-memories/[id]/route.ts`).
- [ ] **Step 5:** Jalankan ulang → PASS. `npm run typecheck` → bersih.
- [ ] **Step 6:** Commit `feat(auth): store preparer initials per user`.

### Task 3: Editor & Pengaturan memakai inisial akun

**Files:**
- Modify: `src/app/page.tsx`, `src/app/pallets/page.tsx`, `src/app/settings/page.tsx`
- Modify: `src/features/invoice/components/InvoiceEditor.tsx`
- Modify: `src/features/invoice/components/SettingsView.tsx:425-441`
- Create: `src/features/auth/client/profileApi.ts`
- Test: `src/features/auth/client/profileApi.test.ts` (pola seperti `src/features/invoice/client/invoiceApi.test.ts`)

**Interfaces:**
- Consumes: `getSavedPreparerInitials`, `effectivePreparerInitials`, `autoInitials`, `PATCH /api/auth/profile`.
- Produces:
  - `InvoiceEditor` prop baru `preparerInitials: string` (inisial efektif).
  - `SettingsView` props baru `savedPreparerInitials: string | null`, `autoPreparerInitials: string`.
  - `saveMyPreparerInitials(value: string): Promise<{ status: 'ok'; preparerInitials: string | null } | { status: 'invalid'; message: string } | { status: 'failed' } | { status: 'unauthenticated' }>`

- [ ] **Step 1: Editor.** Halaman `/` dan `/pallets` memanggil `getSavedPreparerInitials(prisma, user.id)` lalu meneruskan `effectivePreparerInitials(saved, user.username)`. Di `InvoiceEditor`, setiap pemanggilan `createEmptyDraft`/`createEmptyPalletsDraft`/`loadDraft` (baris ~149, ~246, ~362) memakai `{ ...settings, defaultPreparerInitials: preparerInitials }`. Draft localStorage yang valid tidak disentuh (`loadDraft` hanya memakai settings untuk draft kosong).
- [ ] **Step 2: Test client gagal** untuk `saveMyPreparerInitials`: 200 → `ok` dengan nilai; 400 → `invalid` dengan `error` server; 401 → `unauthenticated`; fetch throw → `failed`. Jalankan → FAIL.
- [ ] **Step 3:** Implementasi `profileApi.ts` (`fetch('/api/auth/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body })`, parse dengan zod). Jalankan → PASS.
- [ ] **Step 4: Pengaturan.** Ganti isian "Inisial pembuat" dengan "Inisial saya" (state lokal diinisialisasi dari `savedPreparerInitials ?? ''`, `placeholder={autoPreparerInitials}`, `maxLength={10}`, teks bantu kecil: "Kosongkan untuk memakai inisial otomatis dari username."). `handleSave` menjadi async: bila nilainya berubah dari yang tersimpan, panggil `saveMyPreparerInitials` terlebih dahulu; `invalid`/`failed` → tampilkan pesan di `statusMessage`; `unauthenticated` → `'Sesi login berakhir. Silakan login ulang.'`. `handleRestoreDefaults` tidak mengubah inisial akun.
- [ ] **Step 5:** `npm run typecheck && npm run lint && npm test` → semua lolos.
- [ ] **Step 6: Cek manual** dengan `npm run dev`: login sebagai satu user, isi "Inisial saya" `hr`, simpan, klik "Invoice baru" → kolom inisial `hr`; kosongkan lalu simpan → invoice baru memakai 2 huruf username.
- [ ] **Step 7:** Commit `feat(invoice): prefill preparer initials from the signed-in user`.
