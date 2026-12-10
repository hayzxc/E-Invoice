'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form';
import { buildConsignmentText } from '../../logic/codes';
import { formatShortDate } from '../../logic/dates';
import type { ContainerEntry, InvoiceDraft, InvoiceTemplateType } from '../../types';
import { ContainerSealInput } from '../ContainerSealInput';
import { MemoryCombobox } from '../MemoryCombobox';
import {
  FieldError,
  FieldLabel,
  SectionCard,
  inputClassName,
  textareaClassName,
} from './FormField';

const PRESET_SIZES = ['20', '40', '45', 'LCL'] as const;
const selectOptions = { shouldDirty: true, shouldValidate: true } as const;

export function ShippingSection({
  templateType = 'fumigation',
  register,
  errors,
  setValue,
  containerCount,
  containerSize,
  extraContainers = [],
  consignmentOverride,
  containerSealNumber = '',
  deliveryDate = '',
  onSessionExpired,
}: {
  templateType?: InvoiceTemplateType;
  register: UseFormRegister<InvoiceDraft>;
  errors: FieldErrors<InvoiceDraft>;
  setValue: UseFormSetValue<InvoiceDraft>;
  containerCount: number;
  containerSize: string;
  extraContainers?: ContainerEntry[];
  consignmentOverride: string;
  containerSealNumber?: string;
  deliveryDate?: string;
  onSessionExpired: () => void;
}) {
  const isPallets = templateType === 'pallets';
  const isPresetSize = PRESET_SIZES.includes(containerSize as (typeof PRESET_SIZES)[number]);
  const hasSize = containerSize.trim() !== '';
  // Only remembers that "Lainnya" was picked; the rest follows the value. The editor remounts this
  // section for every draft it loads, so this choice never outlives a form reset. An empty value
  // outside "Lainnya" means "Tidak diisi".
  const [customPicked, setCustomPicked] = useState(hasSize && !isPresetSize);
  const customSizeMode = customPicked || (hasSize && !isPresetSize);
  const noSizeMode = !customSizeMode && !hasSize;
  const isLcl = containerSize.trim().toUpperCase() === 'LCL';
  const showContainerCount = !noSizeMode && !isLcl;
  const [overrideOpen, setOverrideOpen] = useState(consignmentOverride.trim().length > 0);

  const printedConsignment = buildConsignmentText(
    containerCount,
    containerSize,
    consignmentOverride,
    extraContainers,
  );
  const printedDeliveryDate = formatShortDate(deliveryDate);

  if (isPallets) {
    return (
      <SectionCard title="3. Barang dan pengiriman">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="consignmentOverride">Consignment / jumlah barang</FieldLabel>
            <input
              id="consignmentOverride"
              type="text"
              placeholder="100 pcs"
              className={inputClassName}
              {...register('consignmentOverride')}
            />
            <FieldError message={errors.consignmentOverride?.message} />
          </div>

          <div>
            <FieldLabel htmlFor="referenceNumber">Nomor referensi (opsional)</FieldLabel>
            <input
              id="referenceNumber"
              type="text"
              placeholder="Opsional"
              className={`${inputClassName} tabular-nums`}
              {...register('referenceNumber')}
            />
            <FieldError message={errors.referenceNumber?.message} />
          </div>

          <div className="sm:col-start-2">
            <FieldLabel htmlFor="identityNumber">Identity number (opsional)</FieldLabel>
            <input
              id="identityNumber"
              type="text"
              placeholder="Nomor khusus dari customer"
              className={inputClassName}
              {...register('identityNumber')}
            />
            <FieldError message={errors.identityNumber?.message} />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="commodity">Nama barang &amp; spesifikasi</FieldLabel>
          <textarea
            id="commodity"
            rows={5}
            placeholder={
              'Pallet Kayu Export Quality\nSpesifikasi :\n- Panjang 1 meter x Lebar 1 meter'
            }
            className={textareaClassName}
            {...register('commodity')}
          />
          <FieldError message={errors.commodity?.message} />
        </div>

        <MemoryCombobox
          id="shipper"
          label="Shipper"
          fieldType="SHIPPER"
          multiline
          placeholder={'PT INDOKOM CITRA PERSADA\nJL. INDUSTRI KM.2,5 SIDOKEPUNG - SIDOARJO'}
          registration={register('shipper')}
          onSelectValue={(value) => setValue('shipper', value, selectOptions)}
          onSessionExpired={onSessionExpired}
          error={errors.shipper?.message}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="deliveryDate">Tanggal pengiriman (Delivery)</FieldLabel>
            <input
              id="deliveryDate"
              type="date"
              className={`${inputClassName} tabular-nums`}
              {...register('deliveryDate')}
            />
            {printedDeliveryDate ? (
              <p className="mt-1 text-[12px] text-[var(--muted)]">
                Tercetak: {printedDeliveryDate}
              </p>
            ) : null}
            <FieldError message={errors.deliveryDate?.message} />
          </div>

          <div>
            <FieldLabel htmlFor="deliveryPlace">Lokasi pengiriman (opsional)</FieldLabel>
            <input
              id="deliveryPlace"
              type="text"
              placeholder="Opsional"
              className={inputClassName}
              {...register('deliveryPlace')}
            />
            <FieldError message={errors.deliveryPlace?.message} />
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title="3. Pengiriman">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="referenceNumber">Nomor referensi</FieldLabel>
          <input
            id="referenceNumber"
            type="text"
            placeholder="659687"
            className={`${inputClassName} tabular-nums`}
            {...register('referenceNumber')}
          />
          <FieldError message={errors.referenceNumber?.message} />
        </div>

        {showContainerCount ? (
          <div>
            <FieldLabel htmlFor="containerCount">Jumlah kontainer</FieldLabel>
            <input
              id="containerCount"
              type="number"
              min={1}
              max={99}
              className={`${inputClassName} tabular-nums`}
              {...register('containerCount', { valueAsNumber: true })}
            />
            <FieldError message={errors.containerCount?.message} />
          </div>
        ) : null}

        <div className="sm:col-start-1">
          <FieldLabel htmlFor="identityNumber">Identity number (opsional)</FieldLabel>
          <input
            id="identityNumber"
            type="text"
            placeholder="Nomor khusus dari customer"
            className={inputClassName}
            {...register('identityNumber')}
          />
          <FieldError message={errors.identityNumber?.message} />
        </div>
      </div>

      <div>
        <span className="mb-1 block text-[13px] font-medium text-[var(--text)]">
          Ukuran kontainer
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5">
            {PRESET_SIZES.map((size) => {
              const active = !customSizeMode && containerSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setCustomPicked(false);
                    setValue('containerSize', size, { shouldDirty: true, shouldValidate: true });
                  }}
                  className={`min-h-9 rounded-[5px] px-3.5 text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    active
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {size === 'LCL' ? 'LCL' : `${size}'`}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCustomPicked(true)}
              className={`min-h-9 rounded-[5px] px-3.5 text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                customSizeMode
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Lainnya
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomPicked(false);
                setValue('containerSize', '', { shouldDirty: true, shouldValidate: true });
                if (extraContainers.length > 0) {
                  setValue('extraContainers', [], { shouldDirty: true, shouldValidate: true });
                }
                // The count input is hidden now, so it must not keep an invalid value.
                if (!Number.isInteger(containerCount) || containerCount < 1) {
                  setValue('containerCount', 1, { shouldDirty: true, shouldValidate: true });
                }
              }}
              className={`min-h-9 rounded-[5px] px-3.5 text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                noSizeMode
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Tidak diisi
            </button>
          </div>

          {customSizeMode ? (
            <input
              id="containerSize"
              type="text"
              aria-label="Ukuran kontainer lainnya"
              placeholder="40HC"
              className={`${inputClassName} max-w-[120px]`}
              {...register('containerSize')}
            />
          ) : null}
        </div>
        <FieldError message={errors.containerSize?.message} />
        {noSizeMode ? (
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            Untuk shipper dengan rekapan kontainer terpisah: ukuran kontainer tidak dicetak.
          </p>
        ) : null}

        {showContainerCount ? (
          <div className="mt-2.5 space-y-2">
            {extraContainers.map((item, idx) => (
              <div
                key={`extra-container-${idx}`}
                className="flex flex-wrap items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]/60 p-2"
              >
                <input
                  type="number"
                  min={1}
                  max={99}
                  aria-label={`Jumlah kontainer tambahan ${idx + 1}`}
                  value={item.count}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    const next = extraContainers.map((c, i) =>
                      i === idx ? { ...c, count: Number.isNaN(parsed) ? 1 : parsed } : c,
                    );
                    setValue('extraContainers', next, { shouldDirty: true, shouldValidate: true });
                  }}
                  className="min-h-8 w-16 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 text-center text-[13px] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                />
                <span className="text-[12px] text-[var(--muted)]">×</span>
                <div className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--surface)] p-0.5">
                  {(['20', '40', '45'] as const).map((sz) => {
                    const active = item.size === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          const next = extraContainers.map((c, i) =>
                            i === idx ? { ...c, size: sz } : c,
                          );
                          setValue('extraContainers', next, {
                            shouldDirty: true,
                            shouldValidate: true,
                          });
                        }}
                        className={`min-h-8 rounded-[5px] px-2.5 text-[12px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {sz}&apos;
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  aria-label={`Ukuran kontainer tambahan ${idx + 1}`}
                  value={item.size}
                  onChange={(e) => {
                    const next = extraContainers.map((c, i) =>
                      i === idx ? { ...c, size: e.target.value } : c,
                    );
                    setValue('extraContainers', next, { shouldDirty: true, shouldValidate: true });
                  }}
                  placeholder="40HC"
                  className="min-h-8 w-16 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                />
                <button
                  type="button"
                  aria-label={`Hapus kontainer tambahan ${idx + 1}`}
                  onClick={() => {
                    const next = extraContainers.filter((_, i) => i !== idx);
                    setValue('extraContainers', next, { shouldDirty: true, shouldValidate: true });
                  }}
                  className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}

            {extraContainers.length < 10 ? (
              <button
                type="button"
                onClick={() => {
                  const defaultSize = containerSize === '20' ? '40' : '20';
                  setValue(
                    'extraContainers',
                    [...extraContainers, { count: 1, size: defaultSize }],
                    { shouldDirty: true, shouldValidate: true },
                  );
                }}
                className="inline-flex min-h-8.5 cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--accent)]/45 bg-[#e8f4f8] px-3 text-[12px] font-semibold text-[var(--accent)] shadow-xs transition-colors duration-150 hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tambah ukuran kontainer lain</span>
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted)]">
          <span>
            Consignment tercetak:{' '}
            <strong className="font-semibold text-[var(--text)]">
              {printedConsignment || '-'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              if (overrideOpen) {
                setValue('consignmentOverride', '', { shouldDirty: true, shouldValidate: true });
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
            <FieldLabel htmlFor="consignmentOverride">Consignment manual</FieldLabel>
            <input
              id="consignmentOverride"
              type="text"
              placeholder="1X20'"
              className={inputClassName}
              {...register('consignmentOverride')}
            />
            <FieldError message={errors.consignmentOverride?.message} />
          </div>
        ) : null}
      </div>

      <div>
        <FieldLabel htmlFor="commodity">Komoditas</FieldLabel>
        <textarea
          id="commodity"
          rows={2}
          placeholder="102 BAGS OF CLOVES SYZYGIUM AROMATICUM"
          className={textareaClassName}
          {...register('commodity')}
        />
        <FieldError message={errors.commodity?.message} />
      </div>

      <div>
        <FieldLabel htmlFor="containerSealNumber">Container / seal</FieldLabel>
        <ContainerSealInput
          id="containerSealNumber"
          value={containerSealNumber}
          onChange={(next) => setValue('containerSealNumber', next, selectOptions)}
        />
        <FieldError message={errors.containerSealNumber?.message} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <MemoryCombobox
            id="shipper"
            label="Shipper"
            fieldType="SHIPPER"
            multiline
            placeholder={'PT. CAFAM BLESSING INDONESIA\nQQ. ...'}
            registration={register('shipper')}
            onSelectValue={(value) => setValue('shipper', value, selectOptions)}
            onSessionExpired={onSessionExpired}
            error={errors.shipper?.message}
          />
        </div>

        <div className="sm:col-span-2">
          <MemoryCombobox
            id="consignee"
            label="Consignee"
            fieldType="CONSIGNEE"
            registration={register('consignee')}
            onSelectValue={(value) => setValue('consignee', value, selectOptions)}
            onSessionExpired={onSessionExpired}
            error={errors.consignee?.message}
          />
        </div>

        <div>
          <FieldLabel htmlFor="vessel">Vessel</FieldLabel>
          <input
            id="vessel"
            type="text"
            placeholder="WAN HAI 309 W029"
            className={inputClassName}
            {...register('vessel')}
          />
          <FieldError message={errors.vessel?.message} />
        </div>

        <MemoryCombobox
          id="destination"
          label="Destination"
          fieldType="DESTINATION"
          placeholder="NHAVA SHEVA, INDIA"
          registration={register('destination')}
          onSelectValue={(value) => setValue('destination', value, selectOptions)}
          onSessionExpired={onSessionExpired}
          error={errors.destination?.message}
        />
      </div>
    </SectionCard>
  );
}
