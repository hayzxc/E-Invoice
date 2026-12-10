'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  FolderOpen,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { FieldErrors } from 'react-hook-form';
import { formatPphRateLabel } from '../logic/codes';
import { formatAccountingNumber } from '../logic/formatRupiah';
import { lineAmount } from '../logic/money';
import { formatQuantityInput, parseQuantityInput, sanitizeQuantityText } from '../logic/quantity';
import {
  MAX_INVOICE_LINES,
  buildLineFromPreset,
  findMatchingPreset,
  isLineMatchingPreset,
  isPresetActiveInLines,
  togglePresetLine,
  type ConsignmentSyncInput,
} from '../logic/presetLines';
import type {
  ChargePreset,
  InvoiceDraft,
  InvoiceLine,
  InvoiceTemplateType,
  SavedFeeTemplate,
} from '../types';
import { PpnToggle } from './PpnToggle';
import { FieldError, FieldLabel, SectionCard, inputClassName } from './sections/FormField';

function PriceInput({
  id,
  value,
  onChange,
  ariaLabel,
}: {
  id: string;
  value: number;
  onChange: (next: number) => void;
  ariaLabel: string;
}) {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState(String(value));

  const displayValue = focused ? rawText : formatAccountingNumber(value);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={displayValue}
      onFocus={() => {
        setFocused(true);
        setRawText(value === 0 ? '' : String(value));
      }}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^0-9-]/g, '');
        setRawText(cleaned);
        if (cleaned === '' || cleaned === '-') {
          onChange(0);
          return;
        }
        const parsed = Number.parseInt(cleaned, 10);
        if (!Number.isNaN(parsed)) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number.parseInt(rawText, 10);
        if (Number.isNaN(parsed)) {
          onChange(0);
          setRawText('0');
        } else {
          onChange(parsed);
          setRawText(String(parsed));
        }
      }}
      className={`${inputClassName} text-right tabular-nums`}
    />
  );
}

function QuantityInput({
  value,
  onChange,
  onClear,
  ariaLabel,
}: {
  value: number;
  onChange: (next: number) => void;
  onClear: () => void;
  ariaLabel: string;
}) {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState(formatQuantityInput(value));

  const displayValue = focused ? rawText : formatQuantityInput(value);

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={displayValue}
      onFocus={() => {
        setFocused(true);
        setRawText(formatQuantityInput(value));
      }}
      onChange={(e) => {
        const text = sanitizeQuantityText(e.target.value);
        setRawText(text);
        const parsed = parseQuantityInput(text);
        if (parsed !== null) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseQuantityInput(rawText);
        if (parsed === null) {
          onClear();
        } else {
          onChange(parsed);
        }
      }}
      className="min-h-8 w-24 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 text-center text-[13px] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    />
  );
}

