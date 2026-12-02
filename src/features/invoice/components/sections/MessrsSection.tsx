'use client';

import { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { FieldErrors } from 'react-hook-form';
import { searchMessrsMemory, type MessrsMemoryEntry } from '../../logic/messrsMemory';
import type { InvoiceDraft } from '../../types';
import { FieldError, FieldLabel, SectionCard, textareaClassName } from './FormField';

export function MessrsSection({
  value,
  memoryEntries,
  onChange,
  onBlur,
  onDeleteMemory,
  errors,
}: {
  value: string[];
  memoryEntries: MessrsMemoryEntry[];
  onChange: (next: string[]) => void;
  onBlur: () => void;
  onDeleteMemory: (id: string) => void;
  errors: FieldErrors<InvoiceDraft>;
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const textValue = value.join('\n');
  const firstLineQuery = value[0] ?? '';

  const suggestions = useMemo(
    () => searchMessrsMemory(memoryEntries, firstLineQuery, 6),
    [memoryEntries, firstLineQuery],
  );

  const firstLineError =
    errors.messrs?.message ??
    (Array.isArray(errors.messrs) ? errors.messrs.find((e) => e?.message)?.message : undefined);

  const selectEntry = (entry: MessrsMemoryEntry) => {
    onChange([...entry.lines]);
    setDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!dropdownOpen || suggestions.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && highlightedIndex >= 0) {
      const selected = suggestions[highlightedIndex];
      if (selected) {
        event.preventDefault();
        selectEntry(selected);
      }
    } else if (event.key === 'Escape') {
      setDropdownOpen(false);
      setHighlightedIndex(-1);
    }
  };

  return (
    <SectionCard
      title="2. Kepada (Messrs)"
      headerRight={
        <span className="text-[12px] text-(--muted) tabular-nums">
          Memori: {memoryEntries.length} penerima
        </span>
      }
    >
      <div
        ref={containerRef}
        className="relative"
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget as Node)) {
            setDropdownOpen(false);
            setHighlightedIndex(-1);
            onBlur();
          }
        }}
      >
        <FieldLabel htmlFor="messrs">Nama dan alamat penerima</FieldLabel>
        <textarea
          id="messrs"
          rows={4}
          value={textValue}
          role="combobox"
          aria-expanded={dropdownOpen && suggestions.length > 0}
          aria-controls="messrs-memory-listbox"
          aria-autocomplete="list"
          placeholder="CV. ALPHA AGRO INDONESIA"
          onFocus={() => {
            if (memoryEntries.length > 0) {
              setDropdownOpen(true);
            }
          }}
          onChange={(e) => {
            const lines = e.target.value.split(/\r?\n/);
            onChange(lines.length > 0 ? lines : ['']);
            setDropdownOpen(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={textareaClassName}
        />

        {dropdownOpen && suggestions.length > 0 ? (
          <ul
            id="messrs-memory-listbox"
            role="listbox"
            aria-label="Saran penerima Messrs tersimpan"
            className="absolute right-0 left-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-(--border) bg-(--surface) py-1 shadow-lg"
          >
            {suggestions.map((entry, idx) => {
              const highlighted = idx === highlightedIndex;
              const addressPreview = entry.lines.slice(1).join(', ');
              return (
                <li
                  key={entry.id}
                  role="option"
                  aria-selected={highlighted}
                  className={`flex items-start justify-between gap-2 px-3 py-2 ${
                    highlighted ? 'bg-(--bg)' : 'hover:bg-(--bg)'
                  }`}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectEntry(entry)}
                    className="flex-1 text-left focus:outline-none"
                  >
                    <span className="block text-[13px] font-semibold text-(--text)">
                      {entry.name}
                    </span>
                    {addressPreview ? (
                      <span className="block truncate text-[12px] text-(--muted)">
                        {addressPreview}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus ${entry.name} dari memori`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onDeleteMemory(entry.id)}
                    className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-(--muted) hover:text-(--danger) focus:outline-none focus-visible:ring-2 focus-visible:ring-(--accent)"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        <p className="mt-1 text-[12px] text-(--muted)">
          Maksimal 5 baris. Penerima yang diketik otomatis tersimpan untuk pemakaian berikutnya.
        </p>
        <FieldError message={firstLineError} />
      </div>
    </SectionCard>
  );
}
