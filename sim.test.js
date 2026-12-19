import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, developPlayers, makeSchedule, rng, scheduleFor, SEASON_LENGTHS, teamRatings } from './data.js';
import { parkFor } from './parks.js';
import { advanceRunners, benchPlayers, changePitcher, changeTactic, createGame, finishGame, simulateGame, stealSecond, stepGame, substitute, bunt, buntChance, intentionalWalk, orderHitAndRun, steal, stealChance, matchup, expectedLine, simulateAtBat } from './sim.js';

test('36·72·144경기 일정은 상대마다 홈과 원정을 같은 수만큼 배치한다', () => {
  const schedule = makeSchedule();
  assert.equal(schedule.length, 18);
  for (const round of schedule) assert.equal(new Set(round.flat()).size, 10);
  assert.deepEqual(SEASON_LENGTHS, [36, 72, 144]);
  for (const length of SEASON_LENGTHS) {
    const season = scheduleFor(10, length);
    assert.equal(season.length, length);
    const games = {};
    for (const round of season) {
      assert.equal(new Set(round.flat()).size, 10);
      for (const [home, away] of round) { const key = `${home}-${away}`; games[key] = (games[key] ?? 0) + 1; }
    }
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) if (a !== b) assert.equal(games[`${a}-${b}`], length / 18, `${a} 홈 대 ${b}`);
  }
  assert.equal(scheduleFor(8, 140).length, 140, '예전 8구단 시즌');
});

test('홈구장 지수는 같은 투구에서 홈런과 2·3루타 비중을 바꾼다', () => {
  const [home, away] = createTeams();
  assert.deepEqual(createGame(home, away).park, parkFor(home.id));
  assert.deepEqual(createGame(away, home).park, parkFor(away.id));
  const outcomes = park => {
    const random = rng(101);
    const counts = { HR: 0, '2B': 0, '3B': 0, BB: 0, K: 0, GO: 0 };
    for (let i = 0; i < 6000; i++) {
      const { outcome } = simulateAtBat(home.hitters[0], away.pitchers[0], 0, 0, random, false, 0, park);
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    }
    return counts;
  };
  const short = outcomes(parkFor(home.id));
  const deep = outcomes(parkFor(away.id));
  assert.ok(short.HR > deep.HR);
  assert.ok(short['2B'] + short['3B'] < deep['2B'] + deep['3B']);
  for (const outcome of ['BB', 'K', 'GO']) assert.equal(short[outcome], deep[outcome]);
});

test('만루 홈런은 네 점을 만들고 주자를 비운다', () => {
  assert.deepEqual(advanceRunners(['a', 'b', 'c'], 'd', 'HR'), { bases: [null, null, null], runs: 4 });
});

test('경기 기록의 득점과 안타가 최종 기록과 일치한다', () => {
  const teams = createTeams();
  for (let seed = 1; seed <= 20; seed++) {
    const game = simulateGame(teams[0], teams[1], { seed });
    for (const id of [0, 1]) {
      assert.equal(game.events.filter(e => e.offenseId === id).reduce((sum, e) => sum + e.runs, 0), game.score[id]);
      assert.equal(game.innings[id].reduce((sum, runs) => sum + (runs ?? 0), 0), game.score[id]);
      assert.equal(Object.entries(game.batting).filter(([pid]) => pid.startsWith(`t${id}h`)).reduce((sum, [, line]) => sum + line.h, 0), game.hits[id]);
    }
    assert.deepEqual(game.events.at(-1).score, game.score);
  }
});

test('타격 전술은 안타·홈런·삼진의 분포를 바꾼다', () => {
  const teams = createTeams();
  const counts = {};
  for (const batting of ['contact', 'power']) {
    let hit = 0, homer = 0, strikeout = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const game = simulateGame(teams[0], teams[1], { seed, tactics: { 0: { batting, pitching: 'balanced', late: 'balanced' } } });
      for (const event of game.events.filter(event => event.offenseId === 0)) {
        if (['1B', '2B', '3B', 'HR'].includes(event.outcome)) hit++;
        if (event.outcome === 'HR') homer++;
        if (event.outcome === 'K') strikeout++;
      }
    }
    counts[batting] = { hit, homer, strikeout };
  }
  assert.ok(counts.contact.hit > counts.power.hit);
  assert.ok(counts.contact.homer < counts.power.homer);
  assert.ok(counts.contact.strikeout < counts.power.strikeout);
});

