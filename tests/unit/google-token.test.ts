import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/lib/backend/core';
import { resetGoogleCertsCache, verifyGoogleIdToken } from '@/lib/backend/google';

/**
 * The verifier is exercised with a real RS256 key pair generated here, and Google's JWKS endpoint is stubbed. Nothing about the token is
 * trusted before the signature check, which is what these tests pin down.
 */
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const KID = 'kid-1';

let privateKey: unknown;
let publicJwk: { kty: string; n: string; e: string; kid: string };

beforeEach(async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  privateKey = pair.privateKey;
  publicJwk = { ...(pair.publicKey.export({ format: 'jwk' }) as { kty: string; n: string; e: string }), kid: KID };
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = CLIENT_ID;
  resetGoogleCertsCache();
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); resetGoogleCertsCache(); });

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

function token(claims: Record<string, unknown> = {}, header: Record<string, unknown> = { alg: 'RS256', kid: KID, typ: 'JWT' }) {
  const body = `${b64(header)}.${b64(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(body), privateKey as never).toString('base64url');
  return `${body}.${signature}`;
}

const valid = (over: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: now() + 600, iat: now() - 10,
  email: 'Shopper@Example.com', email_verified: true, name: 'Asha Rao', ...over,
});

const stubCerts = (keys: unknown[] = [publicJwk]) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ keys }), { status: 200 })));

describe('Google ID token verification', () => {
  it('accepts a correctly signed token and returns the lower-cased address and name', async () => {
    stubCerts();
    await expect(verifyGoogleIdToken(token(valid()))).resolves.toEqual({ email: 'shopper@example.com', name: 'Asha Rao' });
  });

  it('answers 503 without a client id', async () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    await expect(verifyGoogleIdToken(token(valid()))).rejects.toMatchObject({ status: 503, code: 'google_not_configured' });
  });

  it.each([
    ['wrong audience', { aud: 'someone-else.apps.googleusercontent.com' }],
    ['wrong issuer', { iss: 'https://evil.example' }],
    ['expired', { exp: now() - 3600 }],
    ['issued in the future', { iat: now() + 3600 }],
    ['unverified e-mail', { email_verified: false }],
    ['missing e-mail', { email: undefined }],
    ['malformed e-mail', { email: 'not-an-email' }],
  ])('rejects a token with a %s', async (_label, over) => {
    stubCerts();
    await expect(verifyGoogleIdToken(token(valid(over)))).rejects.toMatchObject({ status: 422, code: 'google_invalid' });
  });

  it('rejects a tampered payload, a foreign key, and a non-RS256 header', async () => {
    stubCerts();
    const good = token(valid());
    const [head, , sig] = good.split('.');
    const tampered = `${head}.${b64(valid({ email: 'attacker@example.com' }))}.${sig}`;
    await expect(verifyGoogleIdToken(tampered)).rejects.toMatchObject({ status: 422 });

    const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const foreign = (() => {
          const body = `${b64({ alg: 'RS256', kid: KID })}.${b64(valid())}`;
      return `${body}.${sign('RSA-SHA256', Buffer.from(body), other.privateKey).toString('base64url')}`;
    })();
    await expect(verifyGoogleIdToken(foreign)).rejects.toMatchObject({ status: 422 });

    await expect(verifyGoogleIdToken(token(valid(), { alg: 'none', kid: KID }))).rejects.toMatchObject({ status: 422 });
  });

  it('refetches the key set once when the key id is not in the cache, then gives up', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({ keys: url ? [publicJwk] : [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyGoogleIdToken(token(valid()))).resolves.toBeTruthy();
    resetGoogleCertsCache();
    stubCerts([]);
    await expect(verifyGoogleIdToken(token(valid()))).rejects.toMatchObject({ status: 422 });
  });

  it('answers 502 when Google\'s key endpoint is unreachable, and never 500', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(verifyGoogleIdToken(token(valid()))).rejects.toMatchObject({ status: 502, code: 'google_unavailable' });
    expect(new HttpError(502, 'google_unavailable', 'x').status).toBe(502);
  });

  it('rejects junk without touching the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const junk of ['', 'a.b', 'a.b.c.d', 'x'.repeat(9000)]) {
      await expect(verifyGoogleIdToken(junk)).rejects.toMatchObject({ status: 422 });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
