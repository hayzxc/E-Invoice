import { STORAGE_KEYS } from '../constants';
import { createDefaultSettings } from '../defaults';
import { appSettingsSchema } from '../schema';
import type { AppSettings } from '../types';
import { isLocalStorageAvailable } from './draftStorage';

export function loadSettings(): {
  settings: AppSettings;
  corrupted: boolean;
  storageAvailable: boolean;
} {
  if (!isLocalStorageAvailable()) {
    return {
      settings: createDefaultSettings(),
      corrupted: false,
      storageAvailable: false,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) {
      return {
        settings: createDefaultSettings(),
        corrupted: false,
        storageAvailable: true,
      };
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = appSettingsSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        settings: createDefaultSettings(),
        corrupted: true,
        storageAvailable: true,
      };
    }
    return {
      settings: {
        ...createDefaultSettings(),
        ...validated.data,
        pphRateBps: validated.data.pphRateBps ?? createDefaultSettings().pphRateBps,
        palletsPresets: validated.data.palletsPresets ?? createDefaultSettings().palletsPresets,
      },
      corrupted: false,
      storageAvailable: true,
    };
  } catch {
    return {
      settings: createDefaultSettings(),
      corrupted: true,
      storageAvailable: true,
    };
  }
}

export function saveSettings(settings: AppSettings): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function resetSettings(): AppSettings {
  const defaults = createDefaultSettings();
  saveSettings(defaults);
  return defaults;
}
