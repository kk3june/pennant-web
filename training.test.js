import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { DEFAULT_TRAINING, POTENTIALS, aptitudeOf, potentialOf, potentialRange, seasonXp, trainRound } from './training.js';
import { migrate } from './save.js';

const players = () => createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);

test('잠재력은 선수 ID로 정해지고 등급이 고르게 나뉜다', () => {
  const list = players();
  const grades = Object.fromEntries(POTENTIALS.map(p => [p.grade, 0]));
  for (const p of list) { grades[potentialOf(p).grade]++; assert.equal(potentialOf(structuredClone(p)).grade, potentialOf(p).grade); }
  for (const level of POTENTIALS) assert.ok(grades[level.grade] > 0, level.grade);
  assert.ok(grades.B > grades.S);
  for (const p of list.slice(0, 5)) for (const key of ['contact', 'stuff']) { const a = aptitudeOf(p, key); assert.ok(a >= 0.6 && a <= 1.4); }
});

test('잠재력은 처음엔 실제 등급을 품은 범위로 보이고, 우리 팀에서 지낼수록 좁아져 한 시즌이면 확정된다', () => {
  const order = POTENTIALS.map(x => x.grade);
  const width = r => order.indexOf(r.low) - order.indexOf(r.high);
  for (const p of players()) {
    const truth = order.indexOf(potentialOf(p).grade);
    let last = Infinity;
    for (const seen of [0, 0.25, 0.5, 0.75, 1]) {
      const r = potentialRange(p, seen);
      assert.ok(order.indexOf(r.high) <= truth && truth <= order.indexOf(r.low), `${p.id} ${seen}`);
      assert.ok(width(r) <= last);
      last = width(r);
    }
    assert.ok(width(potentialRange(p, 0)) >= 1, p.id);
    assert.deepEqual(potentialRange(p, 1), { high: potentialOf(p).grade, low: potentialOf(p).grade });
  }
});

test('성장 경험치: 어릴수록·잠재력이 높을수록 크고, 개인·팀 훈련과 강도가 반영된다', () => {
  const p = createTeams()[0].hitters[0];
  const young = { ...p, age: 21 }, old = { ...p, age: 31 };
  assert.ok(seasonXp(young, 'power') > seasonXp(old, 'power') * 5);
  const plan = (extra) => ({ ...DEFAULT_TRAINING, focus: {}, ...extra });
  const base = seasonXp(young, 'power', plan());
  assert.ok(Math.abs(seasonXp(young, 'power', plan({ focus: { [p.id]: 'power' } })) - base * 2.5) < 1e-9);
  assert.ok(Math.abs(seasonXp(young, 'contact', plan({ focus: { [p.id]: 'power' } })) - seasonXp(young, 'contact', plan()) * 0.75) < 1e-9);
  assert.ok(Math.abs(seasonXp(young, 'power', plan({ team: 'batting' })) - base * 1.4) < 1e-9);
  assert.ok(Math.abs(seasonXp(young, 'speed', plan({ team: 'batting' })) - seasonXp(young, 'speed', plan()) * 0.8) < 1e-9);
  assert.ok(seasonXp(young, 'power', plan({ intensity: 'hard' })) > base && seasonXp(young, 'power', plan({ intensity: 'light' })) < base);
  assert.ok(seasonXp(young, 'power', plan({ team: 'rest' })) < base * 0.5);
  // 잠재력이 높은 선수가 같은 나이에서 더 빨리 자란다.
  const list = players().map(x => ({ ...x, age: 22 }));
  const s = list.find(x => potentialOf(x).grade === 'S'), d = list.find(x => potentialOf(x).grade === 'D');
  const total = x => Object.keys(x).filter(k => typeof x[k] === 'number' && ['contact', 'power', 'eye', 'clutch', 'steal', 'speed', 'left', 'right', 'stuff', 'control', 'breaking', 'composure', 'stamina'].includes(k)).reduce((sum, k) => sum + seasonXp(x, k), 0);
  assert.ok(total(s) > total(d) * 2);
});

test('한 시즌 훈련 성장량은 시즌 길이와 상관없이 같고, 고른 능력치가 가장 많이 오른다', () => {
  const grow = games => {
    const clubs = createTeams();
    const target = clubs[0].hitters.find(p => p.age <= 25);
    const plan = { ...DEFAULT_TRAINING, focus: { [target.id]: 'power' }, progress: {}, gains: [] };
    const before = { ...target };
    for (let r = 0; r < games; r++) trainRound(clubs, { teamId: 0, plan, seasonGames: games, progress: plan.progress, random: () => 0.5 });
    return { power: target.power - before.power, contact: target.contact - before.contact, expected: seasonXp(before, 'power', plan) };
  };
  const short = grow(14), long = grow(42);
  assert.ok(Math.abs(short.power - long.power) <= 1, `${short.power} vs ${long.power}`);
  assert.ok(Math.abs(short.power - short.expected) <= 1);
  assert.ok(short.power > short.contact);
});

test('세이브의 잘못된 훈련 설정은 기본값으로 고친다', () => {
  const state = migrate(null);
  state.training = { team: 'magic', intensity: 'max', focus: { x: 'flying', y: 'power' }, progress: 3, gains: 'no' };
  const fixed = migrate(state);
  assert.equal(fixed.training.team, 'balanced');
  assert.equal(fixed.training.intensity, 'normal');
  assert.deepEqual(fixed.training.focus, { y: 'power' });
  assert.deepEqual(fixed.training.progress, {});
  assert.deepEqual(fixed.training.gains, []);
});
