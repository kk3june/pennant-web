import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/data.js', ['data.js', 'text/javascript; charset=utf-8']],
  ['/sim.js', ['sim.js', 'text/javascript; charset=utf-8']],
  ['/market.js', ['market.js', 'text/javascript; charset=utf-8']],
  ['/contract.js', ['contract.js', 'text/javascript; charset=utf-8']],
  ['/morale.js', ['morale.js', 'text/javascript; charset=utf-8']]
]);

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data));
}

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  try {
    const file = req.method === 'GET' ? staticFiles.get(path) : null;
    if (!file) return json(res, 404, { error: '페이지를 찾을 수 없습니다.' });
    const content = await readFile(join(root, file[0]));
    res.writeHead(200, { 'content-type': file[1] }).end(content);
  } catch (error) {
    json(res, 400, { error: error.message });
  }
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173'));
