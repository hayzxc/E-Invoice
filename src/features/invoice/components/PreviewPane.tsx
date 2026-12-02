'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePDF } from '@react-pdf/renderer';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { InvoiceDocument } from '../pdf/InvoiceDocument';
import type { InvoiceView } from '../types';

export function PreviewPane({ view }: { view: InvoiceView }) {
  const documentElement = useMemo(() => InvoiceDocument({ view }), [view]);
  const [instance, updateInstance] = usePDF({ document: documentElement });
  const [lastValidUrl, setLastValidUrl] = useState<string | null>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    updateInstance(documentElement);
  }, [documentElement, updateInstance]);

  useEffect(() => {
    if (instance.url) {
      setLastValidUrl(instance.url);
    }
  }, [instance.url]);

  const activeUrl = instance.url ?? lastValidUrl;

  return (
    <div className="flex h-full flex-col gap-3">
      {view.warnings.length > 0 ? (
        <div className="space-y-1.5" role="status">
          {view.warnings.map((warning) => (
            <div
              key={warning}
              className="rounded-[6px] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn-text)]"
            >
              {warning}
            </div>
          ))}
        </div>
      ) : null}

      <div className="relative flex-1 overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface)]">
        {instance.loading ? (
          <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] text-[var(--muted)]">
            <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            <span>Memperbarui...</span>
          </div>
        ) : null}

        {instance.error ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[14px] font-medium text-[var(--text)]">Preview gagal dibuat</p>
            <button
              type="button"
              onClick={() => updateInstance(documentElement)}
              className="min-h-9 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Coba lagi
            </button>
          </div>
        ) : activeUrl ? (
          <>
            <iframe
              title="Preview PDF Invoice"
              src={activeUrl}
              className="hidden h-full min-h-[640px] w-full lg:block"
            />
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center lg:hidden">
              <p className="text-[13px] text-[var(--muted)]">
                Buka preview PDF di tab baru untuk tampilan penuh di perangkat mobile.
              </p>
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Buka preview</span>
              </a>
            </div>
          </>
        ) : (
          <div className="flex h-full min-h-[320px] items-center justify-center text-[13px] text-[var(--muted)]">
            Menyiapkan preview PDF...
          </div>
        )}
      </div>
    </div>
  );
}
