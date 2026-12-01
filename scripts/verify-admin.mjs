// Temporary verification harness: signed-in screenshots + measurements for the admin modules (Chrome DevTools Protocol).
import { readFileSync, writeFileSync } from 'node:fs';

const cookie = readFileSync(process.argv[2], 'utf8').trim();
const outDir = process.argv[3];
const pages = [
  ['admin-home', '/admin'],
  ['admin-payments', '/admin/payments'],
  ['admin-orders', '/admin/orders'],
  ['admin-customers', '/admin/customers'],
  ['admin-products', '/admin/products'],
  ['admin-categories', '/admin/categories'],
  ['admin-content', '/admin/content'],
  ['admin-reviews', '/admin/reviews'],
  ['admin-leads', '/admin/leads'],
  ['admin-settings', '/admin/settings'],
  ['admin-login', '/admin/login'],
];
const PORT = 9333;

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find(target => target.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) reject(new Error(JSON.stringify(message.error)));
  else resolve(message.result);
});

await send('Network.enable');
await send('Network.setCookie', { name: 'srm_admin_session', value: cookie, domain: 'srm-moda.vercel.app', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });

const measure = `(() => {
  const app = document.querySelector('.admin-app');
  const s = app ? getComputedStyle(app) : null;
  const eyebrow = document.querySelector('.eyebrow');
  const h1 = document.querySelector('.admin-page-heading h1, h1');
  const chip = document.querySelector('.admin-count-chip');
  const pill = document.querySelector('.status-pill');
  const nav = document.querySelector('.admin-sidebar nav button');
  const card = document.querySelector('.admin-card');
  const toUpper = [...document.querySelectorAll('.admin-app *')].filter(el => getComputedStyle(el).textTransform === 'uppercase').length;
  const tracked = [...document.querySelectorAll('.admin-app .eyebrow, .admin-app .admin-nav-label')].filter(el => parseFloat(getComputedStyle(el).letterSpacing) > 1).length;
  const pills = [...document.querySelectorAll('.admin-app *')].filter(el => getComputedStyle(el).borderRadius === '999px' || parseFloat(getComputedStyle(el).borderRadius) >= 99).length;
  const emoji = /[\\u2600-\\u27BF\\u{1F300}-\\u{1FAFF}]/u.test(document.body.innerText);
  return JSON.stringify({
    path: location.pathname,
    bg: s ? s.backgroundColor : null,
    bodyFont: s ? s.fontSize : null,
    eyebrowFont: eyebrow ? getComputedStyle(eyebrow).fontSize : null,
    eyebrowTransform: eyebrow ? getComputedStyle(eyebrow).textTransform : null,
    eyebrowTrack: eyebrow ? getComputedStyle(eyebrow).letterSpacing : null,
    h1Font: h1 ? getComputedStyle(h1).fontSize : null,
    h1Weight: h1 ? getComputedStyle(h1).fontWeight : null,
    chipRadius: chip ? getComputedStyle(chip).borderRadius : null,
    pillRadius: pill ? getComputedStyle(pill).borderRadius : null,
    pillBg: pill ? getComputedStyle(pill).backgroundColor : null,
    navHeight: nav ? getComputedStyle(nav).minHeight : null,
    cardPadding: card ? getComputedStyle(card).padding : null,
    uppercaseEls: toUpper, trackedLabels: tracked, pillElements: pills, emoji,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  });
})()`;

for (const [name, path] of pages) {
  await send('Page.navigate', { url: `https://srm-moda.vercel.app${path}` });
  await new Promise(resolve => setTimeout(resolve, 7000));
  const result = await send('Runtime.evaluate', { expression: measure, returnByValue: true });
  console.log(name, result.result.value);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(shot.data, 'base64'));
}
ws.close();
