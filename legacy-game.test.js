import test from 'node:test';
import assert from 'node:assert/strict';
import { freshLeague, migrate, SAVE_KEY } from './save.js';
import { simulateGame } from './sim.js';

test('전술 기록이 없는 예전 종료 경기를 불러와도 초기 화면과 박스스코어를 표시한다', async () => {
  const saved = migrate({ ...freshLeague(), teamId: 0, round: 1 });
  saved.currentGame = simulateGame(saved.teams[1], saved.teams[0], { seed: 7 });
  delete saved.currentGame.tactics;
  const raw = JSON.stringify(saved);
  const storage = new Map([[SAVE_KEY, raw]]);
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const root = { innerHTML: '', addEventListener() {} };
  globalThis.document = { getElementById: () => root };
  globalThis.window = { location: {} };
  await import('./app.js');
  assert.match(root.innerHTML, /BOX SCORE/);
  assert.match(root.innerHTML, /이 경기에는 저장된 전술 정보가 없습니다/);
  const { state } = await import('./store.js');
  assert.deepEqual(state.currentGame.score, saved.currentGame.score);
  assert.equal(state.currentGame.events.length, saved.currentGame.events.length);
  assert.equal(storage.get(SAVE_KEY), raw, '저장된 원본 기록을 덮어쓰지 않는다');
});
