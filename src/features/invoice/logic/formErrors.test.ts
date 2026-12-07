import { describe, expect, it } from 'vitest';
import { zodResolver } from '@hookform/resolvers/zod';
import { ALPHA_AGRO_SAMPLE, PALLETS_INDOKOM_SAMPLE } from '../samples';
import { createInvoiceDraftSchema } from '../schema';
import type { InvoiceDraft } from '../types';
import { collectFormErrors } from './formErrors';

// The same resolver the editor uses, so the error tree has react-hook-form's real shape.
async function resolveErrors(draft: InvoiceDraft) {
  const result = await zodResolver(createInvoiceDraftSchema)(draft, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });
  return result.errors;
}

function sampleDraft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    ...ALPHA_AGRO_SAMPLE,
    lines: ALPHA_AGRO_SAMPLE.lines.map((line) => ({ ...line })),
    ...overrides,
  };
}

describe('collectFormErrors', () => {
  it('returns nothing for a valid draft', async () => {
    const draft = sampleDraft();
    expect(collectFormErrors(await resolveErrors(draft), draft)).toEqual([]);
  });

  it('names the fee row and links to its price input when a price is still empty', async () => {
    const draft = sampleDraft();
    const [firstLine] = draft.lines;
    if (!firstLine) throw new Error('sample draft has no fee line');
    draft.lines[0] = { ...firstLine, unitPrice: 0 };
    const items = collectFormErrors(await resolveErrors(draft), draft);

    expect(items).toEqual([
      {
        key: 'lines.0.unitPrice',
        section: 'Rincian biaya',
        label: `Baris 1 (${firstLine.description}) · Harga satuan`,
        message: 'Harga biaya belum diisi',
        targetId: `line-price-${firstLine.id}`,
      },
    ]);
  });

  it('reports an unselected depot location for a fumigation invoice', async () => {
    const draft = sampleDraft({ fumigationPlace: '' });
    const items = collectFormErrors(await resolveErrors(draft), draft);

    expect(items).toEqual([
      {
        key: 'fumigationPlace',
        section: 'Fumigasi',
        label: 'Lokasi depo',
        message: 'Lokasi depo fumigasi belum dipilih',
        targetId: 'fumigationPlace',
      },
    ]);
  });

  it('lists several problems in the order the fields appear on screen', async () => {
    const draft = sampleDraft({ fumigationPlace: '', messrs: [''], invoicePlace: '' });
    const [firstLine] = draft.lines;
    if (!firstLine) throw new Error('sample draft has no fee line');
    draft.lines[0] = { ...firstLine, description: '', unitPrice: 0 };
    const items = collectFormErrors(await resolveErrors(draft), draft);

    expect(items.map((item) => item.key)).toEqual([
      'invoicePlace',
      'messrs',
      'fumigationPlace',
      'lines.0.description',
      'lines.0.unitPrice',
    ]);
    expect(items[3]?.label).toBe('Baris 1 · Deskripsi');
  });

  it('reports an empty fee list against the add-row button', async () => {
    const draft = sampleDraft({ lines: [] });
    const items = collectFormErrors(await resolveErrors(draft), draft);

    expect(items).toEqual([
      expect.objectContaining({
        key: 'lines',
        section: 'Rincian biaya',
        message: 'Minimal 1 baris biaya',
        targetId: 'line-add',
      }),
    ]);
  });

  it('reports extra container rows, which have no inline error of their own', async () => {
    const draft = sampleDraft({ extraContainers: [{ count: 1, size: '' }] });
    const items = collectFormErrors(await resolveErrors(draft), draft);

    expect(items).toEqual([
      expect.objectContaining({
        key: 'extraContainers.0.size',
        label: 'Kontainer tambahan 1 · Ukuran',
        targetId: 'extra-container-size-0',
      }),
    ]);
  });

  it('does not ask for a depot on a pallets invoice', async () => {
    const draft: InvoiceDraft = { ...PALLETS_INDOKOM_SAMPLE, fumigationPlace: '' };
    expect(collectFormErrors(await resolveErrors(draft), draft)).toEqual([]);
  });

  it('ignores DOM refs in the error tree', () => {
    const ref = { focus: () => undefined, self: {} as unknown };
    (ref as { self: unknown }).self = ref;
    const items = collectFormErrors({
      invoicePlace: { type: 'too_small', message: 'Kota invoice wajib diisi', ref },
    });
    expect(items).toHaveLength(1);
  });
});
