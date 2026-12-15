import { inBullpen } from './roster.js';
import { alignDefense, fieldValue } from './fielding.js';
import { traitShift } from './traits.js';
export const DEFAULT_TACTICS = { batting: 'balanced', pitching: 'balanced', late: 'balanced', approach: 'balanced', running: 'balanced', infield: 'normal', shift: 'none' };
export const TACTIC_VALUES = {
  batting: ['balanced', 'contact', 'power'], pitching: ['balanced', 'attack', 'control'], late: ['balanced', 'chase', 'protect'],
  approach: ['balanced', 'aggressive', 'patient'], running: ['balanced', 'aggressive', 'conservative'],
  infield: ['normal', 'in', 'dp'], shift: ['none', 'power', 'all']
};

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

// 상성: 좌우 조합(같은 손이면 투수 유리), 좌우 상대 능력치, 정교-구위·선구안-제구·장타-변화구 대결로 정한다. 양수면 타자 우세.
// 선수 사기(0~100, 기본 55)에 따른 능력치 보정: -6~+4, 이적 요청 중이면 추가 -3.
export function moraleShift(p) {
  const mood = p.mood ?? 55;
  return Math.max(-6, Math.min(4, Math.round((mood - 55) / 9))) - (p.transferRequest ? 3 : 0);
}

export function matchup(hitter, pitcher) {
  const platoon = hitter.hand === pitcher.hand ? -4 : 4;
  const split = (hitter[pitcher.hand] - pitcher[hitter.hand]) * 0.5;
  const skill = (hitter.contact - pitcher.stuff) * 0.3 + (hitter.eye - pitcher.control) * 0.2 + (hitter.power - pitcher.breaking) * 0.15;
  const score = Math.round(platoon + split + skill);
  return { score, grade: score >= 8 ? '타자 우세' : score <= -8 ? '투수 우세' : '대등' };
}

// 타석 적극성. zone: 존 안 공 스윙(2스트라이크 전), chase: 존 밖 공 스윙.
// 적극 공략은 제구 좋은 투수(존 안 공이 많음)에게, 기다리기는 제구 나쁜 투수에게 유리하다.
const APPROACH_EFFECTS = { balanced: {}, aggressive: { zone: 0.1, chase: 0.04 }, patient: { zone: -0.14, chase: -0.07 } };

const BATTING_EFFECTS = { balanced: {}, contact: { chase: -0.02, contact: 0.04, hit: 0.005, power: -0.05 }, power: { swing: 0.04, contact: -0.06, hit: -0.01, power: 0.08 } };
const PITCHING_EFFECTS = { balanced: {}, attack: { zone: -0.03, contact: -0.05, power: 0.02 }, control: { zone: 0.06, contact: 0.03, hit: 0.008 } };

// 구종. zone: 스트라이크존 진입, look: 존 안 공에 방망이가 덜 나감, chase: 존 밖 유인, contact: 맞히기,
// gb: 땅볼 쪽으로, power: 장타, split: 반대 손 타자 상대 추가 효과, speed: 직구 대비 구속 차이(km/h)
export const PITCH_TYPES = {
  FF: { name: '직구', zone: 0.04, look: 0, chase: -0.04, contact: 0.04, gb: -0.04, power: 0.004, speed: 0 },
  SL: { name: '슬라이더', zone: -0.06, look: 0, chase: 0.07, contact: -0.05, gb: 0.02, power: -0.008, speed: -12 },
  CU: { name: '커브', zone: -0.05, look: -0.12, chase: 0.03, contact: -0.03, gb: 0.03, power: -0.01, speed: -24 },
  CH: { name: '체인지업', zone: -0.05, look: 0, chase: 0.05, contact: -0.02, gb: 0.04, power: -0.012, speed: -16, split: { contact: -0.05, chase: 0.03 } },
  FS: { name: '포크', zone: -0.09, look: 0, chase: 0.08, contact: -0.06, gb: 0.08, power: -0.015, speed: -13 },
  FC: { name: '커터', zone: 0.01, look: 0, chase: 0.02, contact: -0.02, gb: 0.06, power: -0.008, speed: -6 }
};
const SECONDARY = ['SL', 'CU', 'CH', 'FS', 'FC'];

