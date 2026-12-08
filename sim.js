export const DEFAULT_TACTICS = { batting: 'balanced', pitching: 'balanced', late: 'balanced' };

export function fatigueLimit(pitcher, load = {}) {
  return Math.round(18 + (pitcher.stamina - 60) / 4) - (load[pitcher.id] ?? 0);
}

export function resolvePlan(game, teamId, player, group, rival) {
  const plan = game.tactics[teamId] ?? DEFAULT_TACTICS;
  const order = plan.orders?.[player.rosterId ?? player.id];
  if ((game.bases[1] || game.bases[2]) && order?.scoring) return { value: order.scoring, source: '득점권' };
  const opponent = teamId === game.homeId ? game.awayId : game.homeId;
  const margin = game.score[teamId] - game.score[opponent];
  if (game.inning >= 7) {
    if (plan.late === 'chase' && margin < 0) return { value: group === 'batting' ? 'power' : 'attack', source: '후반' };
    if (plan.late === 'protect' && margin > 0) return { value: group === 'batting' ? 'contact' : 'control', source: '후반' };
  }
  if (rival && order?.[rival.hand]) return { value: order[rival.hand], source: '상성' };
  if (order?.normal) return { value: order.normal, source: '개인' };
  return { value: plan[group], source: '팀' };
}

function pickOutcome(hitter, pitcher, batting, pitching, random, scoring) {
  const matchup = (hitter[pitcher.hand] - pitcher[hitter.hand]) * 0.00085;
  const pressure = scoring ? (hitter.clutch - pitcher.composure) * 0.0009 : 0;
  const contact = (hitter.contact - 60) * 0.0018;
  const power = (hitter.power - 60) * 0.0008;
  const stuff = (pitcher.stuff - 60) * 0.0016;
  const control = (pitcher.control - 60) * 0.0008;
  const battingEffects = {
    balanced: [0, 0, 0, 0, 0],
    contact: [0, 0.045, 0, -0.016, -0.12],
    power: [0, -0.045, 0.012, 0.018, 0.12]
  }[batting] ?? [0, 0, 0, 0, 0];
  const pitchingEffects = {
    balanced: [0, 0, 0, 0, 0],
    attack: [0.014, -0.028, 0, 0.012, 0.12],
    control: [-0.03, 0.018, 0, -0.006, -0.08]
  }[pitching] ?? [0, 0, 0, 0, 0];
  const effect = battingEffects.map((value, i) => value + pitchingEffects[i]);
  const n = random();
  const walk = Math.max(0.035, 0.085 + (hitter.eye - 60) * 0.001 - control + effect[0]);
  const single = Math.max(0.06, 0.17 + matchup + pressure + contact - stuff + effect[1]);
  const double = Math.max(0.02, 0.055 + power * 0.5 + effect[2]);
  const triple = 0.006;
  const homer = Math.max(0.008, 0.027 + power - stuff * 0.2 + effect[3]);
  if (n < walk) return 'BB';
  if (n < walk + single) return '1B';
  if (n < walk + single + double) return '2B';
  if (n < walk + single + double + triple) return '3B';
  if (n < walk + single + double + triple + homer) return 'HR';
  return random() < 0.42 + (pitcher.breaking - hitter.eye) * 0.003 + effect[4] ? 'K' : random() < 0.54 ? 'GO' : 'FO';
}

export function advanceRunners(bases, batterId, outcome) {
  const next = [...bases];
  let runs = 0;
  if (outcome === 'BB') {
    if (next[0]) {
      if (next[1]) {
        if (next[2]) runs++;
        next[2] = next[1];
      }
      next[1] = next[0];
    }
    next[0] = batterId;
  } else if (outcome === '1B') {
    runs += Number(Boolean(next[2])) + Number(Boolean(next[1]));
    next[2] = next[0];
    next[1] = null;
    next[0] = batterId;
  } else if (outcome === '2B') {
    runs += Number(Boolean(next[2])) + Number(Boolean(next[1]));
    next[2] = next[0];
    next[1] = batterId;
    next[0] = null;
  } else if (outcome === '3B') {
    runs += next.filter(Boolean).length;
    next[0] = null;
    next[1] = null;
    next[2] = batterId;
  } else if (outcome === 'HR') {
    runs += next.filter(Boolean).length + 1;
    next.fill(null);
  }
  return { bases: next, runs };
}

