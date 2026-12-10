import { describe, expect, it } from 'vitest';
import { PALLETS_INDOKOM_SAMPLE } from '../samples';
import {
  cloneLinesWithFreshIds,
  feeTemplateInputFromDraft,
  filterFeeTemplatesByType,
  formatImportSummary,
} from './feeTemplates';

describe('feeTemplates', () => {
  it('keeps only the packages of the invoice type being edited', () => {
    const base = {
      ppnEnabled: true,
      pphEnabled: false,
      lines: PALLETS_INDOKOM_SAMPLE.lines,
      updatedAt: 1000,
    };
    const templates = [
      { ...base, id: 'p', name: 'Indokom', templateType: 'pallets' as const },
      { ...base, id: 'f', name: 'Standar', templateType: 'fumigation' as const },
    ];

    expect(filterFeeTemplatesByType(templates, 'pallets').map((t) => t.id)).toEqual(['p']);
    expect(filterFeeTemplatesByType(templates, 'fumigation').map((t) => t.id)).toEqual(['f']);
  });

  it('clones lines with fresh ids without mutating originals', () => {
    const cloned = cloneLinesWithFreshIds(PALLETS_INDOKOM_SAMPLE.lines);
    expect(cloned).toHaveLength(PALLETS_INDOKOM_SAMPLE.lines.length);
    expect(cloned[0]?.id).not.toBe(PALLETS_INDOKOM_SAMPLE.lines[0]?.id);
    expect(cloned[0]?.description).toBe(PALLETS_INDOKOM_SAMPLE.lines[0]?.description);
  });
});

describe('feeTemplateInputFromDraft', () => {
  it('takes the fee lines, title and tax switches of the draft under the given name', () => {
    const input = feeTemplateInputFromDraft(
      ' Indokom ',
      'pallets',
      {
        ...PALLETS_INDOKOM_SAMPLE,
        pphRateBps: undefined,
      },
      250,
    );

    expect(input).toEqual({
      name: ' Indokom ',
      templateType: 'pallets',
      ourFeeTitle: PALLETS_INDOKOM_SAMPLE.ourFeeTitle,
      ppnEnabled: PALLETS_INDOKOM_SAMPLE.ppnEnabled,
      ppnRateBps: PALLETS_INDOKOM_SAMPLE.ppnRateBps,
      pphEnabled: Boolean(PALLETS_INDOKOM_SAMPLE.pphEnabled),
      pphRateBps: 250,
      lines: PALLETS_INDOKOM_SAMPLE.lines,
    });
  });
});

describe('formatImportSummary', () => {
  it('reports only the imported count when nothing was skipped', () => {
    expect(formatImportSummary({ imported: 3, skippedExisting: 0, skippedOverLimit: 0 }, 0)).toBe(
      '3 paket rincian biaya diimpor ke akun Anda.',
    );
  });

  it('explains every reason a package was skipped', () => {
    expect(formatImportSummary({ imported: 1, skippedExisting: 2, skippedOverLimit: 4 }, 1)).toBe(
      '1 paket rincian biaya diimpor ke akun Anda. 2 dilewati karena namanya sudah ada. ' +
        '4 tidak muat karena batas 50 paket. 1 tidak valid dan dilewati.',
    );
  });

  it('says so when nothing was imported', () => {
    expect(formatImportSummary({ imported: 0, skippedExisting: 2, skippedOverLimit: 0 }, 0)).toBe(
      'Tidak ada paket rincian biaya baru yang diimpor. 2 dilewati karena namanya sudah ada.',
    );
  });
});
