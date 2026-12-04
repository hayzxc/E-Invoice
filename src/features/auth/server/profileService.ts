import type { PrismaClient } from '@/generated/prisma/client';

/** The user's own "Inisial saya", or null when they rely on the automatic initials. */
export async function getSavedPreparerInitials(
  db: PrismaClient,
  userId: string,
): Promise<string | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preparerInitials: true },
  });
  return user?.preparerInitials ?? null;
}

export async function setSavedPreparerInitials(
  db: PrismaClient,
  userId: string,
  value: string | null,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { preparerInitials: value },
    select: { id: true },
  });
}
