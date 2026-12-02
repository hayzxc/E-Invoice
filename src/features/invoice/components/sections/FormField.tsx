'use client';

import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight } from 'lucide-react';

export const inputClassName =
  'min-h-9 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[14px] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

export const textareaClassName =
  'w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[14px] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

export function FieldError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p className="mt-1 flex items-center gap-1 text-[12px] text-[var(--danger)]" role="alert">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[13px] font-medium text-[var(--text)]">
      {children}
    </label>
  );
}

export function SectionCard({
  title,
  defaultOpen = true,
  collapsible = false,
  headerRight,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  collapsible?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex min-h-11 items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            className="flex items-center gap-2 text-left text-[14px] font-semibold text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
          >
            {open ? (
              <ChevronDown className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            )}
            <span>{title}</span>
          </button>
        ) : (
          <h2 className="text-[14px] font-semibold text-[var(--text)]">{title}</h2>
        )}
        {headerRight}
      </div>
      {open ? <div className="space-y-3.5 p-4">{children}</div> : null}
    </section>
  );
}
