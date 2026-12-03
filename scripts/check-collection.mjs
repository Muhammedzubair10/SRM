// Live check: the collection masthead is a split, the grid opens wide, and the page ends on the ink band rather than a void.
import { writeFileSync } from 'node:fs';

let ws;
for (let attempt = 0; attempt < 20 && !ws; attempt += 1) {
  const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json().catch(() => []);
  const page = targets.find(target => target.type === 'page');
  if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  else await new Promise(resolve => setTimeout(resolve, 250));
}
if (!ws) throw new Error('no page target');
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

for (const [width, height, label] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  await send('Page.navigate', { url: 'https://srm-moda.vercel.app/collections/all' });
  await new Promise(resolve => setTimeout(resolve, 9000));
  const out = await evaluate(`JSON.stringify((() => {
    const cards = [...document.querySelectorAll('.collection-products .product-card')];
    const first = cards[0]?.getBoundingClientRect();
    const second = cards[1]?.getBoundingClientRect();
    const closer = document.querySelector('.collection-closer');
    const footer = document.querySelector('.site-footer');
    return {
      title: document.querySelector('.collection-title-row h1')?.getBoundingClientRect().width,
      titleFont: getComputedStyle(document.querySelector('.collection-title-row h1')).fontSize,
      intro: !!document.querySelector('.collection-intro'),
      cards: cards.length,
      firstWide: first && second ? Math.round(first.width) + ' vs ' + Math.round(second.width) : null,
      firstAspect: first ? (first.width / (document.querySelector('.collection-products .product-card-media')?.getBoundingClientRect().height || 1)).toFixed(2) : null,
      closerH: closer ? Math.round(closer.getBoundingClientRect().height) : 0,
      closerText: closer?.innerText.replace(/\\s+/g, ' ').slice(0, 120),
      closerBg: closer ? getComputedStyle(closer).backgroundColor : null,
      gapCardsToCloser: closer && cards.length ? Math.round(closer.getBoundingClientRect().top - cards[cards.length - 1].getBoundingClientRect().bottom) : null,
      pageHeight: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  })())`);
  console.log(label, out);
  if (label === 'desktop') {
    await evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
    await new Promise(resolve => setTimeout(resolve, 1200));
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync('C:/Users/kmoha/SRM-shots/collection-bottom.png', Buffer.from(shot.data, 'base64'));
    await evaluate('window.scrollTo(0, 0)');
    await new Promise(resolve => setTimeout(resolve, 800));
    const shot2 = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync('C:/Users/kmoha/SRM-shots/collection-top.png', Buffer.from(shot2.data, 'base64'));
  }
}
ws.close();
