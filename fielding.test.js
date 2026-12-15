import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { FIELD_POSITIONS, LINEUP_POSITIONS, alignDefense, fieldingFor } from './fielding.js';
import { createGame, errorChance, simulateGame, substitute, benchPlayers } from './sim.js';
import { DEFAULT_TRAINING, fieldKey, trainRound } from './training.js';

test('수비 숙련도는 주 포지션이 가장 높고, 포수는 전문 포지션이다', () => {
  for (const p of createTeams().flatMap(c => c.hitters)) {
    assert.deepEqual(fieldingFor(structuredClone(p)), fieldingFor(p), '선수 ID로 정해진다');
    if (p.position === 'DH') continue;
    for (const pos of FIELD_POSITIONS) assert.ok(p.field[p.position] >= p.field[pos], `${p.position} ${pos}`);
    if (p.position !== 'C') assert.ok(p.field.C <= p.field[p.position] - 25);
  }
});

test('수비 위치 배치: 원하는 자리를 먼저 주고, 겹치거나 빈 자리는 숙련도로 채운다', () => {
  const hitters = createTeams()[0].hitters;
  const nine = hitters.slice(0, 9);
  const base = alignDefense(nine);
  assert.deepEqual(Object.keys(base).sort(), [...LINEUP_POSITIONS].sort());
  assert.equal(new Set(Object.values(base)).size, 9);
  // 유격수와 2루수를 맞바꾼다.
  const swapped = alignDefense(nine, { [base.SS]: '2B', [base['2B']]: 'SS' });
  assert.equal(swapped.SS, base['2B']);
  assert.equal(swapped['2B'], base.SS);
  // 두 선수가 같은 자리를 원하면 한 명은 남은 자리로 간다.
  const clash = alignDefense(nine, { [base.LF]: 'CF' });
  assert.equal(new Set(Object.values(clash)).size, 9);
  assert.deepEqual(Object.keys(clash).sort(), [...LINEUP_POSITIONS].sort());
});

test('숙련도가 낮은 수비수는 실책이 많고, 대타는 바뀐 선수의 수비 자리를 이어받는다', () => {
  const batter = createTeams()[0].hitters[0];
  assert.ok(errorChance('GO', batter, 30) > errorChance('GO', batter, 68) * 2);
  assert.ok(errorChance('GO', batter, 90) < errorChance('GO', batter, 68));
  const errorsWith = value => {
    const teams = createTeams();
    const club = teams[0];
    for (const p of club.hitters.slice(0, 9)) for (const pos of FIELD_POSITIONS) p.field[pos] = value;
    let errors = 0;
    for (let i = 0; i < 300; i++) errors += simulateGame(teams[1], club, { seed: 600 + i }).errors?.[club.id] ?? 0;
    return errors;
  };
  assert.ok(errorsWith(30) > errorsWith(90) * 3, `${errorsWith(30)} vs ${errorsWith(90)}`);

  const teams = createTeams();
  const game = createGame(teams[0], teams[1], { seed: 3 });
  const outId = game.lineups[0][0];
  const pos = Object.entries(game.defense[0]).find(([, id]) => id === outId)[0];
  const inId = benchPlayers(game, teams[0])[0].id;
  assert.ok(substitute(game, teams[0], outId, inId));
  assert.equal(game.defense[0][pos], inId);
});

test('맡은 포지션은 저절로 조금씩, 수비 훈련으로 고른 포지션은 빠르게 는다', () => {
  const clubs = createTeams();
  const p = clubs[0].hitters.find(h => h.age <= 25 && h.position !== 'DH' && h.position !== 'C');
  const target = p.position === 'SS' ? '2B' : 'SS';
  const before = { ...p.field };
  const plan = { ...DEFAULT_TRAINING, focus: { [p.id]: fieldKey(target) }, progress: {}, gains: [] };
  for (let r = 0; r < 28; r++) trainRound(clubs, { teamId: 0, plan, seasonGames: 14, progress: plan.progress, random: () => 0.5 });
  assert.ok(p.field[target] - before[target] >= 3, `${before[target]} → ${p.field[target]}`);
  assert.ok(p.field[p.position] > before[p.position], '맡은 포지션도 는다');
  const other = FIELD_POSITIONS.find(pos => pos !== target && pos !== p.position);
  assert.equal(p.field[other], before[other], '맡지도 훈련하지도 않은 포지션은 그대로');
});

test('수비 범위: 잘하는 수비수는 안타를 막고, 못하는 수비수는 잡을 타구를 놓친다', async () => {
  const { rangePlay } = await import('./sim.js');
  const teams = createTeams();
  const game = createGame(teams[0], teams[1], { seed: 1 });
  const setAll = value => { for (const p of teams[0].hitters) for (const pos of FIELD_POSITIONS) p.field[pos] = value; };
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const count = (outcome, value) => { setAll(value); let n = 0; for (let i = 0; i < 4000; i++) if (rangePlay(outcome, game, teams[0], 100 + (i % 200), random)) n++; return n; };
  assert.ok(count('1B', 92) > 200, '잘하는 내야수는 단타를 땅볼 아웃으로');
  assert.equal(count('GO', 92), 0, '잘하는 수비수는 아웃을 놓치지 않는다');
  assert.ok(count('GO', 35) > 150, '못하는 수비수는 땅볼을 안타로');
  assert.equal(count('1B', 35), 0, '못하는 수비수는 안타를 막지 못한다');
  assert.equal(count('HR', 92) + count('BB', 35) + count('K', 35), 0, '홈런·볼넷·삼진에는 수비가 끼지 않는다');

  // 수비가 좋은 팀이 실점이 적다.
  const allowed = value => {
    const clubs = createTeams();
    for (const p of clubs[0].hitters) for (const pos of FIELD_POSITIONS) p.field[pos] = value;
    let runs = 0;
    for (let i = 0; i < 300; i++) runs += simulateGame(clubs[1 + (i % 7)], clubs[0], { seed: 2000 + i }).score[clubs[1 + (i % 7)].id];
    return runs / 300;
  };
  assert.ok(allowed(35) > allowed(90) + 0.8, `${allowed(35)} vs ${allowed(90)}`);
});
