import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { BASE_CONDITION, conditionLevel, conditionOf, conditionShift, durabilityOf, injuryChance, passDay, rolesInGame } from './condition.js';
import { benchPlayers, createGame, finishGame, nextPitcher } from './sim.js';

test('컨디션: 매일 나가는 타자는 70 안팎, 포수는 더 지치고, 쉬는 선수는 90 안팎, 강한 훈련은 깎는다', () => {
  const [club] = createTeams();
  const hitter = club.hitters.find(p => p.position !== 'C'), catcher = club.hitters.find(p => p.position === 'C'), idle = club.hitters.find(p => p.bench);
  for (const p of [...club.hitters, ...club.pitchers]) delete p.injury;
  const roles = () => ({ [hitter.id]: 'hitter', [catcher.id]: 'catcher' });
  // 난수를 0.5로 고정하면 흔들림이 없고 부상도 나지 않아 컨디션 흐름만 볼 수 있다.
  for (let i = 0; i < 60; i++) passDay(club, roles(), () => 0.5);
  assert.ok(Math.abs(conditionOf(hitter) - BASE_CONDITION) < 6, `타자 ${conditionOf(hitter)}`);
  assert.ok(conditionOf(catcher) < conditionOf(hitter) - 3, `포수 ${conditionOf(catcher)}`);
  assert.ok(conditionOf(idle) > 85, `쉬는 선수 ${conditionOf(idle)}`);
  const [hard] = createTeams();
  const worker = hard.hitters[0];
  for (let i = 0; i < 60; i++) passDay(hard, { [worker.id]: 'hitter' }, () => 0.5, -1);
  assert.ok(conditionOf(worker) < conditionOf(hitter) - 4, '강한 훈련은 컨디션을 깎는다');
  assert.equal(conditionShift({ condition: 100 }), 3);
  assert.equal(conditionShift({ condition: 70 }), 0);
  assert.ok(conditionShift({ condition: 30 }) <= -4);
  assert.equal(conditionLevel({ condition: 90 }).arrow, '↑');
  assert.equal(conditionLevel({ condition: 30 }).arrow, '↓');
});

test('부상 확률: 컨디션이 나쁠수록·잘 다치는 체질일수록·선발 투수일수록 높고, 결장 일수가 지나면 낫는다', () => {
  const players = createTeams().flatMap(c => c.hitters);
  const fragile = players.find(p => durabilityOf(p).id === 'fragile'), sturdy = players.find(p => durabilityOf(p).id === 'sturdy');
  const same = p => ({ ...p, age: 28, position: '2B', condition: 70 });
  assert.ok(injuryChance(same(fragile), 'hitter') > injuryChance(same(sturdy), 'hitter') * 2);
  assert.ok(injuryChance({ ...same(fragile), condition: 30 }, 'hitter') > injuryChance(same(fragile), 'hitter') * 2);
  assert.ok(injuryChance(same(fragile), 'starter') > injuryChance(same(fragile), 'hitter'));
  const [club] = createTeams();
  const p = club.hitters[0];
  p.injury = { days: 2, kind: '손목 염좌' };
  assert.deepEqual(passDay(club, {}, () => 0.5).healed, []);
  assert.deepEqual(passDay(club, {}, () => 0.5).healed.map(h => h.id), [p.id]);
  assert.equal(p.injury, undefined);
});

test('다친 선수는 경기에 나오지 않는다: 기본 라인업·후보·구원 투수에서 빠지고, 출전 몫이 기록된다', () => {
  const [home, away] = createTeams();
  const hurt = home.hitters[0], hurtBench = home.hitters.find(p => p.bench), hurtArm = home.pitchers[5];
  for (const p of [hurt, hurtBench, hurtArm]) p.injury = { days: 10, kind: '햄스트링 통증' };
  const game = createGame(home, away, { seed: 3, managedTeamId: away.id });
  assert.ok(!game.lineups[home.id].includes(hurt.id));
  assert.equal(game.lineups[home.id].length, 9);
  assert.ok(!benchPlayers(game, home).includes(hurtBench));
  game.pitcherFaced[game.pitcherIds[home.id]] = 200;
  game.inning = 7;
  for (let i = 0; i < 6; i++) assert.notEqual(nextPitcher(game, home), hurtArm);
  const done = finishGame(createGame(home, away, { seed: 4 }), home, away);
  const roles = rolesInGame(done, home);
  assert.equal(roles[done.startingPitchers[home.id]], 'starter');
  assert.ok(Object.values(roles).filter(r => r === 'hitter' || r === 'catcher').length >= 9);
});

test('내 라인업: 다친 타자는 같은 포지션 후보로 바꾸고, 다 나으면 원래 자리로 되돌린다', async () => {
  const map = new Map();
  globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const { state, team } = await import('./store.js');
  const { coverInjuries } = await import('./league.js');
  state.teamId = 0;
  const mine = team(0);
  state.lineup = mine.hitters.slice(0, 9).map(p => p.id);
  const hurt = mine.hitters.find(p => p.position === 'C' && state.lineup.includes(p.id));
  const slot = state.lineup.indexOf(hurt.id);
  hurt.injury = { days: 3, kind: '손목 염좌' };
  coverInjuries();
  const sub = mine.hitters.find(p => p.id === state.lineup[slot]);
  assert.notEqual(sub, hurt);
  assert.equal(sub.position, 'C', '같은 포지션 후보');
  assert.match(state.lineupNote, new RegExp(`${hurt.name} 대신 ${sub.name}`));
  coverInjuries();
  assert.equal(state.lineup[slot], sub.id, '아직 다쳐 있으면 그대로');
  delete hurt.injury;
  coverInjuries();
  assert.equal(state.lineup[slot], hurt.id, '나으면 원래 자리로');
  assert.match(state.lineupNote, /복귀/);
});
