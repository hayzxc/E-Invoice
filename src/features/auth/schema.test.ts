import { describe, expect, it } from 'vitest';
import { loginSchema } from './schema';

describe('loginSchema', () => {
  it('trims and lowercases the username but keeps the password verbatim', () => {
    expect(loginSchema.parse({ username: '  Admin.One ', password: ' secret pw ' })).toEqual({
      username: 'admin.one',
      password: ' secret pw ',
    });
  });

  it.each(['ab', 'a'.repeat(33), 'admin one', 'admin@x', ''])(
    'rejects the username %j',
    (username) => {
      expect(loginSchema.safeParse({ username, password: 'long-enough' }).success).toBe(false);
    },
  );

  it.each(['short', 'x'.repeat(129)])('rejects a password of length %#', (password) => {
    expect(loginSchema.safeParse({ username: 'admin', password }).success).toBe(false);
  });

  it('rejects a non-object body', () => {
    expect(loginSchema.safeParse(undefined).success).toBe(false);
  });
});
