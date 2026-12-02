'use client';

import { useState } from 'react';
import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form';
import { BANK_PRESETS } from '../../constants';
import { buildDocumentCode } from '../../logic/codes';
import type { BankInfo, InvoiceDraft } from '../../types';
import { FieldError, FieldLabel, SectionCard, inputClassName } from './FormField';

export function PaymentSection({
  sectionNumber = 6,
  register,
  errors,
  setValue,
  bank,
  referenceNumber,
  invoiceDate,
  documentCodeOverride,
}: {
  sectionNumber?: number;
  register: UseFormRegister<InvoiceDraft>;
  errors: FieldErrors<InvoiceDraft>;
  setValue: UseFormSetValue<InvoiceDraft>;
  bank: BankInfo;
  referenceNumber: string;
  invoiceDate: string;
  documentCodeOverride: string;
}) {
  const [overrideOpen, setOverrideOpen] = useState(documentCodeOverride.trim().length > 0);
  const matchedPreset = BANK_PRESETS.find(
    (preset) =>
      bank.bankName.trim() === preset.bankName &&
      bank.accountName.trim() === preset.accountName &&
      bank.accountNumber.trim() === preset.accountNumber,
  );
  const [customBankMode, setCustomBankMode] = useState(!matchedPreset);
  const showManualBankFields = customBankMode || !matchedPreset;
  const computedCode = buildDocumentCode(referenceNumber, invoiceDate, documentCodeOverride);

  const selectBankPreset = (preset: BankInfo) => {
    setCustomBankMode(false);
    setValue('bank.bankName', preset.bankName, { shouldDirty: true, shouldValidate: true });
    setValue('bank.accountName', preset.accountName, { shouldDirty: true, shouldValidate: true });
    setValue('bank.accountNumber', preset.accountNumber, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  return (
    <SectionCard
      title={`${sectionNumber}. Pembayaran dan penandatangan`}
      defaultOpen={false}
      collapsible
    >
      <div>
        <span className="mb-1.5 block text-[13px] font-medium text-[var(--text)]">
          Pilih rekening tujuan (Payment sent to)
        </span>
        <div className="flex flex-wrap gap-2">
          {BANK_PRESETS.map((preset) => {
            const active = !customBankMode && matchedPreset?.accountNumber === preset.accountNumber;
            return (
              <button
                key={preset.accountNumber}
                type="button"
                aria-pressed={active}
                onClick={() => selectBankPreset(preset)}
                className={`inline-flex min-h-9 flex-col items-start rounded-[6px] border px-3 py-1.5 text-left transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]'
                }`}
              >
                <span className="text-[12px] font-semibold">{preset.accountName}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    active ? 'text-white/85' : 'text-[var(--muted)]'
                  }`}
                >
                  {preset.bankName} · {preset.accountNumber}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={showManualBankFields}
            onClick={() => setCustomBankMode(true)}
            className={`inline-flex min-h-9 flex-col items-start justify-center rounded-[6px] border px-3 py-1.5 text-left transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              showManualBankFields
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]'
            }`}
          >
            <span className="text-[12px] font-semibold">Rekening lain</span>
            <span
              className={`text-[11px] ${
                showManualBankFields ? 'text-white/85' : 'text-[var(--muted)]'
              }`}
            >
              Isi manual
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {showManualBankFields ? (
          <>
            <div>
              <FieldLabel htmlFor="bankName">Nama bank</FieldLabel>
              <input
                id="bankName"
                type="text"
                className={inputClassName}
                {...register('bank.bankName')}
              />
              <FieldError message={errors.bank?.bankName?.message} />
            </div>

            <div>
              <FieldLabel htmlFor="accountName">Nama rekening</FieldLabel>
              <input
                id="accountName"
                type="text"
                className={inputClassName}
                {...register('bank.accountName')}
              />
              <FieldError message={errors.bank?.accountName?.message} />
            </div>

            <div>
              <FieldLabel htmlFor="accountNumber">Nomor rekening</FieldLabel>
              <input
                id="accountNumber"
                type="text"
                className={`${inputClassName} tabular-nums`}
                {...register('bank.accountNumber')}
              />
              <FieldError message={errors.bank?.accountNumber?.message} />
            </div>
          </>
        ) : null}

        <div>
          <FieldLabel htmlFor="preparerInitials">Inisial pembuat</FieldLabel>
          <input
            id="preparerInitials"
            type="text"
            placeholder="ev"
            className={inputClassName}
            {...register('preparerInitials')}
          />
          <FieldError message={errors.preparerInitials?.message} />
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted)]">
          <span>
            Kode dokumen tercetak:{' '}
            <strong className="font-semibold text-[var(--text)] tabular-nums">
              {computedCode || '-'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              if (overrideOpen) {
                setValue('documentCodeOverride', '', { shouldDirty: true, shouldValidate: true });
              }
              setOverrideOpen((prev) => !prev);
            }}
            className="font-medium text-[var(--accent)] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
          >
            {overrideOpen ? 'Pakai otomatis' : 'Ubah manual'}
          </button>
        </div>

        {overrideOpen ? (
          <div className="mt-2">
            <FieldLabel htmlFor="documentCodeOverride">Kode dokumen manual</FieldLabel>
            <input
              id="documentCodeOverride"
              type="text"
              placeholder="659687/PACS/025"
              className={`${inputClassName} tabular-nums`}
              {...register('documentCodeOverride')}
            />
            <FieldError message={errors.documentCodeOverride?.message} />
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