test('후반 역전 지시는 7회 이후 뒤지는 상황에서만 발동한다', () => {
  const teams = createTeams();
  const events = Array.from({ length: 30 }, (_, i) => simulateGame(teams[0], teams[1], { seed: i + 1, tactics: { 0: { batting: 'balanced', pitching: 'balanced', late: 'chase' } } }).events).flat();
  const myAtBats = events.filter(event => event.offenseId === 0 && !['SB', 'CS'].includes(event.outcome) && event.battingSource !== '작전');
  assert.ok(myAtBats.every(event => event.battingTactic === (event.inning >= 7 && event.beforeScore[0] < event.beforeScore[1] ? 2 : 0)));
  assert.ok(myAtBats.some(event => event.battingTactic === 2));
});

test('투수 교체와 전술 변경은 다음 타석부터 적용되고 재등판은 막는다', () => {
  const teams = createTeams();
  const game = createGame(teams[0], teams[1], { seed: 42, managedTeamId: 0 });
  const first = stepGame(game, teams[0], teams[1]);
  assert.equal(first.pitcherId, teams[0].pitchers[0].id);
  assert.equal(changePitcher(game, teams[0], teams[0].pitchers[1].id), true);
  assert.equal(changeTactic(game, 0, 'pitching', 'attack'), true);
  const second = stepGame(game, teams[0], teams[1]);
  assert.equal(second.pitcherId, teams[0].pitchers[1].id);
  assert.equal(second.pitchingTactic, -2);
  assert.equal(changePitcher(game, teams[0], teams[0].pitchers[0].id), false);
  finishGame(game, teams[0], teams[1]);
  assert.equal(game.events.at(-1).score[0], game.score[0]);
});

test('관전하다 저장 후 이어서 계산한 결과는 빠른 진행과 같다', () => {
  const teams = createTeams();
  const fast = simulateGame(teams[0], teams[1], { seed: 2026 });
  const watched = createGame(teams[0], teams[1], { seed: 2026 });
  for (let i = 0; i < 12; i++) stepGame(watched, teams[0], teams[1]);
  const resumed = JSON.parse(JSON.stringify(watched));
  finishGame(resumed, teams[0], teams[1]);
  assert.deepEqual(resumed.events, fast.events);
  assert.deepEqual(resumed.score, fast.score);
});

test('도루는 타순을 소비하지 않고 실패로 세 번째 아웃이 되면 공수가 바뀐다', () => {
  const [home, away] = createTeams();
  const runner = away.hitters[0].id;
  const success = createGame(home, away, { seed: 1 });
  success.bases[0] = runner;
  assert.equal(stealSecond(success, home), null);
  assert.equal(stealSecond(success, away).outcome, 'SB');
  assert.deepEqual(success.bases, [null, runner, null]);
  assert.equal(success.cursor[away.id], 0);
  assert.equal(success.pitcherFaced[home.pitchers[0].id], 0);
  assert.equal(stealSecond(success, away), null);
  const resumed = JSON.parse(JSON.stringify(success));
  assert.deepEqual(stepGame(resumed, home, away), stepGame(success, home, away));

  const failure = createGame(home, away, { seed: 4 });
  failure.bases[0] = runner;
  failure.outs = 2;
  assert.equal(stealSecond(failure, away).outcome, 'CS');
  assert.equal(failure.half, 'bottom');
  assert.equal(failure.outs, 0);
  assert.deepEqual(failure.bases, [null, null, null]);
  assert.equal(failure.cursor[away.id], 0);
  assert.equal(failure.batting[runner].ab, 0);
});

test('타순 변경 뒤에도 개인 지시를 따르고 후반과 득점권에 따라 전환한다', () => {
  const [home, away] = createTeams();
  const lineup = away.hitters.map(player => player.id).reverse();
  const orders = { [lineup[0]]: { normal: 'contact', scoring: 'balanced' } };
  const game = createGame(home, away, {
    lineups: { 1: lineup },
    tactics: { 1: { batting: 'balanced', pitching: 'balanced', late: 'chase', orders } }
  });
  game.score[0] = 1;
  assert.equal(stepGame(structuredClone(game), home, away).battingTactic, -2);
  game.inning = 7;
  assert.equal(stepGame(structuredClone(game), home, away).battingTactic, 2);
  game.bases[1] = lineup[8];
  const event = stepGame(JSON.parse(JSON.stringify(game)), home, away);
  assert.equal(event.battingSource, '득점권');
  assert.equal(event.battingTactic, 0);
});

