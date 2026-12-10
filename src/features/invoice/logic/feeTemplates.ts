import { MAX_FEE_TEMPLATES_PER_USER, type FeeTemplateInput } from '../schema';
import type { InvoiceDraft, InvoiceLine, InvoiceTemplateType, SavedFeeTemplate } from '../types';
import { createLineId } from './presetLines';

export function cloneLinesWithFreshIds(lines: InvoiceLine[]): InvoiceLine[] {
  return lines.map((line) => ({
    ...line,
    id: createLineId(),
  }));
}

export function filterFeeTemplatesByType(
  templates: SavedFeeTemplate[],
  templateType: InvoiceTemplateType,
): SavedFeeTemplate[] {
  return templates.filter((item) => item.templateType === templateType);
}

/** The package "Simpan rincian biaya" saves from the draft being edited. */
export function feeTemplateInputFromDraft(
  name: string,
  templateType: InvoiceTemplateType,
  draft: Pick<
    InvoiceDraft,
    'ourFeeTitle' | 'ppnEnabled' | 'ppnRateBps' | 'pphEnabled' | 'pphRateBps' | 'lines'
  >,
  fallbackPphRateBps: number,
): FeeTemplateInput {
  return {
    name,
    templateType,
    ourFeeTitle: draft.ourFeeTitle,
    ppnEnabled: draft.ppnEnabled,
    ppnRateBps: draft.ppnRateBps,
    pphEnabled: Boolean(draft.pphEnabled),
    pphRateBps: draft.pphRateBps ?? fallbackPphRateBps,
    lines: draft.lines,
  };
}

export function formatImportSummary(
  counts: { imported: number; skippedExisting: number; skippedOverLimit: number },
  invalidCount: number,
): string {
  const parts = [
    counts.imported > 0
      ? `${counts.imported} paket rincian biaya diimpor ke akun Anda.`
      : 'Tidak ada paket rincian biaya baru yang diimpor.',
  ];
  if (counts.skippedExisting > 0) {
    parts.push(`${counts.skippedExisting} dilewati karena namanya sudah ada.`);
  }
  if (counts.skippedOverLimit > 0) {
    parts.push(
      `${counts.skippedOverLimit} tidak muat karena batas ${MAX_FEE_TEMPLATES_PER_USER} paket.`,
    );
  }
  if (invalidCount > 0) {
    parts.push(`${invalidCount} tidak valid dan dilewati.`);
  }
  return parts.join(' ');
}
