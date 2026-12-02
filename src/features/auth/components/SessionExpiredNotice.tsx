import Link from 'next/link';
import { SESSION_EXPIRED_MESSAGE } from '../messages';

// Logging in from a new tab keeps this tab's in-memory form (and revision session) intact;
// the fresh HttpOnly cookie is shared, so the user can simply retry here afterwards.
export function SessionExpiredNotice() {
  return (
    <div
      role="alert"
      className="border-b border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2 text-center text-[13px] text-[var(--danger)]"
    >
      <span>{SESSION_EXPIRED_MESSAGE} </span>
      <Link
        href="/login"
        target="_blank"
        rel="noopener"
        className="font-semibold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--danger)]"
      >
        Login ulang di tab baru
      </Link>
      <span>, lalu ulangi aksi di halaman ini. Isian form tidak hilang.</span>
    </div>
  );
}