export function LineItemsEditor({
  templateType = 'fumigation',
  ourFeeTitle = '',
  onChangeOurFeeTitle,
  lines,
  presets,
  consignment,
  ppnEnabled,
  ppnRateBps,
  pphEnabled = false,
  pphRateBps = 200,
  errors,
  onPpnToggle,
  onPphToggle,
  onChangeLines,
  onSavePreset,
  savedFeeTemplates = [],
  savedFeeTemplatesLoadState = 'ready',
  onRetryLoadFeeTemplates,
  suggestedTemplateName = '',
  onSaveFeeTemplate,
  onApplyFeeTemplate,
  onDeleteFeeTemplate,
}: {
  templateType?: InvoiceTemplateType;
  ourFeeTitle?: string;
  onChangeOurFeeTitle?: (next: string) => void;
  lines: InvoiceLine[];
  presets: ChargePreset[];
  consignment: ConsignmentSyncInput;
  ppnEnabled: boolean;
  ppnRateBps: number;
  pphEnabled?: boolean;
  pphRateBps?: number;
  errors: FieldErrors<InvoiceDraft>;
  onPpnToggle: (next: boolean) => void;
  onPphToggle?: (next: boolean) => void;
  onChangeLines: (next: InvoiceLine[]) => void;
  onSavePreset?: (line: InvoiceLine) => void;
  savedFeeTemplates?: SavedFeeTemplate[];
  /** Saved packages come from the server: 'failed' shows a retry instead of the list. */
  savedFeeTemplatesLoadState?: 'loading' | 'ready' | 'failed';
  onRetryLoadFeeTemplates?: () => void;
  suggestedTemplateName?: string;
  onSaveFeeTemplate?: (name: string) => void;
  onApplyFeeTemplate?: (template: SavedFeeTemplate) => void;
  onDeleteFeeTemplate?: (id: string) => void;
}) {
  const isPallets = templateType === 'pallets';
  const atMaxLines = lines.length >= MAX_INVOICE_LINES;
  const pphLabel = formatPphRateLabel(pphRateBps);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState('');

  const handleTogglePreset = (preset: ChargePreset) => {
    onChangeLines(togglePresetLine(lines, preset, consignment));
  };

  const addEmptyLine = () => {
    if (atMaxLines) {
      return;
    }
    onChangeLines([...lines, buildLineFromPreset(undefined, consignment.containerSize)]);
  };

  const updateLine = (index: number, patch: Partial<InvoiceLine>) => {
    onChangeLines(lines.map((line, idx) => (idx === index ? { ...line, ...patch } : line)));
  };

  const moveLine = (from: number, to: number) => {
    if (to < 0 || to >= lines.length) {
      return;
    }
    const next = [...lines];
    const [item] = next.splice(from, 1);
    if (item) {
      next.splice(to, 0, item);
      onChangeLines(next);
    }
  };

  const removeLine = (index: number) => {
    onChangeLines(lines.filter((_, idx) => idx !== index));
  };

  const lineListError = errors.lines?.message;

  return (
    <SectionCard
      title={isPallets ? '4. Rincian biaya' : '5. Rincian biaya'}
      headerRight={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <PpnToggle enabled={ppnEnabled} rateBps={ppnRateBps} onChange={onPpnToggle} />
          {onPphToggle ? (
            <button
              type="button"
              role="switch"
              aria-checked={pphEnabled}
              onClick={() => onPphToggle(!pphEnabled)}
              className="inline-flex min-h-10 items-center gap-2 rounded-[6px] px-2.5 py-1 text-[13px] font-medium text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <span>Potong {pphLabel}</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
                  pphEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
                    pphEnabled ? 'translate-x-[22px]' : 'translate-x-[4px]'
                  }`}
                />
              </span>
            </button>
          ) : null}
        </div>
      }
    >
      <p className="text-[12px] text-[var(--muted)]">
        PPN dihitung dari baris bertanda Kena PPN. PNBP tidak dikenai PPN.
      </p>

      {isPallets && onChangeOurFeeTitle ? (
        <div>
          <FieldLabel htmlFor="ourFeeTitle">Judul OUR FEE (opsional)</FieldLabel>
          <input
            id="ourFeeTitle"
            type="text"
            value={ourFeeTitle}
            placeholder="Pallet Kayu Export Quality"
            onChange={(e) => onChangeOurFeeTitle(e.target.value)}
            className={inputClassName}
          />
          <FieldError message={errors.ourFeeTitle?.message} />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2" aria-label="Preset biaya cepat">
        {presets.map((preset) => {
          const active = isPresetActiveInLines(lines, preset);
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              disabled={!active && atMaxLines}
              onClick={() => handleTogglePreset(preset)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
              }`}
            >
              {active ? (
                <Check className="h-4 w-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{preset.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          disabled={atMaxLines}
          onClick={addEmptyLine}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-dashed border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--muted)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Baris kosong</span>
        </button>
      </div>

      {lines.length === 0 ? (
        <div className="rounded-[6px] border border-dashed border-[var(--border)] bg-[var(--bg)] p-6 text-center">
          <p className="text-[13px] text-[var(--muted)]">
            Belum ada baris biaya. Tambahkan lewat tombol di bawah atau pilih preset di atas.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {lines.map((line, index) => {
            const amount = lineAmount(line.quantity, line.unitPrice, line.showQty);
            const rowErrors = Array.isArray(errors.lines) ? errors.lines[index] : undefined;

            return (
              <div
                key={line.id}
                className="rounded-[6px] border border-[var(--border)] bg-[var(--bg)]/50 p-3"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-start">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor={`line-desc-${line.id}`}
                      className="mb-1 block text-[12px] font-medium text-[var(--muted)]"
                    >
                      Deskripsi
                    </label>
                    <input
                      id={`line-desc-${line.id}`}
                      type="text"
                      value={line.description}
                      placeholder="Fumigation"
                      onChange={(e) => updateLine(index, { description: e.target.value })}
                      className={inputClassName}
                    />
                    <FieldError message={rowErrors?.description?.message} />
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`line-price-${line.id}`}
                      className="mb-1 block text-[12px] font-medium text-[var(--muted)]"
                    >
                      Harga satuan (Rp)
                    </label>
                    <PriceInput
                      id={`line-price-${line.id}`}
                      value={line.unitPrice}
                      ariaLabel={`Harga satuan baris ${index + 1}`}
                      onChange={(unitPrice) => updateLine(index, { unitPrice })}
                    />
                    <FieldError message={rowErrors?.unitPrice?.message} />
                  </div>

                  <div className="sm:col-span-3">
                    <span className="mb-1 block text-[12px] font-medium text-[var(--muted)]">
                      Jumlah
                    </span>
                    <div className="flex min-h-9 items-center justify-end rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[13px] font-medium text-[var(--text)] tabular-nums">
                      Rp {formatAccountingNumber(amount)}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 text-[12px] text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={line.showQty}
                        onChange={(e) => updateLine(index, { showQty: e.target.checked })}
                        className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                      />
                      <span>Tampilkan qty x ukuran</span>
                    </label>

                    {line.showQty ? (
                      <div>
                        <div className="flex items-center gap-1.5">
                          {isPallets ? (
                            <span className="text-[12px] font-medium text-[var(--muted)]">@</span>
                          ) : null}
                          <QuantityInput
                            value={line.quantity}
                            ariaLabel={`Qty baris ${index + 1}`}
                            onChange={(quantity) => updateLine(index, { quantity })}
                            onClear={() => updateLine(index, { showQty: false })}
                          />
                          <span className="text-[12px] text-[var(--muted)]">X</span>
                          <input
                            type="text"
                            aria-label={`Ukuran baris ${index + 1}`}
                            value={line.unitLabel}
                            placeholder="Opsional"
                            onChange={(e) => updateLine(index, { unitLabel: e.target.value })}
                            className="min-h-8 w-16 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                          />
                        </div>
                        <FieldError
                          message={rowErrors?.quantity?.message ?? rowErrors?.unitLabel?.message}
                        />
                      </div>
                    ) : null}

                    {ppnEnabled ? (
                      <label className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 text-[12px] text-[var(--text)]">
                        <input
                          type="checkbox"
                          checked={line.taxable}
                          onChange={(e) => updateLine(index, { taxable: e.target.checked })}
                          className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                        />
                        <span>Kena PPN</span>
                      </label>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1">
                    {onSavePreset
                      ? (() => {
                          const hasDescription = line.description.trim().length > 0;
                          const matchedPreset = findMatchingPreset(presets, line.description);
                          const isSaved =
                            matchedPreset !== undefined &&
                            isLineMatchingPreset(line, matchedPreset, consignment.containerSize);

                          return (
                            <button
                              type="button"
                              disabled={!hasDescription || isSaved}
                              onClick={() => onSavePreset(line)}
                              title={
                                !hasDescription
                                  ? 'Isi deskripsi untuk menyimpan sebagai modul'
                                  : isSaved
                                    ? 'Sudah tersimpan sebagai modul preset'
                                    : matchedPreset
                                      ? 'Perbarui modul preset ini'
                                      : 'Simpan sebagai modul preset untuk invoice lain'
                              }
                              aria-label={
                                isSaved
                                  ? `Baris ${index + 1} sudah tersimpan sebagai modul`
                                  : matchedPreset
                                    ? `Perbarui modul ${line.description.trim()}`
                                    : `Simpan baris ${index + 1} sebagai modul`
                              }
                              className={`inline-flex h-8 items-center gap-1 rounded-[6px] border px-2 text-[12px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed ${
                                isSaved
                                  ? 'border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--accent)]'
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40'
                              }`}
                            >
                              {isSaved ? (
                                <BookmarkCheck
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <BookmarkPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>
                                {isSaved
                                  ? 'Tersimpan'
                                  : matchedPreset
                                    ? 'Perbarui'
                                    : 'Simpan modul'}
                              </span>
                            </button>
                          );
                        })()
                      : null}
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveLine(index, index - 1)}
                      aria-label={`Naikkan baris ${index + 1}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === lines.length - 1}
                      onClick={() => moveLine(index, index + 1)}
                      aria-label={`Turunkan baris ${index + 1}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLine(index)}
                      aria-label={`Hapus baris ${index + 1}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={atMaxLines}
            onClick={addEmptyLine}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah baris</span>
          </button>

          {onSaveFeeTemplate ? (
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => {
                setTemplateNameInput((prev) => prev || suggestedTemplateName.trim());
                setSaveDialogOpen((prev) => !prev);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Simpan rincian biaya</span>
            </button>
          ) : null}
        </div>
        {atMaxLines ? (
          <span className="text-[12px] text-[var(--muted)]">Maksimal 20 baris biaya tercapai.</span>
        ) : null}
      </div>

      {saveDialogOpen && onSaveFeeTemplate ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-2.5">
          <input
            type="text"
            value={templateNameInput}
            onChange={(e) => setTemplateNameInput(e.target.value)}
            placeholder="Nama paket biaya (misal: PT Indokom - Pallet)"
            aria-label="Nama paket rincian biaya"
            className={`${inputClassName} flex-1 min-w-[200px]`}
          />
          <button
            type="button"
            disabled={templateNameInput.trim().length === 0 || lines.length === 0}
            onClick={() => {
              onSaveFeeTemplate(templateNameInput.trim());
              setSaveDialogOpen(false);
              setTemplateNameInput('');
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 text-[13px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Simpan</span>
          </button>
          <button
            type="button"
            onClick={() => setSaveDialogOpen(false)}
            className="inline-flex min-h-9 items-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px] text-[var(--muted)] hover:text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            Batal
          </button>
        </div>
      ) : null}

      {savedFeeTemplatesLoadState === 'failed' && onApplyFeeTemplate ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2.5 text-[12px] text-[var(--muted)]">
          <span role="alert">Paket rincian biaya gagal dimuat dari server.</span>
          {onRetryLoadFeeTemplates ? (
            <button
              type="button"
              onClick={onRetryLoadFeeTemplates}
              className="min-h-8 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Coba lagi
            </button>
          ) : null}
        </div>
      ) : null}

      {savedFeeTemplatesLoadState === 'loading' && onApplyFeeTemplate ? (
        <p className="border-t border-[var(--border)] pt-2.5 text-[12px] text-[var(--muted)]">
          Memuat paket rincian biaya…
        </p>
      ) : null}

      {savedFeeTemplates.length > 0 && onApplyFeeTemplate ? (
        <div className="space-y-1.5 border-t border-[var(--border)] pt-2.5">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--muted)]">
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paket rincian biaya tersimpan ({savedFeeTemplates.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {savedFeeTemplates.map((tpl) => {
              const tags = [
                `${tpl.lines.length} baris`,
                tpl.ppnEnabled ? 'PPN' : null,
                tpl.pphEnabled ? 'PPh' : null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div
                  key={tpl.id}
                  className="inline-flex items-center rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[12px]"
                >
                  <button
                    type="button"
                    onClick={() => onApplyFeeTemplate(tpl)}
                    title={`Muat rincian biaya "${tpl.name}"`}
                    className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-left font-medium text-[var(--text)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-l-[6px]"
                  >
                    <span>{tpl.name}</span>
                    <span className="text-[11px] font-normal text-[var(--muted)]">({tags})</span>
                  </button>
                  {onDeleteFeeTemplate ? (
                    <button
                      type="button"
                      onClick={() => onDeleteFeeTemplate(tpl.id)}
                      aria-label={`Hapus paket ${tpl.name}`}
                      className="inline-flex h-8 w-7 items-center justify-center border-l border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-r-[6px]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <FieldError message={lineListError} />
    </SectionCard>
  );
}
