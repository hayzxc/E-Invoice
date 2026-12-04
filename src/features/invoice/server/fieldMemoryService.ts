import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import type { MemoryFieldType } from '@/generated/prisma/enums';
import { MAX_FIELD_MEMORY_RESULTS, type FieldMemoryEntry, type FieldMemoryQuery } from '../schema';
import type { InvoiceDraft } from '../types';

type RememberedFields = Pick<InvoiceDraft, 'shipper' | 'consignee' | 'destination'>;

const FIELD_TYPES: Record<keyof RememberedFields, MemoryFieldType> = {
  shipper: 'SHIPPER',
  consignee: 'CONSIGNEE',
  destination: 'DESTINATION',
};

export function normalizeMemoryKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Upserts the filled shipper/consignee/destination of a saved draft into the shared directory.
 * ON CONFLICT keeps it a single atomic statement, so two admins saving the same value at once
 * both count instead of one failing on the unique key.
 */
export async function recordFieldMemoriesFromDraft(
  db: Pick<PrismaClient, '$executeRaw'>,
  draft: RememberedFields,
): Promise<void> {
  for (const [field, fieldType] of Object.entries(FIELD_TYPES) as Array<
    [keyof RememberedFields, MemoryFieldType]
  >) {
    const value = draft[field].trim();
    if (!value) {
      continue;
    }
    await db.$executeRaw`
      INSERT INTO "FieldMemory" ("id", "fieldType", "value", "normValue")
      VALUES (${randomUUID()}, ${fieldType}::"MemoryFieldType", ${value}, ${normalizeMemoryKey(value)})
      ON CONFLICT ("fieldType", "normValue") DO UPDATE SET
        "value" = EXCLUDED."value",
        "usageCount" = "FieldMemory"."usageCount" + 1,
        "lastUsedAt" = CURRENT_TIMESTAMP`;
  }
}

export async function listFieldMemories(
  db: PrismaClient,
  query: FieldMemoryQuery,
): Promise<FieldMemoryEntry[]> {
  const normalizedQuery = normalizeMemoryKey(query.q);
  return db.fieldMemory.findMany({
    where: {
      fieldType: query.type,
      ...(normalizedQuery ? { normValue: { contains: normalizedQuery } } : {}),
    },
    orderBy: [{ lastUsedAt: 'desc' }, { usageCount: 'desc' }],
    take: Math.min(query.limit, MAX_FIELD_MEMORY_RESULTS),
    select: { id: true, value: true },
  });
}

export async function deleteFieldMemory(
  db: PrismaClient,
  id: string,
): Promise<{ ok: true } | { ok: false; code: 'NOT_FOUND' }> {
  try {
    await db.fieldMemory.delete({ where: { id } });
    return { ok: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return { ok: false, code: 'NOT_FOUND' };
    }
    throw error;
  }
}
