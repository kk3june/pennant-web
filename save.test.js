import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_KEY, SAVE_KEY, freshLeague, loadLeague, migrate, parseSave, saveLeague } from './save.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}

test('저장 문자열이 없거나 깨졌거나 모르는 버전이면 구분해서 알려 준다', () => {
  assert.deepEqual(parseSave(null), { data: null, problem: null });
  assert.equal(parseSave('{not json').problem, 'corrupt');
  assert.equal(parseSave('[]').problem, 'corrupt');
  assert.equal(parseSave('42').problem, 'corrupt');
  assert.equal(parseSave(JSON.stringify({ version: 99 })).problem, 'unknown-version');
  assert.equal(parseSave(JSON.stringify(freshLeague())).problem, null);
});

test('새 리그는 1시즌 FA 명단으로 시작하고 정리를 두 번 해도 바뀌지 않는다', () => {
  const state = migrate(null);
  assert.equal(state.season, 1);
  assert.equal(state.market.season, 1);
  assert.ok(state.market.freeAgents.every(p => p.id.startsWith('fa1')));
  const once = JSON.stringify(state);
  assert.equal(JSON.stringify(migrate(JSON.parse(once))), once);
});

test('시즌 정보가 빠진 예전 이적시장은 현재 시즌으로 채운다', () => {
  const state = migrate(null);
  delete state.market.season;
  assert.equal(migrate(state).market.season, 1);
});

test('버전 1 저장은 진행 중 경기를 끝난 것으로 정리하고 기본값을 채운다', () => {
  const old = { ...freshLeague(), version: 1, teamId: 2, currentGame: { finished: false, decisions: [{}] } };
  const state = migrate(old);
  assert.equal(state.version, 2);
  assert.equal(state.currentGame.finished, true);
  assert.equal(state.currentGame.reported, true);
  assert.deepEqual(state.currentGame.decisions, []);
  assert.equal(state.trust, 50);
  assert.equal(state.speed, 1);
});

test('깨진 저장은 백업해 두고 새 리그를 돌려준다', () => {
  const storage = memoryStorage({ [SAVE_KEY]: '{broken' });
  const { state, problem } = loadLeague(storage);
  assert.equal(problem, 'corrupt');
  assert.equal(state.teamId, null);
  assert.equal(storage.map.get(BACKUP_KEY), '{broken');
  assert.equal(storage.map.get(SAVE_KEY), '{broken');
});

test('저장소를 쓸 수 없어도 예외 없이 실패만 알린다', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const { state, problem } = loadLeague(broken);
  assert.equal(problem, 'unavailable');
  assert.equal(saveLeague(broken, state), false);
  const storage = memoryStorage();
  assert.equal(saveLeague(storage, state), true);
  assert.equal(JSON.parse(storage.map.get(SAVE_KEY)).season, 1);
});

test('앱은 깨진 저장과 저장 실패에도 화면을 그리고 알림을 보여 준다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const map = new Map([[SAVE_KEY, '{broken']]);
  let full = false;
  globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('quota'); map.set(k, v); } };
  globalThis.window = { confirm: () => true, location: {} };
  await import('./app.js?save');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  assert.match(root.innerHTML, /읽을 수 없어 새 리그로 시작/);
  assert.match(root.innerHTML, /게스트로 바로 시작/);
  click('dismiss-notice');
  assert.doesNotMatch(root.innerHTML, /storage-notice/);
  full = true;
  click('select', { id: '0' });
  assert.match(root.innerHTML, /저장하지 못했습니다/);
  full = false;
  click('view', { view: 'squad' });
  assert.doesNotMatch(root.innerHTML, /storage-notice/);
});
