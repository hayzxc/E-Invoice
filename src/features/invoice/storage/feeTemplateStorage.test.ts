import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../constants';
import { hasDecidedLocalImport, markLocalImportDecided } from './feeTemplateStorage';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

describe('local fee package import decision', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('remembers the decision per account on this browser', () => {
    expect(hasDecidedLocalImport('u-eva')).toBe(false);

    markLocalImportDecided('u-eva');

    expect(hasDecidedLocalImport('u-eva')).toBe(true);
    expect(hasDecidedLocalImport('u-budi')).toBe(false);
  });

  it('keeps the packages stored in this browser untouched', () => {
    storage.setItem(STORAGE_KEYS.feeTemplates, '[{"keep":true}]');

    markLocalImportDecided('u-eva');

    expect(storage.getItem(STORAGE_KEYS.feeTemplates)).toBe('[{"keep":true}]');
  });

  it('treats an unreadable record as undecided', () => {
    storage.setItem(STORAGE_KEYS.feeTemplatesImportDecided, 'not json');

    expect(hasDecidedLocalImport('u-eva')).toBe(false);
    markLocalImportDecided('u-eva');
    expect(hasDecidedLocalImport('u-eva')).toBe(true);
  });
});
