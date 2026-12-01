import 'server-only';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Customer passwords.
 *
 * scrypt with a per-user salt, stored as `scrypt$<salt hex>$<hash hex>`. Node ships scrypt, so there is no dependency and no native build to go
 * wrong on Vercel. Verification is constant-time; a wrong e-mail and a wrong password take the same path and answer the same message.
 */
const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LENGTH) return false;
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), KEY_LENGTH);
  return timingSafeEqual(actual, expected);
}

/** 8-72 characters. Long enough to be worth having, short enough to type on a phone. */
export const isValidPassword = (password: string) => password.length >= 8 && password.length <= 72;

/**
 * A sign-in attempt for an address that does not exist still hashes something, so a wrong e-mail is not measurably faster than a wrong
 * password. Without that, response time alone tells an attacker which addresses have accounts.
 */
const DUMMY_HASH = `scrypt$${'00'.repeat(SALT_BYTES)}$${'00'.repeat(KEY_LENGTH)}`;
export const burnPasswordCheck = (password: string) => verifyPassword(password, DUMMY_HASH);
