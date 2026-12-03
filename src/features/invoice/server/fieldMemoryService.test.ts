import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import type { MemoryFieldType } from '@/generated/prisma/enums';
import {
  deleteFieldMemory,
  listFieldMemories,
  normalizeMemoryKey,
  recordFieldMemoriesFromDraft,
} from './fieldMemoryService';

describe('normalizeMemoryKey', () => {
  it('ignores surrounding whitespace, repeated whitespace, line breaks, and case', () => {
    expect(normalizeMemoryKey('  PT. Cafam\n  Blessing   Indonesia ')).toBe(
      'pt. cafam blessing indonesia',
    );
  });
});

// Point TEST_DATABASE_URL at a disposable, migrated database: every test wipes FieldMemory.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('fieldMemoryService against PostgreSQL', () => {
  let db: PrismaClient;

  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.fieldMemory.deleteMany();
  });

  const fields = { shipper: '', consignee: '', destination: '' };

  function stored(fieldType: MemoryFieldType) {
    return db.fieldMemory.findMany({
      where: { fieldType },
      select: { value: true, normValue: true, usageCount: true },
    });
  }

  describe('recordFieldMemoriesFromDraft', () => {
    it('stores each filled field under its own type and skips blank ones', async () => {
      await recordFieldMemoriesFromDraft(db, {
        shipper: 'PT. CAFAM BLESSING INDONESIA\nQQ. ARSANTA',
        consignee: '  ',
        destination: ' NHAVA SHEVA, INDIA ',
      });

      expect(await stored('SHIPPER')).toEqual([
        {
          value: 'PT. CAFAM BLESSING INDONESIA\nQQ. ARSANTA',
          normValue: 'pt. cafam blessing indonesia qq. arsanta',
          usageCount: 1,
        },
      ]);
      expect(await stored('CONSIGNEE')).toEqual([]);
      expect(await stored('DESTINATION')).toEqual([
        { value: 'NHAVA SHEVA, INDIA', normValue: 'nhava sheva, india', usageCount: 1 },
      ]);
    });

    it('counts a repeated value once more and keeps its latest spelling', async () => {
      await recordFieldMemoriesFromDraft(db, { ...fields, destination: 'nhava sheva' });
      await recordFieldMemoriesFromDraft(db, { ...fields, destination: 'NHAVA  SHEVA' });

      expect(await stored('DESTINATION')).toEqual([
        { value: 'NHAVA  SHEVA', normValue: 'nhava sheva', usageCount: 2 },
      ]);
    });

    it('keeps one entry when two admins record the same value at once', async () => {
      await Promise.all([
        recordFieldMemoriesFromDraft(db, { ...fields, consignee: 'VARDHMAN' }),
        recordFieldMemoriesFromDraft(db, { ...fields, consignee: 'Vardhman' }),
      ]);

      const [entry] = await stored('CONSIGNEE');
      expect(await stored('CONSIGNEE')).toHaveLength(1);
      expect(entry?.usageCount).toBe(2);
    });
  });

  describe('listFieldMemories', () => {
    async function seed(fieldType: MemoryFieldType, value: string, lastUsedAt: string) {
      return db.fieldMemory.create({
        data: {
          fieldType,
          value,
          normValue: normalizeMemoryKey(value),
          lastUsedAt: new Date(lastUsedAt),
        },
      });
    }

    it('lists only the requested type, most recently used first', async () => {
      const older = await seed('DESTINATION', 'JAKARTA', '2026-01-01T00:00:00Z');
      const newer = await seed('DESTINATION', 'NHAVA SHEVA', '2026-02-01T00:00:00Z');
      await seed('CONSIGNEE', 'JAKARTA TRADING', '2026-03-01T00:00:00Z');

      expect(await listFieldMemories(db, { type: 'DESTINATION', q: '', limit: 15 })).toEqual([
        { id: newer.id, value: 'NHAVA SHEVA' },
        { id: older.id, value: 'JAKARTA' },
      ]);
    });

    it('matches the query regardless of case, spacing, and line breaks', async () => {
      const shipper = await seed('SHIPPER', 'PT. CAFAM\nBLESSING', '2026-01-01T00:00:00Z');
      await seed('SHIPPER', 'CV. ALPHA AGRO', '2026-01-02T00:00:00Z');

      expect(
        await listFieldMemories(db, { type: 'SHIPPER', q: 'cafam  blessing', limit: 15 }),
      ).toEqual([{ id: shipper.id, value: 'PT. CAFAM\nBLESSING' }]);
    });

    it('returns at most the requested number of entries', async () => {
      for (let i = 0; i < 4; i++) {
        await seed('CONSIGNEE', `CONSIGNEE ${i}`, `2026-01-0${i + 1}T00:00:00Z`);
      }

      expect(await listFieldMemories(db, { type: 'CONSIGNEE', q: '', limit: 2 })).toHaveLength(2);
    });
  });

  describe('deleteFieldMemory', () => {
    it('deletes an existing entry', async () => {
      const entry = await db.fieldMemory.create({
        data: { fieldType: 'SHIPPER', value: 'X', normValue: 'x' },
      });

      expect(await deleteFieldMemory(db, entry.id)).toEqual({ ok: true });
      expect(await db.fieldMemory.count()).toBe(0);
    });

    it('reports NOT_FOUND for a missing entry', async () => {
      expect(await deleteFieldMemory(db, 'missing-id')).toEqual({ ok: false, code: 'NOT_FOUND' });
    });
  });
});
