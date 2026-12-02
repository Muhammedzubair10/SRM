// End-to-end proof for the logo tool: build a tee photo with a brand mark on it, upload it through the admin API, blur the mark through the
// admin API, and verify what came back (the mark is gone, the rest of the photo is untouched, the original file no longer resolves).
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const env = readFileSync('.env.local', 'utf8');
const SUPABASE_URL = /^SUPABASE_URL=(.+)$/m.exec(env)[1].trim();
const SERVICE = /^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m.exec(env)[1].trim();
const SITE = process.env.SITE ?? 'https://srm-moda.vercel.app';

const cookies = new Map();
const cookieHeader = () => [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
const remember = response => {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(';');
    const index = pair.indexOf('=');
    cookies.set(pair.slice(0, index), pair.slice(index + 1));
  }
};

async function csrf() {
  const response = await fetch(`${SITE}/api/v1/csrf-token`, { headers: { cookie: cookieHeader() } });
  remember(response);
  const body = await response.json();
  return body.token;
}

async function json(path, init = {}) {
  const token = await csrf();
  const response = await fetch(`${SITE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-csrf-token': token, origin: SITE, cookie: cookieHeader(), ...(init.headers ?? {}) },
  });
  remember(response);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/* 1 — the admin signs in. */
{
  const token = await csrf();
  const response = await fetch(`${SITE}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() },
    body: JSON.stringify({ email: 'srm@gmail.com', password: 'srm@123' }),
  });
  remember(response);
  console.log('login', response.status);
}

/* 2 — a tee photo with a brand mark composited onto the chest. */
const source = await sharp('public/images/products/stone-hoodie-front.webp').resize(900, null).toBuffer();
const { width, height } = await sharp(source).metadata();
const logo = Buffer.from(
  `<svg width="${Math.round(width * 0.3)}" height="${Math.round(height * 0.09)}" xmlns="http://www.w3.org/2000/svg">
     <rect width="100%" height="100%" fill="none"/>
     <text x="50%" y="72%" text-anchor="middle" font-family="Arial Black, Arial" font-size="${Math.round(height * 0.06)}" fill="#0d0d0d" letter-spacing="6">NORTHPEAK</text>
   </svg>`,
);
const marked = await sharp(source)
  .composite([{ input: logo, left: Math.round(width * 0.35), top: Math.round(height * 0.30) }])
  .png()
  .toBuffer();
writeFileSync('C:/Users/kmoha/SRM-shots/test-tee-logo.png', marked);
console.log('test photo', width, 'x', height, 'with a mark at 35–65% / 30–39%');

/* 3 — upload it the way the admin UI does. */
const form = new FormData();
form.append('file', new Blob([marked], { type: 'image/png' }), 'test-tee-logo.png');
const token = await csrf();
const uploadResponse = await fetch(`${SITE}/api/v1/admin/uploads`, {
  method: 'POST',
  headers: { 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() },
  body: form,
});
remember(uploadResponse);
const uploaded = await uploadResponse.json();
console.log('upload', uploadResponse.status, uploaded.url ? 'ok' : uploaded);

/* 4 — blur exactly the mark the admin would drag over. */
const masks = [{ x: 0.34, y: 0.28, w: 0.32, h: 0.13, mode: 'blur' }];
const { status, body } = await json('/api/v1/admin/uploads/logo-blur', { method: 'POST', body: JSON.stringify({ sourceUrl: uploaded.url, masks }) });
console.log('blur', status, body.url ? `${body.width}x${body.height} ${body.url.split('/').pop()}` : body);

/* 5 — what came back: the mark is gone, the cloth around it is not. */
const cleaned = Buffer.from(await (await fetch(body.url)).arrayBuffer());
writeFileSync('C:/Users/kmoha/SRM-shots/test-tee-blurred.png', cleaned);

const region = (buffer, box) => sharp(buffer).extract(box).resize(220, 120).greyscale().raw().toBuffer();
const box = { left: Math.round(width * 0.34), top: Math.round(height * 0.28), width: Math.round(width * 0.32), height: Math.round(height * 0.13) };
const corner = { left: 40, top: height - 200, width: 220, height: 120 };

const beforeRegion = await region(marked, box);
const afterRegion = await region(cleaned, box);
const beforeCorner = await region(marked, corner);
const afterCorner = await region(cleaned, corner);

const meanAbs = (a, b) => {
  let sum = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) sum += Math.abs(a[index] - b[index]);
  return sum / Math.min(a.length, b.length);
};

/* A mark is high-contrast; blurring it collapses the local contrast. Compare the spread of the region before and after. */
const spread = values => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
};

console.log('logo region  mean|diff| =', meanAbs(beforeRegion, afterRegion).toFixed(1), ' sd before', spread(beforeRegion).toFixed(1), '-> after', spread(afterRegion).toFixed(1));
console.log('cloth corner mean|diff| =', meanAbs(beforeCorner, afterCorner).toFixed(1), '(re-encode noise only)');

/* 6 — the untouched original must be gone from the public bucket. */
const originalGone = await fetch(uploaded.url, { cache: 'no-store' });
console.log('original url now', originalGone.status);

/* 7 — the audit row exists. */
const runs = await (await fetch(`${SUPABASE_URL}/rest/v1/logo_blur_runs?select=source_path,output_path,masks&order=created_at.desc&limit=1`, {
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` },
})).json();
console.log('audit row', JSON.stringify(runs[0]));

writeFileSync('C:/Users/kmoha/SRM-shots/blur-result.json', JSON.stringify({ uploaded, cleaned: body, masks }, null, 2));
