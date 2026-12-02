// What do Home and Orders actually do in a signed-in browser? Capture the console and what rendered.
const session = process.argv[2] ?? '';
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
const errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = id++;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(`exception: ${message.params.exceptionDetails.text} ${(message.params.exceptionDetails.exception?.description ?? '').slice(0, 220)}`);
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(`console: ${message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ').slice(0, 220)}`);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
});
await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Network.setCookie', { name: 'srm_admin_session', value: session, domain: 'srm-moda.vercel.app', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

for (const path of ['/admin', '/admin/orders']) {
  errors.length = 0;
  await send('Page.navigate', { url: `https://srm-moda.vercel.app${path}` });
  await new Promise(resolve => setTimeout(resolve, 8000));
  console.log(`\n=== ${path} ===`);
  console.log(await evaluate(`JSON.stringify({ text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 320), cards: document.querySelectorAll('.admin-card').length, errorBox: (document.querySelector('.admin-error, [role=alert], .form-error-banner')||{}).textContent?.slice(0,160) ?? null })`));
  console.log('errors:', errors.slice(0, 4).join(' | ') || 'none');
}
ws.close();
