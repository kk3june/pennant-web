import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStatic } from './server.js';

test('정적 서버는 html·css·js·이미지(webp·png·jpg·svg)만 내주고 상위 폴더·숨김·테스트 파일은 막는다', () => {
  assert.deepEqual(resolveStatic('/'), ['index.html', 'text/html; charset=utf-8']);
  assert.deepEqual(resolveStatic('/save.js?v=2'), ['save.js', 'text/javascript; charset=utf-8']);
  assert.equal(resolveStatic('/styles.css')[0], 'styles.css');
  assert.equal(resolveStatic('/views/game.js')[0], 'views/game.js');
  assert.deepEqual(resolveStatic('/assets/players/h-slugger.webp'), ['assets/players/h-slugger.webp', 'image/webp']);
  assert.deepEqual(resolveStatic('/assets/og.jpg'), ['assets/og.jpg', 'image/jpeg']);
  assert.deepEqual(resolveStatic('/icon.svg'), ['icon.svg', 'image/svg+xml']);
  for (const bad of ['/../secret.js', '/%2e%2e/secret.js', '/a/../b.js', '/views/.hidden.js', '/a\\b.js', '/views//game.js', '/.gitignore', '/package.json', '/server.js', '/sim.test.js', '/%E0%A4%A']) {
    assert.equal(resolveStatic(bad), null, bad);
  }
});
