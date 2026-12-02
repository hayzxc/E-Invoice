import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const SESSION_TOKEN_BYTES = 32;

const SCRYPT_OPTIONS: ScryptOptions = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P };
const HEX = /^[0-9a-f]+$/;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

/** Returns `scrypt$N$r$p$<saltHex>$<hashHex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt);
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('hex'), key.toString('hex')].join(
    '$',
  );
}

type ParsedHash = { salt: Buffer; key: Buffer };

// The parameters are stored alongside the hash, but only the current ones are accepted so a
// tampered row can never make verification run with weaker or resource-exhausting settings.
function parseStoredHash(stored: string): ParsedHash | null {
  const [scheme, n, r, p, saltHex, keyHex, ...rest] = stored.split('$');
  if (
    scheme !== 'scrypt' ||
    n !== String(SCRYPT_N) ||
    r !== String(SCRYPT_R) ||
    p !== String(SCRYPT_P) ||
    rest.length > 0 ||
    saltHex?.length !== SALT_BYTES * 2 ||
    keyHex?.length !== KEY_LENGTH * 2 ||
    !HEX.test(saltHex) ||
    !HEX.test(keyHex)
  ) {
    return null;
  }
  return { salt: Buffer.from(saltHex, 'hex'), key: Buffer.from(keyHex, 'hex') };
}

let dummyHash: Promise<string> | undefined;

/**
 * Verifies a password in constant time. Pass `null` when the user does not exist: the same
 * scrypt work still runs, so response timing does not reveal which usernames are real.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (stored === null) {
    dummyHash ??= hashPassword(randomBytes(SALT_BYTES).toString('hex'));
    await verifyPassword(password, await dummyHash);
    return false;
  }

  const parsed = parseStoredHash(stored);
  if (!parsed) {
    return false;
  }
  const candidate = await deriveKey(password, parsed.salt);
  return timingSafeEqual(candidate, parsed.key);
}

export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}
