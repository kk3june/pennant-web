// 공유 미리보기 이미지와 아이콘을 만든다. 개발 서버(npm start)와 원격 디버깅 Chrome이 떠 있어야 한다.
//   Chrome --headless --remote-debugging-port=9333 ...
//   node scripts/render-og.mjs [포트=9333]
// scripts/og-card.html → assets/og.jpg(1200×630), icon.svg(파비콘) → assets/icon-180.png(애플 홈 화면 아이콘)
import { writeFileSync } from 'node:fs';

const port = process.argv[2] ?? 9333;
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function capture(url, width, height, out, format = 'png') {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await wait(1500);
  await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
  const shot = await send('Page.captureScreenshot', { format, quality: 88, clip: { x: 0, y: 0, width, height, scale: 1 } });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
}

await capture('http://127.0.0.1:4173/scripts/og-card.html', 1200, 630, 'assets/og.jpg', 'jpeg');
await capture('http://127.0.0.1:4173/icon.svg', 180, 180, 'assets/icon-180.png');
ws.close();
