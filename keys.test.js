import test from 'node:test';
import assert from 'node:assert/strict';
import { shortcutFor } from './keys.js';

const key = (k, extra = {}) => ({ key: k, target: { tagName: 'BODY' }, ...extra });
const game = { inGame: true, dialogOpen: false };

test('경기 화면 단축키는 다음 공·다음 타석·자동 관전·승부처로 바뀐다', () => {
  assert.equal(shortcutFor(key('ArrowRight'), game), 'pitch');
  assert.equal(shortcutFor(key('n'), game), 'step');
  assert.equal(shortcutFor(key(' '), game), 'auto');
  assert.equal(shortcutFor(key('D'), game), 'decision');
  assert.equal(shortcutFor(key('s'), game), null);
});

test('입력 중이거나 보조키·버튼 포커스·경기 밖에서는 단축키가 동작하지 않는다', () => {
  assert.equal(shortcutFor(key('n', { target: { tagName: 'SELECT' } }), game), null);
  assert.equal(shortcutFor(key('n', { target: { tagName: 'INPUT' } }), game), null);
  assert.equal(shortcutFor(key('ArrowRight', { metaKey: true }), game), null);
  assert.equal(shortcutFor(key(' ', { target: { tagName: 'BUTTON' } }), game), null);
  assert.equal(shortcutFor(key('n', { target: { tagName: 'BUTTON' } }), game), 'step');
  assert.equal(shortcutFor(key('n'), { inGame: false, dialogOpen: false }), null);
});

test('확인 창이 열려 있으면 Esc만 받아 창을 닫는다', () => {
  assert.equal(shortcutFor(key('Escape'), { inGame: true, dialogOpen: true }), 'dialog-cancel');
  assert.equal(shortcutFor(key('n'), { inGame: true, dialogOpen: true }), null);
});

test('새 구단 시작은 게임 안 확인 창을 거치고 취소하면 기록이 남는다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  let reloaded = 0;
  globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  globalThis.window = { confirm() { throw new Error('window.confirm을 쓰면 안 된다'); }, location: { reload() { reloaded++; } } };
  await import('./app.js?keys');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  click('select', { id: '3' });
  click('preseason-auto');
  click('reset');
  assert.match(root.innerHTML, /role="alertdialog"/);
  assert.match(root.innerHTML, /되돌릴 수 없습니다/);
  click('dialog-cancel');
  assert.doesNotMatch(root.innerHTML, /alertdialog/);
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).teamId, 3);
  click('reset');
  click('reset-confirm');
  await new Promise(r => setTimeout(r));
  assert.equal(reloaded, 1);
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).teamId, null);
});

test('경기 화면은 결과를 화면 낭독기에 알리고 단축키를 안내한다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  globalThis.window = { location: {} };
  await import('./app.js?keys2');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  click('select', { id: '1' });
  click('preseason-auto');
  click('play');
  click('step');
  assert.match(root.innerHTML, /class="play-call" aria-live="polite"/);
  assert.match(root.innerHTML, /<span class="sr-only">\d+회 (초|말), \S+ \d+ 대 \S+ \d+\.<\/span>/);
  assert.match(root.innerHTML, /data-action="step" aria-keyshortcuts="N"/);
  assert.match(root.innerHTML, /data-action="pitch" aria-keyshortcuts="ArrowRight"/);
  assert.match(root.innerHTML, /자동 관전<kbd aria-hidden="true">Space<\/kbd>/);
  click('skip');
  assert.doesNotMatch(root.innerHTML, /transport-panel/);
});
