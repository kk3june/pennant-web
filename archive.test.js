import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveStore } from './archive.js';
import { exportSave, migrate, parseImport } from './save.js';

const memory = () => {
  const map = new Map();
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
};

test('IndexedDB가 없으면 localStorage에 시즌마다 키를 나눠 보관하고, 비우면 모두 지운다', async () => {
  const storage = memory();
  const archive = archiveStore(storage);
  await archive.put({ season: 2, games: 144 });
  await archive.put({ season: 1, games: 144 });
  await archive.put({ season: 2, games: 72 });
  assert.deepEqual((await archive.all()).map(r => [r.season, r.games]), [[1, 144], [2, 72]]);
  assert.deepEqual(await archive.get(1), { season: 1, games: 144 });
  assert.equal(await archive.get(9), null);
  await archive.clear();
  assert.deepEqual(await archive.all(), []);
  assert.deepEqual([...storage.map.keys()].filter(k => /pennant-season-\d/.test(k)), []);
});

test('내보낸 기록 파일은 지난 시즌 보관함을 함께 담고, 불러오면 그대로 돌려준다', () => {
  const state = migrate(null);
  const seasons = [{ season: 1, players: { t0h0: { name: '김건우', stats: { ab: 10, h: 3 } } } }];
  const result = parseImport(exportSave(state, new Date(), seasons).text, 8);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.seasons, seasons);
  assert.deepEqual(parseImport(exportSave(state).text, 8).seasons, [], '보관함이 없던 파일');
  const bad = JSON.parse(exportSave(state, new Date(), seasons).text);
  bad.seasons[0].players.t0h0.name = '<script>';
  assert.match(parseImport(JSON.stringify(bad), 8).error, /허용되지 않는/);
  bad.seasons = [{ games: 1 }];
  assert.match(parseImport(JSON.stringify(bad), 8).error, /지난 시즌 기록이 올바르지 않습니다/);
});

test('144경기에 가까운 시즌을 끝까지 치러도 진행 중 세이브와 시즌 보관 기록이 예산 안이다', async () => {
  const storage = memory();
  globalThis.localStorage = storage;
  const { state, schedule, team } = await import('./store.js');
  const { makeSchedule } = await import('./data.js');
  const { buildSeasonArchive } = await import('./archive.js');
  const league = await import('./league.js');
  const { DEFAULT_TACTICS } = await import('./sim.js');
  schedule.splice(0, schedule.length, ...makeSchedule(8, 10));
  state.seasonLength = schedule.length;
  state.teamId = 0;
  state.lineup = team(0).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(0).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };
  while (state.round < schedule.length) {
    league.playRound();
    if (state.currentGame) { league.progressGame('finish'); state.currentGame = null; }
  }
  const saveKB = storage.map.get('pennant-mvp-v1').length / 1024;
  const archiveKB = JSON.stringify(buildSeasonArchive(state, state.teams)).length / 1024;
  assert.ok(saveKB < 200, `진행 중 세이브 ${saveKB.toFixed(0)}KB`);
  assert.ok(archiveKB < 80, `시즌 보관 기록 ${archiveKB.toFixed(0)}KB`);
});
