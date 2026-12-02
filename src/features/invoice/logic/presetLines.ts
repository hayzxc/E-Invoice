import type { ChargePreset, InvoiceLine } from '../types';

export const MAX_INVOICE_LINES = 20;

export function createLineId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function resolvePresetPrice(preset: ChargePreset, containerSize: string): number {
  const cleanSize = containerSize.trim().replace(/'$/, '');
  const byContainer = preset.suggestedPriceByContainer?.[cleanSize];
  return byContainer ?? preset.suggestedPrice ?? 0;
}

export function buildLineFromPreset(
  preset: ChargePreset | undefined,
  containerSize: string,
  id = createLineId(),
): InvoiceLine {
  if (!preset) {
    return {
      id,
      description: '',
      showQty: false,
      quantity: 1,
      unitLabel: '',
      unitPrice: 0,
      taxable: true,
    };
  }

  const cleanSize = containerSize.trim().replace(/'$/, '');
  const containerUnitLabel =
    cleanSize.toUpperCase() === 'LCL' ? 'LCL' : cleanSize ? `${cleanSize}'` : '';
  return {
    id,
    description: preset.label,
    showQty: preset.showQty,
    quantity: 1,
    unitLabel: preset.unitLabelFromContainer ? containerUnitLabel : (preset.defaultUnitLabel ?? ''),
    unitPrice: resolvePresetPrice(preset, cleanSize),
    taxable: preset.taxable,
  };
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase();
}

function createPresetId(label: string, existingIds: Set<string>): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const base = slug || 'preset';
  if (!existingIds.has(base)) {
    return base;
  }
  let counter = 2;
  while (existingIds.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function findMatchingPreset(
  presets: ChargePreset[],
  description: string,
): ChargePreset | undefined {
  const target = normalizeLabel(description);
  if (!target) {
    return undefined;
  }
  return presets.find((preset) => normalizeLabel(preset.label) === target);
}

export function isLineMatchingPreset(
  line: InvoiceLine,
  preset: ChargePreset,
  containerSize: string,
): boolean {
  if (normalizeLabel(line.description) !== normalizeLabel(preset.label)) {
    return false;
  }
  const expectedPrice = resolvePresetPrice(preset, containerSize);
  const cleanUnitLabel = line.unitLabel.trim();
  const expectedUnitLabel = preset.unitLabelFromContainer
    ? cleanUnitLabel
    : (preset.defaultUnitLabel ?? '').trim();

  return (
    line.showQty === preset.showQty &&
    line.taxable === preset.taxable &&
    line.unitPrice === expectedPrice &&
    (!line.showQty || cleanUnitLabel === expectedUnitLabel)
  );
}

export type UpsertPresetResult = {
  presets: ChargePreset[];
  status: 'created' | 'updated' | 'unchanged' | 'invalid';
};

export function upsertPresetFromLine(
  presets: ChargePreset[],
  line: InvoiceLine,
  containerSize: string,
): UpsertPresetResult {
  const cleanLabel = line.description.trim().slice(0, 60);
  if (!cleanLabel) {
    return { presets, status: 'invalid' };
  }

  const cleanSize = containerSize.trim().replace(/'$/, '');
  const cleanUnitLabel = line.showQty ? line.unitLabel.trim().slice(0, 6) : '';
  const suggestedPrice = line.unitPrice !== 0 ? line.unitPrice : null;

  const existing = findMatchingPreset(presets, cleanLabel);
  if (existing) {
    if (isLineMatchingPreset(line, existing, containerSize)) {
      return { presets, status: 'unchanged' };
    }

    const nextByContainer =
      existing.unitLabelFromContainer && cleanSize
        ? { ...(existing.suggestedPriceByContainer ?? {}), [cleanSize]: line.unitPrice }
        : existing.suggestedPriceByContainer;

    const updated: ChargePreset = {
      ...existing,
      label: cleanLabel,
      showQty: line.showQty,
      defaultUnitLabel: existing.unitLabelFromContainer
        ? existing.defaultUnitLabel
        : cleanUnitLabel || undefined,
      suggestedPrice,
      suggestedPriceByContainer: nextByContainer,
      taxable: line.taxable,
    };

    return {
      presets: presets.map((preset) => (preset.id === existing.id ? updated : preset)),
      status: 'updated',
    };
  }

  const existingIds = new Set(presets.map((preset) => preset.id));
  const created: ChargePreset = {
    id: createPresetId(cleanLabel, existingIds),
    label: cleanLabel,
    showQty: line.showQty,
    unitLabelFromContainer: false,
    defaultUnitLabel: cleanUnitLabel || undefined,
    suggestedPrice,
    taxable: line.taxable,
  };

  return {
    presets: [...presets, created],
    status: 'created',
  };
}

export function isPresetActiveInLines(lines: InvoiceLine[], preset: ChargePreset): boolean {
  const target = preset.label.trim().toLowerCase();
  return lines.some((line) => line.description.trim().toLowerCase() === target);
}

export function togglePresetLine(
  lines: InvoiceLine[],
  preset: ChargePreset,
  containerSize: string,
): InvoiceLine[] {
  const target = preset.label.trim().toLowerCase();
  const existingIndex = lines.findIndex((line) => line.description.trim().toLowerCase() === target);

  if (existingIndex !== -1) {
    return lines.filter((_, idx) => idx !== existingIndex);
  }

  if (lines.length >= MAX_INVOICE_LINES) {
    return lines;
  }

  return [...lines, buildLineFromPreset(preset, containerSize)];
}

export function syncContainerFumigationLines(
  lines: InvoiceLine[],
  presets: ChargePreset[],
  nextContainerSize: string,
): InvoiceLine[] {
  const fumigationPreset = presets.find((p) => p.unitLabelFromContainer);
  if (!fumigationPreset) {
    return lines;
  }

  const cleanSize = nextContainerSize.trim().replace(/'$/, '');
  const nextUnitLabel =
    cleanSize.toUpperCase() === 'LCL' ? 'LCL' : cleanSize ? `${cleanSize}'` : '';
  const knownPrices = new Set<number>(
    Object.values(fumigationPreset.suggestedPriceByContainer ?? {}),
  );
  if (fumigationPreset.suggestedPrice !== null) {
    knownPrices.add(fumigationPreset.suggestedPrice);
  }
  const nextPrice = fumigationPreset.suggestedPriceByContainer?.[cleanSize];

  return lines.map((line) => {
    if (
      line.description.trim().toLowerCase() !== fumigationPreset.label.trim().toLowerCase() ||
      !line.showQty
    ) {
      return line;
    }
    const shouldUpdatePrice = nextPrice !== undefined && knownPrices.has(line.unitPrice);
    return {
      ...line,
      unitLabel: nextUnitLabel,
      unitPrice: shouldUpdatePrice ? nextPrice : line.unitPrice,
    };
  });
}
