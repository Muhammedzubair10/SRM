import 'server-only';
import { randomInt, createHash } from 'node:crypto';
import { HttpError } from '@/lib/backend/core';

/**
 * Diagnostics for the e-mailed sign-in. Each line is `[otp] reason=<code> key=value ...` and carries ONLY a reason code, an HTTP status and
 * booleans/counts. It never carries a code, a session token, an e-mail address or a request body, and none of it is returned to the browser.
 */
export type OtpReason =
  | 'validation_failed' | 'request_missing' | 'request_expired' | 'email_mismatch' | 'code_mismatch' | 'attempts_exceeded'
  | 'request_sent' | 'send_failed' | 'verified' | 'rate_limited_email' | 'rate_limited_ip';

type SafeValue = string | number | boolean;

export function logOtp(reason: OtpReason, fields: Record<string, SafeValue> = {}): void {
  const detail = Object.entries(fields).map(([key, value]) => `${key}=${value}`).join(' ');
  const line = `[otp] reason=${reason}${detail ? ` ${detail}` : ''}`;
  console.warn(line);
}

/** Logs which schema fields failed (names only, e.g. "code"), never their values, then rethrows. */
export function noteValidationFailure(error: unknown): never {
  if (error instanceof HttpError && error.code === 'validation_failed') logOtp('validation_failed', { fields: Object.keys(error.fieldErrors ?? {}).join(',') || 'unknown' });
  throw error;
}

export type OtpRequestRow = { id: string; email: string; expires_at: string; attempts: number } | null;
const expired = () => new HttpError(422, 'otp_invalid', 'That code has expired. Request a new one.');

/** The request row created by /auth/otp/request must exist, belong to this address, be unexpired and have attempts left. */
export function checkOtpRequest(request: OtpRequestRow, email: string, now = Date.now()): asserts request is NonNullable<OtpRequestRow> {
  if (!request) { logOtp('request_missing'); throw expired(); }
  if (request.email !== email) { logOtp('email_mismatch', { where: 'request_row' }); throw expired(); }
  if (Date.parse(request.expires_at) < now) { logOtp('request_expired'); throw expired(); }
  if (request.attempts >= 5) { logOtp('attempts_exceeded'); throw expired(); }
}

/** Notes a 429 from one of the two send gates, then rethrows it unchanged. */
export function noteRateLimit(error: unknown, reason: 'rate_limited_email' | 'rate_limited_ip'): never {
  if (error instanceof HttpError && error.status === 429) logOtp(reason);
  throw error;
}

/** A uniformly random numeric code. `randomInt` is cryptographically strong and avoids modulo bias. */
export function generateOtpCode(length: number): string {
  let code = '';
  for (let index = 0; index < length; index += 1) code += String(randomInt(0, 10));
  return code;
}

/**
 * The stored value is a hash bound to the request row, so a code cannot be replayed against another request and the plaintext code never
 * reaches the database (a database dump cannot be used to sign in).
 */
export function hashOtpCode(requestId: string, code: string): string {
  return createHash('sha256').update(`${requestId}:${code}`).digest('hex');
}

/** Constant-time comparison of two hex digests of equal length. */
export function otpCodeMatches(expectedHash: string, requestId: string, code: string): boolean {
  const actual = hashOtpCode(requestId, code);
  if (expectedHash.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) difference |= actual.charCodeAt(index) ^ expectedHash.charCodeAt(index);
  return difference === 0;
}
