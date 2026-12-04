import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESETS } from '../presets';
import type { ChargePreset, ContainerEntry, InvoiceLine } from '../types';
import {
  MAX_INVOICE_LINES,
  buildLineFromPreset,
  findMatchingPreset,
  formatContainerUnitLabel,
  isLineMatchingPreset,
  isPresetActiveInLines,
  syncContainerFumigationLines,
  togglePresetLine,
  upsertPresetFromLine,
} from './presetLines';

function consignment(
  containerSize: string,
  containerCount = 1,
  extraContainers: ContainerEntry[] = [],
) {
  return { containerSize, containerCount, extraContainers };
}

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

    const afterAdd = togglePresetLine([], jasaPhyto, consignment('20'));
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0]?.unitPrice).toBe(750_000);
    expect(isPresetActiveInLines(afterAdd, jasaPhyto)).toBe(true);

    const afterSecond = togglePresetLine(afterAdd, pnbp, consignment('20'));
    expect(afterSecond).toHaveLength(2);
    expect(afterSecond[1]?.taxable).toBe(false);

    const afterRemove = togglePresetLine(afterSecond, jasaPhyto, consignment('20'));
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0]?.description).toBe('PNBP');
    expect(isPresetActiveInLines(afterRemove, jasaPhyto)).toBe(false);
  });

  it('updates Fumigation unitLabel and fixed price when container size changes', () => {
    expect(fumigation).toBeDefined();
    if (!fumigation) return;

    const initial = [buildLineFromPreset(fumigation, '20', 'f1')];
    const updated = syncContainerFumigationLines(initial, DEFAULT_PRESETS, consignment('40'));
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

describe('formatContainerUnitLabel', () => {
  it('formats container sizes as printed unit labels', () => {
    expect(formatContainerUnitLabel('40')).toBe("40'");
    expect(formatContainerUnitLabel(" 20' ")).toBe("20'");
    expect(formatContainerUnitLabel('40HC')).toBe("40HC'");
    expect(formatContainerUnitLabel('lcl')).toBe('LCL');
    expect(formatContainerUnitLabel('  ')).toBe('');
  });
});

describe('syncContainerFumigationLines', () => {
  const fumigation = DEFAULT_PRESETS.find((p) => p.id === 'fumigation');
  const jasaPhyto = DEFAULT_PRESETS.find((p) => p.id === 'jasa-phyto');
  if (!fumigation || !jasaPhyto) {
    throw new Error('Default presets missing');
  }

  const fumigationLine = (size: string, overrides: Partial<InvoiceLine> = {}): InvoiceLine => ({
    ...buildLineFromPreset(fumigation, size, `fum-${size}`),
    ...overrides,
  });
  const jasaLine = buildLineFromPreset(jasaPhyto, '20', 'jasa');

  it('sets the Fumigation quantity from the container count', () => {
    const [line] = syncContainerFumigationLines(
      [fumigationLine('40')],
      DEFAULT_PRESETS,
      consignment('40', 3),
    );
    expect(line).toMatchObject({ quantity: 3, unitLabel: "40'", unitPrice: 1_800_000 });
  });

  it('keeps a custom price so the amount becomes count × custom price', () => {
    const [line] = syncContainerFumigationLines(
      [fumigationLine('40', { unitPrice: 2_000_000 })],
      DEFAULT_PRESETS,
      consignment('40', 3),
    );
    expect(line).toMatchObject({ quantity: 3, unitPrice: 2_000_000 });
  });

  it('fills an empty price with the preset price of the size', () => {
    const [line] = syncContainerFumigationLines(
      [fumigationLine('20', { unitPrice: 0 })],
      DEFAULT_PRESETS,
      consignment('40', 2),
    );
    expect(line).toMatchObject({ quantity: 2, unitLabel: "40'", unitPrice: 1_800_000 });
  });

  it('bills LCL as a single unit regardless of the container count', () => {
    const [line] = syncContainerFumigationLines(
      [fumigationLine('20')],
      DEFAULT_PRESETS,
      consignment('LCL', 5),
    );
    expect(line).toMatchObject({ quantity: 1, unitLabel: 'LCL' });
  });

  it('treats an unparseable container count as one container', () => {
    const [line] = syncContainerFumigationLines(
      [fumigationLine('20', { quantity: 4 })],
      DEFAULT_PRESETS,
      consignment('20', Number.NaN),
    );
    expect(line?.quantity).toBe(1);
  });

  it('adds a Fumigation line for each extra container size right after the existing one', () => {
    const synced = syncContainerFumigationLines(
      [fumigationLine('20'), jasaLine],
      DEFAULT_PRESETS,
      consignment('20', 2, [{ count: 1, size: '40' }]),
    );
    expect(synced.map((l) => [l.description, l.quantity, l.unitLabel, l.unitPrice])).toEqual([
      ['Fumigation', 2, "20'", 950_000],
      ['Fumigation', 1, "40'", 1_800_000],
      ['Jasa Phyto', 1, '', 750_000],
    ]);
  });

  it('updates each container size by its unit label and keeps custom prices', () => {
    const synced = syncContainerFumigationLines(
      [
        fumigationLine('20', { unitPrice: 1_000_000 }),
        jasaLine,
        fumigationLine('40', { unitPrice: 2_000_000 }),
      ],
      DEFAULT_PRESETS,
      consignment('20', 3, [{ count: 2, size: "40'" }]),
    );
    expect(synced.map((l) => [l.id, l.quantity, l.unitLabel, l.unitPrice])).toEqual([
      ['fum-20', 3, "20'", 1_000_000],
      ['jasa', 1, '', 750_000],
      ['fum-40', 2, "40'", 2_000_000],
    ]);
  });

  it('merges container entries of the same size into one quantity', () => {
    const synced = syncContainerFumigationLines(
      [fumigationLine('20')],
      DEFAULT_PRESETS,
      consignment('20', 2, [{ count: 1, size: '20' }]),
    );
    expect(synced).toHaveLength(1);
    expect(synced[0]?.quantity).toBe(3);
  });

  it('never adds Fumigation when the invoice does not charge it', () => {
    const lines = [jasaLine];
    expect(
      syncContainerFumigationLines(
        lines,
        DEFAULT_PRESETS,
        consignment('40', 3, [{ count: 1, size: '20' }]),
      ),
    ).toEqual(lines);
  });

  it('keeps a Fumigation line whose size left the consignment instead of deleting it', () => {
    const synced = syncContainerFumigationLines(
      [fumigationLine('20'), fumigationLine('40')],
      DEFAULT_PRESETS,
      consignment('20', 2),
    );
    expect(synced.map((l) => [l.id, l.quantity])).toEqual([
      ['fum-20', 2],
      ['fum-40', 1],
    ]);
  });

  it('does not exceed the invoice line limit when adding extra sizes', () => {
    const filler = Array.from({ length: MAX_INVOICE_LINES - 1 }, (_, i) => ({
      ...jasaLine,
      id: `filler-${i}`,
    }));
    const synced = syncContainerFumigationLines(
      [fumigationLine('20'), ...filler],
      DEFAULT_PRESETS,
      consignment('20', 1, [{ count: 1, size: '40' }]),
    );
    expect(synced).toHaveLength(MAX_INVOICE_LINES);
  });
});

describe('togglePresetLine with a container-linked preset', () => {
  const fumigation = DEFAULT_PRESETS.find((p) => p.id === 'fumigation');
  if (!fumigation) {
    throw new Error('Fumigation preset missing');
  }

  it('adds Fumigation with the current container count and size', () => {
    const [line] = togglePresetLine([], fumigation, consignment('40', 3));
    expect(line).toMatchObject({ quantity: 3, unitLabel: "40'", unitPrice: 1_800_000 });
  });

  it('adds one Fumigation line per container size', () => {
    const lines = togglePresetLine(
      [],
      fumigation,
      consignment('20', 2, [{ count: 1, size: '40' }]),
    );
    expect(lines.map((l) => [l.quantity, l.unitLabel])).toEqual([
      [2, "20'"],
      [1, "40'"],
    ]);
  });
});

describe('bulk (curah) preset without a unit label', () => {
  const presetWithoutLabel: ChargePreset = {
    id: 'bulk-tilamuta',
    label: 'Muat di Tilamuta',
    showQty: true,
    unitLabelFromContainer: false,
    suggestedPrice: 10_000,
    taxable: false,
  };
  const bulkLine: InvoiceLine = {
    id: 'bulk-1',
    description: 'Muat di Tilamuta',
    showQty: true,
    unitLabel: '',
    quantity: 3981.5,
    unitPrice: 10_000,
    taxable: false,
  };

  it('builds a qty line with an empty unit label', () => {
    const line = buildLineFromPreset(
      { ...presetWithoutLabel, defaultUnitLabel: '' },
      '20',
      'bulk-new',
    );
    expect(line).toMatchObject({
      description: 'Muat di Tilamuta',
      showQty: true,
      unitLabel: '',
      quantity: 1,
      unitPrice: 10_000,
    });
  });

  it('falls back to an empty unit label when defaultUnitLabel is omitted', () => {
    const line = buildLineFromPreset(presetWithoutLabel, '20', 'bulk-new');
    expect(line.unitLabel).toBe('');
    expect(line.showQty).toBe(true);
  });

  it('saves a decimal-qty line as a preset and ignores qty on re-save', () => {
    const created = upsertPresetFromLine([], bulkLine, "20'");
    expect(created.status).toBe('created');
    expect(created.presets[0]).toMatchObject({
      showQty: true,
      unitLabelFromContainer: false,
      defaultUnitLabel: undefined,
      suggestedPrice: 10_000,
    });

    expect(upsertPresetFromLine(created.presets, bulkLine, "20'").status).toBe('unchanged');
  });
});
