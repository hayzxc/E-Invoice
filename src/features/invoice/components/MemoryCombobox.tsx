'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import type { MemoryFieldType } from '@/generated/prisma/enums';
import { deleteFieldMemoryEntry, fetchFieldMemories } from '../client/invoiceApi';
import { resolveComboboxKey } from '../logic/comboboxKeys';
import type { FieldMemoryEntry } from '../schema';
import { FieldError, FieldLabel, inputClassName, textareaClassName } from './sections/FormField';

const SEARCH_DEBOUNCE_MS = 200;
const MAX_QUERY_LENGTH = 100;

type RememberedField = 'shipper' | 'consignee' | 'destination';

/**
 * Text field with suggestions from the shared PostgreSQL directory of previously saved values.
 * Typing stays a normal react-hook-form field; picking a suggestion goes through onSelectValue.
 */
export function MemoryCombobox({
  id,
  label,
  fieldType,
  registration,
  onSelectValue,
  onSessionExpired,
  multiline = false,
  placeholder,
  error,
}: {
  id: string;
  label: string;
  fieldType: MemoryFieldType;
  registration: UseFormRegisterReturn<RememberedField>;
  onSelectValue: (value: string) => void;
  onSessionExpired: () => void;
  multiline?: boolean;
  placeholder?: string;
  error?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [items, setItems] = useState<FieldMemoryEntry[]>([]);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const listboxId = `${id}-memory-listbox`;
  const open = query !== null;
  const showList = open && items.length > 0;

  useEffect(() => {
    if (query === null) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const result = await fetchFieldMemories(fieldType, query.trim().slice(0, MAX_QUERY_LENGTH), {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      if (result.status === 'unauthenticated') {
        onSessionExpired();
      }
      setItems(result.status === 'ok' ? result.items : []);
      setHighlightedIndex(-1);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [fieldType, query, onSessionExpired]);

  const close = () => {
    setQuery(null);
    setHighlightedIndex(-1);
  };

  const select = (entry: FieldMemoryEntry) => {
    onSelectValue(entry.value);
    close();
  };

  const remove = async (entry: FieldMemoryEntry) => {
    const result = await deleteFieldMemoryEntry(entry.id);
    if (result.status === 'unauthenticated') {
      onSessionExpired();
      return;
    }
    if (result.status === 'deleted') {
      setItems((prev) => prev.filter((item) => item.id !== entry.id));
      setHighlightedIndex(-1);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const action = resolveComboboxKey(event.key, {
      open: showList,
      highlightedIndex,
      optionCount: items.length,
    });
    switch (action.type) {
      case 'highlight':
        event.preventDefault();
        setHighlightedIndex(action.index);
        return;
      case 'select': {
        const entry = items[action.index];
        if (entry) {
          event.preventDefault();
          select(entry);
        }
        return;
      }
      case 'close':
        close();
        return;
      case 'ignore':
        return;
    }
  };

  const fieldProps = {
    ...registration,
    id,
    role: 'combobox',
    autoComplete: 'off',
    placeholder,
    'aria-expanded': showList,
    'aria-controls': listboxId,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant':
      showList && highlightedIndex >= 0 ? `${listboxId}-${highlightedIndex}` : undefined,
    onFocus: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setQuery(event.currentTarget.value),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      void registration.onChange(event);
      setQuery(event.currentTarget.value);
    },
    onKeyDown: handleKeyDown,
  };

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
          close();
        }
      }}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <textarea rows={2} className={textareaClassName} {...fieldProps} />
      ) : (
        <input type="text" className={inputClassName} {...fieldProps} />
      )}

      {showList ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`Saran ${label} tersimpan`}
          className="absolute right-0 left-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-(--border) bg-(--surface) py-1 shadow-lg"
        >
          {items.map((entry, idx) => {
            const [firstLine = '', ...restLines] = entry.value.split(/\r?\n/);
            const restPreview = restLines.join(', ');
            const highlighted = idx === highlightedIndex;
            return (
              <li
                key={entry.id}
                id={`${listboxId}-${idx}`}
                role="option"
                aria-selected={highlighted}
                className={`flex items-start justify-between gap-2 px-3 py-2 ${
                  highlighted ? 'bg-(--bg)' : 'hover:bg-(--bg)'
                }`}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(entry)}
                  className="min-w-0 flex-1 text-left focus:outline-none"
                >
                  <span className="block truncate text-[13px] font-semibold text-(--text)">
                    {firstLine}
                  </span>
                  {restPreview ? (
                    <span className="block truncate text-[12px] text-(--muted)">{restPreview}</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Hapus memori ${firstLine}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void remove(entry)}
                  className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-(--muted) hover:text-(--danger) focus:outline-none focus-visible:ring-2 focus-visible:ring-(--accent)"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <FieldError message={error} />
    </div>
  );
}
