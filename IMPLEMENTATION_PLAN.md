# Implementation Plan: E-Invoice Website (Phase 1)

## 1. Specification & Repository Audit

- **Authoritative sources inspected:**
  - `.docs/00_README.md`
  - `.docs/01_PRD.md`
  - `.docs/02_TEMPLATE_SPEC.md`
  - `.docs/03_BUSINESS_RULES.md`
  - `.docs/04_ARCHITECTURE.md`
  - `.docs/05_UI_UX.md`
  - `.rules/agents.md`
  - `.rules/AGENTS_RULES_PROJECTS.md`
- **Notes on prompt references:**
  - `ANTIGRAVITY_EINVOICE_IMPLEMENTATION_PROMPT.md` is not present in the repository; execution follows the user prompt, `.docs/*`, and `.rules/*`.
  - `.docs/02_TEMPLATE_SPEC.md` and `.docs/05_UI_UX.md` are both present in `.docs/`.
  - Original `.xlsx` template files are not in the repository; all column widths, field maps, formatting rules, and sample data are taken verbatim from `.docs/02_TEMPLATE_SPEC.md` and `.docs/03_BUSINESS_RULES.md`.
- **Scope:** Phase 1 only (client-side Next.js App Router application, `localStorage` persistence, live PDF preview and download via `@react-pdf/renderer`). Phase 2 features (PostgreSQL/Prisma, history, customer directory, auth) are excluded.

## 2. Dependencies

Core dependencies per `.docs/04_ARCHITECTURE.md`:

- `next`, `react`, `react-dom`
- `typescript`, `@types/react`, `@types/react-dom`, `@types/node`
- `tailwindcss`, `@tailwindcss/postcss` (or Tailwind v4/v3 per `create-next-app` / Next.js setup)
- `react-hook-form`, `zod`, `@hookform/resolvers`
- `@react-pdf/renderer`
- `lucide-react`
- Dev/test/lint: `vitest`, `@vitejs/plugin-react` (if needed), `eslint`, `eslint-config-next`, `typescript-eslint`, `prettier`
- Assets: `public/fonts/Carlito-Regular.ttf`, `public/fonts/Carlito-Bold.ttf` (OFL-licensed Carlito font matching Calibri metrics).

## 3. Implementation Steps & File Mapping

1. **T1 — Project Initialization & Tooling**
   - `package.json`, `tsconfig.json` (`strict: true`), `next.config.ts`, `eslint.config.mjs`, `.prettierrc`, `vitest.config.ts`
   - `src/app/layout.tsx`, `src/app/globals.css` (design tokens from `05_UI_UX.md` + `IBM Plex Sans`)
   - `public/fonts/Carlito-Regular.ttf`, `public/fonts/Carlito-Bold.ttf`

2. **T2 — Domain Types, Constants, Schema, Defaults, Presets, Samples**
   - `src/features/invoice/types.ts`
   - `src/features/invoice/constants.ts`
   - `src/features/invoice/schema.ts` + `src/features/invoice/schema.test.ts`
   - `src/features/invoice/presets.ts`
   - `src/features/invoice/defaults.ts`
   - `src/features/invoice/samples.ts`

3. **T3–T6 — Pure Business Logic & Tests**
   - `src/features/invoice/logic/money.ts` + `money.test.ts`
   - `src/features/invoice/logic/totals.ts` + `totals.test.ts` (C1–C13 + 200-invoice property test)
   - `src/features/invoice/logic/terbilang.ts` + `terbilang.test.ts` (all Section 10.2 vectors)
   - `src/features/invoice/logic/dates.ts` + `dates.test.ts` (TZ-independent `Asia/Jakarta` & `America/Los_Angeles`)
   - `src/features/invoice/logic/formatRupiah.ts` + `formatRupiah.test.ts`
   - `src/features/invoice/logic/codes.ts` + `codes.test.ts` (all Section 10.3 vectors)
   - `src/features/invoice/logic/viewModel.ts` + `viewModel.test.ts` (Alpha & Arsanta snapshots, PPN off test, warnings)

4. **T7 — PDF Renderer**
   - `src/features/invoice/pdf/columns.ts` (A–L percentage widths & `Row`/`Cell` helpers)
   - `src/features/invoice/pdf/fonts.ts` (Carlito registration + hyphenation disable)
   - `src/features/invoice/pdf/InvoiceDocument.tsx` (pure renderer consuming `InvoiceView`)

5. **T8–T12 — Storage, UI Components, Pages & Accessibility**
   - `src/features/invoice/storage/draftStorage.ts`
   - `src/features/invoice/storage/settingsStorage.ts`
   - `src/features/invoice/components/AppHeader.tsx`
   - `src/features/invoice/components/CertificateNumbersInput.tsx`
   - `src/features/invoice/components/sections/HeaderSection.tsx`
   - `src/features/invoice/components/sections/MessrsSection.tsx`
   - `src/features/invoice/components/sections/ShippingSection.tsx`
   - `src/features/invoice/components/sections/FumigationSection.tsx`
   - `src/features/invoice/components/sections/PaymentSection.tsx`
   - `src/features/invoice/components/PpnToggle.tsx`
   - `src/features/invoice/components/LineItemsEditor.tsx`
   - `src/features/invoice/components/TotalsPanel.tsx`
   - `src/features/invoice/components/PreviewPane.tsx` (dynamic `ssr: false`, `usePDF`, debounced 500 ms, mobile fallback)
   - `src/features/invoice/components/ConfirmDialog.tsx` (accessible modal with focus trap & Esc)
   - `src/features/invoice/components/InvoiceEditor.tsx`
   - `src/app/page.tsx`
   - `src/app/settings/page.tsx`

6. **Verification & Documentation**
   - `README.md`
   - Run `vitest run`, `tsc --noEmit`, `npm run lint`, `npx prettier --check`, `npm run build`

## 4. Potential Blockers / Risks

- **Font availability:** Need `Carlito-Regular.ttf` and `Carlito-Bold.ttf` locally in `public/fonts/`. If network download is unavailable, check local system fonts or npm font packages (e.g., `@fontsource/carlito` or Google Fonts / GitHub release).
- **Next.js + `@react-pdf/renderer` SSR bundling:** `@react-pdf/renderer` must only run client-side (`dynamic(..., { ssr: false })`) and `next.config.ts` may need `serverExternalPackages` / webpack canvas alias if Next.js inspects it during build.
