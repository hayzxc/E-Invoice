import type { ChargePreset, InvoiceDraft, InvoiceLine } from '../types';

export const MAX_INVOICE_LINES = 20;

export function createLineId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export type ConsignmentSyncInput = Pick<
  InvoiceDraft,
  'containerCount' | 'containerSize' | 'extraContainers'
>;

function cleanContainerSize(size: string): string {
  return size.trim().replace(/'$/, '');
}

export function formatContainerUnitLabel(size: string): string {
  const cleanSize = cleanContainerSize(size);
  if (cleanSize.toUpperCase() === 'LCL') {
    return 'LCL';
  }
  return cleanSize ? `${cleanSize}'` : '';
}

export function resolvePresetPrice(preset: ChargePreset, containerSize: string): number {
  const byContainer = preset.suggestedPriceByContainer?.[cleanContainerSize(containerSize)];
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

  return {
    id,
    description: preset.label,
    showQty: preset.showQty,
    quantity: 1,
    unitLabel: preset.unitLabelFromContainer
      ? formatContainerUnitLabel(containerSize)
      : (preset.defaultUnitLabel ?? ''),
    unitPrice: resolvePresetPrice(preset, containerSize),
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

  const cleanSize = cleanContainerSize(containerSize);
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
  consignment: ConsignmentSyncInput,
): InvoiceLine[] {
  const target = preset.label.trim().toLowerCase();
  const existingIndex = lines.findIndex((line) => line.description.trim().toLowerCase() === target);

  if (existingIndex !== -1) {
    return lines.filter((_, idx) => idx !== existingIndex);
  }

  if (lines.length >= MAX_INVOICE_LINES) {
    return lines;
  }

  const added = [...lines, buildLineFromPreset(preset, consignment.containerSize)];
  return preset.unitLabelFromContainer
    ? syncContainerFumigationLines(added, [preset], consignment)
    : added;
}

type ContainerGroup = { size: string; unitLabel: string; count: number };

/** One group per printed unit label; entries of the same size are summed, LCL bills as 1. */
function toContainerGroups(consignment: ConsignmentSyncInput): ContainerGroup[] {
  const entries = [
    { count: consignment.containerCount, size: consignment.containerSize },
    ...(consignment.extraContainers ?? []),
  ];
  const groups: ContainerGroup[] = [];
  for (const entry of entries) {
    const size = cleanContainerSize(entry.size);
    if (!size) {
      continue;
    }
    const unitLabel = formatContainerUnitLabel(size);
    const isValidCount = Number.isInteger(entry.count) && entry.count >= 1;
    const count = unitLabel === 'LCL' || !isValidCount ? 1 : entry.count;
    const sameSize = groups.find((group) => group.unitLabel === unitLabel);
    if (!sameSize) {
      groups.push({ size, unitLabel, count });
    } else if (unitLabel !== 'LCL') {
      sameSize.count += count;
    }
  }
  return groups;
}

/**
 * Pairs each container group with a Fumigation line: first by identical unit label, then the
 * remaining groups take the remaining lines in order (a size change). Groups left over need a
 * new line; lines left over keep their content.
 */
function assignGroupsToLines(
  lines: InvoiceLine[],
  lineIndexes: number[],
  groups: ContainerGroup[],
): { assignments: Map<number, ContainerGroup>; unassignedGroups: ContainerGroup[] } {
  const freeIndexes = [...lineIndexes];
  const assignments = new Map<number, ContainerGroup>();
  const assign = (idx: number, group: ContainerGroup) => {
    assignments.set(idx, group);
    freeIndexes.splice(freeIndexes.indexOf(idx), 1);
  };

  const sizeChangedGroups: ContainerGroup[] = [];
  for (const group of groups) {
    const idx = freeIndexes.find((i) => lines[i]?.unitLabel.trim() === group.unitLabel);
    if (idx === undefined) {
      sizeChangedGroups.push(group);
    } else {
      assign(idx, group);
    }
  }

  const unassignedGroups: ContainerGroup[] = [];
  for (const group of sizeChangedGroups) {
    const idx = freeIndexes[0];
    if (idx === undefined) {
      unassignedGroups.push(group);
    } else {
      assign(idx, group);
    }
  }
  return { assignments, unassignedGroups };
}

function presetPrices(preset: ChargePreset): Set<number> {
  const prices = new Set<number>(Object.values(preset.suggestedPriceByContainer ?? {}));
  if (preset.suggestedPrice !== null) {
    prices.add(preset.suggestedPrice);
  }
  return prices;
}

/**
 * Keeps the container-linked (Fumigation) lines in step with the consignment: quantity and unit
 * label follow each container size. A price the admin typed is kept, so the amount becomes
 * count × that price; an empty or preset price moves to the preset price of the new size.
 * Fumigation is never added to an invoice that does not already charge it.
 */
export function syncContainerFumigationLines(
  lines: InvoiceLine[],
  presets: ChargePreset[],
  consignment: ConsignmentSyncInput,
): InvoiceLine[] {
  const preset = presets.find((p) => p.unitLabelFromContainer);
  if (!preset) {
    return lines;
  }
  const presetLabel = normalizeLabel(preset.label);
  const fumigationIndexes = lines.flatMap((line, idx) =>
    line.showQty && normalizeLabel(line.description) === presetLabel ? [idx] : [],
  );
  const groups = toContainerGroups(consignment);
  if (fumigationIndexes.length === 0 || groups.length === 0) {
    return lines;
  }

  const knownPrices = presetPrices(preset);
  const applyGroup = (line: InvoiceLine, group: ContainerGroup): InvoiceLine => {
    const sizePrice = preset.suggestedPriceByContainer?.[group.size];
    const hasCustomPrice = line.unitPrice !== 0 && !knownPrices.has(line.unitPrice);
    return {
      ...line,
      quantity: group.count,
      unitLabel: group.unitLabel,
      unitPrice: sizePrice === undefined || hasCustomPrice ? line.unitPrice : sizePrice,
    };
  };

  const { assignments, unassignedGroups } = assignGroupsToLines(lines, fumigationIndexes, groups);
  const synced = lines.map((line, idx) => {
    const group = assignments.get(idx);
    return group ? applyGroup(line, group) : line;
  });

  const room = Math.max(0, MAX_INVOICE_LINES - synced.length);
  const addedLines = unassignedGroups
    .slice(0, room)
    .map((group) => ({ ...buildLineFromPreset(preset, group.size), quantity: group.count }));
  const insertAt = Math.max(...fumigationIndexes) + 1;
  return [...synced.slice(0, insertAt), ...addedLines, ...synced.slice(insertAt)];
}
