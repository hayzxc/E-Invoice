import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../defaults';
import type { SavedFeeTemplate } from '../types';
import {
  applyFeeModuleBackupToSettings,
  parseFeeModuleBackup,
  serializeFeeModuleBackup,
} from './feeModuleBackup';

describe('feeModuleBackup', () => {
  it('serializes and parses all fee module settings and templates', () => {
    const settings = {
      ...createDefaultSettings(),
      ppnRateBps: 1200,
      pphRateBps: 200,
    };
    const templates: SavedFeeTemplate[] = [
      {
        id: 'tpl-1',
        name: 'PT Indokom',
        templateType: 'pallets',
        ourFeeTitle: 'Pallet Kayu',
        ppnEnabled: true,
        ppnRateBps: 1200,
        pphEnabled: true,
        pphRateBps: 200,
        lines: [
          {
            id: 'line-1',
            description: 'Standar ISPM 15',
            showQty: true,
            quantity: 100,
            unitLabel: 'Pcs',
            unitPrice: 210_000,
            taxable: true,
          },
        ],
        updatedAt: 1700000000000,
      },
    ];

    const json = serializeFeeModuleBackup(settings, templates);
    const parsed = parseFeeModuleBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error('Expected valid backup');
    }

    expect(parsed.data.ppnRateBps).toBe(1200);
    expect(parsed.data.pphRateBps).toBe(200);
    expect(parsed.data.presets.length).toBe(settings.presets.length);
    expect(parsed.data.palletsPresets.length).toBe(settings.palletsPresets?.length);
    expect(parsed.data.feeTemplates).toHaveLength(1);
    expect(parsed.data.feeTemplates[0]?.ppnRateBps).toBe(1200);

    const merged = applyFeeModuleBackupToSettings(createDefaultSettings(), parsed.data);
    expect(merged.ppnRateBps).toBe(1200);
    expect(merged.pphRateBps).toBe(200);
  });

  it('rejects invalid JSON or mismatched schema', () => {
    expect(parseFeeModuleBackup('not-json').ok).toBe(false);
    expect(parseFeeModuleBackup(JSON.stringify({ version: 99 })).ok).toBe(false);
  });
});