export function createGame(home, away, options = {}) {
  const homePitcher = home.pitchers.find(p => p.id === options.pitchers?.[home.id]) ?? home.pitchers[0];
  const awayPitcher = away.pitchers.find(p => p.id === options.pitchers?.[away.id]) ?? away.pitchers[0];
  return {
    homeId: home.id, awayId: away.id, managedTeamId: options.managedTeamId ?? null,
    load: { ...options.load },
    rngState: (options.seed ?? 1) >>> 0,
    inning: 1, half: 'top', outs: 0, bases: [null, null, null], inningRuns: 0,
    cursor: { [home.id]: 0, [away.id]: 0 },
    lineups: {
      [home.id]: [...(options.lineups?.[home.id] ?? home.hitters.slice(0, 9).map(p => p.id))],
      [away.id]: [...(options.lineups?.[away.id] ?? away.hitters.slice(0, 9).map(p => p.id))]
    },
    removedHitters: { [home.id]: [], [away.id]: [] },
    pitcherIds: { [home.id]: homePitcher.id, [away.id]: awayPitcher.id },
    removedPitchers: { [home.id]: [], [away.id]: [] },
    pitcherFaced: Object.fromEntries([...home.pitchers, ...away.pitchers].map(p => [p.id, 0])),
    score: { [home.id]: 0, [away.id]: 0 }, hits: { [home.id]: 0, [away.id]: 0 },
    innings: { [home.id]: [], [away.id]: [] },
    batting: Object.fromEntries([...home.hitters, ...away.hitters].map(p => [p.id, { ab: 0, h: 0, rbi: 0, bb: 0, hr: 0 }])),
    tactics: structuredClone(options.tactics ?? {}), decisions: [], events: [], finished: false, winnerId: null
  };
}

