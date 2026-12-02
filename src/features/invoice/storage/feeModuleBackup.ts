import { z } from 'zod';
import { DEFAULT_PPH_RATE_BPS } from '../constants';
import { createDefaultSettings } from '../defaults';
import { chargePresetSchema } from '../schema';
import type { AppSettings, ChargePreset, SavedFeeTemplate } from '../types';
import { savedFeeTemplateSchema } from './feeTemplateStorage';

export const feeModuleBackupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().optional(),
  ppnRateBps: z.number().int().min(0).max(10_000),
  pphRateBps: z.number().int().min(0).max(10_000),
  presets: z.array(chargePresetSchema).max(30),
  palletsPresets: z.array(chargePresetSchema).max(30),
  feeTemplates: z.array(savedFeeTemplateSchema).max(50),
});

export type FeeModuleBackup = z.infer<typeof feeModuleBackupSchema>;

export function buildFeeModuleBackup(
  settings: AppSettings,
  feeTemplates: SavedFeeTemplate[],
  exportedAt = new Date().toISOString(),
): FeeModuleBackup {
  const defaults = createDefaultSettings();
  return {
    version: 1,
    exportedAt,
    ppnRateBps: settings.ppnRateBps,
    pphRateBps: settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS,
    presets: settings.presets,
    palletsPresets: settings.palletsPresets ?? defaults.palletsPresets ?? [],
    feeTemplates,
  };
}

export function serializeFeeModuleBackup(
  settings: AppSettings,
  feeTemplates: SavedFeeTemplate[],
): string {
  return JSON.stringify(buildFeeModuleBackup(settings, feeTemplates), null, 2);
}

export function parseFeeModuleBackup(
  rawJson: string,
): { ok: true; data: FeeModuleBackup } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    const validated = feeModuleBackupSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        ok: false,
        error: 'Format file settingan modul rincian biaya tidak valid.',
      };
    }
    return { ok: true, data: validated.data };
  } catch {
    return {
      ok: false,
      error: 'File bukan JSON yang valid.',
    };
  }
}

export function applyFeeModuleBackupToSettings(
  current: AppSettings,
  backup: FeeModuleBackup,
): AppSettings {
  const clonePreset = (preset: ChargePreset): ChargePreset => ({
    ...preset,
    suggestedPriceByContainer: preset.suggestedPriceByContainer
      ? { ...preset.suggestedPriceByContainer }
      : undefined,
  });

  return {
    ...current,
    ppnRateBps: backup.ppnRateBps,
    pphRateBps: backup.pphRateBps,
    presets: backup.presets.map(clonePreset),
    palletsPresets: backup.palletsPresets.map(clonePreset),
  };
}
