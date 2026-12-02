// Is Lenis actually running? Check the class it adds, then send a wheel event and sample the scroll position across frames: an eased
// position climbs gradually; a native jump lands at once.
let ws;
for (let attempt = 0; attempt < 20 && !ws; attempt += 1) {
  const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json().catch(() => []);
  const page = targets.find(target => target.type === 'page');
  if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  else await new Promise(resolve => setTimeout(resolve, 250));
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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'https://srm-moda.vercel.app/' });
await new Promise(resolve => setTimeout(resolve, 8000));

const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

console.log('html classes:', await evaluate('document.documentElement.className || "(none)"'));
console.log('scroll lock:', await evaluate('JSON.stringify({ bodyOverflow: getComputedStyle(document.body).overflow, docHeight: document.documentElement.scrollHeight, viewport: innerHeight })'));

/* a real wheel gesture over the hero */
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: 600, button: 'none' });
const samples = [];
for (let i = 0; i < 8; i += 1) {
  samples.push(await evaluate('Math.round(window.scrollY)'));
  await new Promise(resolve => setTimeout(resolve, 40));
}
console.log('scrollY after wheel (every 40ms):', JSON.stringify(samples));

/* anchors: the header links use real hashes? sample a jump to the footer */
console.log('reduce-motion path:', await evaluate(`JSON.stringify({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, coarse: matchMedia('(pointer: coarse)').matches })`));
ws.close();
