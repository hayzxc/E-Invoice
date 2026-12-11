import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from './crypto';
import { loginSchema } from './schema';

type FakeDb = { query: (sql: string, params?: unknown[]) => Promise<{ rowCount: number }> };

type ScriptModule = {
  hashPassword: (password: string) => Promise<string>;
  normalizeUsername: (value: string) => string | null;
  run: (db: FakeDb, args: string[]) => Promise<string>;
};

function isScriptModule(mod: unknown): mod is ScriptModule {
  return (
    typeof mod === 'object' &&
    mod !== null &&
    'hashPassword' in mod &&
    typeof mod.hashPassword === 'function' &&
    'normalizeUsername' in mod &&
    typeof mod.normalizeUsername === 'function' &&
    'run' in mod &&
    typeof mod.run === 'function'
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

  describe('create / create-viewer', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    async function createWith(command: string) {
      vi.stubEnv('ADMIN_PASSWORD', 'correct horse battery');
      const query = vi.fn<FakeDb['query']>().mockResolvedValue({ rowCount: 1 });
      const message = await script.run({ query }, [command, 'Pelihat.Satu', 'Pelihat Satu']);
      const params = query.mock.calls[0]?.[1] ?? [];
      return { message, params };
    }

    it('creates a read-only account with the VIEWER role', async () => {
      const { message, params } = await createWith('create-viewer');

      expect(params[1]).toBe('pelihat.satu');
      expect(params[2]).toBe('Pelihat Satu');
      expect(params[4]).toBe('VIEWER');
      expect(message).toContain('pelihat');
      expect(await verifyPassword('correct horse battery', String(params[3]))).toBe(true);
    });

    it('keeps create making a full ADMIN account', async () => {
      const { params } = await createWith('create');

      expect(params[4]).toBe('ADMIN');
    });
  });
});
