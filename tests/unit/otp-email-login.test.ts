import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { otpCodeSchema, otpRequestSchema, otpVerifySchema } from '@/lib/api/schemas';

const norm = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('e-mailed sign-in: request/verify contract', () => {
  it('accepts an address and normalises it to lower case', () => {
    expect(otpRequestSchema.parse({ email: 'Shopper@Example.COM ' })).toEqual({ email: 'shopper@example.com' });
    for (const bad of ['', 'shopper', 'shopper@', '@example.com', 'a b@example.com', 'x'.repeat(250) + '@example.com']) {
      expect(() => otpRequestSchema.parse({ email: bad })).toThrow();
    }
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
  it('asks for an email address and posts it to the OTP endpoint', () => {
    expect(page).toContain('api.auth.requestOtp(email)');
    expect(page).toContain('type="email"');
    expect(page).toContain('autoComplete="email"');
    expect(page).not.toMatch(/tel-national|mobile number|\+91/);
  });
  it('verifies with the request id, the address and the typed code', () => {
    expect(page).toContain('api.auth.verifyOtp({ requestId, email: email.trim(), code: otp.join(\'\') })');
    expect(page).not.toMatch(/accessToken|msg91|widget/i);
  });
  it('renders six code boxes, matching OTP_CODE_LENGTH', () => {
    expect(page).toContain('const OTP_LENGTH = 6;');
    expect(page).toContain('Array<string>(OTP_LENGTH).fill(\'\')');
    expect(norm('app/globals.css')).toContain('grid-template-columns: repeat(6, minmax(0, 1fr))');
  });
  it('duplicate clicks are ignored while a request runs, and the button is disabled', () => {
    expect(page).toContain('if (inFlight.current) return;');
    expect(page).toContain('disabled={busy || cooldown > 0}');
  });
  it('the cooldown starts only after a code was really sent, and is cleared when the address changes', () => {
    const request = page.slice(page.indexOf('const requestCode'), page.indexOf('const sendOtp'));
    expect(request.indexOf('setCooldown(result.resendAfterSeconds)')).toBeGreaterThan(request.indexOf('await api.auth.requestOtp'));
    expect(request.indexOf('setCooldown(result.resendAfterSeconds)')).toBeLessThan(request.indexOf('catch (error)'));
    expect(page).toContain('RESEND CODE IN ${cooldown}S');
    expect(page).toContain('setCooldown(0)');
  });
  it('success messages appear only after success', () => {
    const request = page.slice(page.indexOf('const requestCode'), page.indexOf('const sendOtp'));
    expect(request.indexOf("notify(resend ? 'Verification code resent.'")).toBeGreaterThan(request.indexOf('await api.auth.requestOtp'));
    expect(request.indexOf("notify(resend ? 'Verification code resent.'")).toBeLessThan(request.indexOf('catch (error)'));
  });
  it('errors from the API are shown as written and anything unknown stays generic', () => {
    expect(page).toContain('errorMessage(error)');
    expect(page.match(/setAuthError\(errorMessage\(error\)\)/g)!.length).toBe(2); // request/resend and verify
  });
});
