import { describe, expect, it } from 'vitest';
import { PALLETS_INDOKOM_SAMPLE } from '../samples';
import {
  cloneLinesWithFreshIds,
  filterFeeTemplatesByType,
  removeFeeTemplate,
  upsertFeeTemplate,
} from './feeTemplates';

describe('feeTemplates', () => {
  it('creates, updates, filters, and removes saved fee templates', () => {
    const first = upsertFeeTemplate(
      [],
      {
        name: 'PT Indokom - Pallet',
        templateType: 'pallets',
        ourFeeTitle: 'Pallet Kayu Export Quality',
        ppnEnabled: true,
        pphEnabled: true,
        lines: PALLETS_INDOKOM_SAMPLE.lines,
      },
      1000,
    );

    expect(first.status).toBe('created');
    expect(first.templates).toHaveLength(1);
    expect(first.templates[0]?.ourFeeTitle).toBe('Pallet Kayu Export Quality');

    const updated = upsertFeeTemplate(
      first.templates,
      {
        name: '  pt indokom - pallet ',
        templateType: 'pallets',
        ourFeeTitle: 'Pallet Lokal',
        ppnEnabled: false,
        pphEnabled: false,
        lines: PALLETS_INDOKOM_SAMPLE.lines.slice(0, 1),
      },
      2000,
    );

    expect(updated.status).toBe('updated');
    expect(updated.templates).toHaveLength(1);
    expect(updated.templates[0]?.lines).toHaveLength(1);
    expect(updated.templates[0]?.ppnEnabled).toBe(false);

    const fumigation = upsertFeeTemplate(
      updated.templates,
      {
        name: 'Fumigasi Standar',
        templateType: 'fumigation',
        ppnEnabled: true,
        pphEnabled: false,
        lines: PALLETS_INDOKOM_SAMPLE.lines.slice(0, 1),
      },
      3000,
    );

    expect(filterFeeTemplatesByType(fumigation.templates, 'pallets')).toHaveLength(1);
    expect(filterFeeTemplatesByType(fumigation.templates, 'fumigation')).toHaveLength(1);

    const idToRemove = updated.templates[0]?.id;
    if (!idToRemove) {
      throw new Error('Missing template id');
    }
    const afterRemove = removeFeeTemplate(fumigation.templates, idToRemove);
    expect(filterFeeTemplatesByType(afterRemove, 'pallets')).toHaveLength(0);
    expect(filterFeeTemplatesByType(afterRemove, 'fumigation')).toHaveLength(1);
  });

  it('clones lines with fresh ids without mutating originals', () => {
    const cloned = cloneLinesWithFreshIds(PALLETS_INDOKOM_SAMPLE.lines);
    expect(cloned).toHaveLength(PALLETS_INDOKOM_SAMPLE.lines.length);
    expect(cloned[0]?.id).not.toBe(PALLETS_INDOKOM_SAMPLE.lines[0]?.id);
    expect(cloned[0]?.description).toBe(PALLETS_INDOKOM_SAMPLE.lines[0]?.description);
  });
});
