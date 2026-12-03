// Production verification after deploy.
import { writeFileSync } from 'node:fs';

const BASE = 'https://srm-moda.vercel.app';
let ws;
for (let attempt = 0; attempt < 30 && !ws; attempt += 1) {
  const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json().catch(() => []);
  const page = targets.find(target => target.type === 'page');
  if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  else await new Promise(resolve => setTimeout(resolve, 300));
}
let id = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = id++;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
});
await send('Page.enable');
await send('Runtime.enable');
const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
const settle = ms => new Promise(resolve => setTimeout(resolve, ms));

/* link integrity across the live site */
const pages = ['/', '/collections/all', '/products/essential-black-tee', '/bag', '/login', '/size-guide', '/policies/returns', '/policies/terms', '/policies/privacy'];
const links = new Map();
for (const page of pages) {
  const html = await (await fetch(BASE + page)).text();
  for (const match of html.matchAll(/href="(\/(?!_next|api)[^"#?]*)"/g)) {
    const href = match[1].replace(/\/$/, '') || '/';
    if (!links.has(href)) links.set(href, page);
  }
}
const broken = [];
for (const [href] of links) {
  const response = await fetch(BASE + href, { redirect: 'manual' });
  if (response.status !== 200) broken.push(`${href} ${response.status}`);
}
console.log('live destinations:', links.size, '| non-200:', broken.length, broken.join(', ') || 'none');
for (const policy of ['/policies/terms', '/policies/privacy', '/policies/returns']) {
  console.log(' ', policy, (await fetch(BASE + policy)).status);
}

/* UI checks */
const probe = `JSON.stringify((() => {
  const nav = document.querySelector('.desktop-nav');
  const link = nav?.querySelector('a');
  return {
    h1: document.querySelector('h1')?.textContent.trim().slice(0, 30) ?? null,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    navFont: link ? getComputedStyle(link).fontSize + '/' + getComputedStyle(link).fontWeight : null,
    navCentre: nav && nav.getBoundingClientRect().width ? Math.round(nav.getBoundingClientRect().left + nav.getBoundingClientRect().width / 2) : null,
    viewportCentre: Math.round(innerWidth / 2),
    dot: !!document.querySelector('.srm-cursor'),
    blend: document.querySelector('.srm-cursor') ? getComputedStyle(document.querySelector('.srm-cursor')).mixBlendMode : null,
    wipe: document.querySelectorAll('.product-card-image-alt').length,
    arrows: document.querySelectorAll('.hero-arrow').length,
    lenis: document.documentElement.classList.contains('lenis'),
  };
})())`;

for (const [width, height, label] of [[1440, 900, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'phone']]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  for (const route of ['/', '/policies/terms', '/login']) {
    await send('Page.navigate', { url: BASE + route });
    await settle(5000);
    console.log(`${label.padEnd(8)} ${route.padEnd(18)}`, await evaluate(probe));
  }
}

/* terms links on the login screen and in the footer */
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/login` });
await settle(5000);
console.log('login consent links:', await evaluate(`JSON.stringify([...document.querySelectorAll('.auth-terms a')].map(a => a.getAttribute('href')))`));
console.log('footer policy links:', await evaluate(`JSON.stringify([...document.querySelectorAll('.footer-column a')].map(a => a.textContent.trim()).filter(t => /terms|privacy|shipping/i.test(t)))`));

/* checkout still guarded when signed out */
const checkout = await fetch(`${BASE}/checkout`, { redirect: 'manual' });
console.log('checkout unauthenticated:', checkout.status, checkout.headers.get('location') ?? '');

await send('Page.navigate', { url: `${BASE}/` });
await settle(6000);
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync('C:/Users/kmoha/SRM-shots/production-home.png', Buffer.from(shot.data, 'base64'));
ws.close();
