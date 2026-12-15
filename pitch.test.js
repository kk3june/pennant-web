import test from 'node:test';
import assert from 'node:assert/strict';

test('다음 공과 다음 타석 버튼: 투구 중 다음 타석은 그 타석 결과부터 보여 주고, 벤치 지시도 결과를 먼저 공개한다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  globalThis.window = { location: {} };
  await import('./app.js?pitch');
  globalThis.__pitchListeners = listeners;
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  const game = () => JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
  click('select', { id: '2' });
  click('play');
  let guard = 0;
  do { click('pitch'); } while (!/data-view="pitch"/.test(root.innerHTML) && ++guard < 400);
  const atBats = game().events.length;
  const event = game().events.at(-1);
  assert.match(root.innerHTML, /타석 진행 중입니다/);
  assert.match(root.innerHTML, new RegExp(`data-replay="${atBats}-1"`));
  click('step');
  assert.equal(game().events.length, atBats, '다음 타석이 아니라 지금 타석의 결과');
  assert.match(root.innerHTML, new RegExp(`data-play="${event.outcome}"`));
  click('step');
  assert.equal(game().events.length, atBats + 1);
  guard = 0;
  do { click('pitch'); } while (!/data-view="pitch"/.test(root.innerHTML) && ++guard < 400);
  click('live-tactic', { group: 'batting', value: 'power' });
  assert.doesNotMatch(root.innerHTML, /data-view="pitch"/);
});

test('진행 중인 경기가 없을 때 경기 진행 버튼이 눌려도 멈추지 않는다', async () => {
  const { state } = await import('./store.js');
  const listeners = globalThis.__pitchListeners;
  assert.ok(listeners, '앞 테스트가 앱을 띄운다');
  const saved = state.currentGame;
  state.currentGame = null;
  for (const action of ['pitch', 'step', 'decision', 'skip']) {
    listeners.click({ target: { closest() { return { dataset: { action }, disabled: false }; } } });
  }
  state.currentGame = saved;
});
