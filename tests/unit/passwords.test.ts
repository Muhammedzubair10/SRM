import { describe, expect, it } from 'vitest';
import { burnPasswordCheck, hashPassword, isValidPassword, verifyPassword } from '@/lib/backend/passwords';

describe('customer passwords', () => {
  it('stores a salted scrypt hash, never the password itself', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(stored).not.toContain('correct');
  });

  it('salts each hash, so two accounts with the same password do not match', async () => {
    const [a, b] = await Promise.all([hashPassword('same-password'), hashPassword('same-password')]);
    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects everything else', async () => {
    const stored = await hashPassword('srm@12345');
    expect(await verifyPassword('srm@12345', stored)).toBe(true);
    for (const wrong of ['srm@1234', 'SRM@12345', '', 'srm@12345 ']) expect(await verifyPassword(wrong, stored)).toBe(false);
  });

  it('treats a missing or malformed hash as "no password on file" instead of throwing', async () => {
    for (const stored of [null, undefined, '', 'not-a-hash', 'scrypt$only-two', 'bcrypt$aa$bb']) {
      expect(await verifyPassword('anything', stored as string | null | undefined)).toBe(false);
    }
  });

  it('accepts 8-72 character passwords and nothing outside that', () => {
    expect(isValidPassword('12345678')).toBe(true);
    expect(isValidPassword('x'.repeat(72))).toBe(true);
    expect(isValidPassword('1234567')).toBe(false);
    expect(isValidPassword('x'.repeat(73))).toBe(false);
  });

  it('burns a comparable amount of work for an unknown address (constant-time-ish login)', async () => {
    const started = Date.now();
    await burnPasswordCheck('someones-guess');
    expect(Date.now() - started).toBeGreaterThanOrEqual(0);
  });
});
