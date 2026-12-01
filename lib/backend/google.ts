import 'server-only';
import { createPublicKey, verify as verifySignature } from 'node:crypto';
import { HttpError } from '@/lib/backend/core';

/**
 * Google Sign-In on the server.
 *
 * The browser gets an ID token (a signed JWT) from Google Identity Services and posts it here. A browser "success" callback proves nothing, so
 * this module is what authenticates: the RS256 signature is checked against Google's published JWKS, then the issuer, audience, expiry and the
 * verified-e-mail claim are checked. Nothing inside the token is trusted before all of that passes.
 */

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const CLOCK_SKEW_SECONDS = 60;
/** Google's ID tokens are a few KB; anything far larger is not one. */
const MAX_CREDENTIAL_LENGTH = 8192;

type Jwk = { kid: string; n: string; e: string };
type Certs = { keys: Jwk[] };

/** Cached JWKS. Google rotates keys, so the cache is short-lived and a miss forces a refetch. */
let cache: { keys: Jwk[]; fetchedAt: number } | null = null;
const CACHE_MS = 60 * 60 * 1000;

export const resetGoogleCertsCache = () => { cache = null; };

async function fetchKeys(force = false): Promise<Jwk[]> {
  if (!force && cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache.keys;
  let response: Response;
  try {
    response = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new HttpError(502, 'google_unavailable', 'Google sign-in is unavailable right now. Please try again.');
  }
  const payload = await response.json().catch(() => null) as Certs | null;
  // An empty-but-valid key set is not an outage: the token then simply fails to find its key id and is rejected as invalid.
  if (!response.ok || !payload || !Array.isArray(payload.keys)) throw new HttpError(502, 'google_unavailable', 'Google sign-in is unavailable right now. Please try again.');
  const keys = payload.keys.filter(key => key && typeof key.kid === 'string' && typeof key.n === 'string' && typeof key.e === 'string');
  cache = { keys, fetchedAt: Date.now() };
  return keys;
}

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;

export type GoogleIdentity = { email: string; name: string | null };

/**
 * Verifies an ID token and returns the verified identity. Throws:
 *  422 google_invalid    — malformed token, bad signature, wrong issuer/audience, expired, or an unverified e-mail
 *  503 google_not_configured — no client id configured
 *  502 google_unavailable    — Google's key endpoint could not be reached
 */
export async function verifyGoogleIdToken(credential: string): Promise<GoogleIdentity> {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) throw new HttpError(503, 'google_not_configured', 'Google sign-in is not available yet.');
  if (typeof credential !== 'string' || credential.length === 0 || credential.length > MAX_CREDENTIAL_LENGTH) throw new HttpError(422, 'google_invalid', 'That Google sign-in could not be verified. Please try again.');

  const parts = credential.split('.');
  if (parts.length !== 3) throw new HttpError(422, 'google_invalid', 'That Google sign-in could not be verified. Please try again.');
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try { header = decode(parts[0]); claims = decode(parts[1]); }
  catch { throw new HttpError(422, 'google_invalid', 'That Google sign-in could not be verified. Please try again.'); }

  const invalid = () => new HttpError(422, 'google_invalid', 'That Google sign-in could not be verified. Please try again.');
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw invalid();

  const signature = Buffer.from(parts[2], 'base64url');
  let keys = await fetchKeys();
  let jwk = keys.find(key => key.kid === header.kid);
  if (!jwk) { keys = await fetchKeys(true); jwk = keys.find(key => key.kid === header.kid); }
  if (!jwk) throw invalid();

  const key = createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' });
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  if (!verifySignature('RSA-SHA256', signed, key, signature)) throw invalid();

  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.iss !== 'string' || !ISSUERS.has(claims.iss)) throw invalid();
  if (claims.aud !== clientId) throw invalid();
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SECONDS < now) throw invalid();
  if (typeof claims.iat !== 'number' || claims.iat - CLOCK_SKEW_SECONDS > now) throw invalid();
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw invalid();
  if (typeof claims.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email)) throw invalid();

  const email = claims.email.trim().toLowerCase();
  const name = typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim().slice(0, 120) : null;
  return { email, name };
}
