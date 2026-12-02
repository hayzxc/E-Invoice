import { describe, expect, it } from 'vitest';
import { removeMessrsMemoryEntry, searchMessrsMemory, upsertMessrsMemory } from './messrsMemory';

describe('messrsMemory', () => {
  it('grows database as new messrs recipients are typed and skips short prefixes', () => {
    let db = upsertMessrsMemory([], ['PT'], 1000);
    expect(db).toHaveLength(0);

    db = upsertMessrsMemory(db, ['CV. ALPHA AGRO INDONESIA', 'SURABAYA'], 2000);
    expect(db).toHaveLength(1);

    db = upsertMessrsMemory(
      db,
      ['PT. ARSANTA MITRA LOGISTIK', 'Tangerang Selatan Banten 15337'],
      3000,
    );
    expect(db).toHaveLength(2);
  });

  it('updates existing entry case-insensitively and increments usageCount', () => {
    let db = upsertMessrsMemory([], ['CV. ALPHA AGRO INDONESIA', 'SURABAYA'], 1000);
    db = upsertMessrsMemory(db, ['cv. alpha agro indonesia', 'QQ. TIGA JUANA', 'SURABAYA'], 2000);

    expect(db).toHaveLength(1);
    expect(db[0]?.usageCount).toBe(2);
    expect(db[0]?.lines).toEqual(['cv. alpha agro indonesia', 'QQ. TIGA JUANA', 'SURABAYA']);
  });

  it('searches by prefix, name substring, and address lines', () => {
    let db = upsertMessrsMemory([], ['CV. ALPHA AGRO INDONESIA', 'SURABAYA'], 1000);
    db = upsertMessrsMemory(db, ['PT. ARSANTA MITRA LOGISTIK', 'Tangerang Selatan'], 2000);

    expect(searchMessrsMemory(db, 'cv. a').map((e) => e.name)).toEqual([
      'CV. ALPHA AGRO INDONESIA',
    ]);
    expect(searchMessrsMemory(db, 'tangerang').map((e) => e.name)).toEqual([
      'PT. ARSANTA MITRA LOGISTIK',
    ]);
    expect(searchMessrsMemory(db, '').length).toBe(2);
  });

  it('removes an entry by id', () => {
    const db = upsertMessrsMemory([], ['CV. ALPHA AGRO INDONESIA', 'SURABAYA'], 1000);
    const id = db[0]?.id ?? '';
    expect(removeMessrsMemoryEntry(db, id)).toEqual([]);
  });
});
