'use client';

import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form';
import { FUMIGATION_PLACE_OPTIONS } from '../../constants';
import { buildCertificateText } from '../../logic/codes';
import { formatLongDate } from '../../logic/dates';
import type { CertificateDateLocale, InvoiceDraft } from '../../types';
import { CertificateNumbersInput } from '../CertificateNumbersInput';
import { FieldError, FieldLabel, SectionCard, inputClassName } from './FormField';

export function FumigationSection({
  register,
  errors,
  setValue,
  fumigationDate,
  fumigationPlace = '',
  certificateNumbers,
  certificateDate,
  certificateDateLocale,
}: {
  register: UseFormRegister<InvoiceDraft>;
  errors: FieldErrors<InvoiceDraft>;
  setValue: UseFormSetValue<InvoiceDraft>;
  fumigationDate: string;
  fumigationPlace?: string;
  certificateNumbers: string[];
  certificateDate: string;
  certificateDateLocale: CertificateDateLocale;
}) {
  const hasCustomPlace =
    fumigationPlace.trim().length > 0 &&
    !FUMIGATION_PLACE_OPTIONS.includes(
      fumigationPlace as (typeof FUMIGATION_PLACE_OPTIONS)[number],
    );
  const printedFumigationDate = formatLongDate(fumigationDate, 'en');
  const printedCertificate = buildCertificateText(
    certificateNumbers,
    certificateDate,
    certificateDateLocale,
  );
  const certError =
    errors.certificateNumbers?.message ??
    (Array.isArray(errors.certificateNumbers)
      ? errors.certificateNumbers.find((e) => e?.message)?.message
      : undefined);

  return (
    <SectionCard title="4. Fumigasi dan sertifikat">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="fumigationDate">Tanggal fumigasi</FieldLabel>
          <input
            id="fumigationDate"
            type="date"
            className={`${inputClassName} tabular-nums`}
            {...register('fumigationDate')}
          />
          {printedFumigationDate ? (
            <p className="mt-1 text-[12px] text-[var(--muted)]">
              Tercetak: {printedFumigationDate}
            </p>
          ) : null}
          <FieldError message={errors.fumigationDate?.message} />
        </div>

        <div>
          <FieldLabel htmlFor="fumigationPlace">Lokasi (opsional)</FieldLabel>
          <select id="fumigationPlace" className={inputClassName} {...register('fumigationPlace')}>
            <option value="">-- Tanpa lokasi (tidak dicetak) --</option>
            {FUMIGATION_PLACE_OPTIONS.map((place) => (
              <option key={place} value={place}>
                {place}
              </option>
            ))}
            {hasCustomPlace ? <option value={fumigationPlace}>{fumigationPlace}</option> : null}
          </select>
          <FieldError message={errors.fumigationPlace?.message} />
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="certificateNumbers">Nomor sertifikat</FieldLabel>
        <CertificateNumbersInput
          id="certificateNumbers"
          value={certificateNumbers}
          onChange={(next) =>
            setValue('certificateNumbers', next, { shouldDirty: true, shouldValidate: true })
          }
        />
        <FieldError message={certError} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="certificateDate">Tanggal sertifikat</FieldLabel>
          <input
            id="certificateDate"
            type="date"
            className={`${inputClassName} tabular-nums`}
            {...register('certificateDate')}
          />
          <FieldError message={errors.certificateDate?.message} />
        </div>

        <div>
          <span className="mb-1 block text-[13px] font-medium text-[var(--text)]">
            Bahasa bulan sertifikat
          </span>
          <div className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5">
            {(['en', 'id'] as const).map((locale) => {
              const active = certificateDateLocale === locale;
              return (
                <button
                  key={locale}
                  type="button"
                  onClick={() =>
                    setValue('certificateDateLocale', locale, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  className={`min-h-9 rounded-[5px] px-3.5 text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    active
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {locale === 'en' ? 'English' : 'Indonesia'}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {printedCertificate ? (
        <p className="text-[12px] text-[var(--muted)]">Tercetak: {printedCertificate}</p>
      ) : null}
    </SectionCard>
  );
}
