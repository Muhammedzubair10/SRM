import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, formatWait, retryAfterSeconds } from '@/lib/backend/core';
import { checkOtpRequest, generateOtpCode, hashOtpCode, logOtp, noteRateLimit, noteValidationFailure, otpCodeMatches } from '@/lib/backend/otp';

const EMAIL = 'shopper@example.com';
const future = () => new Date(Date.now() + 60_000).toISOString();
const row = (over: Record<string, unknown> = {}) => ({ id: 'r1', email: EMAIL, expires_at: future(), attempts: 0, ...over }) as never;

const saved = { ...process.env };
let lines: string[] = [];
beforeEach(() => {
  lines = [];
  Object.assign(process.env, { APP_ENV: 'development', SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 's', SUPABASE_ANON_KEY: 'a' });
  for (const method of ['warn', 'error', 'log'] as const) vi.spyOn(console, method).mockImplementation((...args) => { lines.push(args.map(String).join(' ')); });
});
afterEach(() => { vi.restoreAllMocks(); process.env = { ...saved }; });

const catchError = (fn: () => unknown) => { try { fn(); } catch (error) { return error as HttpError; } throw new Error('expected a throw'); };

describe('sign-in diagnostics: request-row branches', () => {
  it('accepts a live row for the same address, logging nothing', () => {
    expect(() => checkOtpRequest(row(), EMAIL)).not.toThrow();
    expect(lines).toEqual([]);
  });
  it.each([
    ['request_missing', null, EMAIL],
    ['email_mismatch', row({ email: 'other@example.com' }), EMAIL],
    ['request_expired', row({ expires_at: new Date(Date.now() - 1000).toISOString() }), EMAIL],
    ['attempts_exceeded', row({ attempts: 5 }), EMAIL],
  ])('%s: logs its reason and answers the same generic 422', (reason, request, email) => {
    const error = catchError(() => checkOtpRequest(request as never, email));
    expect(error).toMatchObject({ status: 422, code: 'otp_invalid', message: 'That code has expired. Request a new one.' });
    expect(lines).toEqual([expect.stringContaining(`[otp] reason=${reason}`)]);
    expect(lines.join('\n')).not.toContain(email);
  });
});

describe('sign-in diagnostics: validation and rate limits', () => {
  it('logs only the NAMES of invalid fields, then rethrows the original error', () => {
    const original = new HttpError(422, 'validation_failed', 'Some details need your attention.', { code: ['Too small'], email: ['bad'] });
    expect(catchError(() => noteValidationFailure(original))).toBe(original);
    expect(lines).toEqual(['[otp] reason=validation_failed fields=code,email']);
    expect(catchError(() => noteValidationFailure(new HttpError(500, 'server_error', 'x')))).toMatchObject({ status: 500 });
    expect(lines).toHaveLength(1);
  });
  it('labels a 429 from the address gate and the IP gate, and passes other errors through silently', () => {
    for (const reason of ['rate_limited_email', 'rate_limited_ip'] as const) {
      const limited = new HttpError(429, 'rate_limited', 'Too many.');
      expect(catchError(() => noteRateLimit(limited, reason))).toBe(limited);
    }
    expect(lines).toEqual(['[otp] reason=rate_limited_email', '[otp] reason=rate_limited_ip']);
    lines.length = 0;
    expect(catchError(() => noteRateLimit(new HttpError(500, 'server_error', 'x'), 'rate_limited_email'))).toMatchObject({ status: 500 });
    expect(lines).toEqual([]);
  });
  it('reports the remaining wait from the oldest counted event, as a duration only', () => {
    const now = Date.parse('2026-10-30T12:00:00Z');
    // 3 events in a 600s window; the oldest was 420s ago, so a slot frees in 180s.
    const newestFirst = [new Date(now - 10_000).toISOString(), new Date(now - 200_000).toISOString(), new Date(now - 420_000).toISOString()];
    expect(retryAfterSeconds(newestFirst, 600, now)).toBe(180);
    expect(retryAfterSeconds([new Date(now - 700_000).toISOString()], 600, now)).toBe(1);
    expect(retryAfterSeconds([], 600, now)).toBe(600);
    expect(formatWait(45)).toBe('45 seconds');
    expect(formatWait(1)).toBe('1 second');
    expect(formatWait(180)).toBe('3 minutes');
    expect(formatWait(600)).toBe('10 minutes');
  });
  it('logs the success line without any identifying value', () => {
    logOtp('verified', { newCustomer: false });
    expect(lines).toEqual(['[otp] reason=verified newCustomer=false']);
  });
});

describe('sign-in codes: generation and storage', () => {
  it('generates a code of exactly the configured length, digits only', () => {
    for (const length of [4, 6, 8]) {
      const code = generateOtpCode(length);
      expect(code).toHaveLength(length);
      expect(code).toMatch(/^\d+$/);
    }
  });
  it('does not repeat itself across a large sample', () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateOtpCode(6)));
    expect(seen.size).toBeGreaterThan(190);
  });
  it('stores a request-bound hash: the same code hashes differently for another request and never equals the plaintext', () => {
    const code = '482913';
    expect(hashOtpCode('r1', code)).not.toBe(code);
    expect(hashOtpCode('r1', code)).toBe(hashOtpCode('r1', code));
    expect(hashOtpCode('r1', code)).not.toBe(hashOtpCode('r2', code));
    expect(hashOtpCode('r1', code)).toMatch(/^[0-9a-f]{64}$/);
  });
  it('matches only the exact bound code, and rejects anything else', () => {
    const code = '482913';
    const stored = hashOtpCode('r1', code);
    expect(otpCodeMatches(stored, 'r1', code)).toBe(true);
    for (const wrong of ['482914', '48291', '', ' 482913', '482913 ', 'abcdef']) expect(otpCodeMatches(stored, 'r1', wrong)).toBe(false);
    // A code is not portable between request rows.
    expect(otpCodeMatches(stored, 'r2', code)).toBe(false);
  });
});
