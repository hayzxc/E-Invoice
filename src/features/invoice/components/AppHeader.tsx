'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LogOut,
  Package,
  Settings,
  UserRound,
} from 'lucide-react';

export function AppHeader({
  activePage,
  statusText,
  userDisplayName,
  viewerOnly = false,
}: {
  activePage: 'invoice' | 'pallets' | 'pencatatan' | 'settings';
  statusText?: string;
  userDisplayName: string;
  /** A read-only account: only the Pencatatan tab exists for it. */
  viewerOnly?: boolean;
}) {
  const router = useRouter();
  const [logoutState, setLogoutState] = useState<'idle' | 'pending' | 'failed'>('idle');

  const handleLogout = async () => {
    setLogoutState('pending');
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (!res.ok) {
        setLogoutState('failed');
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      setLogoutState('failed');
    }
  };

  const navItemClass = (isActive: boolean) =>
    `inline-flex min-h-10 items-center gap-2 rounded-[8px] border px-4 text-[14px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
      isActive
        ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]/50 hover:bg-[#e8f4f8] hover:text-[var(--accent)]'
    }`;

  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex min-h-14 max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        <div className="flex flex-wrap items-center gap-5">
          <Link
            href={viewerOnly ? '/pencatatan' : '/'}
            className="flex items-center gap-2 rounded text-[15px] font-bold text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <FileText className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <span>E-Invoice</span>
          </Link>

          <nav aria-label="Navigasi utama" className="flex flex-wrap items-center gap-2">
            {viewerOnly ? null : (
              <>
                <Link href="/" className={navItemClass(activePage === 'invoice')}>
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  <span>Invoice Fumigasi</span>
                </Link>
                <Link href="/pallets" className={navItemClass(activePage === 'pallets')}>
                  <Package className="h-4 w-4" aria-hidden="true" />
                  <span>Invoice Pallet</span>
                </Link>
              </>
            )}
            <Link href="/pencatatan" className={navItemClass(activePage === 'pencatatan')}>
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              <span>Pencatatan</span>
            </Link>
            {viewerOnly ? null : (
              <Link href="/settings" className={navItemClass(activePage === 'settings')}>
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>Pengaturan</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {statusText ? (
            <div
              className="text-[12px] font-medium text-[var(--muted)] tabular-nums"
              aria-live="polite"
            >
              {statusText}
            </div>
          ) : null}
          {logoutState === 'failed' ? (
            <span role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              Gagal logout. Coba lagi.
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text)]">
            <UserRound className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            <span>{userDisplayName}</span>
            {viewerOnly ? (
              <span className="rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                Hanya lihat
              </span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={logoutState === 'pending'}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] hover:border-[var(--danger)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
}