test('상대 투수 교체에 따라 타자 지시가 전환되고 투수는 타석 방향을 따른다', () => {
  const [home, away] = createTeams();
  const [left, right] = home.pitchers;
  left.hand = 'left';
  right.hand = 'right';
  const batter = away.hitters[0];
  batter.hand = 'left';
  const game = createGame(home, away, { tactics: {
    0: { orders: { [right.id]: { left: 'control', right: 'attack' } } },
    1: { orders: { [batter.id]: { left: 'contact', right: 'power' } } }
  } });
  assert.equal(stepGame(structuredClone(game), home, away).battingTactic, -2);
  changePitcher(game, home, right.id);
  const event = stepGame(game, home, away);
  assert.equal(event.battingTactic, 2);
  assert.equal(event.pitchingTactic, 2);
});

test('시즌이 끝나면 젊은 선수는 성장하고 노장은 하락하거나 은퇴한다', () => {
  const young = [], old = [];
  for (let seed = 1; seed <= 20; seed++) {
    const teams = createTeams();
    for (const p of teams.flatMap(t => [...t.hitters, ...t.pitchers])) p.age = p.id.endsWith('0') || p.id.endsWith('1') ? 21 : 33;
    const changes = developPlayers(teams, {}, 2, seed);
    for (const c of changes.filter(c => c.kind === 'develop')) (c.age <= 22 ? young : old).push(c.delta);
    assert.ok(teams.every(t => t.hitters.length === 13 && t.pitchers.length === 12));
  }
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(mean(young) > 1.5);
  assert.ok(mean(old) < -1.5);

  const teams = createTeams();
  const veteran = teams[0].hitters[3];
  veteran.age = 40;
  const changes = developPlayers(teams, {}, 2, 9);
  const retire = changes.find(c => c.id === veteran.id);
  assert.equal(retire.kind, 'retire');
  const rookie = teams[0].hitters[3];
  assert.equal(rookie.id, retire.replacedBy);
  assert.equal(rookie.position, veteran.position);
  assert.ok(rookie.age <= 22 && rookie.rookie);
  assert.deepEqual(createTeams().map(t => t.hitters[0].contact), createTeams().map(t => t.hitters[0].contact));
});

test('대타와 대주자는 타순과 베이스를 바꾸고 물러난 선수는 다시 나오지 못한다', () => {
  const [home, away] = createTeams();
  assert.equal(away.hitters.length, 13);
  const game = createGame(home, away, { seed: 3, lineups: { [away.id]: away.hitters.slice(0, 9).map(p => p.id) } });
  const [slugger, , runner] = benchPlayers(game, away);
  assert.equal(benchPlayers(game, away).length, 4);
  const leadoff = game.lineups[away.id][0];
  assert.equal(substitute(game, away, leadoff, slugger.id), true);
  assert.equal(stepGame(game, home, away).batterId, slugger.id);
  game.bases[0] = game.lineups[away.id][3];
  const replaced = game.bases[0];
  assert.equal(substitute(game, away, replaced, runner.id), true);
  assert.equal(game.bases[0], runner.id);
  assert.equal(game.lineups[away.id][3], runner.id);
  assert.equal(substitute(game, away, runner.id, leadoff), false);
  assert.equal(substitute(game, away, game.lineups[away.id][5], slugger.id), false);
  assert.equal(benchPlayers(game, away).length, 2);
  finishGame(game, home, away);
  assert.equal(Object.entries(game.batting).filter(([id]) => id.startsWith('t1h')).reduce((sum, [, line]) => sum + line.h, 0), game.hits[away.id]);
});

test('희생번트는 주자를 한 베이스씩 보내거나 실패하면 선두 주자가 잡힌다', () => {
  const [home, away] = createTeams();
  const seen = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const game = createGame(home, away, { seed });
    game.bases = ['r1', 'r2', null];
    assert.ok(buntChance(game, away) > 0.5);
    const event = bunt(game, home, away);
    seen.add(event.outcome);
    assert.equal(game.cursor[away.id], 1);
    if (event.outcome === 'SAC') assert.deepEqual(game.bases, [null, 'r1', 'r2']);
    if (event.outcome === 'BF') assert.deepEqual(game.bases, [event.batterId, 'r1', null]);
    if (event.outcome === 'BH') assert.deepEqual(game.bases, [event.batterId, 'r1', 'r2']);
    assert.equal(game.outs, event.outcome === 'BH' ? 0 : 1);
  }
  assert.ok(seen.has('SAC') && seen.has('BF'));
  const empty = createGame(home, away, { seed: 1 });
  assert.equal(buntChance(empty, away), null);
  assert.equal(bunt(empty, home, away), null);
});

