import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from './save.js';

// 예전 8구단 140경기 리그가 정규시즌과 포스트시즌을 마친 상태의 세이브
const legacy = migrate(null);
legacy.teams = legacy.teams.slice(0, 8);
legacy.standings = legacy.standings.slice(0, 8).map(() => ({ w: 70, l: 70, t: 0, runs: 600, allowed: 600 }));
Object.assign(legacy, {
  teamId: 2, seasonLength: 140, round: 140, history: [], stats: {}, goal: 'postseason',
  lineup: legacy.teams[2].hitters.slice(0, 9).map(p => p.id), pitcherId: legacy.teams[2].pitchers[0].id,
  postseason: { stage: 'done', seeds: [0, 1, 2, 3], games: [], champion: 0, goal: { id: 'postseason', achieved: false } }
});
const map = new Map([['pennant-mvp-v1', JSON.stringify(legacy)]]);
globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
const { state, schedule, teams } = await import('./store.js');
const { completePreseason, startNextSeason, playRound } = await import('./league.js');

test('진행 중이던 8구단 리그는 그 시즌을 8구단으로 마치고, 다음 시즌에 두 구단이 합류해 144경기가 된다', () => {
  assert.equal(teams.length, 8);
  assert.equal(schedule.length, 140);
  assert.equal(state.nextSeasonLength, 144);
  startNextSeason();
  assert.equal(state.season, 2);
  assert.equal(teams.length, 10);
  assert.deepEqual(teams.slice(8).map(c => c.name), ['서울 나이츠', '울산 울브스']);
  assert.equal(state.seasonLength, 144);
  assert.equal(schedule.length, 144);
  assert.equal(state.nextSeasonLength, undefined);
  assert.equal(state.standings.length, 10);
  assert.deepEqual(state.offseason.joined, ['서울 나이츠', '울산 울브스']);
  for (const round of schedule) assert.equal(new Set(round.flat()).size, 10);
  const ids = teams.flatMap(c => [...c.hitters, ...c.pitchers].map(p => p.id));
  assert.equal(new Set(ids).size, ids.length);
  // 새 구단도 등번호·재정이 있고 경기를 치른다.
  for (const club of teams.slice(8)) {
    assert.ok([...club.hitters, ...club.pitchers].every(p => p.number >= 1));
    assert.ok(club.finance.operating > 0);
  }
  for (const p of [...teams[2].hitters, ...teams[2].pitchers]) delete p.contract;
  for (const step of ['owner', 'roster', 'lineup']) completePreseason(step);
  playRound();
  assert.equal(state.round, 1);
  assert.ok(state.standings[8].w + state.standings[8].l + state.standings[8].t + state.standings[9].w + state.standings[9].l + state.standings[9].t >= 1);
  assert.equal(JSON.parse(map.get('pennant-mvp-v1')).teams.length, 10);
});
