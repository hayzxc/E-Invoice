import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { getPageUser, safeNextPath } from '@/features/auth/server/guards';

export const metadata: Metadata = {
  title: 'Login — E-Invoice',
};

const SHEET_ROWS = [
  { label: 'Fumigation', width: 'w-16' },
  { label: 'Jasa Phyto', width: 'w-14' },
  { label: 'Biaya Gudang', width: 'w-12' },
  { label: 'Health Certificate', width: 'w-10' },
];

function InvoiceSheet() {
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-[21rem] rounded-[3px] bg-[var(--surface)] px-7 pt-7 pb-9 text-[var(--text)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[15px] font-bold">Invoice</p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">Prana Argentum Corporation</p>
        </div>
        <div className="mt-1 h-2 w-14 rounded-full bg-[var(--border)]" />
      </div>
      <div className="mt-6 space-y-1.5">
        <div className="h-2 w-32 rounded-full bg-[var(--border)]" />
        <div className="h-2 w-24 rounded-full bg-[var(--border)]" />
      </div>
      <ul className="mt-7 border-t border-[var(--text)]/80">
        {SHEET_ROWS.map((row) => (
          <li
            key={row.label}
            className="flex items-center justify-between border-b border-[var(--border)] py-2.5 text-[12px]"
          >
            <span>{row.label}</span>
            <span className={`h-2 rounded-full bg-[var(--border)] ${row.width}`} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between text-[12px] font-bold">
        <span>Total</span>
        <span className="h-2.5 w-20 rounded-full bg-[var(--accent)]/70" />
      </div>
    </div>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(typeof next === 'string' ? next : null);

  if (await getPageUser()) {
    redirect(nextPath);
  }

  return (
    <main className="grid min-h-screen bg-[var(--surface)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="hidden flex-col justify-between bg-[var(--accent)] p-12 text-white lg:flex">
        <div>
          <p className="text-[17px] font-bold">Prana Argentum Corporation</p>
          <p className="mt-1 text-[14px] text-white/75">Surabaya</p>
        </div>
        <div className="flex justify-center py-10">
          <InvoiceSheet />
        </div>
        <p className="max-w-[28rem] text-[15px] leading-relaxed text-white/85">
          Buat draft invoice, catat pembayaran, dan unduh PDF siap kirim dari satu tempat.
        </p>
      </section>

      <section className="flex flex-col px-6 py-10 sm:px-12">
        <p className="text-[15px] font-bold text-[var(--accent)] lg:hidden">
          Prana Argentum Corporation
        </p>
        <div className="flex flex-1 items-center justify-center py-10">
          <LoginForm nextPath={nextPath} />
        </div>
      </section>
    </main>
  );
}