function idHash(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 투수의 구종 목록. 직구에 변화구 능력치에 따라 1~3개를 더한다. ID로 정해지므로 저장하지 않아도 같다.
export function repertoire(pitcher) {
  const count = pitcher.breaking >= 70 ? 3 : pitcher.breaking >= 55 ? 2 : 1;
  const start = idHash(pitcher.id ?? pitcher.name) % SECONDARY.length;
  const step = 1 + (idHash(`${pitcher.id}:step`) % 2);
  const list = [];
  for (let i = 0; list.length < count; i += step) {
    const type = SECONDARY[(start + i) % SECONDARY.length];
    if (!list.includes(type)) list.push(type);
    if (i > 20) break;
  }
  return ['FF', ...list];
}

// 직구 구속은 구위에 따라 약 138~155km. 변화구는 구종마다 느리다.
export function pitchSpeed(pitcher, type, random) {
  const base = 138 + (pitcher.stuff - 48) * 0.45;
  return Math.round(base + PITCH_TYPES[type].speed + (random() - 0.5) * 4);
}

// 볼카운트에 따라 구종을 고른다. 유리하면 변화구, 불리하면 직구가 많다.
export function choosePitch(pitcher, balls, strikes, random, pitching = 'balanced') {
  const list = repertoire(pitcher);
  const behind = balls >= 2 && balls > strikes;
  const ahead = strikes > balls;
  let fastball = 0.52 + (behind ? 0.2 : 0) - (ahead ? 0.14 : 0) + (pitching === 'attack' ? 0.08 : 0) - (pitcher.breaking - 60) * 0.004;
  fastball = Math.max(0.2, Math.min(0.85, fastball));
  if (random() < fastball) return 'FF';
  return list[1 + Math.floor(random() * (list.length - 1))];
}

// 공 하나마다 구종을 고르고 존 안/밖, 스윙, 컨택, 파울, 인플레이를 판정한다.
// 투구 기록: B 볼, C 루킹 스트라이크, S 헛스윙, F 파울, X 인플레이. types에는 공마다 [구종, 구속]을 담는다.
export function simulateAtBat(hitter, pitcher, batting, pitching, random, scoring, approach = 'balanced') {
  const m = matchup(hitter, pitcher).score / 100;
  const look = APPROACH_EFFECTS[approach] ?? {};
  const bat = BATTING_EFFECTS[batting] ?? {};
  const pit = PITCHING_EFFECTS[pitching] ?? {};
  let balls = 0, strikes = 0, pitches = '';
  const types = [];
  while (pitches.length < 20) {
    const type = choosePitch(pitcher, balls, strikes, random, pitching);
    const fx = PITCH_TYPES[type];
    const split = fx.split && hitter.hand !== pitcher.hand ? fx.split : {};
    types.push([type, pitchSpeed(pitcher, type, random)]);
    // 기다리는 타자에게 제구 좋은 투수는 존 안으로 카운트를 잡으러 들어온다.
    const exploit = approach === 'patient' ? Math.max(0, pitcher.control - 60) * 0.003 : 0;
    const zone = 0.45 + (pitcher.control - 60) * 0.004 + (pit.zone ?? 0) + fx.zone + exploit + (balls === 3 ? 0.1 : 0) - (strikes === 2 && balls < 2 ? 0.1 : 0);
    const inZone = random() < zone;
    const swing = inZone
      ? 0.68 + (strikes === 2 ? 0.18 : (look.zone ?? 0)) + (bat.swing ?? 0) + fx.look
      : 0.3 - (hitter.eye - 60) * 0.006 + (pitcher.breaking - 60) * 0.003 + (strikes === 2 ? 0.12 : 0) + (bat.swing ?? 0) + (bat.chase ?? 0) + fx.chase + (split.chase ?? 0) + (look.chase ?? 0);
    if (random() >= swing) {
      if (inZone) { pitches += 'C'; strikes++; } else { pitches += 'B'; balls++; }
    } else {
      const contact = (inZone ? 0.79 : 0.52) + (hitter.contact - pitcher.stuff) * 0.004 + m * 0.15 + (bat.contact ?? 0) + (pit.contact ?? 0) + fx.contact + (split.contact ?? 0);
      if (random() >= contact) { pitches += 'S'; strikes++; }
      else if (random() < (inZone ? 0.4 : 0.52)) { pitches += 'F'; if (strikes < 2) strikes++; }
      else {
        pitches += 'X';
        return { outcome: ballInPlay(hitter, pitcher, random, m, bat, pit, !inZone, scoring, fx), pitches, types };
      }
    }
    if (balls === 4) return { outcome: 'BB', pitches, types };
    if (strikes === 3) return { outcome: 'K', pitches, types };
  }
  return { outcome: 'BB', pitches, types };
}

// 같은 상성으로 600타석을 고정 시드로 돌려 예상 타율(=투수 피안타율)·출루율·삼진율을 낸다.
export function expectedLine(hitter, pitcher, batting = 'balanced', pitching = 'balanced', approach = 'balanced') {
  let seed = 20261215;
  const random = () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const trials = 600;
  let atBats = 0, hits = 0, onBase = 0, strikeouts = 0;
  for (let i = 0; i < trials; i++) {
    const { outcome } = simulateAtBat(hitter, pitcher, batting, pitching, random, false, approach);
    if (outcome === 'BB') { onBase++; continue; }
    atBats++;
    if (['1B', '2B', '3B', 'HR'].includes(outcome)) { hits++; onBase++; }
    if (outcome === 'K') strikeouts++;
  }
  return { avg: hits / atBats, obp: onBase / trials, k: strikeouts / trials };
}

function ballInPlay(hitter, pitcher, random, m, bat, pit, chased, scoring, fx = {}) {
  const pressure = scoring ? (hitter.clutch - pitcher.composure) * 0.002 : 0;
  const hit = 0.375 + (hitter.contact - 60) * 0.0025 - (pitcher.stuff - 60) * 0.0015 + m * 0.12 - (chased ? 0.07 : 0) + pressure + (bat.hit ?? 0) + (pit.hit ?? 0);
  if (random() >= hit) return random() < 0.54 + (fx.gb ?? 0) ? 'GO' : 'FO';
  const homer = Math.max(0.02, 0.115 + (hitter.power - 60) * 0.004 - (pitcher.stuff - 60) * 0.001 + (bat.power ?? 0) + (pit.power ?? 0) + (fx.power ?? 0) * 2);
  const double = 0.2 + (hitter.power - 60) * 0.002;
  const n = random();
  if (n < homer) return 'HR';
  if (n < homer + double) return '2B';
  if (n < homer + double + 0.02) return '3B';
  return '1B';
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
    month: options.month ?? null,
    load: { ...options.load },
    rngState: (options.seed ?? 1) >>> 0,
    inning: 1, half: 'top', outs: 0, bases: [null, null, null], inningRuns: 0,
    cursor: { [home.id]: 0, [away.id]: 0 },
    lineups: {
      [home.id]: [...(options.lineups?.[home.id] ?? home.hitters.slice(0, 9).map(p => p.id))],
      [away.id]: [...(options.lineups?.[away.id] ?? away.hitters.slice(0, 9).map(p => p.id))]
    },
    removedHitters: { [home.id]: [], [away.id]: [] },
    defense: Object.fromEntries([home, away].map(club => {
      const ids = options.lineups?.[club.id] ?? club.hitters.slice(0, 9).map(p => p.id);
      return [club.id, alignDefense(ids.map(id => club.hitters.find(p => p.id === id)).filter(Boolean), options.positions?.[club.id] ?? {})];
    })),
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
  game.errorOuts = 0;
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
  if (game.finished || ![game.homeId, game.awayId].includes(teamId) || !TACTIC_VALUES[group]?.includes(value)) return false;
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
  const defense = game.defense?.[team.id];
  if (defense) for (const pos of Object.keys(defense)) if (defense[pos] === outId) defense[pos] = inId;
  if (game.charged?.[outId]) { game.charged[inId] = game.charged[outId]; delete game.charged[outId]; }
  game.decisions.push({ afterEvent: game.events.length, teamId: team.id, kind: 'sub', player: outId, value: inId });
  return true;
}

function offenseIdOf(game) {
  return game.half === 'top' ? game.awayId : game.homeId;
}

// base 1은 2루 도루, base 2는 3루 도루다.
export function stealChance(game, offense, base = 1) {
  if (game.finished || ![1, 2].includes(base) || offense.id !== offenseIdOf(game) || !game.bases[base - 1] || game.bases[base]) return null;
  const runner = offense.hitters.find(player => player.id === game.bases[base - 1]);
  return (base === 1 ? 0.42 : 0.3) + runner.speed * 0.003 + runner.steal * 0.002;
}

export function secondBaseStealChance(game, offense) {
  return stealChance(game, offense, 1);
}

export function steal(game, offense, base = 1) {
  const chance = stealChance(game, offense, base);
  if (chance === null) return null;
  const runnerId = game.bases[base - 1];
  const beforeBases = [...game.bases];
  const beforeOuts = game.outs;
  const success = nextRandom(game) < chance;
  game.bases[base - 1] = null;
  if (success) game.bases[base] = runnerId;
  else { game.outs++; pitchingLine(game, game.pitcherIds[offense.id === game.homeId ? game.awayId : game.homeId]).outs++; }
  const event = {
    inning: game.inning, half: game.half, offenseId: offense.id, base,
    runnerName: offense.hitters.find(player => player.id === runnerId).name,
    outcome: success ? 'SB' : 'CS', runs: 0, beforeBases, beforeOuts,
    outs: game.outs, bases: [...game.bases], score: { ...game.score }
  };
  game.decisions.push({ afterEvent: game.events.length, teamId: offense.id, kind: 'steal', value: runnerId });
  game.events.push(event);
  if (game.outs === 3) closeHalf(game);
  return event;
}

export function stealSecond(game, offense) {
  return steal(game, offense, 1);
}

export function nextPitcher(game, team) {
  const current = team.pitchers.find(p => p.id === game.pitcherIds[team.id]);
  const over = game.pitcherFaced[current.id] - fatigueLimit(current, game.load);
  if (team.id === game.managedTeamId || over <= 0 || (game.inning < 6 && over <= CPU.earlyHookOver)) return current;
  // 불펜 투수(로테이션 밖)부터 올린다. 불펜이 없으면 남은 투수 중 명단 순서대로.
  const pool = team.pitchers.filter(p => p !== current && !game.removedPitchers[team.id].includes(p.id));
  return pool.find(p => inBullpen(team, p)) ?? pool[0] ?? current;
}

function beginAtBat(game, home, away) {
  const offense = game.half === 'top' ? away : home;
  const defense = game.half === 'top' ? home : away;
  const pitcher = nextPitcher(game, defense);
  if (pitcher.id !== game.pitcherIds[defense.id]) changePitcher(game, defense, pitcher.id);
  const batterId = game.lineups[offense.id][game.cursor[offense.id]++ % 9];
  return {
    home, away, offense, defense, pitcher, batter: offense.hitters.find(p => p.id === batterId),
    beforeScore: { ...game.score }, beforeBases: [...game.bases], beforeOuts: game.outs
  };
}

export function pitchingLine(game, pitcherId) {
  game.pitching ??= {};
  return game.pitching[pitcherId] ??= { outs: 0, r: 0, er: 0, h: 0, bb: 0, k: 0, hr: 0 };
}

// 투수 기록: 실점은 그 주자를 내보낸 투수에게 매긴다. 실책으로 나간 주자의 득점과,
// 실책이 없었다면 이닝이 끝났을 시점(아웃+실책 3개) 이후의 득점은 비자책점이다.
// 주자 중 누가 홈에 들어왔는지는 앞선 주자부터 들어온 것으로 본다.
function chargePitching(game, at, outcome, result) {
  const { pitcher, batter } = at;
  const line = pitchingLine(game, pitcher.id);
  game.charged ??= {};
  line.outs += Math.min(3, at.beforeOuts + (result.outs ?? 0)) - at.beforeOuts;
  if (result.hit) line.h++;
  if (outcome === 'HR') line.hr++;
  if (outcome === 'BB' || outcome === 'IBB') line.bb++;
  if (outcome === 'K') line.k++;
  const after = result.bases ?? [];
  const virtualOuts = at.beforeOuts + (game.errorOuts ?? 0);
  const batterEntry = { pitcherId: pitcher.id, earned: outcome !== 'E' };
  const scorers = [at.beforeBases[2], at.beforeBases[1], at.beforeBases[0], batter.id]
    .filter(id => id !== null && id !== undefined && !after.includes(id)).slice(0, result.runs ?? 0);
  for (const id of scorers) {
    const entry = id === batter.id ? batterEntry : game.charged[id] ?? { pitcherId: pitcher.id, earned: true };
    const owner = pitchingLine(game, entry.pitcherId);
    owner.r++;
    if (entry.earned && virtualOuts < 3) owner.er++;
    delete game.charged[id];
  }
  if (outcome === 'E') game.errorOuts = (game.errorOuts ?? 0) + 1;
  if (after.includes(batter.id)) game.charged[batter.id] = batterEntry;
}

function finishAtBat(game, at, outcome, result, extra) {
  const { home, away, offense, defense, pitcher, batter } = at;
  const line = game.batting[batter.id];
  const runs = result.runs ?? 0;
  game.pitcherFaced[pitcher.id]++;
  game.pitchCount ??= {};
  game.pitchCount[pitcher.id] = (game.pitchCount[pitcher.id] ?? 0) + (extra.pitches?.length ?? 0);
  chargePitching(game, at, outcome, result);
  game.outs = Math.min(3, game.outs + (result.outs ?? 0));
  game.bases = result.bases;
  if (result.ab) line.ab++;
  if (result.hit) { line.h++; game.hits[offense.id]++; }
  if (outcome === 'HR') line.hr++;
  if (outcome === 'BB' || outcome === 'IBB') line.bb++;
  line.rbi += result.rbi ?? runs;
  if (outcome === 'E') { game.errors ??= {}; game.errors[defense.id] = (game.errors[defense.id] ?? 0) + 1; }
  game.score[offense.id] += runs;
  game.inningRuns += runs;
  if (game.cpuNote) { extra = { ...extra, note: [game.cpuNote, extra.note].filter(Boolean).join(' · ') }; game.cpuNote = null; }
  const event = { inning: game.inning, half: game.half, offenseId: offense.id, defenseId: defense.id, batterId: batter.id, batterName: batter.name, pitcherId: pitcher.id, pitcherName: pitcher.name, ...extra, outcome, runs, beforeOuts: at.beforeOuts, outs: game.outs, beforeBases: at.beforeBases, bases: [...game.bases], beforeScore: at.beforeScore, score: { ...game.score } };
  game.events.push(event);
  if (game.outs === 3 || (game.inning >= 9 && game.half === 'bottom' && game.score[home.id] > game.score[away.id])) closeHalf(game);
  return event;
}

// 히트앤드런: 1루 주자가 투구와 함께 뛰고 타자는 정교하게 맞힌다.
function applyHitAndRun(game, outcome, result, random, offense) {
  const [runner, , third] = game.bases;
  if (outcome === 'GO') return { result: { ...result, bases: [null, runner, third] }, note: '1루 주자 2루 진루' };
  if (outcome === '2B') return { result: { ...result, runs: result.runs + 1, bases: [null, result.bases[1], null] }, note: '1루 주자 홈인' };
  if (outcome === 'K') {
    const p = offense.hitters.find(player => player.id === runner);
    if (random() < 0.34 + p.speed * 0.003 + p.steal * 0.002) return { result: { ...result, bases: [null, runner, third] }, note: '1루 주자 2루 도루 성공' };
    return { result: { ...result, outs: 2, bases: [null, null, third] }, note: '1루 주자 2루에서 아웃' };
  }
  if (outcome === 'FO' && random() < 0.25) return { result: { ...result, outs: 2, bases: [null, null, third] }, note: '1루 주자 귀루 실패' };
  return { result, note: '' };
}

// 주루 지시. attempt: 추가 진루 시도 확률 변화, risk: 시도했을 때 아웃 확률 변화.
export const RUNNING = { balanced: { attempt: 0, risk: 0 }, aggressive: { attempt: 0.2, risk: 0.05 }, conservative: { attempt: -0.2, risk: -0.04 } };
// 내야 수비. 전진 수비는 3루 주자를 묶고, 병살 대형은 병살을 늘리지만 내야를 빠지는 타구가 생긴다.
export const INFIELD = { holdIn: 0.12, dpBonus: 0.12 };

// 일반 타석의 주루: 병살, 희생플라이, 땅볼 때 3루 주자 득점, 주력·주루 지시·외야수 송구에 따른 추가 진루와 아웃.
// plan: { running, infield, arm } arm은 공을 잡은 외야수의 숙련도 - 기준값(양수면 송구가 좋다).
function applyRunning(game, outcome, result, random, offense, batter, plan = {}) {
  const runner = id => offense.hitters.find(p => p.id === id);
  const [first, second, third] = game.bases;
  const outs = game.outs;
  const run = RUNNING[plan.running] ?? RUNNING.balanced;
  const arm = plan.arm ?? 0;
  // 추가 진루를 시도하면 base(기본 아웃 확률)에 주력·지시·송구를 더해 아웃 여부를 정한다.
  const thrownOut = (r, base) => random() < Math.max(0.01, base + run.risk + arm * 0.004 - (r.speed - 60) * 0.003);
  const dpDepth = plan.infield === 'dp';
  if (outcome === 'GO' && first && outs < 2) {
    const dpChance = 0.5 - (batter.speed - 60) * 0.006 + (dpDepth ? INFIELD.dpBonus : 0);
    if (random() < dpChance) {
      const fx = dpDepth && random() < INFIELD.dpBonus / dpChance ? 'dp-turn' : undefined;
      return { outcome: 'DP', result: { ...result, outs: 2, bases: [null, null, outs === 0 ? second : null], runs: outs === 0 && third ? 1 : 0, fx }, note: fx ? '병살 대형으로 잡은 병살' : '' };
    }
    return { outcome, result: { ...result, bases: [null, first, second ?? third], runs: second && third ? 1 : 0 }, note: '' };
  }
  // 강제 진루가 아닌 땅볼: 3루 주자는 홈을 노린다. 전진 수비면 대부분 묶인다.
  if (outcome === 'GO' && third && outs < 2) {
    const r = runner(third);
    const go = plan.infield === 'in' ? INFIELD.holdIn : 0.5 + (r.speed - 60) * 0.008 + run.attempt;
    if (random() < go) return { outcome, result: { ...result, bases: [null, null, second], runs: 1 }, note: `${r.name} 땅볼 때 홈인` };
    return { outcome, result: { ...result, fx: plan.infield === 'in' ? 'in-hold' : undefined }, note: plan.infield === 'in' ? '전진 수비에 3루 주자 묶임' : '' };
  }
  if (outcome === 'FO' && third && outs < 2 && random() < 0.45 + (runner(third).speed - 60) * 0.006 + run.attempt * 0.5) {
    return { outcome: 'SF', result: { ...result, ab: false, bases: [first, second, null], runs: 1 }, note: '' };
  }
  if (outcome === '1B' && (first || second)) {
    const bases = [batter.id, null, null];
    let runs = third ? 1 : 0, out = 0, note = '', fx;
    if (second) {
      const r = runner(second);
      if (outs === 2 || random() < 0.55 + (r.speed - 60) * 0.01 + run.attempt) {
        if (thrownOut(r, 0.12)) { out = 1; note = `${r.name} 홈에서 아웃`; fx = 'run-out'; }
        else runs++;
      } else bases[2] = second;
    }
    if (first) {
      const r = runner(first);
      if (!bases[2] && random() < 0.3 + (r.speed - 60) * 0.01 + run.attempt) {
        if (run.risk > 0 && thrownOut(r, 0)) { out++; note = [note, `${r.name} 3루에서 아웃`].filter(Boolean).join(' · '); fx = 'run-out'; }
        else { bases[2] = first; if (run.attempt > 0) fx ??= 'extra-base'; }
      } else bases[1] = first;
    }
    return { outcome, result: { ...result, bases, runs, outs: out, fx }, note };
  }
  if (outcome === '2B' && first) {
    const r = runner(first);
    if (random() < 0.35 + (r.speed - 60) * 0.01 + (outs === 2 ? 0.25 : 0) + run.attempt) {
      if (run.risk > 0 && thrownOut(r, 0.02)) return { outcome, result: { ...result, bases: [null, batter.id, null], outs: 1, fx: 'run-out' }, note: `${r.name} 홈에서 아웃` };
      return { outcome, result: { ...result, bases: [null, batter.id, null], runs: result.runs + 1, fx: run.attempt > 0 ? 'extra-base' : undefined }, note: `${r.name} 1루에서 홈인` };
    }
  }
  return { outcome, result, note: '' };
}

export function hitAndRunAvailable(game, offense) {
  return !game.finished && offense.id === offenseIdOf(game) && Boolean(game.bases[0]) && !game.bases[1];
}

export function orderHitAndRun(game, offense, on = true) {
  if (on && !hitAndRunAvailable(game, offense)) return false;
  game.hitAndRun = on ? offense.id : null;
  if (on) game.decisions.push({ afterEvent: game.events.length, teamId: offense.id, kind: 'hitAndRun', value: true });
  return true;
}

export function stepGame(game, home, away) {
  if (game.finished) return null;
  const plan = cpuPlay(game, home, away);
  if (plan === 'ibb') return intentionalWalk(game, home, away, (game.half === 'top' ? home : away).id);
  if (plan === 'steal') return steal(game, game.half === 'top' ? away : home, 1);
  if (plan === 'bunt') return bunt(game, home, away);
  const at = beginAtBat(game, home, away);
  const { offense, defense, pitcher, batter } = at;
  const hitAndRun = game.hitAndRun === offense.id && Boolean(game.bases[0]) && !game.bases[1];
  game.hitAndRun = null;
  const fatigue = Math.max(0, game.pitcherFaced[pitcher.id] - fatigueLimit(pitcher, game.load));
  const arm = moraleShift(pitcher) + traitShift(pitcher, game.month);
  const effectivePitcher = { ...pitcher, stuff: pitcher.stuff - fatigue * 1.3 + arm, control: pitcher.control - fatigue * 0.8 + arm };
  const bat = moraleShift(batter) + traitShift(batter, game.month);
  const effectiveBatter = bat ? { ...batter, contact: batter.contact + bat, power: batter.power + bat, eye: batter.eye + bat } : batter;
  const battingPlan = resolvePlan(game, offense.id, batter, 'batting', pitcher);
  const { value: pitchingTactic, source: pitchingSource } = resolvePlan(game, defense.id, pitcher, 'pitching', batter);
  const battingTactic = hitAndRun ? 'contact' : battingPlan.value;
  const battingSource = hitAndRun ? '작전' : battingPlan.source;
  const random = () => nextRandom(game);
  const lead = game.score[offense.id] - game.score[defense.id];
  const team = { approach: teamTactic(game, offense, 'approach', () => cpuApproach(pitcher)),
    running: teamTactic(game, offense, 'running', () => (game.inning >= 7 && lead < 0 ? 'aggressive' : 'balanced')),
    infield: teamTactic(game, defense, 'infield', () => cpuInfield(game, batter, -lead)),
    shift: teamTactic(game, defense, 'shift', () => (pullRate(batter) >= CPU.shiftPull ? 'all' : 'none')) };
  const atBat = simulateAtBat(effectiveBatter, effectivePitcher, battingTactic, pitchingTactic, random, at.beforeBases[1] || at.beforeBases[2], team.approach);
  let outcome = atBat.outcome;
  let result;
  let errorOn = null;
  if (['K', 'GO', 'FO'].includes(outcome)) result = { outs: 1, ab: true, bases: [...game.bases], runs: 0 };
  else result = { ...advanceRunners(game.bases, batter.id, outcome), outs: 0, ab: outcome !== 'BB', hit: outcome !== 'BB' };
  // 실책: 아웃이 될 타구를 놓쳐 타자는 1루, 주자는 한 베이스씩 나아간다. 안타·타점은 아니다.
  const hitX = sprayX(batter, battingTactic, random);
  const hitY = 45 + Math.round(random() * 140);
  // 수비 범위: 숙련도가 기준보다 높으면 안타성 타구를 아웃으로, 낮으면 잡을 타구를 안타로 만든다.
  let rangeNote = '';
  const reach = rangePlay(outcome, game, defense, hitX, random) ?? alignmentPlay(outcome, game, batter, hitX, team, random);
  if (reach) {
    outcome = reach.outcome;
    rangeNote = reach.note;
    if (['GO', 'FO'].includes(outcome)) result = { outs: 1, ab: true, bases: [...game.bases], runs: 0 };
    else result = { ...advanceRunners(game.bases, batter.id, outcome), outs: 0, ab: true, hit: true };
  }
  const glove = !reach && (outcome === 'GO' || outcome === 'FO') ? fielderAt(game, defense, fielderFor(outcome, hitX)) : null;
  if (glove && random() < errorChance(outcome, batter, glove.value)) {
    const [first, second, third] = game.bases;
    errorOn = outcome;
    outcome = 'E';
    result = { bases: [batter.id, first, second], runs: third ? 1 : 0, outs: 0, ab: true, hit: false, rbi: 0 };
  }
  let note = '';
  if (errorOn) note = '';
  else if (reach && ['GO', 'FO'].includes(outcome)) note = rangeNote;
  else if (hitAndRun) ({ result, note } = applyHitAndRun(game, outcome, result, random, offense));
  else ({ outcome, result, note } = applyRunning(game, outcome, result, random, offense, batter, { ...team, arm: fielderAt(game, defense, fielderFor('FO', hitX)).value - ERROR_RATE.pivot }));
  const extra = { battingTactic, pitchingTactic, battingSource, pitchingSource, pitches: atBat.pitches, pitchTypes: atBat.types, matchup: matchup(batter, pitcher).score, ...team };
  const fx = [reach?.fx, result.fx].filter(Boolean);
  delete result.fx;
  if (fx.length) extra.fx = fx;
  if (hitAndRun) extra.hitAndRun = true;
  if (rangeNote && !note) note = rangeNote;
  if (note) extra.note = note;
  if (reach?.pos) extra.rangeBy = reach.pos;
  extra.hitX = hitX;
  extra.hitY = hitY;
  if (errorOn) {
    extra.errorOn = errorOn;
    extra.errorBy = fielderFor(errorOn, hitX);
    extra.note = `${FIELDER_NAMES[extra.errorBy]}${glove.player ? ` ${glove.player.name}` : ''} 실책`;
    if (glove.player) { game.fieldErrors ??= {}; game.fieldErrors[glove.player.id] = (game.fieldErrors[glove.player.id] ?? 0) + 1; }
  }
  return finishAtBat(game, at, outcome, result, extra);
}

// CPU 구단의 벤치 운영 기준. 사용자 구단(managedTeamId)에는 쓰지 않는다.
export const CPU = {
  earlyHookOver: 4, pinchGap: 8, maxPinch: 2, stealMin: 0.75, ibbGap: 10, buntPowerMax: 58,
  // 대주자: 8회 이후 동점·1점 차 열세에서, 주력이 이만큼 빠른 후보가 있으면 1·2루 주자를 바꾼다(경기당 1번).
  runnerGap: 15,
  // 히트앤드런: 컨택이 좋고 장타력이 낮은 타자, 발이 느리지 않은 1루 주자일 때(반 이닝에 1번).
  hitAndRunContact: 65, hitAndRunPowerMax: 60, hitAndRunSpeed: 55,
  // 팀 전술: 당겨치기 비율이 이 이상인 타자에게 시프트, 투수 제구에 따라 타석 적극성, 이 주력 미만 타자면 병살 대형.
  shiftPull: 0.62, aggressiveControl: 70, patientControl: 52, dpSpeed: 55
};

const hitterValue = p => (p.contact + p.power + p.eye) / 3;
const isCpu = (game, team) => team.id !== game.managedTeamId;

// 다음 타석 전에 CPU 구단이 쓸 작전을 고른다. 대타는 여기서 바로 하고, 그 밖의 작전은 이름만 돌려준다.
export function cpuPlay(game, home, away) {
  const offense = game.half === 'top' ? away : home;
  const defense = game.half === 'top' ? home : away;
  const lead = game.score[offense.id] - game.score[defense.id];
  const late = game.inning >= 7;
  const [first, second, third] = game.bases;

  if (isCpu(game, defense) && game.inning >= 8 && lead >= -2 && lead <= 0 && !first && (second || third) && game.outs < 2) {
    const batter = nextBatter(game, offense);
    const after = offense.hitters.find(p => p.id === game.lineups[offense.id][(game.cursor[offense.id] + 1) % 9]);
    if (hitterValue(batter) >= hitterValue(after) + CPU.ibbGap) return 'ibb';
  }
  // 이미 히트앤드런을 건 타석은 그대로 둔다.
  if (!isCpu(game, offense) || game.hitAndRun === offense.id) return null;

  game.cpuPinch ??= {};
  if (late && lead <= 0 && lead >= -3 && (game.cpuPinch[offense.id] ?? 0) < CPU.maxPinch) {
    const batter = nextBatter(game, offense);
    const best = benchPlayers(game, offense).sort((a, b) => hitterValue(b) - hitterValue(a))[0];
    if (best && hitterValue(best) >= hitterValue(batter) + CPU.pinchGap && substitute(game, offense, batter.id, best.id)) {
      game.cpuPinch[offense.id] = (game.cpuPinch[offense.id] ?? 0) + 1;
      game.cpuNote = `${offense.short ?? ''} 대타 ${best.name}`.trim();
    }
  }

  game.cpuRunner ??= {};
  if (game.inning >= 8 && lead <= 0 && lead >= -1 && !game.cpuRunner[offense.id] && (first || second)) {
    const runnerId = second ?? first;
    const runner = offense.hitters.find(p => p.id === runnerId);
    const fastest = benchPlayers(game, offense).sort((a, b) => b.speed - a.speed)[0];
    if (runner && fastest && fastest.speed >= runner.speed + CPU.runnerGap && substitute(game, offense, runner.id, fastest.id)) {
      game.cpuRunner[offense.id] = true;
      game.decisions.at(-1).runner = true;
      game.cpuNote = [game.cpuNote, `${offense.short ?? ''} 대주자 ${fastest.name}`.trim()].filter(Boolean).join(' · ');
    }
  }

  const halfKey = `${game.inning}${game.half}`;
  if (first && !second && game.outs < 2 && Math.abs(lead) <= 2 && game.cpuStealHalf !== halfKey && (stealChance(game, offense, 1) ?? 0) >= CPU.stealMin) {
    game.cpuStealHalf = halfKey;
    return 'steal';
  }
  const chasing = (game.tactics[offense.id]?.late ?? 'balanced') === 'chase';
  if (late && !chasing && (lead === 0 || lead === -1) && game.outs === 0 && first && !third && nextBatter(game, offense).power <= CPU.buntPowerMax && (buntChance(game, offense) ?? 0) >= 0.7) return 'bunt';
  const batter = nextBatter(game, offense);
  const runner = offense.hitters.find(p => p.id === game.bases[0]);
  if (game.cpuHitAndRunHalf !== halfKey && game.outs < 2 && Math.abs(lead) <= 2 && runner && runner.speed >= CPU.hitAndRunSpeed
    && batter.contact >= CPU.hitAndRunContact && batter.power <= CPU.hitAndRunPowerMax && hitAndRunAvailable(game, offense)) {
    game.cpuHitAndRunHalf = halfKey;
    orderHitAndRun(game, offense);
  }
  return null;
}

// 실책 확률. 땅볼은 타자가 빠를수록 조금 오른다. 리그 평균 팀당 경기당 약 0.6개를 목표로 한다.
// 수비 숙련도가 pivot보다 1 낮을 때마다 실책이 perPoint만큼 늘고(최대 3배), 높으면 줄어든다(최소 0.4배).
export const ERROR_RATE = { GO: 0.05, FO: 0.017, speed: 0.0005, pivot: 68, perPoint: 0.03 };

export function errorChance(kind, batter, fielding = ERROR_RATE.pivot) {
  const base = ERROR_RATE[kind] + (kind === 'GO' ? (batter.speed - 60) * ERROR_RATE.speed : 0);
  return base * Math.max(0.4, Math.min(3, 1 + (ERROR_RATE.pivot - fielding) * ERROR_RATE.perPoint));
}

// 수비 범위. 단타는 내야수, 2루타는 외야수가 잘하면 막고(1B→GO, 2B→1B),
// 땅볼·뜬공 아웃은 그 수비수가 못하면 안타가 된다(GO→1B, FO→1B). 기준보다 1 높으면 save, 낮으면 miss씩.
// 아웃 타구가 안타보다 훨씬 많으므로 놓치는 쪽(miss)을 막는 쪽(save)보다 작게 둬 리그 전체 득점을 유지한다.
export const RANGE = { save: 0.006, miss: 0.0022, max: 0.14 };

export function rangePlay(outcome, game, defense, hitX, random) {
  const kind = { '1B': 'GO', GO: 'GO', '2B': 'FO', FO: 'FO' }[outcome];
  if (!kind) return null;
  const pos = fielderFor(kind, hitX);
  const glove = fielderAt(game, defense, pos);
  const diff = glove.value - ERROR_RATE.pivot;
  const name = glove.player ? ` ${glove.player.name}` : '';
  const hit = outcome === '1B' || outcome === '2B';
  const chance = Math.min(RANGE.max, Math.abs(diff) * (diff > 0 ? RANGE.save : RANGE.miss));
  if (hit && diff > 0 && random() < chance) return outcome === '1B' ? { outcome: 'GO', pos, note: `${FIELDER_NAMES[pos]}${name} 호수비` } : { outcome: '1B', pos, note: `${FIELDER_NAMES[pos]}${name} 빠른 처리로 단타` };
  if (!hit && diff < 0 && random() < chance) return { outcome: '1B', pos, note: `${FIELDER_NAMES[pos]}${name} 수비 범위 밖 안타` };
  return null;
}

// 그 자리를 지키는 수비수와 숙련도
export function fielderAt(game, team, pos) {
  const id = game.defense?.[team.id]?.[pos];
  const player = team.hitters.find(p => p.id === id) ?? null;
  return { player, value: player ? fieldValue(player, pos) : ERROR_RATE.pivot };
}

export const FIELDER_NAMES = { P: '투수', C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수' };

// 타구 방향(x)으로 공을 처리하는 수비수를 정한다. 관전 화면의 수비 동작과 같은 기준이다.
export function fielderFor(kind, x) {
  if (kind === 'GO') {
    const pickupX = Math.max(107, Math.min(281, x));
    return pickupX < 128 ? '3B' : pickupX < 200 ? 'SS' : '2B';
  }
  return x < 135 ? 'LF' : x > 265 ? 'RF' : 'CF';
}

// 당겨치는 비율: 장타력이 정교함보다 높을수록 당겨 친다. 타격 방침도 영향을 준다.
export function pullRate(hitter, batting = 'balanced') {
  const lean = batting === 'power' ? 0.1 : batting === 'contact' ? -0.1 : 0;
  return Math.max(0.25, Math.min(0.8, 0.5 + (hitter.power - hitter.contact) * 0.012 + lean));
}

// 우타자는 왼쪽(x가 작은 쪽), 좌타자는 오른쪽으로 당겨 친다. 가운데(200)를 기준으로 나눈다.
const pullSide = (hitter, x) => (hitter.hand === 'left' ? x >= 200 : x < 200);

function sprayX(hitter, batting, random) {
  const pulled = random() < pullRate(hitter, batting);
  const left = (hitter.hand === 'left') !== pulled;
  return (left ? 70 : 200) + Math.round(random() * 130);
}

// 수비 시프트와 내야 수비 위치가 땅볼(단타·땅볼 아웃)을 바꾼다.
// 시프트: 당겨 친 땅볼 단타를 잡아내지만(save) 반대쪽 땅볼은 빈자리로 빠진다(leak).
export const SHIFT = { save: 0.2, leak: 0.17, powerMin: 70 };
export const DEPTH_LEAK = { in: 0.1, dp: 0.05 };

export function shiftOn(shift, batter) {
  return shift === 'all' || (shift === 'power' && batter.power >= SHIFT.powerMin);
}

function alignmentPlay(outcome, game, batter, hitX, plan, random) {
  if (outcome !== '1B' && outcome !== 'GO') return null;
  if (shiftOn(plan.shift, batter)) {
    const pulled = pullSide(batter, hitX);
    if (outcome === '1B' && pulled && random() < SHIFT.save) return { outcome: 'GO', note: '시프트에 걸린 타구', fx: 'shift-save' };
    if (outcome === 'GO' && !pulled && random() < SHIFT.leak) return { outcome: '1B', note: '시프트 빈자리로 빠진 안타', fx: 'shift-leak' };
  }
  if (outcome === 'GO' && game.outs < 2) {
    if (plan.infield === 'in' && game.bases[2] && random() < DEPTH_LEAK.in) return { outcome: '1B', note: '전진 수비 사이로 빠진 안타', fx: 'in-leak' };
    if (plan.infield === 'dp' && game.bases[0] && random() < DEPTH_LEAK.dp) return { outcome: '1B', note: '병살 대형 사이로 빠진 안타', fx: 'dp-leak' };
  }
  return null;
}

// 팀 전술 하나를 정한다. 지정한 값이 있으면 그 값, 없으면 CPU 구단은 상황 판단(auto), 사용자 구단은 기본값.
function teamTactic(game, team, group, auto) {
  const set = game.tactics[team.id]?.[group];
  if (set) return set;
  return team.id === game.managedTeamId ? DEFAULT_TACTICS[group] : auto();
}

const cpuApproach = pitcher => (pitcher.control >= CPU.aggressiveControl ? 'aggressive' : pitcher.control <= CPU.patientControl ? 'patient' : 'balanced');

// CPU 내야 수비: 후반 접전에 3루 주자가 있으면 전진, 1루 주자만 있고 타자가 느리면 병살 대형.
function cpuInfield(game, batter, lead) {
  const [first, , third] = game.bases;
  if (game.outs >= 2) return 'normal';
  if (third && game.inning >= 7 && Math.abs(lead) <= 1) return 'in';
  if (first && !third && batter.speed < CPU.dpSpeed) return 'dp';
  return 'normal';
}

function nextBatter(game, offense) {
  return offense.hitters.find(p => p.id === game.lineups[offense.id][game.cursor[offense.id] % 9]);
}

export function buntChance(game, offense) {
  if (game.finished || offense.id !== offenseIdOf(game) || !game.bases.some(Boolean) || game.outs >= 2) return null;
  return Math.min(0.92, 0.7 + (nextBatter(game, offense).contact - 60) * 0.004);
}

// 희생번트: 성공하면 타자만 아웃되고 모든 주자가 한 베이스씩 나아간다. 실패하면 선두 주자가 잡힌다.
export function bunt(game, home, away) {
  const offense = game.half === 'top' ? away : home;
  const chance = buntChance(game, offense);
  if (chance === null) return null;
  const at = beginAtBat(game, home, away);
  const [first, second, third] = game.bases;
  const pushed = [at.batter.id, first, second];
  const runs = third ? 1 : 0;
  const n = nextRandom(game);
  const hitChance = Math.max(0.02, 0.05 + (at.batter.speed - 60) * 0.003);
  const extra = { battingTactic: 'bunt', battingSource: '작전', pitchingTactic: 'balanced', pitchingSource: '작전', pitches: 'X', hitX: 200, hitY: 225 };
  game.decisions.push({ afterEvent: game.events.length, teamId: offense.id, kind: 'bunt', value: at.batter.id });
  if (n < hitChance) return finishAtBat(game, at, 'BH', { bases: pushed, runs, outs: 0, ab: true, hit: true }, extra);
  if (n < chance) return finishAtBat(game, at, 'SAC', { bases: [null, first, second], runs, outs: 1 }, extra);
  const lead = [third, second, first].find(Boolean);
  return finishAtBat(game, at, 'BF', { bases: pushed.map(id => id === lead ? null : id), runs: 0, outs: 1, ab: true }, extra);
}

export function intentionalWalk(game, home, away, teamId) {
  const defense = game.half === 'top' ? home : away;
  if (game.finished || defense.id !== teamId) return null;
  const at = beginAtBat(game, home, away);
  game.decisions.push({ afterEvent: game.events.length, teamId, kind: 'ibb', value: at.batter.id });
  return finishAtBat(game, at, 'IBB', { ...advanceRunners(game.bases, at.batter.id, 'BB'), outs: 0 },
    { battingTactic: 'balanced', battingSource: '작전', pitchingTactic: 'balanced', pitchingSource: '작전' });
}

export function finishGame(game, home, away) {
  while (!game.finished) stepGame(game, home, away);
  return game;
}

export function simulateGame(home, away, options = {}) {
  return finishGame(createGame(home, away, options), home, away);
}