test('고의사구는 수비 팀만 지시할 수 있고 밀어내기 득점을 기록한다', () => {
  const [home, away] = createTeams();
  const game = createGame(home, away, { seed: 1 });
  game.bases = ['a', 'b', 'c'];
  assert.equal(intentionalWalk(game, home, away, away.id), null);
  const event = intentionalWalk(game, home, away, home.id);
  assert.equal(event.outcome, 'IBB');
  assert.equal(event.runs, 1);
  assert.equal(game.score[away.id], 1);
  assert.equal(game.batting[event.batterId].bb, 1);
  assert.equal(game.batting[event.batterId].ab, 0);
});

test('3루 도루는 2루 주자가 있고 3루가 비었을 때만 가능하고 2루 도루보다 어렵다', () => {
  const [home, away] = createTeams();
  const game = createGame(home, away, { seed: 2 });
  const runner = away.hitters[0].id;
  game.bases = [null, runner, null];
  assert.equal(stealChance(game, away, 1), null);
  const third = stealChance(game, away, 2);
  game.bases = [runner, null, null];
  assert.ok(stealChance(game, away, 1) > third);
  game.bases = [null, runner, null];
  const event = steal(game, away, 2);
  assert.equal(event.base, 2);
  assert.deepEqual(game.bases, event.outcome === 'SB' ? [null, null, runner] : [null, null, null]);
});

test('히트앤드런은 다음 한 타석에만 걸리고 땅볼이면 주자가 2루로 간다', () => {
  const [home, away] = createTeams();
  const outcomes = new Set();
  for (let seed = 1; seed <= 80; seed++) {
    const game = createGame(home, away, { seed });
    const runner = away.hitters[8].id;
    game.bases = [runner, null, null];
    assert.equal(orderHitAndRun(game, away), true);
    const event = stepGame(game, home, away);
    assert.equal(event.battingTactic, -2);
    assert.equal(event.hitAndRun, true);
    assert.equal(game.hitAndRun, null);
    outcomes.add(event.outcome);
    if (event.outcome === 'GO') assert.deepEqual(event.bases, [null, runner, null]);
    if (event.outcome === '2B') assert.equal(event.runs, 1);
  }
  assert.ok(outcomes.has('GO'));
  const game = createGame(home, away, { seed: 1 });
  assert.equal(orderHitAndRun(game, away), false);
});

test('땅볼 병살, 희생플라이, 주력에 따른 추가 진루가 기록과 맞게 나온다', () => {
  const teams = createTeams();
  const seen = {};
  for (let seed = 1; seed <= 200; seed++) {
    const game = simulateGame(teams[2], teams[3], { seed });
    for (const e of game.events) {
      seen[e.outcome] = (seen[e.outcome] ?? 0) + 1;
      if (e.outcome === 'DP') {
        assert.ok(e.beforeBases[0] && e.beforeOuts < 2);
        assert.equal(e.outs, e.beforeOuts + 2);
      }
      if (e.outcome === 'SF') {
        assert.ok(e.beforeBases[2]);
        assert.equal(e.runs, 1);
        assert.equal(e.bases[2], null);
      }
      if (e.outcome === '1B' && e.beforeBases[0] && !e.beforeBases[1] && !e.beforeBases[2]) {
        seen[e.bases[2] ? 'firstToThird' : 'firstToSecond'] = 1;
      }
    }
    for (const id of [2, 3]) {
      assert.equal(game.events.filter(e => e.offenseId === id).reduce((sum, e) => sum + e.runs, 0), game.score[id]);
    }
  }
  assert.ok(seen.DP > 100 && seen.SF > 20);
  assert.ok(seen.firstToThird && seen.firstToSecond);
});

