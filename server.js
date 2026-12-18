import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(data));
}

// 요청 경로를 제공할 파일로 바꾼다. 영문·숫자·-·_ 이름의 폴더와 html·css·js·webp·png·jpg·svg 파일만 허용하고 테스트·서버 파일은 숨긴다.
export function resolveStatic(url) {
  let path;
  try { path = decodeURIComponent(url.split('?')[0]); } catch { return null; }
  if (path === '/') path = '/index.html';
  const file = path.slice(1);
  if (!/^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)+$/.test(file)) return null;
  if (file.endsWith('.test.js') || file === 'server.js') return null;
  const type = types[extname(file)];
  return type ? [file, type] : null;
}

export function startServer(port = 4173) {
  return createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: '허용되지 않는 요청입니다.' });
    const file = resolveStatic(req.url);
    if (!file) return json(res, 404, { error: '페이지를 찾을 수 없습니다.' });
    try {
      const content = await readFile(join(root, file[0]));
      res.writeHead(200, { 'content-type': file[1], 'cache-control': 'no-cache' }).end(req.method === 'HEAD' ? undefined : content);
    } catch {
      json(res, 404, { error: '페이지를 찾을 수 없습니다.' });
    }
  }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startServer();
