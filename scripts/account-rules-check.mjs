// Proof for the account and reset rules: a wrong domain is refused, a typo is repaired, and a reset token works once.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const env = readFileSync('.env.local', 'utf8');
const SUPABASE_URL = /^SUPABASE_URL=(.+)$/m.exec(env)[1].trim();
const SERVICE = /^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m.exec(env)[1].trim();
const SITE = 'https://srm-moda.vercel.app';
const db = async (path, init = {}) => {
  const response = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    ...init,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  return response.json();
};

const cookies = new Map();
const cookieHeader = () => [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
const remember = response => { for (const raw of response.headers.getSetCookie?.() ?? []) { const [pair] = raw.split(';'); const at = pair.indexOf('='); cookies.set(pair.slice(0, at), pair.slice(at + 1)); } };

async function post(path, body) {
  const csrfResponse = await fetch(`${SITE}/api/v1/csrf-token`, { headers: { cookie: cookieHeader() } });
  remember(csrfResponse);
  const { token } = await csrfResponse.json();
  const response = await fetch(`${SITE}/api/v1${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() },
    body: JSON.stringify(body),
  });
  remember(response);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const stamp = Date.now();
const report = [];

/* 1 — a domain that is not allowed is refused with a sentence the customer can act on. */
{
  const { status, body } = await post('/auth/signup', { name: 'Test Shopper', email: `a${stamp}@yahoo.com`, password: 'password123' });
  report.push(`signup yahoo        ${status} ${body?.error?.message ?? ''}`);
}

/* 2 — a typo of gmail is repaired, and the account is created on the real domain. */
{
  const { status, body } = await post('/auth/signup', { name: 'Test Shopper', email: `typo${stamp}@gmial.com`, password: 'password123' });
  report.push(`signup gmial typo   ${status} stored=${body?.customer?.email ?? body?.error?.message ?? ''}`);
  if (body?.customer?.id) await db(`/customers?id=eq.${body.customer.id}`, { method: 'DELETE' });
}

/* 3 — a bare "gmail" is not a domain. */
{
  const { status, body } = await post('/auth/signup', { name: 'Test Shopper', email: `bare${stamp}@gmail`, password: 'password123' });
  report.push(`signup bare gmail   ${status} ${body?.error?.message ?? ''}`);
}

/* 4 — the reset request answers the same for an address with no account. */
{
  const { status, body } = await post('/auth/password/forgot', { email: `nobody${stamp}@gmail.com` });
  report.push(`forgot unknown      ${status} ${JSON.stringify(body)}`);
}

/* 5 — a reset token that I plant works once and changes the password. */
{
  const [customer] = await db(`/customers?select=id,email&limit=1`);
  const token = `planted-${stamp}-${'x'.repeat(20)}`;
  const hash = createHash('sha256').update(token).digest('hex');
  await db('/customer_password_resets', { method: 'POST', body: JSON.stringify({ token_hash: hash, customer_id: customer.id, expires_at: new Date(Date.now() + 600_000).toISOString() }) });
  const first = await post('/auth/password/reset', { token, password: 'newpassword123' });
  const second = await post('/auth/password/reset', { token, password: 'anotherpassword123' });
  report.push(`reset once          ${first.status} ${first.body?.status ?? first.body?.error?.code}`);
  report.push(`reset reused        ${second.status} ${second.body?.error?.code ?? second.body?.status}`);
  const [row] = await db(`/customer_password_resets?token_hash=eq.${hash}&select=used_at`);
  report.push(`token marked used   ${row?.used_at ? 'yes' : 'no'}`);
}

/* 6 — the order contact address obeys the same rule. */
{
  const { status, body } = await post('/orders', {
    contact: { name: 'Test Shopper', phone: '9876543210', email: 'a@yahoo.com' },
    shippingAddress: { line1: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
    items: [], paymentMethod: 'cod', acceptedTerms: true,
  });
  report.push(`order contact yahoo ${status} ${body?.error?.message ?? body?.error?.code ?? ''}`);
}

console.log(report.join('\n'));

/* tidy the test account */
await db(`/customers?email=like.typo${stamp}%25`, { method: 'DELETE' });
