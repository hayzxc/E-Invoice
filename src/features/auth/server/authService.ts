import type { PrismaClient } from '@/generated/prisma/client';
import { generateSessionToken, hashSessionToken, verifyPassword } from '../crypto';
import type { LoginInput } from '../schema';
import type { AuthCheckResult, AuthenticatedUser } from '../types';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

export type LoginResult =
  { ok: true; user: AuthenticatedUser; rawToken: string; expiresAt: Date } | { ok: false };

/**
 * Verifies the credentials and opens a session. Every failure (unknown user, wrong password,
 * inactive account) returns the same result after the same hashing work, so callers cannot
 * leak which usernames exist.
 */
export async function loginWithPassword(db: PrismaClient, input: LoginInput): Promise<LoginResult> {
  const now = new Date();
  await db.session.deleteMany({ where: { expiresAt: { lte: now } } });

  const user = await db.user.findUnique({
    where: { username: input.username },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      passwordHash: true,
      isActive: true,
    },
  });
  const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? null);
  if (!user || !passwordMatches || !user.isActive) {
    return { ok: false };
  }

  const rawToken = generateSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  await db.session.create({
    data: { tokenHash: hashSessionToken(rawToken), userId: user.id, expiresAt },
    select: { id: true },
  });

  return {
    ok: true,
    user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role },
    rawToken,
    expiresAt,
  };
}

export async function authenticateSessionToken(
  db: PrismaClient,
  rawToken: string | undefined,
): Promise<AuthCheckResult> {
  if (!rawToken) {
    return { ok: false, reason: 'MISSING_COOKIE' };
  }

  const session = await db.session.findUnique({
    where: { tokenHash: hashSessionToken(rawToken) },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: { id: true, username: true, displayName: true, role: true, isActive: true },
      },
    },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: 'INVALID_OR_EXPIRED' };
  }
  if (!session.user.isActive) {
    return { ok: false, reason: 'USER_INACTIVE' };
  }

  const { id, username, displayName, role } = session.user;
  return { ok: true, user: { id, username, displayName, role }, sessionId: session.id };
}

export async function revokeSessionByToken(db: PrismaClient, rawToken: string): Promise<void> {
  await db.session.deleteMany({ where: { tokenHash: hashSessionToken(rawToken) } });
}
