// Verify the Hallmark floor items that are measured, not written: the hero fits 1280x800, nothing overflows at 390, and the band matches the paper token.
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
await send('Page.enable');

const probe = `JSON.stringify((() => {
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
  const band = document.querySelector('.hero-content');
  const style = band ? getComputedStyle(band) : null;
  return {
    viewport: [innerWidth, innerHeight],
    headline: box('.hero-content h1'),
    sentence: box('.hero-content p'),
    cta: box('.hero-cta'),
    band: box('.hero-content'),
    bandBackground: style ? style.backgroundColor : null,
    heroTop: box('.hero-slide'),
    overflowX: document.documentElement.scrollWidth - innerWidth,
    titleItalic: (() => { const h = document.querySelector('.hero-content h1'); return h ? getComputedStyle(h).fontStyle : null; })(),
    labelTracking: (() => { const e = document.querySelector('.eyebrow'); return e ? getComputedStyle(e).letterSpacing : null; })(),
    labelTransform: (() => { const e = document.querySelector('.eyebrow'); return e ? getComputedStyle(e).textTransform : null; })(),
    focusOutline: (() => { const b = document.querySelector('.button, .btn'); if (!b) return null; b.focus(); const s = getComputedStyle(b); return s.outlineWidth + ' ' + s.outlineStyle; })(),
  };
})())`;

for (const [width, height, label] of [[1280, 800, 'desktop 1280x800'], [390, 844, 'phone 390x844']]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  await send('Page.navigate', { url: 'https://srm-moda.vercel.app/' });
  await new Promise(resolve => setTimeout(resolve, 7000));
  const result = await send('Runtime.evaluate', { expression: probe, returnByValue: true });
  console.log(label, result.result.value);
}
ws.close();
