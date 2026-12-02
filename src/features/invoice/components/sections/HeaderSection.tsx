'use client';

import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { formatLongDate } from '../../logic/dates';
import type { EditorSession, InvoiceDraft } from '../../types';
import { FieldError, FieldLabel, SectionCard, inputClassName } from './FormField';

export function HeaderSection({
  session,
  register,
  errors,
  invoiceDate,
}: {
  session: EditorSession;
  register: UseFormRegister<InvoiceDraft>;
  errors: FieldErrors<InvoiceDraft>;
  invoiceDate: string;
}) {
  const printedDate = formatLongDate(invoiceDate, 'en');
  const isCreate = session.mode === 'create';

  return (
    <SectionCard
      title="1. Header invoice"
      headerRight={
        <span className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
          {isCreate ? 'Nomor otomatis' : `Sedang revisi ${session.originalInvoiceNumber}`}
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <FieldLabel htmlFor="invoiceNumber">Nomor invoice</FieldLabel>
          <input
            id="invoiceNumber"
            type="text"
            readOnly={isCreate}
            aria-describedby={isCreate ? 'invoiceNumberHint' : undefined}
            placeholder={isCreate ? 'Otomatis' : undefined}
            className={`${inputClassName} tabular-nums ${isCreate ? 'bg-[var(--bg)] text-[var(--muted)]' : ''}`}
            {...register('invoiceNumber')}
          />
          {isCreate ? (
            <p id="invoiceNumberHint" className="mt-1 text-[12px] text-[var(--muted)]">
              Otomatis saat disimpan; jika sudah dipakai admin lain, nomor berikutnya dipakai.
            </p>
          ) : null}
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
