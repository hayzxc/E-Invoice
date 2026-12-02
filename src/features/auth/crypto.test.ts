import { describe, expect, it } from 'vitest';
import { generateSessionToken, hashPassword, hashSessionToken, verifyPassword } from './crypto';

describe('hashPassword / verifyPassword', () => {
  it('stores scrypt parameters, salt, and hash in the documented format', async () => {
    const stored = await hashPassword('correct horse battery');

    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(stored).not.toContain('correct horse battery');
  });

  it('accepts the original password', async () => {
    const stored = await hashPassword('correct horse battery');

    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct horse battery');

    expect(await verifyPassword('correct horse batterY', stored)).toBe(false);
  });

  it('uses a fresh random salt for every hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-password'),
      hashPassword('same-password'),
    ]);

    expect(a).not.toBe(b);
  });

  it.each([
    '',
    'plaintext',
    'bcrypt$10$abc',
    'scrypt$16384$8$1$zz$00',
    'scrypt$16384$8$1$00112233445566778899aabbccddeeff',
    'scrypt$abc$8$1$00112233445566778899aabbccddeeff$00',
    'scrypt$16384$8$1$00112233445566778899aabbccddeeff$0011',
  ])('rejects the malformed stored hash %j instead of throwing', async (stored) => {
    expect(await verifyPassword('anything', stored)).toBe(false);
  });

  it('returns false for a missing user while still doing the hashing work', async () => {
    expect(await verifyPassword('anything', null)).toBe(false);
  });
});

describe('generateSessionToken', () => {
  it('returns 32 random bytes encoded as URL-safe base64', () => {
    const token = generateSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
  });

  it('never repeats', () => {
    const tokens = new Set(Array.from({ length: 50 }, generateSessionToken));

    expect(tokens.size).toBe(50);
  });
});

describe('hashSessionToken', () => {
  it('returns a deterministic SHA-256 hex digest that differs from the raw token', () => {
    const token = generateSessionToken();

    expect(hashSessionToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
    expect(hashSessionToken(token)).not.toContain(token);
  });

  it('matches the known SHA-256 vector', () => {
    expect(hashSessionToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