test('내야 땅볼의 2루·3루·홈 포스 아웃은 타자에게 안타를 주지 않는다', () => {
  const [home, away] = createTeams();
  const runners = away.hitters.slice(1, 4).map(p => p.id);
  const targets = new Set();
  for (const outs of [0, 2]) {
    for (let seed = 1; seed <= 240; seed++) {
      const game = createGame(home, away, { seed, managedTeamId: away.id, tactics: { [home.id]: { infield: 'in' } } });
      game.outs = outs;
      game.bases = [...runners];
      const e = stepGame(game, home, away);
      if (e.outcome !== 'FC') continue;
      targets.add(e.forceBase);
      assert.equal(e.outs, outs + 1);
      assert.equal(e.bases[0], e.batterId);
      assert.ok(!e.bases.includes(runners[e.forceBase - 2]));
      assert.equal(game.batting[e.batterId].ab, 1);
      assert.equal(game.batting[e.batterId].h, 0);
      assert.equal(game.pitching[e.pitcherId].h, 0);
      assert.equal(game.pitching[e.pitcherId].outs, 1);
      if (e.forceBase === 4) assert.deepEqual(e.bases.slice(1), runners.slice(0, 2));
      if (outs === 2 || e.forceBase === 4) assert.equal(e.runs, 0);
    }
  }
  assert.deepEqual([...targets].sort(), [2, 3, 4]);
});

test('팀 능력치는 선수 능력치에서 계산되고 타선을 바꾸면 달라진다', () => {
  const [club] = createTeams();
  const base = teamRatings(club);
  for (const key of ['overall', 'batting', 'pitching', 'running']) assert.ok(base[key] >= 30 && base[key] <= 99);
  const runner = club.hitters.find(p => p.bench === '대주자');
  const lineup = club.hitters.slice(0, 9).map(p => p.id);
  const slowest = lineup.reduce((a, b) => (club.hitters.find(p => p.id === a).speed < club.hitters.find(p => p.id === b).speed ? a : b));
  const faster = teamRatings(club, lineup.map(id => id === slowest ? runner.id : id));
  assert.ok(faster.running > base.running);
  assert.equal(faster.pitching, base.pitching);
  club.pitchers.forEach(p => { p.stuff += 10; });
  assert.ok(teamRatings(club).pitching > base.pitching);
});

test('공 하나하나의 기록이 볼카운트 규칙과 결과에 맞는다', () => {
  const teams = createTeams();
  for (let seed = 1; seed <= 40; seed++) {
    const game = simulateGame(teams[4], teams[5], { seed });
    for (const e of game.events.filter(e => e.pitches && e.battingTactic !== 'bunt')) {
      let balls = 0, strikes = 0;
      for (const [i, code] of [...e.pitches].entries()) {
        const last = i === e.pitches.length - 1;
        if (code === 'B') balls++;
        if (code === 'C' || code === 'S') strikes++;
        if (code === 'F' && strikes < 2) strikes++;
        if (!last) assert.ok(balls < 4 && strikes < 3 && code !== 'X');
      }
      const last = e.pitches.at(-1);
      if (e.outcome === 'BB') assert.equal(balls, 4);
      else if (e.outcome === 'K') assert.ok(strikes === 3 && (last === 'C' || last === 'S'));
      else assert.equal(last, 'X');
    }
    const total = Object.values(game.pitchCount).reduce((a, b) => a + b, 0);
    assert.equal(total, game.events.reduce((sum, e) => sum + (e.pitches?.length ?? 0), 0));
  }
});

test('상성은 좌우 조합과 능력치로 정해지고 예상 출루율·피안타율을 바꾼다', () => {
  const base = { contact: 60, power: 60, eye: 60, clutch: 60, speed: 60, steal: 60, left: 60, right: 60 };
  const arm = { stuff: 60, control: 60, breaking: 60, composure: 60, stamina: 60, left: 60, right: 60 };
  const lefty = { ...base, hand: 'left' };
  assert.ok(matchup(lefty, { ...arm, hand: 'right' }).score > matchup(lefty, { ...arm, hand: 'left' }).score);
  const strong = { ...base, hand: 'left', contact: 85, eye: 80, right: 85 };
  const weak = { ...base, hand: 'right', contact: 40, eye: 40, right: 40 };
  const ace = { ...arm, hand: 'right', stuff: 85, control: 80, right: 85 };
  assert.equal(matchup(strong, { ...arm, hand: 'right' }).grade, '타자 우세');
  assert.equal(matchup(weak, ace).grade, '투수 우세');
  const good = expectedLine(strong, { ...arm, hand: 'right' });
  const bad = expectedLine(weak, ace);
  assert.ok(good.obp > bad.obp + 0.1 && good.avg > bad.avg + 0.08 && good.k < bad.k);
  let n = 0;
  const random = () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);
  const outcomes = new Set(Array.from({ length: 400 }, () => simulateAtBat(strong, ace, 'balanced', 'balanced', random, false).outcome));
  for (const outcome of ['BB', 'K', '1B', 'GO', 'FO']) assert.ok(outcomes.has(outcome));
});

