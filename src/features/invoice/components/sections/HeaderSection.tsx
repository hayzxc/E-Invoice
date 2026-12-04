'use client';

import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { formatPpnRateLabel } from '../../logic/codes';
import { formatLongDate } from '../../logic/dates';
import type { EditorSession, InvoiceDraft } from '../../types';
import { FieldError, FieldLabel, SectionCard, inputClassName } from './FormField';

export function HeaderSection({
  session,
  register,
  errors,
  invoiceDate,
  ppnEnabled,
  ppnRateBps,
  onPpnChange,
}: {
  session: EditorSession;
  register: UseFormRegister<InvoiceDraft>;
  errors: FieldErrors<InvoiceDraft>;
  invoiceDate: string;
  ppnEnabled: boolean;
  ppnRateBps: number;
  onPpnChange: (next: boolean) => void;
}) {
  const printedDate = formatLongDate(invoiceDate, 'en');
  const isCreate = session.mode === 'create';
  const taxTypeOptions = [
    { ppn: false, label: 'Non-PPN' },
    { ppn: true, label: formatPpnRateLabel(ppnRateBps) },
  ];

  return (
    <SectionCard
      title="1. Header invoice"
      headerRight={
        <span className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
          {isCreate ? 'Nomor otomatis' : `Sedang revisi ${session.originalInvoiceNumber}`}
        </span>
      }
    >
      <div>
        <span
          id="invoiceTaxTypeLabel"
          className="mb-1 block text-[13px] font-medium text-[var(--text)]"
        >
          Jenis invoice
        </span>
        <div
          role="group"
          aria-labelledby="invoiceTaxTypeLabel"
          aria-describedby="invoiceTaxTypeHint"
          className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5"
        >
          {taxTypeOptions.map((option) => {
            const active = ppnEnabled === option.ppn;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={active}
                onClick={() => onPpnChange(option.ppn)}
                className={`min-h-9 rounded-[5px] px-4 text-[13px] font-semibold transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p id="invoiceTaxTypeHint" className="mt-1 text-[12px] text-[var(--muted)]">
          {isCreate
            ? 'Invoice PPN dan Non-PPN memakai nomor urut terpisah.'
            : 'Revisi tetap memakai nomor lama, juga saat jenis PPN / Non-PPN diganti.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <FieldLabel htmlFor="invoiceNumber">Nomor invoice</FieldLabel>
          <input
            id="invoiceNumber"
            type="text"
            readOnly
            aria-describedby="invoiceNumberHint"
            placeholder={isCreate ? 'Otomatis' : undefined}
            className={`${inputClassName} tabular-nums bg-[var(--bg)] text-[var(--muted)]`}
            {...register('invoiceNumber')}
          />
          <p id="invoiceNumberHint" className="mt-1 text-[12px] text-[var(--muted)]">
            {isCreate
              ? 'Otomatis saat disimpan; jika sudah dipakai admin lain, nomor berikutnya dipakai.'
              : 'Terkunci: revisi memakai nomor lama.'}
          </p>
          <FieldError message={errors.invoiceNumber?.message} />
        </div>

        <div>
          <FieldLabel htmlFor="invoiceDate">Tanggal invoice</FieldLabel>
          <input
            id="invoiceDate"
            type="date"
            className={`${inputClassName} tabular-nums`}
            {...register('invoiceDate')}
          />
          {printedDate ? (
            <p className="mt-1 text-[12px] text-[var(--muted)]">Tercetak: {printedDate}</p>
          ) : null}
          <FieldError message={errors.invoiceDate?.message} />
        </div>

        <div>
          <FieldLabel htmlFor="invoicePlace">Kota</FieldLabel>
          <input
            id="invoicePlace"
            type="text"
            placeholder="Surabaya"
            className={inputClassName}
            {...register('invoicePlace')}
          />
          <FieldError message={errors.invoicePlace?.message} />
        </div>
      </div>
    </SectionCard>
  );
}
