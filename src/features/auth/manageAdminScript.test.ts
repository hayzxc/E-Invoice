import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { verifyPassword } from './crypto';
import { loginSchema } from './schema';

type ScriptModule = {
  hashPassword: (password: string) => Promise<string>;
  normalizeUsername: (value: string) => string | null;
};

function isScriptModule(mod: unknown): mod is ScriptModule {
  return (
    typeof mod === 'object' &&
    mod !== null &&
    'hashPassword' in mod &&
    typeof mod.hashPassword === 'function' &&
    'normalizeUsername' in mod &&
    typeof mod.normalizeUsername === 'function'
  );
}

// The CLI is plain JavaScript (it runs without a TypeScript toolchain), so these tests pin its
// password format and username rules to the server implementation.
describe('scripts/manage-admin.mjs', () => {
  let script: ScriptModule;

  beforeAll(async () => {
    const mod: unknown = await import(
      /* @vite-ignore */ path.resolve(process.cwd(), 'scripts/manage-admin.mjs')
    );
    if (!isScriptModule(mod)) throw new Error('manage-admin.mjs exports are missing');
    script = mod;
  });

  it('produces password hashes the login service accepts', async () => {
    const stored = await script.hashPassword('correct horse battery');

    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
    expect(await verifyPassword('wrong password', stored)).toBe(false);
  });

  it.each(['  Admin.One ', 'admin_2', 'ab', 'a'.repeat(33), 'admin one', 'admin@x'])(
    'normalizes the username %j exactly like the login form',
    (input) => {
      const parsed = loginSchema.shape.username.safeParse(input);

      expect(script.normalizeUsername(input)).toBe(parsed.success ? parsed.data : null);
    },
  );
});