function nextRandom(game) {
  game.rngState = (game.rngState + 0x6D2B79F5) >>> 0;
  let t = game.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function closeGame(game) {
  game.finished = true;
  game.winnerId = game.score[game.homeId] === game.score[game.awayId] ? null : game.score[game.homeId] > game.score[game.awayId] ? game.homeId : game.awayId;
}

function closeHalf(game) {
  const offenseId = game.half === 'top' ? game.awayId : game.homeId;
  game.innings[offenseId].push(game.inningRuns);
  game.inningRuns = 0;
  game.outs = 0;
  game.bases = [null, null, null];
  if (game.half === 'top') {
    if (game.inning >= 9 && game.score[game.homeId] > game.score[game.awayId]) {
      game.innings[game.homeId].push(null);
      closeGame(game);
    } else game.half = 'bottom';
  } else if (game.inning >= 9 && (game.score[game.homeId] !== game.score[game.awayId] || game.inning === 12)) {
    closeGame(game);
  } else {
    game.inning++;
    game.half = 'top';
  }
}

export function changePitcher(game, team, pitcherId) {
  if (game.finished || ![game.homeId, game.awayId].includes(team.id)) return false;
  if (!team.pitchers.some(p => p.id === pitcherId) || game.removedPitchers[team.id].includes(pitcherId)) return false;
  const previous = game.pitcherIds[team.id];
  if (previous === pitcherId) return false;
  game.removedPitchers[team.id].push(previous);
  game.pitcherIds[team.id] = pitcherId;
  game.decisions.push({ afterEvent: game.events.length, teamId: team.id, kind: 'pitcher', value: pitcherId });
  return true;
}

export function changeTactic(game, teamId, group, value) {
  const allowed = { batting: ['balanced', 'contact', 'power'], pitching: ['balanced', 'attack', 'control'], late: ['balanced', 'chase', 'protect'] };
  if (game.finished || ![game.homeId, game.awayId].includes(teamId) || !allowed[group]?.includes(value)) return false;
  game.tactics[teamId] ??= { ...DEFAULT_TACTICS };
  game.tactics[teamId][group] = value;
  game.decisions.push({ afterEvent: game.events.length, teamId, kind: group, value });
  return true;
}

export function benchPlayers(game, team) {
  const removed = game.removedHitters?.[team.id] ?? [];
  return team.hitters.filter(p => !game.lineups[team.id].includes(p.id) && !removed.includes(p.id));
}

// 대타·대주자: 타순의 선수를 후보와 바꾼다. 물러난 선수는 다시 나올 수 없다.
export function substitute(game, team, outId, inId) {
  if (game.finished || ![game.homeId, game.awayId].includes(team.id)) return false;
  const lineup = game.lineups[team.id];
  const slot = lineup.indexOf(outId);
  if (slot < 0 || !benchPlayers(game, team).some(p => p.id === inId)) return false;
  game.removedHitters ??= { [game.homeId]: [], [game.awayId]: [] };
  lineup[slot] = inId;
  game.removedHitters[team.id].push(outId);
  game.bases = game.bases.map(id => id === outId ? inId : id);
  game.decisions.push({ afterEvent: game.events.length, teamId: team.id, kind: 'sub', player: outId, value: inId });
  return true;
}

export function secondBaseStealChance(game, offense) {
  const offenseId = game.half === 'top' ? game.awayId : game.homeId;
  if (game.finished || offense.id !== offenseId || !game.bases[0] || game.bases[1]) return null;
  const runner = offense.hitters.find(player => player.id === game.bases[0]);
  return 0.42 + runner.speed * 0.003 + runner.steal * 0.002;
}

export function stealSecond(game, offense) {
  const chance = secondBaseStealChance(game, offense);
  if (chance === null) return null;
  const runnerId = game.bases[0];
  const beforeBases = [...game.bases];
  const beforeOuts = game.outs;
  const success = nextRandom(game) < chance;
  game.bases[0] = null;
  if (success) game.bases[1] = runnerId;
  else game.outs++;
  const event = {
    inning: game.inning, half: game.half, offenseId: offense.id,
    runnerName: offense.hitters.find(player => player.id === runnerId).name,
    outcome: success ? 'SB' : 'CS', runs: 0, beforeBases, beforeOuts,
    outs: game.outs, bases: [...game.bases], score: { ...game.score }
  };
  game.decisions.push({ afterEvent: game.events.length, teamId: offense.id, kind: 'steal', value: runnerId });
  game.events.push(event);
  if (game.outs === 3) closeHalf(game);
  return event;
}

export function nextPitcher(game, team) {
  const current = team.pitchers.find(p => p.id === game.pitcherIds[team.id]);
  if (team.id === game.managedTeamId || game.inning < 6 || game.pitcherFaced[current.id] <= fatigueLimit(current, game.load)) return current;
  return team.pitchers.find(p => p !== current && !game.removedPitchers[team.id].includes(p.id)) ?? current;
}

export function stepGame(game, home, away) {
  if (game.finished) return null;
  const offense = game.half === 'top' ? away : home;
  const defense = game.half === 'top' ? home : away;
  const pitcher = nextPitcher(game, defense);
  if (pitcher.id !== game.pitcherIds[defense.id]) changePitcher(game, defense, pitcher.id);
  const playerId = game.lineups[offense.id][game.cursor[offense.id]++ % 9];
  const batter = offense.hitters.find(p => p.id === playerId);
  const pitcherId = game.pitcherIds[defense.id];

  const fatigue = Math.max(0, game.pitcherFaced[pitcherId] - fatigueLimit(pitcher, game.load));
  const effectivePitcher = { ...pitcher, stuff: pitcher.stuff - fatigue * 1.3, control: pitcher.control - fatigue * 0.8 };
  const { value: battingTactic, source: battingSource } = resolvePlan(game, offense.id, batter, 'batting', pitcher);
  const { value: pitchingTactic, source: pitchingSource } = resolvePlan(game, defense.id, pitcher, 'pitching', batter);
  const random = () => nextRandom(game);
  const beforeScore = { ...game.score };
  const beforeBases = [...game.bases];
  const beforeOuts = game.outs;
  const outcome = pickOutcome(batter, effectivePitcher, battingTactic, pitchingTactic, random, beforeBases[1] || beforeBases[2]);
  game.pitcherFaced[pitcherId]++;
  let runs = 0;
  if (['K', 'GO', 'FO'].includes(outcome)) {
    game.outs++;
    game.batting[playerId].ab++;
  } else {
    const moved = advanceRunners(game.bases, playerId, outcome);
    game.bases = moved.bases;
    runs = moved.runs;
    if (outcome === 'BB') game.batting[playerId].bb++;
    else {
      game.batting[playerId].ab++;
      game.batting[playerId].h++;
      game.hits[offense.id]++;
      if (outcome === 'HR') game.batting[playerId].hr++;
    }
    game.batting[playerId].rbi += runs;
    game.score[offense.id] += runs;
    game.inningRuns += runs;
  }
  const event = { inning: game.inning, half: game.half, offenseId: offense.id, defenseId: defense.id, batterId: playerId, batterName: batter.name, pitcherId, pitcherName: pitcher.name, battingTactic, pitchingTactic, battingSource, pitchingSource, outcome, runs, beforeOuts, outs: game.outs, beforeBases, bases: [...game.bases], beforeScore, score: { ...game.score }, hitX: 70 + Math.round(random() * 260), hitY: 45 + Math.round(random() * 140) };
  game.events.push(event);
  if (game.outs === 3 || (game.inning >= 9 && game.half === 'bottom' && game.score[home.id] > game.score[away.id])) closeHalf(game);
  return event;
}

export function finishGame(game, home, away) {
  while (!game.finished) stepGame(game, home, away);
  return game;
}

export function simulateGame(home, away, options = {}) {
  return finishGame(createGame(home, away, options), home, away);
}
