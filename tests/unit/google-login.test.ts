import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { googleSignInSchema, otpCodeSchema, otpRequestSchema, otpVerifySchema } from '@/lib/api/schemas';

const norm = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('Google sign-in: request contract', () => {
  it('requires a credential and rejects anything implausibly short or long', () => {
    const credential = 'x'.repeat(60);
    expect(googleSignInSchema.parse({ credential })).toEqual({ credential });
    for (const bad of ['', 'short', 'x'.repeat(9000)]) expect(() => googleSignInSchema.parse({ credential: bad })).toThrow();
  });
});

describe('e-mailed sign-in: request/verify contract (kept for when a sending domain exists)', () => {
  it('accepts an address and normalises it to lower case', () => {
    expect(otpRequestSchema.parse({ email: 'Shopper@Example.COM ' })).toEqual({ email: 'shopper@example.com' });
  });
  it('accepts a 4-8 digit code and nothing else', () => {
    for (const good of ['1234', '482913', '12345678']) expect(otpCodeSchema.parse(good)).toBe(good);
    for (const bad of ['', '123', '123456789', 'abcdef', '12 34', '48291a']) expect(() => otpCodeSchema.parse(bad)).toThrow();
  });
  it('verification binds a request id, the same address and the code', () => {
    const input = { requestId: '2f0c1f3e-3c5a-4a2b-9d1a-8f7e6d5c4b3a', email: 'shopper@example.com', code: '482913' };
    expect(otpVerifySchema.parse(input)).toEqual(input);
    expect(() => otpVerifySchema.parse({ ...input, requestId: '' })).toThrow();
    expect(() => otpVerifySchema.parse({ ...input, code: '12' })).toThrow();
  });
});

describe('login page wiring (source guards)', () => {
  const page = norm('components/storefront/pages/login-page.tsx');

  it('signs in with the Google ID token through the API instead of any password field', () => {
    expect(page).toContain('api.auth.googleSignIn(credential)');
    expect(page).not.toMatch(/type="password"/);
    expect(page).not.toMatch(/requestOtp|verifyOtp|accessToken|msg91/i);
  });

  it('loads Google Identity Services and renders the official button with the configured client id', () => {
    expect(page).toContain('https://accounts.google.com/gsi/client');
    expect(page).toContain('sdk.accounts.id.initialize({ client_id: CLIENT_ID');
    expect(page).toContain('sdk.accounts.id.renderButton(');
    expect(page).toContain('process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID');
  });

  it('cancels the One Tap prompt when the screen unmounts', () => {
    expect(page.match(/accounts\.id\.cancel\(\)/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it('ignores a second click while a sign-in is in flight', () => {
    expect(page).toContain('if (inFlight.current) return;');
  });

  it('reports the API error as written so the shopper can act on it', () => {
    expect(page).toContain('setAuthError(errorMessage(error))');
  });

  it('confirms the session with the server before bouncing an already-signed-in visitor to the account area', () => {
    expect(page).toContain('api.auth.me()');
    expect(page).toContain('router.replace(destination)');
  });
});

describe('CSP allows the Google sign-in surface', () => {
  const source = norm('lib/security-headers.ts');
  it('adds the Google origins only when the client id is configured', () => {
    expect(source).toContain('const google = Boolean(env.NEXT_PUBLIC_GOOGLE_CLIENT_ID)');
    expect(source).toContain("'https://accounts.google.com'");
    expect(source).toContain("google ? ['https://accounts.google.com', 'https://accounts.google.com/gsi/client'] : []");
  });
});
