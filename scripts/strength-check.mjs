// The strength dial is real: a light setting leaves texture, a heavy one erases the mark. Same photo, same box, two strengths.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const env = readFileSync('.env.local', 'utf8');
const SUPABASE_URL = /^SUPABASE_URL=(.+)$/m.exec(env)[1].trim();
const SERVICE = /^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m.exec(env)[1].trim();
const SITE = 'https://srm-moda.vercel.app';

const cookies = new Map();
const cookieHeader = () => [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
const remember = response => {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(';');
    const at = pair.indexOf('=');
    cookies.set(pair.slice(0, at), pair.slice(at + 1));
  }
};

async function csrf() {
  const response = await fetch(`${SITE}/api/v1/csrf-token`, { headers: { cookie: cookieHeader() } });
  remember(response);
  return (await response.json()).token;
}

async function adminJson(path, init = {}) {
  const token = await csrf();
  const response = await fetch(`${SITE}/api/v1${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-csrf-token': token, origin: SITE, cookie: cookieHeader(), ...(init.headers ?? {}) },
  });
  remember(response);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

{
  const token = await csrf();
  const response = await fetch(`${SITE}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() },
    body: JSON.stringify({ email: 'srm@gmail.com', password: 'srm@123' }),
  });
  remember(response);
}

const source = await sharp('public/images/products/stone-hoodie-front.webp').resize(900, null).toBuffer();
const { width, height } = await sharp(source).metadata();
const logo = Buffer.from(`<svg width="${Math.round(width * 0.3)}" height="${Math.round(height * 0.09)}" xmlns="http://www.w3.org/2000/svg"><text x="50%" y="72%" text-anchor="middle" font-family="Arial Black, Arial" font-size="${Math.round(height * 0.06)}" fill="#0d0d0d" letter-spacing="6">NORTHPEAK</text></svg>`);
const marked = await sharp(source).composite([{ input: logo, left: Math.round(width * 0.35), top: Math.round(height * 0.3) }]).png().toBuffer();

const box = { x: 0.34, y: 0.28, w: 0.32, h: 0.13 };
const spread = values => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
};

const regionOf = (buffer, mask) => sharp(buffer)
  .extract({ left: Math.round(mask.x * width), top: Math.round(mask.y * height), width: Math.round(mask.w * width), height: Math.round(mask.h * height) })
  .greyscale().raw().toBuffer();

const before = spread(await regionOf(marked, box));
const results = [];

for (const strength of [0.06, 0.17, 0.32]) {
  const form = new FormData();
  form.append('file', new Blob([marked], { type: 'image/png' }), 'strength-test.png');
  const token = await csrf();
  const upload = await fetch(`${SITE}/api/v1/admin/uploads`, { method: 'POST', headers: { 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() }, body: form });
  remember(upload);
  const uploaded = await upload.json();
  const { status, body } = await adminJson('/admin/uploads/logo-blur', { method: 'POST', body: JSON.stringify({ sourceUrl: uploaded.url, masks: [{ ...box, mode: 'blur', strength }] }) });
  if (status !== 201) { results.push(`strength ${strength}: ${status} ${JSON.stringify(body)}`); continue; }
  const cleaned = Buffer.from(await (await fetch(body.url)).arrayBuffer());
  writeFileSync(`C:/Users/kmoha/SRM-shots/strength-${String(strength).replace('.', '')}.webp`, cleaned);
  results.push(`strength ${String(strength).padEnd(4)} local contrast ${before.toFixed(1)} -> ${spread(await regionOf(cleaned, box)).toFixed(1)}`);
}

console.log(results.join('\n'));

// tidy the archives this test created
await fetch(`${SUPABASE_URL}/rest/v1/logo_blur_runs?output_path=like.logo-clean/2026/12/%25`, { method: 'DELETE', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