test('CPU 구단은 도루·번트·고의사구·대타를 쓰고 사용자 구단에는 자동 작전을 걸지 않는다', () => {
  const teams = createTeams();
  const kinds = new Set();
  let mine = 0;
  for (let seed = 1; seed <= 280; seed++) {
    const cpu = 1 + (seed % 7);
    const game = seed % 2 ? simulateGame(teams[0], teams[cpu], { seed, managedTeamId: 0 }) : simulateGame(teams[cpu], teams[0], { seed, managedTeamId: 0 });
    for (const d of game.decisions) {
      if (d.teamId === cpu) kinds.add(d.kind);
      if (d.teamId === 0 && d.kind !== 'pitcher') mine++;
    }
    for (const e of game.events) if (e.note?.includes('대타')) assert.equal(e.offenseId, cpu);
  }
  for (const kind of ['steal', 'bunt', 'ibb', 'sub', 'pitcher']) assert.ok(kinds.has(kind), kind);
  assert.equal(mine, 0);
});

test('CPU 대타는 후반 접전에서만, 한 경기 두 번까지 나온다', () => {
  const teams = createTeams();
  for (let seed = 1; seed <= 150; seed++) {
    const game = simulateGame(teams[3], teams[6], { seed });
    for (const id of [3, 6]) {
      const subs = game.decisions.filter(d => d.teamId === id && d.kind === 'sub' && !d.runner);
      assert.ok(subs.length <= 2);
      for (const d of subs) {
        const score = game.events[d.afterEvent - 1]?.score ?? { 3: 0, 6: 0 };
        assert.ok(game.events[d.afterEvent].inning >= 7);
        assert.ok(score[id] <= score[id === 3 ? 6 : 3]);
      }
    }
  }
});

test('실책은 아웃이 될 타구에서 나오고, 타자는 1루·주자는 한 베이스 진루하며 안타·타점이 아니다', () => {
  const teams = createTeams();
  let errors = 0, games = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const game = simulateGame(teams[seed % 8], teams[(seed + 3) % 8], { seed });
    games++;
    const counted = { [game.homeId]: 0, [game.awayId]: 0 };
    for (const e of game.events.filter(x => x.outcome === 'E')) {
      errors++;
      counted[e.defenseId]++;
      assert.ok(['GO', 'FO'].includes(e.errorOn));
      assert.match(e.note, /(1루수|2루수|3루수|유격수|좌익수|중견수|우익수)( \S+)? 실책/);
      assert.equal(e.bases[0], e.batterId);
      assert.equal(e.bases[1], e.beforeBases[0]);
      assert.equal(e.bases[2], e.beforeBases[1]);
      assert.equal(e.runs, e.beforeBases[2] ? 1 : 0);
      assert.equal(e.outs, e.beforeOuts);
    }
    assert.deepEqual(counted, { [game.homeId]: game.errors?.[game.homeId] ?? 0, [game.awayId]: game.errors?.[game.awayId] ?? 0 });
    const hits = id => game.events.filter(e => e.offenseId === id && ['1B', '2B', '3B', 'HR', 'BH'].includes(e.outcome)).length;
    assert.equal(game.hits[game.homeId], hits(game.homeId));
  }
  const perTeam = errors / games / 2;
  assert.ok(perTeam > 0.35 && perTeam < 0.9, `팀당 경기당 실책 ${perTeam}`);
});

