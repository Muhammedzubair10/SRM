// Which elements on the content page still render uppercase, and which elements are still pills?
import { readFileSync } from 'node:fs';

const cookie = readFileSync(process.argv[2], 'utf8').trim();
const ws = new WebSocket((await (await fetch('http://127.0.0.1:9333/json/list')).json()).find(target => target.type === 'page').webSocketDebuggerUrl);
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
  if (message.error) reject(new Error(JSON.stringify(message.error)));
  else resolve(message.result);
});
await send('Network.enable');
await send('Network.setCookie', { name: 'srm_admin_session', value: cookie, domain: 'srm-moda.vercel.app', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });

for (const path of ['/admin/content', '/admin/products', '/admin/login']) {
  await send('Page.navigate', { url: `https://srm-moda.vercel.app${path}` });
  await new Promise(resolve => setTimeout(resolve, 6500));
  const result = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `JSON.stringify({
      upper: [...document.querySelectorAll('*')].filter(el => getComputedStyle(el).textTransform === 'uppercase').slice(0, 12).map(el => el.tagName + '.' + (el.className || '') + ' :: ' + (el.textContent || '').trim().slice(0, 32)),
      pills: [...document.querySelectorAll('*')].filter(el => parseFloat(getComputedStyle(el).borderRadius) >= 99).slice(0, 12).map(el => el.tagName + '.' + (el.className || '')),
      eyebrow: (() => { const e = document.querySelector('.eyebrow'); return e ? getComputedStyle(e).fontSize + ' / ' + getComputedStyle(e).letterSpacing : null; })(),
    })`,
  });
  console.log(path, result.result.value);
}
ws.close();
