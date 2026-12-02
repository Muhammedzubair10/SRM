// Confirm the pixelate cells are actually flat, and write a crop of each mode for the report.
import { readFileSync, writeFileSync } from 'node:fs';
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
}

const source = await sharp('public/images/products/stone-hoodie-front.webp').resize(900, null).toBuffer();
const { width, height } = await sharp(source).metadata();
const logo = Buffer.from(`<svg width="${Math.round(width * 0.3)}" height="${Math.round(height * 0.09)}" xmlns="http://www.w3.org/2000/svg"><text x="50%" y="72%" text-anchor="middle" font-family="Arial Black, Arial" font-size="${Math.round(height * 0.06)}" fill="#0d0d0d" letter-spacing="6">NORTHPEAK</text></svg>`);
const marked = await sharp(source).composite([{ input: logo, left: Math.round(width * 0.35), top: Math.round(height * 0.3) }]).png().toBuffer();
const box = { x: 0.34, y: 0.28, w: 0.32, h: 0.13 };
const pixels = { left: Math.round(width * box.x), top: Math.round(height * box.y), width: Math.round(width * box.w), height: Math.round(height * box.h) };

/** Share of neighbouring pixel pairs that are exactly equal: high inside flat pixelate cells. */
const flatShare = async (buffer) => {
  const grey = await sharp(buffer).extract(pixels).greyscale().raw().toBuffer();
  let same = 0;
  for (let i = 0; i < grey.length - 1; i += 1) if (grey[i] === grey[i + 1]) same += 1;
  return Math.round((same / (grey.length - 1)) * 100);
};

const crop = async (buffer, name) => {
  await sharp(buffer).extract(pixels).resize({ width: 576 }).png().toFile(`C:/Users/kmoha/SRM-shots/crop-${name}.png`);
};

writeFileSync('C:/Users/kmoha/SRM-shots/mode-source.png', marked);
await crop(marked, 'source');
console.log('source      flat pairs', await flatShare(marked), '%');

for (const mode of ['blur', 'pixelate', 'fill']) {
  const form = new FormData();
  form.append('file', new Blob([marked], { type: 'image/png' }), 'flat-test.png');
  const token = await csrf();
  const upload = await fetch(`${SITE}/api/v1/admin/uploads`, { method: 'POST', headers: { 'x-csrf-token': token, origin: SITE, cookie: cookieHeader() }, body: form });
  remember(upload);
  const uploaded = await upload.json();
  const result = await json('/admin/uploads/logo-blur', { method: 'POST', body: JSON.stringify({ sourceUrl: uploaded.url, masks: [{ ...box, mode, strength: 0.17 }] }) });
  if (result.status !== 201) { console.log(mode, result.status, result.body?.error?.message); continue; }
  const bytes = Buffer.from(await (await fetch(result.body.url)).arrayBuffer());
  await crop(bytes, mode);
  console.log(`${mode.padEnd(11)}flat pairs`, await flatShare(bytes), '%');
}