test('투수는 직구와 변화구 능력치만큼의 변화구를 던지고, 공마다 구종·구속이 기록된다', async () => {
  const { repertoire, PITCH_TYPES, choosePitch } = await import('./sim.js');
  const teams = createTeams();
  for (const p of teams.flatMap(c => c.pitchers)) {
    const list = repertoire(p);
    assert.equal(list[0], 'FF');
    assert.equal(list.length, 1 + (p.breaking >= 70 ? 3 : p.breaking >= 55 ? 2 : 1));
    assert.equal(new Set(list).size, list.length);
    assert.deepEqual(repertoire(structuredClone(p)), list, '저장했다 불러와도 같은 구종');
  }
  const game = simulateGame(teams[0], teams[1], { seed: 7 });
  for (const e of game.events.filter(x => x.pitchTypes)) {
    assert.equal(e.pitchTypes.length, e.pitches.length);
    const pitcher = [...teams[0].pitchers, ...teams[1].pitchers].find(p => p.id === e.pitcherId);
    for (const [type, speed] of e.pitchTypes) {
      assert.ok(repertoire(pitcher).includes(type));
      assert.ok(speed >= 105 && speed <= 160, `${PITCH_TYPES[type].name} ${speed}`);
    }
  }
  // 불리한 카운트(3볼 0스트라이크)에서는 유리한 카운트(0볼 2스트라이크)보다 직구가 많다.
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pitcher = teams[2].pitchers[0];
  const share = (b, s) => Array.from({ length: 2000 }, () => choosePitch(pitcher, b, s, random)).filter(t => t === 'FF').length / 2000;
  assert.ok(share(3, 0) > share(0, 2) + 0.2);
});

test('투수 기록: 실점 합계는 상대 득점과 같고, 실책이 끼면 비자책점이 생긴다', async () => {
  const { simulateGame: play } = await import('./sim.js');
  const teams = createTeams();
  let runs = 0, earned = 0, withError = 0;
  for (let i = 0; i < 300; i++) {
    const home = teams[i % 8], away = teams[(i + 5) % 8];
    const game = play(home, away, { seed: 900 + i });
    for (const [defense, offense] of [[home, away], [away, home]]) {
      const lines = defense.pitchers.map(p => game.pitching[p.id]).filter(Boolean);
      const r = lines.reduce((sum, l) => sum + l.r, 0);
      assert.equal(r, game.score[offense.id], '투수 실점 합 = 상대 득점');
      for (const l of lines) assert.ok(l.er <= l.r && l.outs >= 0);
      const outs = lines.reduce((sum, l) => sum + l.outs, 0);
      const played = game.innings[offense.id].filter(x => x !== null).length;
      assert.ok(outs <= played * 3 && outs >= (played - 1) * 3, `${outs}아웃 / ${played}이닝`);
      runs += r; earned += lines.reduce((sum, l) => sum + l.er, 0);
      if (lines.some(l => l.er < l.r)) withError += game.errors?.[defense.id] ? 1 : 0;
    }
  }
  assert.ok(earned < runs && earned > runs * 0.85, `자책 ${earned} / 실점 ${runs}`);
  assert.ok(withError > 0);
});

test('CPU 대주자는 8회 이후 접전에서 더 빠른 후보로, 한 경기 한 번만 나온다', () => {
  const teams = createTeams();
  let total = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const home = teams[seed % 8], away = teams[(seed + 3) % 8];
    const game = simulateGame(home, away, { seed });
    for (const club of [home, away]) {
      const runs = game.decisions.filter(d => d.teamId === club.id && d.runner);
      assert.ok(runs.length <= 1);
      for (const d of runs) {
        total++;
        const before = game.events[d.afterEvent - 1];
        const other = club.id === home.id ? away.id : home.id;
        assert.ok(before.inning >= 8 || game.events[d.afterEvent].inning >= 8);
        assert.ok(before.score[club.id] <= before.score[other] && before.score[club.id] >= before.score[other] - 1);
        const out = club.hitters.find(p => p.id === d.player), inn = club.hitters.find(p => p.id === d.value);
        assert.ok(inn.speed >= out.speed + 15);
        assert.ok(before.bases.includes(d.player), '나가 있던 주자를 바꾼다');
      }
    }
  }
  assert.ok(total > 50, `대주자 ${total}번`);
});

test('CPU 히트앤드런은 컨택형 타자·1루 주자 상황에서만 걸고, 병살을 줄인다', () => {
  const teams = createTeams();
  let calls = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const home = teams[seed % 8], away = teams[(seed + 3) % 8];
    const game = simulateGame(home, away, { seed });
    for (const e of game.events.filter(x => x.hitAndRun)) {
      calls++;
      const club = e.offenseId === home.id ? home : away;
      const batter = club.hitters.find(p => p.id === e.batterId);
      assert.ok(batter.contact >= 65 && batter.power <= 60);
      assert.ok(e.beforeBases[0] && !e.beforeBases[1] && e.beforeOuts < 2);
      assert.notEqual(e.outcome, 'DP');
    }
  }
  assert.ok(calls > 50, `히트앤드런 ${calls}번`);
});
