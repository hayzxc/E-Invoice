import { z } from 'zod';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { MAX_FEE_TEMPLATES_PER_USER, type FeeTemplateInput } from '../schema';
import type { SavedFeeTemplate } from '../types';

type Db = PrismaClient;
type Tx = Prisma.TransactionClient;

export type SaveFeeTemplateResult =
  | { status: 'created' | 'updated'; template: SavedFeeTemplate }
  /** A package with this name and invoice type exists and overwrite was not asked for. */
  | { status: 'exists' }
  /** The account already holds MAX_FEE_TEMPLATES_PER_USER packages. */
  | { status: 'limit' };

export type ImportFeeTemplatesResult = {
  imported: number;
  /** Packages whose name and invoice type the account already had (the account's copy is kept). */
  skippedExisting: number;
  /** Packages left out because the account reached MAX_FEE_TEMPLATES_PER_USER. */
  skippedOverLimit: number;
};

function collapse(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function feeTemplateNameKey(name: string): string {
  return collapse(name).toLowerCase();
}

// What is kept in the JSON column; parsed on the way out so a malformed row never reaches the UI.
const storedContentSchema = z.object({
  ourFeeTitle: z.string().optional(),
  ppnEnabled: z.boolean(),
  ppnRateBps: z.number().int().optional(),
  pphEnabled: z.boolean(),
  pphRateBps: z.number().int().optional(),
  lines: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      showQty: z.boolean(),
      quantity: z.number(),
      unitLabel: z.string(),
      unitPrice: z.number().int(),
      taxable: z.boolean(),
    }),
  ),
});

function toContent(input: FeeTemplateInput): Prisma.InputJsonObject {
  const ourFeeTitle = collapse(input.ourFeeTitle ?? '');
  return {
    ...(ourFeeTitle ? { ourFeeTitle } : {}),
    ppnEnabled: input.ppnEnabled,
    ...(input.ppnRateBps !== undefined ? { ppnRateBps: input.ppnRateBps } : {}),
    pphEnabled: input.pphEnabled,
    ...(input.pphRateBps !== undefined ? { pphRateBps: input.pphRateBps } : {}),
    lines: input.lines,
  };
}

const templateSelect = {
  id: true,
  name: true,
  templateType: true,
  content: true,
  updatedAt: true,
} satisfies Prisma.FeeTemplateSelect;

type TemplateRow = Prisma.FeeTemplateGetPayload<{ select: typeof templateSelect }>;

function toSavedTemplate(row: TemplateRow): SavedFeeTemplate | null {
  const content = storedContentSchema.safeParse(row.content);
  if (!content.success || (row.templateType !== 'fumigation' && row.templateType !== 'pallets')) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    templateType: row.templateType,
    ...content.data,
    updatedAt: row.updatedAt.getTime(),
  };
}

function toSavedTemplateOrThrow(row: TemplateRow): SavedFeeTemplate {
  const template = toSavedTemplate(row);
  if (!template) {
    throw new Error(`Fee template ${row.id} could not be read back`);
  }
  return template;
}

/**
 * Locks the account's row for the rest of the transaction, so two saves or imports of the same
 * account run one after the other: the name check and the package limit then cannot both pass
 * for two packages at once.
 */
async function lockAccount(tx: Tx, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

export async function listFeeTemplates(db: Db, userId: string): Promise<SavedFeeTemplate[]> {
  const rows = await db.feeTemplate.findMany({
    where: { userId },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: templateSelect,
  });
  return rows.flatMap((row) => toSavedTemplate(row) ?? []);
}

export async function saveFeeTemplate(
  db: Db,
  userId: string,
  input: FeeTemplateInput,
  { overwrite }: { overwrite: boolean },
): Promise<SaveFeeTemplateResult> {
  const nameKey = feeTemplateNameKey(input.name);
  return db.$transaction(async (tx) => {
    await lockAccount(tx, userId);
    const existing = await tx.feeTemplate.findUnique({
      where: {
        userId_templateType_nameKey: { userId, templateType: input.templateType, nameKey },
      },
      select: { id: true },
    });

    if (existing) {
      if (!overwrite) {
        return { status: 'exists' };
      }
      const row = await tx.feeTemplate.update({
        where: { id: existing.id },
        data: { name: collapse(input.name), content: toContent(input) },
        select: templateSelect,
      });
      return { status: 'updated', template: toSavedTemplateOrThrow(row) };
    }

    if ((await tx.feeTemplate.count({ where: { userId } })) >= MAX_FEE_TEMPLATES_PER_USER) {
      return { status: 'limit' };
    }
    const row = await tx.feeTemplate.create({
      data: {
        userId,
        templateType: input.templateType,
        name: collapse(input.name),
        nameKey,
        content: toContent(input),
      },
      select: templateSelect,
    });
    return { status: 'created', template: toSavedTemplateOrThrow(row) };
  });
}

/** Only deletes a package of `userId`: another account's id is reported as not found. */
export async function deleteFeeTemplate(
  db: Db,
  userId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; code: 'NOT_FOUND' }> {
  const { count } = await db.feeTemplate.deleteMany({ where: { id, userId } });
  return count > 0 ? { ok: true } : { ok: false, code: 'NOT_FOUND' };
}

/**
 * Adds the packages the account does not have yet. A name the account already has (or that
 * appears earlier in `inputs`) is skipped, never overwritten; adding stops at the package limit.
 */
export async function importFeeTemplates(
  db: Db,
  userId: string,
  inputs: FeeTemplateInput[],
): Promise<ImportFeeTemplatesResult> {
  return db.$transaction(async (tx) => {
    await lockAccount(tx, userId);
    const owned = await tx.feeTemplate.findMany({
      where: { userId },
      select: { templateType: true, nameKey: true },
    });
    const taken = new Set(owned.map((row) => `${row.templateType}\u0000${row.nameKey}`));
    let room = MAX_FEE_TEMPLATES_PER_USER - owned.length;

    const toCreate: Prisma.FeeTemplateCreateManyInput[] = [];
    let skippedExisting = 0;
    let skippedOverLimit = 0;
    for (const input of inputs) {
      const nameKey = feeTemplateNameKey(input.name);
      const key = `${input.templateType}\u0000${nameKey}`;
      if (taken.has(key)) {
        skippedExisting += 1;
        continue;
      }
      if (room <= 0) {
        skippedOverLimit += 1;
        continue;
      }
      taken.add(key);
      room -= 1;
      toCreate.push({
        userId,
        templateType: input.templateType,
        name: collapse(input.name),
        nameKey,
        content: toContent(input),
      });
    }

    if (toCreate.length > 0) {
      await tx.feeTemplate.createMany({ data: toCreate });
    }
    return { imported: toCreate.length, skippedExisting, skippedOverLimit };
  });
}
