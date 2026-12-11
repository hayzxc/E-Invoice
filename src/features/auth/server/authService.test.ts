import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { hashPassword, hashSessionToken } from '../crypto';
import {
  SESSION_MAX_AGE_SECONDS,
  authenticateSessionToken,
  loginWithPassword,
  revokeSessionByToken,
} from './authService';

// Point TEST_DATABASE_URL at a disposable, migrated database: every test wipes the User and
// Session tables.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)('authService against PostgreSQL', () => {
  let db: PrismaClient;
  const password = 'correct horse battery';

  beforeAll(() => {
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.session.deleteMany();
    await db.user.deleteMany();
  });

  async function createUser(
    overrides: { username?: string; isActive?: boolean; role?: 'ADMIN' | 'VIEWER' } = {},
  ) {
    return db.user.create({
      data: {
        username: overrides.username ?? 'admin1',
        displayName: 'Admin Satu',
        passwordHash: await hashPassword(password),
        isActive: overrides.isActive ?? true,
        ...(overrides.role ? { role: overrides.role } : {}),
      },
    });
  }

  async function login(username = 'admin1', pw = password) {
    return loginWithPassword(db, { username, password: pw });
  }

  describe('loginWithPassword', () => {
    it('creates a session storing only the token hash and returns safe user fields', async () => {
      const user = await createUser();
      const before = Date.now();

      const result = await login();

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.user).toEqual({
        id: user.id,
        username: 'admin1',
        displayName: 'Admin Satu',
        role: 'ADMIN' as const,
      });
      const [session] = await db.session.findMany();
      expect(session?.tokenHash).toBe(hashSessionToken(result.rawToken));
      expect(session?.tokenHash).not.toBe(result.rawToken);
      expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(
        before + SESSION_MAX_AGE_SECONDS * 1000,
      );
      expect(session?.expiresAt.getTime()).toBe(result.expiresAt.getTime());
      expect(JSON.stringify(result)).not.toContain(user.passwordHash);
    });

    it('rejects a wrong password without creating a session', async () => {
      await createUser();

      expect(await login('admin1', 'wrong password!')).toEqual({ ok: false });
      expect(await db.session.count()).toBe(0);
    });

    it('rejects an unknown username with the same result', async () => {
      expect(await login('nobody')).toEqual({ ok: false });
    });

    it('rejects an inactive user even with the right password', async () => {
      await createUser({ isActive: false });

      expect(await login()).toEqual({ ok: false });
      expect(await db.session.count()).toBe(0);
    });

    it('purges expired sessions when someone logs in', async () => {
      const user = await createUser();
      await db.session.create({
        data: { tokenHash: 'stale', userId: user.id, expiresAt: new Date(Date.now() - 1000) },
      });

      await login();

      expect(await db.session.findUnique({ where: { tokenHash: 'stale' } })).toBeNull();
    });
  });

  describe('authenticateSessionToken', () => {
    it('resolves a valid token to its user and session', async () => {
      const user = await createUser();
      const loggedIn = await login();
      if (!loggedIn.ok) throw new Error('login failed');

      const result = await authenticateSessionToken(db, loggedIn.rawToken);

      expect(result).toEqual({
        ok: true,
        user: {
          id: user.id,
          username: 'admin1',
          displayName: 'Admin Satu',
          role: 'ADMIN' as const,
        },
        sessionId: expect.any(String),
      });
    });

    it('carries the VIEWER role of a read-only account', async () => {
      await createUser({ username: 'pelihat', role: 'VIEWER' });
      const loggedIn = await login('pelihat');
      if (!loggedIn.ok) throw new Error('login failed');

      const result = await authenticateSessionToken(db, loggedIn.rawToken);

      expect(loggedIn.user.role).toBe('VIEWER');
      expect(result.ok && result.user.role).toBe('VIEWER');
    });

    it.each([undefined, ''])('reports MISSING_COOKIE for %j', async (token) => {
      expect(await authenticateSessionToken(db, token)).toEqual({
        ok: false,
        reason: 'MISSING_COOKIE',
      });
    });

    it('rejects an unknown token', async () => {
      expect(await authenticateSessionToken(db, 'forged-token')).toEqual({
        ok: false,
        reason: 'INVALID_OR_EXPIRED',
      });
    });

    it('rejects an expired session', async () => {
      const user = await createUser();
      await db.session.create({
        data: {
          tokenHash: hashSessionToken('expired-token'),
          userId: user.id,
          expiresAt: new Date(Date.now() - 1000),
        },
      });

      expect(await authenticateSessionToken(db, 'expired-token')).toEqual({
        ok: false,
        reason: 'INVALID_OR_EXPIRED',
      });
    });

    it('rejects the session of a user deactivated after logging in', async () => {
      const user = await createUser();
      const loggedIn = await login();
      if (!loggedIn.ok) throw new Error('login failed');
      await db.user.update({ where: { id: user.id }, data: { isActive: false } });

      expect(await authenticateSessionToken(db, loggedIn.rawToken)).toEqual({
        ok: false,
        reason: 'USER_INACTIVE',
      });
    });
  });

  describe('revokeSessionByToken', () => {
    it('deletes the session so the token stops working, and is idempotent', async () => {
      await createUser();
      const loggedIn = await login();
      if (!loggedIn.ok) throw new Error('login failed');

      await revokeSessionByToken(db, loggedIn.rawToken);
      await revokeSessionByToken(db, loggedIn.rawToken);

      expect(await db.session.count()).toBe(0);
      expect((await authenticateSessionToken(db, loggedIn.rawToken)).ok).toBe(false);
    });
  });
});
