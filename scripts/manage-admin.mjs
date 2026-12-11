// Provisions the admin accounts. Plain JavaScript so it runs with bare Node, no TS toolchain.
// Usage (reads DATABASE_URL from .env):
//   npm run admin -- create <username> "<Display Name>"
//   npm run admin -- create-viewer <username> "<Display Name>"   (read-only: Pencatatan only)
//   npm run admin -- set-password <username>
//   npm run admin -- deactivate <username>
//   npm run admin -- activate <username>
//   npm run admin -- list
// The password is read from ADMIN_PASSWORD or typed (hidden) at the prompt; never pass it as an
// argument, which would leave it in shell history and process listings.
import 'dotenv/config';
import { randomBytes, randomUUID, scrypt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

// Must stay identical to src/features/auth/crypto.ts (enforced by manageAdminScript.test.ts).
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

// Must stay identical to loginSchema in src/features/auth/schema.ts.
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

/** @param {string} password */
export function hashPassword(password) {
  const salt = randomBytes(SALT_BYTES);
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(
        ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('hex'), key.toString('hex')].join(
          '$',
        ),
      );
    });
  });
}

/** @param {string} value @returns {string | null} */
export function normalizeUsername(value) {
  const username = value.trim().toLowerCase();
  return USERNAME_PATTERN.test(username) ? username : null;
}

/** @param {string} question @returns {Promise<string>} */
function promptHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    return Promise.reject(new Error('Bukan terminal interaktif: set ADMIN_PASSWORD.'));
  }
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (/** @type {() => void} */ settle) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      settle();
    };
    const onData = (/** @type {string} */ chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          finish(() => resolve(value));
          return;
        }
        if (char === '\u0003') {
          finish(() => reject(new Error('Dibatalkan.')));
          return;
        }
        value = char === '\u007f' || char === '\b' ? value.slice(0, -1) : value + char;
      }
    };
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function readNewPassword() {
  const fromEnv = process.env.ADMIN_PASSWORD;
  const password = fromEnv ?? (await promptHidden('Password baru: '));
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password harus ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} karakter.`);
  }
  if (fromEnv === undefined && (await promptHidden('Ulangi password: ')) !== password) {
    throw new Error('Password tidak sama.');
  }
  return password;
}

/** @param {string | undefined} raw */
function requireUsername(raw) {
  const username = normalizeUsername(raw ?? '');
  if (!username) {
    throw new Error('Username wajib 3-32 karakter: huruf kecil, angka, titik, _ atau -.');
  }
  return username;
}

/** @param {pg.Client} db @param {string} username @param {boolean} isActive */
async function setActive(db, username, isActive) {
  await db.query('BEGIN');
  try {
    const result = await db.query(
      'UPDATE "User" SET "isActive" = $1, "updatedAt" = NOW() WHERE "username" = $2 RETURNING "id"',
      [isActive, username],
    );
    if (result.rowCount === 0) {
      throw new Error(`Admin "${username}" tidak ditemukan.`);
    }
    if (!isActive) {
      await db.query('DELETE FROM "Session" WHERE "userId" = $1', [result.rows[0].id]);
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

/**
 * @param {Pick<pg.Client, 'query'>} db
 * @param {string[]} args
 */
export async function run(db, [command, rawUsername, displayName]) {
  switch (command) {
    case 'create':
    case 'create-viewer': {
      const role = command === 'create-viewer' ? 'VIEWER' : 'ADMIN';
      const username = requireUsername(rawUsername);
      const name = displayName?.trim();
      if (!name) {
        throw new Error('Nama tampilan wajib diisi.');
      }
      const passwordHash = await hashPassword(await readNewPassword());
      const result = await db.query(
        `INSERT INTO "User" ("id", "username", "displayName", "passwordHash", "role", "isActive", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, true, NOW()) ON CONFLICT ("username") DO NOTHING`,
        [randomUUID(), username, name, passwordHash, role],
      );
      if (result.rowCount === 0) {
        throw new Error(`Akun "${username}" sudah ada. Gunakan set-password.`);
      }
      return role === 'VIEWER'
        ? `Akun pelihat "${username}" dibuat (hanya bisa melihat Pencatatan).`
        : `Admin "${username}" dibuat.`;
    }
    case 'set-password': {
      const username = requireUsername(rawUsername);
      const passwordHash = await hashPassword(await readNewPassword());
      await db.query('BEGIN');
      try {
        const result = await db.query(
          'UPDATE "User" SET "passwordHash" = $1, "updatedAt" = NOW() WHERE "username" = $2 RETURNING "id"',
          [passwordHash, username],
        );
        if (result.rowCount === 0) {
          throw new Error(`Admin "${username}" tidak ditemukan.`);
        }
        // A new password must end every session opened with the old one.
        await db.query('DELETE FROM "Session" WHERE "userId" = $1', [result.rows[0].id]);
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      }
      return `Password "${username}" diperbarui; semua sesinya diakhiri.`;
    }
    case 'deactivate': {
      const username = requireUsername(rawUsername);
      await setActive(db, username, false);
      return `Admin "${username}" dinonaktifkan; semua sesinya diakhiri.`;
    }
    case 'activate': {
      const username = requireUsername(rawUsername);
      await setActive(db, username, true);
      return `Admin "${username}" diaktifkan.`;
    }
    case 'list': {
      const { rows } = await db.query(
        'SELECT "username", "displayName", "role", "isActive" FROM "User" ORDER BY "username"',
      );
      return rows.length === 0
        ? 'Belum ada admin.'
        : rows
            .map(
              (u) =>
                `${u.isActive ? 'aktif   ' : 'nonaktif'}  ${u.role === 'VIEWER' ? 'pelihat' : 'admin  '}  ${u.username}  (${u.displayName})`,
            )
            .join('\n');
    }
    default:
      throw new Error(
        'Perintah: create <username> "<Nama>" | create-viewer <username> "<Nama>" | set-password <username> | deactivate <username> | activate <username> | list',
      );
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL belum diatur.');
  }
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    console.log(await run(db, process.argv.slice(2)));
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Gagal menjalankan perintah.');
    process.exitCode = 1;
  });
}
