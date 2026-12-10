'use client';

import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  CONTAINER_SEAL_COLUMNS,
  CONTAINER_SEAL_MAX_LINES,
  CONTAINER_SEAL_ROWS_PER_COLUMN,
  containerSealEntries,
  containerSealLineLimit,
  joinContainerSealEntries,
  splitContainerSealInput,
} from '../logic/containerSeal';

const SEPARATORS = /[\r\n,;\t]/;
const chipClassName =
  'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[12px] font-medium tabular-nums';

/**
 * Container / seal numbers as cards: Enter, a comma or a semicolon turns what was typed into a
 * card, and a pasted list (a spreadsheet column, comma-separated text) becomes one card per entry.
 * Clicking a card edits it in place. The value stays the stored text, one entry per line, so the
 * PDF, its grid and older invoices are unaffected.
 */
export function ContainerSealInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const entries = containerSealEntries(value);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Set once an edit has ended, so the blur that follows Enter or Escape does not end it again.
  const editEnded = useRef(false);
  const limit = containerSealLineLimit(entries.length);
  const full = entries.length >= CONTAINER_SEAL_MAX_LINES;

  const save = (next: string[]) => onChange(joinContainerSealEntries(next));

  const addDraft = (raw: string) => {
    const added = splitContainerSealInput(raw);
    if (added.length > 0) {
      save([...entries, ...added]);
    }
    setDraft('');
  };

  const startEdit = (index: number, text: string) => {
    editEnded.current = false;
    setEditing({ index, text });
  };

  const endEdit = (apply: boolean) => {
    if (!editing || editEnded.current) return;
    editEnded.current = true;
    if (apply) {
      // An edited card may become several (a comma typed inside it) or none (emptied).
      save([
        ...entries.slice(0, editing.index),
        ...splitContainerSealInput(editing.text),
        ...entries.slice(editing.index + 1),
      ]);
    }
    setEditing(null);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
      event.preventDefault();
      addDraft(draft);
    } else if (event.key === 'Backspace' && draft === '' && entries.length > 0) {
      event.preventDefault();
      save(entries.slice(0, -1));
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (SEPARATORS.test(pasted)) {
      event.preventDefault();
      addDraft(`${draft}${pasted}`);
    }
  };

  const handleEditKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      endEdit(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      endEdit(false);
    }
  };

  return (
    <div>
      <div
        className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-[var(--accent)]"
        onClick={(event) => {
          if (event.target === event.currentTarget) inputRef.current?.focus();
        }}
      >
        {entries.map((entry, index) =>
          editing?.index === index ? (
            <input
              key={`edit-${index}`}
              type="text"
              autoFocus
              value={editing.text}
              size={Math.max(editing.text.length, 8)}
              aria-label={`Ubah kontainer ${index + 1}`}
              onChange={(event) => setEditing({ index, text: event.target.value })}
              onKeyDown={handleEditKeyDown}
              onBlur={() => endEdit(true)}
              className="rounded border border-[var(--accent)] bg-[var(--surface)] px-2 py-0.5 text-[12px] font-medium text-[var(--text)] tabular-nums focus:outline-none"
            />
          ) : (
            <span
              key={`${index}-${entry}`}
              title={entry.length > limit ? `Maksimal ${limit} karakter per kontainer` : undefined}
              className={`${chipClassName} ${
                entry.length > limit
                  ? 'border-[var(--danger)] bg-[var(--surface)] text-[var(--danger)]'
                  : 'border-transparent bg-[var(--bg)] text-[var(--text)]'
              }`}
            >
              <button
                type="button"
                onClick={() => startEdit(index, entry)}
                aria-label={`Ubah kontainer ${entry}`}
                className="rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                {entry}
              </button>
              <button
                type="button"
                onClick={() => save(entries.filter((_, i) => i !== index))}
                aria-label={`Hapus kontainer ${entry}`}
                className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--muted)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ),
        )}
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={draft}
          disabled={full}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={() => addDraft(draft)}
          placeholder={
            entries.length === 0 ? 'TLLU4037508/0097846 (Enter / koma / tempel dari Excel)' : ''
          }
          className="min-w-[160px] flex-1 bg-transparent text-[13px] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none disabled:cursor-not-allowed"
        />
      </div>
      {entries.length > 0 ? (
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          {entries.length} kontainer
          {entries.length > CONTAINER_SEAL_ROWS_PER_COLUMN
            ? ` · dicetak ${CONTAINER_SEAL_COLUMNS} kolom di PDF, maks ${limit} karakter per kontainer`
            : ''}
          {full ? ` · batas ${CONTAINER_SEAL_MAX_LINES} kontainer tercapai` : ''}
        </p>
      ) : null}
    </div>
  );
}
