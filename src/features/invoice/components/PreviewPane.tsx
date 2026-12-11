'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePDF } from '@react-pdf/renderer';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { InvoiceDocument } from '../pdf/InvoiceDocument';
import type { InvoiceView } from '../types';

type Frames = { shown: string | null; pending: string | null };

// Tailwind's lg breakpoint: the iframes are only displayed from here on (`hidden lg:block`).
const FRAMES_VISIBLE_QUERY = '(min-width: 1024px)';
const PAINT_DELAY_MS = 150;
const LOAD_FALLBACK_MS = 3000;

export function PreviewPane({ view, toolbar }: { view: InvoiceView; toolbar?: ReactNode }) {
  // A new view object with identical content must not re-render the PDF.
  const viewKey = useMemo(() => JSON.stringify(view), [view]);
  const [stable, setStable] = useState({ key: viewKey, view });
  if (stable.key !== viewKey) {
    setStable({ key: viewKey, view });
  }
  const stableView = stable.view;

  const documentElement = useMemo(() => InvoiceDocument({ view: stableView }), [stableView]);
  const [instance, updateInstance] = usePDF({ document: documentElement });
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    updateInstance(documentElement);
  }, [documentElement, updateInstance]);

  // Double buffering: the shown PDF stays on screen while the next one loads in a hidden frame
  // and only replaces it once loaded, so typing never flashes a blank viewer. These blob URLs are
  // owned here, because usePDF revokes its own URL as soon as the next render finishes.
  const [frames, setFrames] = useState<Frames>({ shown: null, pending: null });
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!instance.blob) {
      return;
    }
    const url = URL.createObjectURL(instance.blob);
    // Below lg the frames are not displayed (only an "open in new tab" link), so there is nothing
    // to hide a reload behind and a hidden frame might never fire load: swap at once.
    const framesVisible = window.matchMedia(FRAMES_VISIBLE_QUERY).matches;
    setFrames((prev) =>
      !prev.shown || !framesVisible
        ? { shown: url, pending: null }
        : { shown: prev.shown, pending: url },
    );
  }, [instance.blob]);

  // Promote a little after the hidden frame reports load, so the viewer has painted the page.
  // If load never fires (e.g. the browser downloads PDFs instead of showing them), promote anyway.
  useEffect(() => {
    const pending = frames.pending;
    if (!pending) {
      return;
    }
    const delay = loadedUrl === pending ? PAINT_DELAY_MS : LOAD_FALLBACK_MS;
    const timer = window.setTimeout(() => {
      setFrames((prev) => (prev.pending === pending ? { shown: pending, pending: null } : prev));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [frames.pending, loadedUrl]);

  // Revokes every URL that left the frames, and all of them on unmount.
  const ownedRef = useRef<Frames>({ shown: null, pending: null });
  useEffect(() => {
    const previous = ownedRef.current;
    for (const url of [previous.shown, previous.pending]) {
      if (url && url !== frames.shown && url !== frames.pending) {
        URL.revokeObjectURL(url);
      }
    }
    ownedRef.current = frames;
  }, [frames]);
  useEffect(
    () => () => {
      const { shown, pending } = ownedRef.current;
      if (shown) URL.revokeObjectURL(shown);
      if (pending) URL.revokeObjectURL(pending);
      ownedRef.current = { shown: null, pending: null };
    },
    [],
  );

  const latestUrl = frames.pending ?? frames.shown;
  const updating = instance.loading || frames.pending !== null;

  return (
    <div className="flex h-full flex-col gap-3">
      {toolbar}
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
        {updating && frames.shown ? (
          <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] text-[var(--muted)]">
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
        ) : frames.shown ? (
          <>
            <div className="relative hidden h-full min-h-[640px] w-full lg:block">
              {/* Keyed by URL: the loaded frame keeps its DOM node when promoted, so it never
                  reloads; only its styling changes from hidden to shown. */}
              {[frames.shown, frames.pending].map((url) => {
                if (!url) {
                  return null;
                }
                const isShown = url === frames.shown;
                return (
                  <iframe
                    key={url}
                    title={isShown ? 'Preview PDF Invoice' : 'Preview PDF Invoice (memuat)'}
                    aria-hidden={isShown ? undefined : true}
                    tabIndex={isShown ? undefined : -1}
                    src={url}
                    onLoad={isShown ? undefined : () => setLoadedUrl(url)}
                    className={
                      isShown
                        ? 'absolute inset-0 z-0 h-full w-full'
                        : 'pointer-events-none absolute inset-0 z-10 h-full w-full opacity-0'
                    }
                  />
                );
              })}
            </div>
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center lg:hidden">
              <p className="text-[13px] text-[var(--muted)]">
                Buka preview PDF di tab baru untuk tampilan penuh di perangkat mobile.
              </p>
              <a
                href={latestUrl ?? undefined}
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
