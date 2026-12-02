'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

export function CertificateNumbersInput({
  id,
  value,
  onChange,
  maxItems = 10,
}: {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  maxItems?: number;
}) {
  const [inputValue, setInputValue] = useState('');

  const addTokens = (raw: string) => {
    const tokens = raw
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) {
      return;
    }
    const next = [...value];
    for (const token of tokens) {
      if (next.length >= maxItems) {
        break;
      }
      next.push(token.slice(0, 20));
    }
    onChange(next);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      if (inputValue.trim()) {
        addTokens(inputValue);
        setInputValue('');
      }
    } else if (event.key === 'Backspace' && inputValue === '' && value.length > 0) {
      event.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (/[\s,]/.test(pasted)) {
      event.preventDefault();
      addTokens(pasted);
      setInputValue('');
    }
  };

  const handleBlur = () => {
    if (inputValue.trim()) {
      addTokens(inputValue);
      setInputValue('');
    }
  };

  const removeAt = (index: number) => {
    onChange(value.filter((_, idx) => idx !== index));
  };

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-[var(--accent)]">
      {value.map((num, idx) => (
        <span
          key={`${num}-${idx}`}
          className="inline-flex items-center gap-1 rounded bg-[var(--bg)] px-2 py-0.5 text-[12px] font-medium text-[var(--text)] tabular-nums"
        >
          <span>{num}</span>
          <button
            type="button"
            onClick={() => removeAt(idx)}
            aria-label={`Hapus nomor sertifikat ${num}`}
            className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--muted)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        id={id}
        type="text"
        value={inputValue}
        disabled={value.length >= maxItems}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleBlur}
        placeholder={value.length === 0 ? '0100839, 0058357 (Enter / koma)' : ''}
        className="min-w-[140px] flex-1 bg-transparent text-[13px] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none disabled:cursor-not-allowed"
      />
    </div>
  );
}
