import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { MAX_FEE_TEMPLATES_PER_USER, type FeeTemplateInput } from '../schema';
import {
  deleteFeeTemplate,
  importFeeTemplates,
  listFeeTemplates,
  saveFeeTemplate,
} from './feeTemplateService';

function input(name: string, overrides: Partial<FeeTemplateInput> = {}): FeeTemplateInput {
  return {
    name,
    templateType: 'fumigation',
    ppnEnabled: true,
    ppnRateBps: 1100,
    pphEnabled: false,
    lines: [
      {
        id: 'line-1',
        description: 'Fumigation',
        showQty: true,
        quantity: 2,
        unitLabel: "20'",
        unitPrice: 950_000,
        taxable: true,
      },
    ],
    ...overrides,
  };
}

// Point TEST_DATABASE_URL at a disposable, migrated database: every test wipes FeeTemplate and
// the users it creates.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('feeTemplateService against PostgreSQL', () => {
  let db: PrismaClient;
  let eva: string;
  let budi: string;

  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.feeTemplate.deleteMany();
    await db.user.deleteMany({ where: { username: { startsWith: 'fee-tpl-' } } });
    const create = (username: string) =>
      db.user.create({ data: { username, displayName: username, passwordHash: 'x' } });
    eva = (await create('fee-tpl-eva')).id;
    budi = (await create('fee-tpl-budi')).id;
  });

  describe('saveFeeTemplate', () => {
    it('stores a package for its owner and returns it as the editor uses it', async () => {
      const result = await saveFeeTemplate(
        db,
        eva,
        input('  PT Indokom   Pallet ', { ourFeeTitle: ' Pallet Kayu ' }),
        { overwrite: false },
      );

      expect(result).toEqual({
        status: 'created',
        template: expect.objectContaining({
          name: 'PT Indokom Pallet',
          templateType: 'fumigation',
          ourFeeTitle: 'Pallet Kayu',
          ppnEnabled: true,
          ppnRateBps: 1100,
          pphEnabled: false,
          lines: input('x').lines,
        }),
      });
      expect(await listFeeTemplates(db, eva)).toEqual([
        result.status === 'created' ? result.template : null,
      ]);
    });

    it('asks before replacing a package with the same name and type', async () => {
      await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });

      const result = await saveFeeTemplate(db, eva, input(' INDOKOM ', { ppnEnabled: false }), {
        overwrite: false,
      });

      expect(result).toEqual({ status: 'exists' });
      expect((await listFeeTemplates(db, eva))[0]?.ppnEnabled).toBe(true);
    });

    it('replaces the package with the same name and type when told to overwrite', async () => {
      const first = await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });

      const result = await saveFeeTemplate(db, eva, input('INDOKOM', { ppnEnabled: false }), {
        overwrite: true,
      });

      expect(result).toEqual({
        status: 'updated',
        template: expect.objectContaining({ name: 'INDOKOM', ppnEnabled: false }),
      });
      const stored = await listFeeTemplates(db, eva);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.id).toBe(first.status === 'created' ? first.template.id : '');
    });

    it('keeps the same name apart per invoice type and per account', async () => {
      await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });

      expect(
        (
          await saveFeeTemplate(db, eva, input('Indokom', { templateType: 'pallets' }), {
            overwrite: false,
          })
        ).status,
      ).toBe('created');
      expect((await saveFeeTemplate(db, budi, input('Indokom'), { overwrite: false })).status).toBe(
        'created',
      );
    });

    it(`refuses a new package once the account has ${MAX_FEE_TEMPLATES_PER_USER}`, async () => {
      await importFeeTemplates(
        db,
        eva,
        Array.from({ length: MAX_FEE_TEMPLATES_PER_USER }, (_, i) => input(`Paket ${i}`)),
      );

      expect(await saveFeeTemplate(db, eva, input('Satu lagi'), { overwrite: false })).toEqual({
        status: 'limit',
      });
      expect((await saveFeeTemplate(db, eva, input('Paket 3'), { overwrite: true })).status).toBe(
        'updated',
      );
      expect(await listFeeTemplates(db, eva)).toHaveLength(MAX_FEE_TEMPLATES_PER_USER);
    });
  });

  describe('listFeeTemplates', () => {
    it("lists only the account's own packages, most recently saved first", async () => {
      await saveFeeTemplate(db, eva, input('Lama'), { overwrite: false });
      await saveFeeTemplate(db, budi, input('Milik Budi'), { overwrite: false });
      await saveFeeTemplate(db, eva, input('Baru'), { overwrite: false });

      expect((await listFeeTemplates(db, eva)).map((t) => t.name)).toEqual(['Baru', 'Lama']);
    });
  });

  describe('deleteFeeTemplate', () => {
    it('deletes a package of the account', async () => {
      const saved = await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });
      const id = saved.status === 'created' ? saved.template.id : '';

      expect(await deleteFeeTemplate(db, eva, id)).toEqual({ ok: true });
      expect(await listFeeTemplates(db, eva)).toEqual([]);
    });

    it("never deletes another account's package", async () => {
      const saved = await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });
      const id = saved.status === 'created' ? saved.template.id : '';

      expect(await deleteFeeTemplate(db, budi, id)).toEqual({ ok: false, code: 'NOT_FOUND' });
      expect(await listFeeTemplates(db, eva)).toHaveLength(1);
    });
  });

  describe('importFeeTemplates', () => {
    it('adds new packages and skips names the account already has', async () => {
      await saveFeeTemplate(db, eva, input('Indokom', { ppnEnabled: false }), { overwrite: false });

      const result = await importFeeTemplates(db, eva, [
        input('indokom'),
        input('Arsanta'),
        input('ARSANTA'),
        input('Arsanta', { templateType: 'pallets' }),
      ]);

      expect(result).toEqual({ imported: 2, skippedExisting: 2, skippedOverLimit: 0 });
      const stored = await listFeeTemplates(db, eva);
      expect(stored.map((t) => `${t.templateType}:${t.name}`).sort()).toEqual([
        'fumigation:Arsanta',
        'fumigation:Indokom',
        'pallets:Arsanta',
      ]);
      expect(stored.find((t) => t.name === 'Indokom')?.ppnEnabled).toBe(false);
    });

    it(`stops adding at ${MAX_FEE_TEMPLATES_PER_USER} packages and reports the rest`, async () => {
      await saveFeeTemplate(db, eva, input('Sudah ada'), { overwrite: false });

      const result = await importFeeTemplates(
        db,
        eva,
        Array.from({ length: MAX_FEE_TEMPLATES_PER_USER }, (_, i) => input(`Paket ${i}`)),
      );

      expect(result).toEqual({
        imported: MAX_FEE_TEMPLATES_PER_USER - 1,
        skippedExisting: 0,
        skippedOverLimit: 1,
      });
      expect(await listFeeTemplates(db, eva)).toHaveLength(MAX_FEE_TEMPLATES_PER_USER);
    });
  });

  it('removes the packages together with a deleted account', async () => {
    await saveFeeTemplate(db, eva, input('Indokom'), { overwrite: false });

    await db.user.delete({ where: { id: eva } });

    expect(await db.feeTemplate.count()).toBe(0);
  });
});
