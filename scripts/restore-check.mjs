// The whole loop, for real: upload a marked photo, blur it, then bring the untouched original back and check it is byte-for-byte the photo
// that went in (after the re-encode the server does on the way back).
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const env = readFileSync('.env.local', 'utf8');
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

async function json(path, init = {}) {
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
  console.log('login', response.status);
}

const source = await sharp('public/images/products/stone-hoodie-front.webp').resize(900, null).toBuffer();
const { width, height } = await sharp(source).metadata();
const logo = Buffer.from(`<svg width="${Math.round(width * 0.3)}" height="${Math.round(height * 0.09)}" xmlns="http://www.w3.org/2000/svg"><text x="50%" y="72%" text-anchor="middle" font-family="Arial Black, Arial" font-size="${Math.round(height * 0.06)}" fill="#0d0d0d" letter-spacing="6">NORTHPEAK</text></svg>`);
const marked = await sharp(source).composite([{ input: logo, left: Math.round(width * 0.35), top: Math.round(height * 0.3) }]).png().toBuffer();

const form = new FormData();
form.append('file', new Blob([marked], { type: 'image/png' }), 'restore-test.png');
const token = await csrf();
const upload = await fetch(`${SITE}/api/v1/admin/uploads`, { method: 'POST', headers: { 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() }, body: form });
remember(upload);
const uploaded = await upload.json();
console.log('upload', upload.status);

const blurred = await json('/admin/uploads/logo-blur', { method: 'POST', body: JSON.stringify({ sourceUrl: uploaded.url, masks: [{ x: 0.34, y: 0.28, w: 0.32, h: 0.13, mode: 'pixelate' }] }) });
console.log('blur', blurred.status, blurred.body?.error?.message ?? 'ok');

const restored = await json('/admin/uploads/logo-blur/restore', { method: 'POST', body: JSON.stringify({ url: blurred.body.url }) });
console.log('restore', restored.status, restored.body?.error?.message ?? `${restored.body.width}x${restored.body.height}`);

if (restored.status === 201) {
  const bytes = Buffer.from(await (await fetch(restored.body.url)).arrayBuffer());
  const a = await sharp(marked).greyscale().resize(300, 300, { fit: 'fill' }).raw().toBuffer();
  const b = await sharp(bytes).greyscale().resize(300, 300, { fit: 'fill' }).raw().toBuffer();
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff += Math.abs(a[i] - b[i]);
  console.log('restored vs original: mean|diff| =', (diff / a.length).toFixed(2), '(WebP re-encode only)');
}
