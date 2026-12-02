import type { InvoiceLine, InvoiceTemplateType, SavedFeeTemplate } from '../types';
import { createLineId } from './presetLines';

const MAX_FEE_TEMPLATES = 50;

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function createTemplateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fee-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function cloneLinesWithFreshIds(lines: InvoiceLine[]): InvoiceLine[] {
  return lines.map((line) => ({
    ...line,
    id: createLineId(),
  }));
}

export type UpsertFeeTemplateResult = {
  templates: SavedFeeTemplate[];
  status: 'created' | 'updated' | 'invalid';
  saved?: SavedFeeTemplate;
};

export function upsertFeeTemplate(
  templates: SavedFeeTemplate[],
  input: {
    name: string;
    templateType: InvoiceTemplateType;
    ourFeeTitle?: string;
    ppnEnabled: boolean;
    ppnRateBps?: number;
    pphEnabled: boolean;
    pphRateBps?: number;
    lines: InvoiceLine[];
  },
  now = Date.now(),
): UpsertFeeTemplateResult {
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName || input.lines.length === 0) {
    return { templates, status: 'invalid' };
  }

  const key = normalizeKey(cleanName);
  const existingIndex = templates.findIndex(
    (item) => item.templateType === input.templateType && normalizeKey(item.name) === key,
  );

  const clonedLines = input.lines.map((line) => ({ ...line }));
  const cleanTitle = input.ourFeeTitle?.trim();

  if (existingIndex !== -1) {
    const existing = templates[existingIndex];
    if (!existing) {
      return { templates, status: 'invalid' };
    }
    const updated: SavedFeeTemplate = {
      ...existing,
      name: cleanName,
      ourFeeTitle: cleanTitle || undefined,
      ppnEnabled: input.ppnEnabled,
      ppnRateBps: input.ppnRateBps,
      pphEnabled: input.pphEnabled,
      pphRateBps: input.pphRateBps,
      lines: clonedLines,
      updatedAt: now,
    };
    const next = templates
      .map((item, idx) => (idx === existingIndex ? updated : item))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return { templates: next, status: 'updated', saved: updated };
  }

  const created: SavedFeeTemplate = {
    id: createTemplateId(),
    name: cleanName,
    templateType: input.templateType,
    ourFeeTitle: cleanTitle || undefined,
    ppnEnabled: input.ppnEnabled,
    ppnRateBps: input.ppnRateBps,
    pphEnabled: input.pphEnabled,
    pphRateBps: input.pphRateBps,
    lines: clonedLines,
    updatedAt: now,
  };

  const next = [created, ...templates]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_FEE_TEMPLATES);
  return { templates: next, status: 'created', saved: created };
}

export function removeFeeTemplate(templates: SavedFeeTemplate[], id: string): SavedFeeTemplate[] {
  return templates.filter((item) => item.id !== id);
}

export function filterFeeTemplatesByType(
  templates: SavedFeeTemplate[],
  templateType: InvoiceTemplateType,
): SavedFeeTemplate[] {
  return templates.filter((item) => item.templateType === templateType);
}
