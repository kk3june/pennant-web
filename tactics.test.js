import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { DEFAULT_TACTICS, TACTIC_VALUES, changeTactic, createGame, expectedLine, pullRate, simulateGame, tacticLevel } from './sim.js';

const teams = createTeams();

// 같은 대진·같은 시드로 두 번 붙이되 전술을 바꾼 쪽을 서로 맞바꾼다. 그래서 기본 전술끼리면 정확히 0.5가 되고 표본 흔들림이 줄어든다.
function versus(tactic, games) {
  let won = 0, lost = 0;
  for (let s = 0; s < games; s++) {
    const a = teams[s % 8], b = teams[(s + 1 + (s >> 3) % 7) % 8];
    for (const [mine, other] of [[a, b], [b, a]]) {
      const tactics = { [mine.id]: { ...DEFAULT_TACTICS, ...tactic }, [other.id]: { ...DEFAULT_TACTICS } };
      const game = s % 2 ? simulateGame(b, a, { seed: 7000 + s, tactics }) : simulateGame(a, b, { seed: 7000 + s, tactics });
      if (game.winnerId === mine.id) won++; else if (game.winnerId === other.id) lost++;
    }
  }
  return won / (won + lost);
}

test('어느 전술도 기본 전술을 압도하지 않고, 눈금 끝값이 늘 최선이 되지 않는다', () => {
  const games = 350;
  const base = 0.5;
  for (const group of ['batting', 'pitching', 'approach', 'running', 'infield', 'shift']) {
    for (const value of TACTIC_VALUES[group]) {
      if (value === DEFAULT_TACTICS[group]) continue;
      const rate = versus({ [group]: value }, games);
      assert.ok(Math.abs(rate - base) <= 0.05, `${group}=${value} 승률 ${rate.toFixed(3)} (기본 ${base.toFixed(3)})`);
    }
  }
});

test('눈금 전술은 예전 이름 값도 받고 범위 밖 값은 거절한다', () => {
  const [home, away] = teams;
  const game = createGame(home, away);
  assert.equal(changeTactic(game, home.id, 'batting', 'power'), true);
  assert.equal(game.tactics[home.id].batting, 2);
  assert.equal(changeTactic(game, home.id, 'running', '-3'), true);
  assert.equal(game.tactics[home.id].running, -3);
  for (const bad of [4, '9', '', 'wrong', 1.5]) assert.equal(changeTactic(game, home.id, 'approach', bad), false, String(bad));
  assert.equal(tacticLevel('control'), 2);
  assert.equal(tacticLevel(undefined), 0);
});

test('타석 적극성은 투수 제구에 따라 득실이 뒤집힌다', () => {
  const hitter = { name: 'h', hand: 'right', contact: 60, power: 60, eye: 60, clutch: 60, speed: 60, left: 60, right: 60 };
  const pitcher = control => ({ id: `p${control}`, name: 'p', hand: 'right', stuff: 60, control, breaking: 60, composure: 60, left: 60, right: 60 });
  const gain = (control, approach) => expectedLine(hitter, pitcher(control), 'balanced', 'balanced', approach).obp - expectedLine(hitter, pitcher(control), 'balanced', 'balanced').obp;
  assert.ok(gain(40, -2) > 0, '제구 나쁜 투수에게 기다리기는 출루율을 올린다');
  assert.ok(gain(80, -2) < 0, '제구 좋은 투수에게 기다리기는 손해다');
  assert.ok(gain(80, 2) > gain(40, 2), '적극 공략은 제구 좋은 투수에게 더 낫다');
});

test('시프트는 당겨치는 타선에 강하고 밀어치는 타선에 약하다', () => {
  const pull = h => { h.power = 78; h.contact = 52; };
  const spray = h => { h.power = 52; h.contact = 75; };
  assert.ok(pullRate({ power: 78, contact: 52 }) > 0.7 && pullRate({ power: 52, contact: 75 }) < 0.3);
  const allowed = (shape, shift) => {
    let runs = 0;
    for (let s = 0; s < 500; s++) {
      const clubs = createTeams();
      const offense = clubs[s % 8], defense = clubs[(s + 1) % 8];
      for (const h of offense.hitters) shape(h);
      const game = simulateGame(defense, offense, { seed: 300 + s, tactics: { [defense.id]: { ...DEFAULT_TACTICS, shift }, [offense.id]: { ...DEFAULT_TACTICS } } });
      runs += game.score[offense.id];
    }
    return runs;
  };
  assert.ok(allowed(pull, 'all') < allowed(pull, 'none'));
  assert.ok(allowed(spray, 'all') > allowed(spray, 'none'));
});

test('전진 수비는 3루 주자를 묶고, 적극 주루는 추가 진루와 주루사를 함께 늘린다', () => {
  const tally = (tactic, side) => {
    const out = { groundScore: 0, groundWithThird: 0, fx: {} };
    for (let s = 0; s < 300; s++) {
      const [a, b] = [teams[s % 8], teams[(s + 2) % 8]];
      const tactics = { [a.id]: { ...DEFAULT_TACTICS, ...tactic }, [b.id]: { ...DEFAULT_TACTICS, ...tactic } };
      const game = simulateGame(a, b, { seed: 900 + s, tactics });
      for (const e of game.events) {
        for (const f of e.fx ?? []) out.fx[f] = (out.fx[f] ?? 0) + 1;
        if (e.outcome === 'GO' && e.beforeBases[2] && !e.beforeBases[0] && e.beforeOuts < 2) { out.groundWithThird++; if (e.runs) out.groundScore++; }
      }
    }
    return out;
  };
  const normal = tally({});
  const drawnIn = tally({ infield: 'in' });
  assert.ok(drawnIn.groundScore / drawnIn.groundWithThird < normal.groundScore / normal.groundWithThird / 2);
  assert.ok(drawnIn.fx['in-hold'] > 0 && drawnIn.fx['in-leak'] > 0);
  const aggressive = tally({ running: 2 });
  assert.ok(aggressive.fx['extra-base'] > 0 && aggressive.fx['run-out'] > (normal.fx['run-out'] ?? 0));
});

test('CPU 구단은 상황에 따라 새 전술을 쓰고, 사용자 구단은 정한 전술을 그대로 쓴다', () => {
  const [home, away] = teams;
  const seen = { infield: new Set(), shift: new Set(), approach: new Set() };
  for (let s = 0; s < 40; s++) {
    const pitchers = { [home.id]: home.pitchers[s % home.pitchers.length].id };
    const game = simulateGame(home, away, { seed: 50 + s, managedTeamId: home.id, pitchers, tactics: { [home.id]: { ...DEFAULT_TACTICS } } });
    for (const e of game.events.filter(e => e.approach !== undefined)) {
      if (e.defenseId === away.id) { seen.infield.add(e.infield); seen.shift.add(e.shift); }
      if (e.offenseId === away.id) seen.approach.add(e.approach);
      if (e.defenseId === home.id) assert.equal(e.shift, 'none');
    }
  }
  assert.ok(seen.infield.has('in') || seen.infield.has('dp'));
  assert.ok(seen.shift.has('all') && seen.shift.has('none'));
  assert.ok(seen.approach.size >= 2);
  const game = createGame(home, away, { managedTeamId: home.id });
  assert.equal(changeTactic(game, home.id, 'shift', 'power'), true);
  assert.equal(changeTactic(game, home.id, 'shift', 'wrong'), false);
  assert.equal(game.tactics[home.id].shift, 'power');
});
