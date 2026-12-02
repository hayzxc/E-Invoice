import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESETS } from '../presets';
import type { InvoiceLine } from '../types';
import {
  buildLineFromPreset,
  findMatchingPreset,
  isLineMatchingPreset,
  isPresetActiveInLines,
  syncContainerFumigationLines,
  togglePresetLine,
  upsertPresetFromLine,
} from './presetLines';

describe('presetLines', () => {
  const fumigation = DEFAULT_PRESETS.find((p) => p.id === 'fumigation');
  const jasaPhyto = DEFAULT_PRESETS.find((p) => p.id === 'jasa-phyto');
  const pnbp = DEFAULT_PRESETS.find((p) => p.id === 'pnbp');

  it('builds Fumigation line with 20ft and 40ft fixed prices', () => {
    expect(fumigation).toBeDefined();
    if (!fumigation) return;

    const line20 = buildLineFromPreset(fumigation, '20', 'id-20');
    expect(line20.unitPrice).toBe(950_000);
    expect(line20.unitLabel).toBe("20'");
    expect(line20.showQty).toBe(true);
    expect(line20.taxable).toBe(true);

    const line40 = buildLineFromPreset(fumigation, '40', 'id-40');
    expect(line40.unitPrice).toBe(1_800_000);
    expect(line40.unitLabel).toBe("40'");
  });

  it('toggles optional services on and off depending on customer needs', () => {
    expect(jasaPhyto).toBeDefined();
    expect(pnbp).toBeDefined();
    if (!jasaPhyto || !pnbp) return;

    const afterAdd = togglePresetLine([], jasaPhyto, '20');
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0]?.unitPrice).toBe(750_000);
    expect(isPresetActiveInLines(afterAdd, jasaPhyto)).toBe(true);

    const afterSecond = togglePresetLine(afterAdd, pnbp, '20');
    expect(afterSecond).toHaveLength(2);
    expect(afterSecond[1]?.taxable).toBe(false);

    const afterRemove = togglePresetLine(afterSecond, jasaPhyto, '20');
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0]?.description).toBe('PNBP');
    expect(isPresetActiveInLines(afterRemove, jasaPhyto)).toBe(false);
  });

  it('updates Fumigation unitLabel and fixed price when container size changes', () => {
    expect(fumigation).toBeDefined();
    if (!fumigation) return;

    const initial = [buildLineFromPreset(fumigation, '20', 'f1')];
    const updated = syncContainerFumigationLines(initial, DEFAULT_PRESETS, '40');
    expect(updated[0]?.unitLabel).toBe("40'");
    expect(updated[0]?.unitPrice).toBe(1_800_000);
  });

  it('saves an empty/custom line as a reusable preset module across invoices', () => {
    const customLine: InvoiceLine = {
      id: 'custom-1',
      description: '  Biaya Trucking  ',
      showQty: true,
      quantity: 2,
      unitLabel: 'box',
      unitPrice: 450_000,
      taxable: false,
    };

    const created = upsertPresetFromLine(DEFAULT_PRESETS, customLine, '20');
    expect(created.status).toBe('created');
    expect(created.presets).toHaveLength(DEFAULT_PRESETS.length + 1);

    const savedPreset = findMatchingPreset(created.presets, 'biaya trucking');
    expect(savedPreset).toBeDefined();
    if (!savedPreset) return;
    expect(savedPreset.label).toBe('Biaya Trucking');
    expect(savedPreset.suggestedPrice).toBe(450_000);
    expect(savedPreset.showQty).toBe(true);
    expect(savedPreset.defaultUnitLabel).toBe('box');
    expect(savedPreset.taxable).toBe(false);
    expect(isLineMatchingPreset(customLine, savedPreset, '20')).toBe(true);

    // Reuse saved module in a new invoice
    const reusedLine = buildLineFromPreset(savedPreset, '40', 'new-inv-1');
    expect(reusedLine.description).toBe('Biaya Trucking');
    expect(reusedLine.unitPrice).toBe(450_000);
    expect(reusedLine.showQty).toBe(true);
    expect(reusedLine.unitLabel).toBe('box');
    expect(reusedLine.taxable).toBe(false);

    // Unchanged line returns unchanged status
    const unchanged = upsertPresetFromLine(created.presets, customLine, '20');
    expect(unchanged.status).toBe('unchanged');

    // Updating price updates existing preset
    const updatedLine: InvoiceLine = { ...customLine, unitPrice: 500_000 };
    const updated = upsertPresetFromLine(created.presets, updatedLine, '20');
    expect(updated.status).toBe('updated');
    expect(findMatchingPreset(updated.presets, 'Biaya Trucking')?.suggestedPrice).toBe(500_000);
  });

  it('rejects saving a preset when description is empty', () => {
    const blankLine = buildLineFromPreset(undefined, '20', 'blank-1');
    const result = upsertPresetFromLine(DEFAULT_PRESETS, blankLine, '20');
    expect(result.status).toBe('invalid');
    expect(result.presets).toBe(DEFAULT_PRESETS);
  });
});
