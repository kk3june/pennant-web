import { TEAM_INFO, createTeams, developPlayers, fitPayroll, makeFreeAgents, makeSchedule, playerOverall, rng, salaryFor, teamRatings } from './data.js';
import { acquire, acquisitionCost, cpuSignings, groupOf, payroll, renewSalaries, sellPlayer, settleFinances } from './market.js';
import { negotiate, offersFor, pendingContracts, startNegotiation, talk } from './contract.js';
import { applyGameMorale, concerns, expectedRole, isUnhappy, leaders, makePromise, moodLabel, moodOf, moodTone, playShare, squadMood } from './morale.js';
import { DEFAULT_TACTICS, benchPlayers, substitute, fatigueLimit, nextPitcher, resolvePlan, changePitcher, changeTactic, createGame, finishGame, secondBaseStealChance, simulateGame, steal, stealChance, stepGame, bunt, buntChance, matchup, expectedLine, intentionalWalk, orderHitAndRun, hitAndRunAvailable } from './sim.js';

const schedule = makeSchedule();
const key = 'pennant-mvp-v1';
const labels = { BB: '볼넷', '1B': '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', K: '삼진', GO: '땅볼 아웃', FO: '뜬공 아웃', SB: '도루 성공', CS: '도루 실패', SAC: '희생번트', BH: '번트 안타', BF: '번트 실패', IBB: '고의사구', DP: '병살타', SF: '희생플라이' };
const saved = JSON.parse(localStorage.getItem(key) || 'null');
function freshLeague() {
  return {
    version: 2, teamId: null, round: 0, results: [], lineup: [], pitcherId: null, currentGame: null,
    standings: TEAM_INFO.map(() => ({ w: 0, l: 0, t: 0, runs: 0, allowed: 0 }))
  };
}

const state = saved?.version === 1 || saved?.version === 2 ? saved : freshLeague();
if (state.version === 1) {
  state.version = 2;
  if (state.currentGame) { state.currentGame.finished = true; state.currentGame.reported = true; state.currentGame.decisions = []; }
}
state.tactics ??= { ...DEFAULT_TACTICS };
let timer = null;
state.teams ??= createTeams();
const defaultTeams = createTeams();
for (const club of state.teams) {
  Object.assign(club, { name: TEAM_INFO[club.id].name, short: TEAM_INFO[club.id].short, color: TEAM_INFO[club.id].color, kit: TEAM_INFO[club.id].kit, alt: TEAM_INFO[club.id].alt });
  club.hitters.push(...defaultTeams[club.id].hitters.slice(club.hitters.length));
  for (const p of [...club.hitters, ...club.pitchers]) p.salary ??= salaryFor(p);
  if (!club.finance || club.finance.cash !== undefined) {
    club.finance = { ...defaultTeams[club.id].finance, ...(club.finance ? { revenue: club.finance.revenue, operating: club.finance.budget, transfer: club.finance.cash } : {}) };
    fitPayroll(club, rng(4500 + club.id));
  }
}
for (const p of [...state.teams[state.teamId ?? 0].hitters, ...state.teams[state.teamId ?? 0].pitchers]) {
  if (p.morale) { p.mood ??= { 만족: 75, 보통: 55, 불만: 30 }[p.morale] ?? 55; delete p.morale; }
}
state.market ??= { season: state.season, freeAgents: makeFreeAgents(state.season), log: [] };
state.marketRelease ??= {};
const teams = state.teams;
state.season ??= 1;
state.history ??= [];
state.stats ??= {};
state.load ??= {};
state.trackedFrom ??= state.round + (state.currentGame && !state.currentGame.reported ? 0 : 1);

const GOALS = {
  winrate: { text: '5할 승률 이상', check: rec => rec.w >= rec.l },
  postseason: { text: '포스트시즌 진출 (4위 이내)', check: (rec, rank) => rank <= 4 },
  final: { text: '결승 진출', check: (rec, rank, finish) => finish === '우승' || finish === '준우승' },
  champion: { text: '포스트시즌 우승', check: (rec, rank, finish) => finish === '우승' }
};

function nextGoal(last) {
  if (!last) return 'postseason';
  if (last.finish === '우승') return 'champion';
  if (last.rank <= 2 || last.finish === '준우승') return 'final';
  if (last.rank >= 6) return 'winrate';
  return 'postseason';
}

state.goal ??= nextGoal(state.history[0]);
state.trust ??= 50;
state.speed ??= 1;
const SPEEDS = [0.5, 1, 2, 4];
// 자동 관전 간격: 1배속 기준 한 타석 3.4초 + 공 하나당 0.75초(평균 약 6초).
function autoDelay() {
  const pitches = state.currentGame?.events.at(-1)?.pitches?.length ?? 1;
  return Math.round((3400 + pitches * 750) / state.speed);
}

function startAuto() {
  stop();
  const tick = () => { timer = setTimeout(() => { advanceGame(); if (timer) tick(); }, autoDelay()); };
  tick();
}

function persist() { localStorage.setItem(key, JSON.stringify(state)); }
function stop() { if (timer) clearTimeout(timer); timer = null; }
function team(id) { return teams[id]; }
function ordinal(n) { return `${n}위`; }
function selectTeam(id) {
  state.teamId = id;
  state.lineup = team(id).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(id).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };
  persist();
  render();
}

function updateStandings(game) {
  recordPlayers(game);
  const home = state.standings[game.homeId];
  const away = state.standings[game.awayId];
  home.runs += game.score[game.homeId];
  home.allowed += game.score[game.awayId];
  away.runs += game.score[game.awayId];
  away.allowed += game.score[game.homeId];
  if (game.winnerId === null) { home.t++; away.t++; }
  else { state.standings[game.winnerId].w++; state.standings[game.winnerId === game.homeId ? game.awayId : game.homeId].l++; }
}

function starterFor(club) {
  if (club.id === state.teamId) return club.pitchers.find(p => p.id === state.pitcherId);
  const rotation = club.pitchers.map((_, i) => club.pitchers[(state.round + i) % club.pitchers.length]);
  return rotation.find(p => !state.load[p.id]) ?? rotation[0];
}

function recordPlayers(game) {
  for (const [id, line] of Object.entries(game.batting)) {
    const total = state.stats[id] ??= { ab: 0, h: 0, hr: 0, rbi: 0 };
    for (const key of ['ab', 'h', 'hr', 'rbi']) total[key] += line[key];
  }
  for (const [id, faced] of Object.entries(game.pitcherFaced)) {
    const total = state.stats[id] ??= { games: 0, faced: 0, k: 0 };
    if (faced) total.games++;
    total.faced += faced;
  }
  applyLoad(game);
  for (const event of game.events) {
    if (event.outcome === 'K') state.stats[event.pitcherId].k++;
  }
}

function applyLoad(game) {
  for (const [id, faced] of Object.entries(game.pitcherFaced)) {
    state.load[id] = Math.min(24, Math.max(0, (state.load[id] ?? 0) + faced - 9));
  }
}

// 정규시즌 1~4위가 단판 4강(1-4, 2-3)과 결승을 치른다. 비기면 정규시즌 상위 팀이 올라간다.
function postseasonPairs() {
  const ps = state.postseason;
  const bySeed = pair => pair.sort((a, b) => ps.seeds.indexOf(a) - ps.seeds.indexOf(b));
  if (ps.stage === 'semi') return [[ps.seeds[0], ps.seeds[3]], [ps.seeds[1], ps.seeds[2]]];
  if (ps.stage === 'final') return [bySeed(ps.games.filter(g => g.stage === 'semi').map(g => g.winnerId))];
  return [];
}

function recordPostseason(game) {
  applyLoad(game);
  const ps = state.postseason;
  const higher = ps.seeds.indexOf(game.homeId) < ps.seeds.indexOf(game.awayId) ? game.homeId : game.awayId;
  ps.games.push({ stage: ps.stage, homeId: game.homeId, awayId: game.awayId, homeScore: game.score[game.homeId], awayScore: game.score[game.awayId], winnerId: game.winnerId ?? higher });
}

function postseasonFinish(id) {
  const ps = state.postseason;
  if (!ps?.seeds.includes(id)) return '진출 실패';
  if (ps.champion === id) return '우승';
  if (ps.games.some(g => g.stage === 'final' && (g.homeId === id || g.awayId === id))) return ps.stage === 'done' ? '준우승' : '결승';
  return '4강';
}

function advancePostseason() {
  const ps = state.postseason;
  if (ps.games.filter(g => g.stage === ps.stage).length < postseasonPairs().length) return;
  if (ps.stage === 'semi') { ps.stage = 'final'; return; }
  ps.stage = 'done';
  ps.champion = ps.games.at(-1).winnerId;
  const rank = rankRows().findIndex(t => t.id === state.teamId) + 1;
  const achieved = GOALS[state.goal].check(state.standings[state.teamId], rank, postseasonFinish(state.teamId));
  state.trust = Math.max(0, Math.min(100, state.trust + (achieved ? 15 : -15)));
  ps.goal = { id: state.goal, achieved };
}

function playPostseason() {
  if (state.currentGame || state.round !== schedule.length || state.postseason?.stage === 'done') return;
  state.postseason ??= { stage: 'semi', seeds: rankRows().slice(0, 4).map(t => t.id), games: [] };
  const ps = state.postseason;
  for (const [homeId, awayId] of postseasonPairs()) {
    const isMine = homeId === state.teamId || awayId === state.teamId;
    const options = {
      seed: 9000 + state.season * 10000 + (ps.stage === 'semi' ? 0 : 500) + homeId * 11 + awayId,
      load: state.load,
      pitchers: { [homeId]: starterFor(team(homeId)).id, [awayId]: starterFor(team(awayId)).id },
      lineups: isMine ? { [state.teamId]: state.lineup } : {},
      tactics: isMine ? { [state.teamId]: state.tactics } : {},
      managedTeamId: isMine ? state.teamId : null
    };
    if (isMine) {
      state.currentGame = createGame(team(homeId), team(awayId), options);
      state.currentGame.postseason = ps.stage;
      state.gameHidden = false;
    } else recordPostseason(simulateGame(team(homeId), team(awayId), options));
  }
  if (!state.currentGame) advancePostseason();
  persist();
  render();
}

function startNextSeason() {
  if (state.currentGame || state.round !== schedule.length || state.postseason?.stage !== 'done') return;
  const rows = rankRows();
  const ps = state.postseason;
  state.history.unshift({ season: state.season, rank: rows.findIndex(t => t.id === state.teamId) + 1,
    champion: ps.champion, finish: postseasonFinish(state.teamId), goal: ps.goal.id, achieved: ps.goal.achieved, ...state.standings[state.teamId] });
  settleFinances(teams, id => rows.findIndex(t => t.id === id) + 1, postseasonFinish, rng(8800 + state.season));
  state.season++;
  const changes = developPlayers(teams, state.stats, state.season, 7000 + state.season * 131, { boostTeamId: ps.goal.achieved ? state.teamId : null });
  state.postseason = null;
  state.goal = nextGoal(state.history[0]);
  for (const change of changes.filter(c => c.kind === 'retire' && c.teamId === state.teamId)) {
    state.lineup = state.lineup.map(id => id === change.id ? change.replacedBy : id);
    delete state.tactics.orders?.[change.id];
  }
  state.offseason = { season: state.season, changes: changes.filter(c => c.teamId === state.teamId) };
  renewSalaries(teams.filter(c => c.id !== state.teamId));
  startNegotiation(team(state.teamId), state.stats);
  state.market = { season: state.season, freeAgents: makeFreeAgents(state.season), log: [] };
  cpuSignings(state.market, teams, state.teamId);
  state.marketMessage = '';
  state.view = 'home';
  state.round = 0;
  state.trackedFrom = 1;
  state.load = {};
  state.stats = {};
  state.results = [];
  state.standings = freshLeague().standings;
  state.pitcherId = team(state.teamId).pitchers[0].id;
  persist();
  render();
}

function seasonBlocker() {
  if (state.round !== 0) return '';
  const mine = team(state.teamId);
  const pending = pendingContracts(mine).length;
  if (pending) return `연봉 협상이 남은 선수 ${pending}명`;
  if (payroll(mine) > mine.finance.operating) return `연봉 총액 ${money(payroll(mine))}이 운영재정 ${money(mine.finance.operating)}을 넘습니다`;
  return '';
}

function playRound() {
  if (state.round >= schedule.length || state.currentGame || seasonBlocker()) return;
  const roundPairs = schedule[state.round];
  for (const [homeId, awayId] of roundPairs) {
    const isMine = homeId === state.teamId || awayId === state.teamId;
    const options = {
      seed: 5000 + (state.season - 1) * 10000 + state.round * 97 + homeId * 11 + awayId,
      load: state.load,
      pitchers: { [homeId]: starterFor(team(homeId)).id, [awayId]: starterFor(team(awayId)).id },
      lineups: isMine ? { [state.teamId]: state.lineup } : {},
      tactics: isMine ? { [state.teamId]: state.tactics } : {},
      managedTeamId: isMine ? state.teamId : null
    };
    if (isMine) { state.currentGame = createGame(team(homeId), team(awayId), options); state.gameHidden = false; }
    else updateStandings(simulateGame(team(homeId), team(awayId), options));
  }
  state.round++;
  persist();
  render();
}

function reportGame() {
  const game = state.currentGame;
  if (!game.finished || game.reported) return;
  if (game.postseason) {
    recordPostseason(game);
    advancePostseason();
  } else {
    updateStandings(game);
    state.results.unshift({ round: state.round, homeId: game.homeId, awayId: game.awayId, homeScore: game.score[game.homeId], awayScore: game.score[game.awayId], winnerId: game.winnerId });
  }
  const outcome = r => (r.winnerId === null ? 0 : r.winnerId === state.teamId ? 1 : -1);
  let streak = game.winnerId === null ? 0 : game.winnerId === state.teamId ? 1 : -1;
  if (!game.postseason && streak) {
    streak = 0;
    for (const r of state.results) { if (outcome(r) !== outcome(state.results[0])) break; streak += outcome(r); }
  }
  game.moraleChanges = applyGameMorale(team(state.teamId), game, streak);
  const staff = team(state.teamId).pitchers;
  const rotation = staff.map((_, i) => staff[(state.round + i) % staff.length]);
  state.pitcherId = (rotation.find(p => !state.load[p.id]) ?? rotation[0]).id;
  game.reported = true;
}

function benchDecision(game) {
  if (game.finished) return '';
  const mine = team(state.teamId);
  const offenseId = game.half === 'top' ? game.awayId : game.homeId;
  const close = Math.abs(game.score[game.homeId] - game.score[game.awayId]) <= 2;
  if (!close) return '';
  if (offenseId !== mine.id && game.bases.some(Boolean) && game.pitcherFaced[game.pitcherIds[mine.id]] > fatigueLimit(mine.pitchers.find(p => p.id === game.pitcherIds[mine.id]), game.load)) {
    return '주자가 나갔고 투수의 구위가 떨어지고 있습니다. 교체를 검토하세요.';
  }
  if (game.inning < 7) return '';
  if (game.bases[1] || game.bases[2]) return `후반 접전의 득점권입니다. 다음 타석의 전술${offenseId === mine.id && benchPlayers(game, mine).length ? '과 대타 기용' : ''}을 확인하세요.`;
  if (secondBaseStealChance(game, mine) !== null) return '후반 접전입니다. 1루 주자의 도루를 검토하세요.';
  return '';
}

function advanceGame(mode = 'step') {
  const game = state.currentGame;
  game.pauseReason = '';
  if (mode === 'finish') {
    finishGame(game, team(game.homeId), team(game.awayId));
  } else {
    do {
      stepGame(game, team(game.homeId), team(game.awayId));
      if (timer || mode === 'decision') game.pauseReason = benchDecision(game);
    } while (mode === 'decision' && !game.finished && !game.pauseReason);
    if (game.pauseReason) stop();
  }
  reportGame();
  if (game.finished) stop();
  persist();
  render(mode !== 'finish');
}

function ratingsOf(club) {
  return teamRatings(club, club.id === state.teamId && state.lineup.length ? state.lineup : undefined);
}

const money = value => `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억`;

function financePanel() {
  const mine = team(state.teamId);
  const pay = payroll(mine);
  const f = mine.finance;
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">FINANCE</p><h2>구단 재정</h2></div></div>
    <div class="rating-row finance-row"><span>운영</span><div class="rating-bar"><i style="width:${Math.min(100, pay / f.operating * 100)}%"></i></div><strong>${money(f.operating)}</strong><small>연봉 총액 ${money(pay)} · 여유 ${money(Math.round((f.operating - pay) * 10) / 10)}</small></div>
    <div class="rating-row finance-row"><span>이적</span><div></div><strong>${money(f.transfer)}</strong><small>계약금·이적료 전용</small></div>
    <p class="card-note">운영재정은 연봉 예산으로, 연봉 총액이 넘을 수 없습니다. 이적재정은 영입 비용에만 쓰고 트레이드로 받은 이적료가 여기에 들어옵니다.</p></section>`;
}

const MORALE_ICON = { happy: '▲', ok: '●', unhappy: '▼' };

function moraleBadge(p) {
  const tone = moodTone(p);
  return `<span class="morale morale-${tone}" title="사기 ${moodLabel(p)} (${moodOf(p)})">${MORALE_ICON[tone]} ${moodLabel(p)}</span>${p.transferRequest ? '<span class="morale morale-unhappy">이적 요청</span>' : ''}`;
}

function squadMorale(club) {
  const players = [...club.hitters, ...club.pitchers];
  const mood = squadMood(club);
  return { happy: players.filter(p => moodTone(p) === 'happy').length, ok: players.filter(p => moodTone(p) === 'ok').length,
    unhappy: players.filter(isUnhappy).length, requests: players.filter(p => p.transferRequest).length, mood,
    label: mood >= 60 ? '좋음' : mood < 40 ? '나쁨' : '보통' };
}

function moraleSummary() {
  const mine = team(state.teamId);
  const m = squadMorale(mine);
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">DRESSING ROOM</p><h2>선수단 사기 · ${m.label}</h2></div><strong class="mood-score">${m.mood}</strong></div>
    <div class="morale-grid"><div><span class="morale morale-happy">▲ 좋음 이상</span><strong>${m.happy}</strong></div><div><span class="morale morale-ok">● 보통</span><strong>${m.ok}</strong></div><div><span class="morale morale-unhappy">▼ 나쁨 이하</span><strong>${m.unhappy}</strong></div><div><span class="morale morale-unhappy">이적 요청</span><strong>${m.requests}</strong></div></div>
    <h3>라커룸 리더</h3>${leaders(mine).map(p => `<div class="recent-row"><strong>${p.name} <span class="morale morale-ok">리더</span></strong>${moraleBadge(p)}</div>`).join('')}
    <p class="card-note">사기는 경기 결과, 개인 성적, 기대 역할 대비 출전 시간, 연봉 협상, 약속 이행에 따라 바뀝니다. 리더의 기분은 선수단 전체로 퍼집니다. 사기에 따라 경기력이 -6~+4 달라지고, 이적 요청 중이면 추가로 -3입니다.</p></section>`;
}

function negotiationPanel() {
  const mine = team(state.teamId);
  const players = [...mine.hitters, ...mine.pitchers].filter(p => p.contract);
  if (state.round !== 0 || !players.length) return '';
  const pending = pendingContracts(mine);
  const projected = Math.round(players.reduce((sum, p) => sum + (p.contract.status === 'pending' ? p.contract.previous : p.salary), 0) * 10) / 10
    + Math.round([...mine.hitters, ...mine.pitchers].filter(p => !p.contract).reduce((sum, p) => sum + p.salary, 0) * 10) / 10;
  const row = p => {
    const offer = offersFor(p);
    const done = p.contract.status === 'done';
    return `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)} · 기존 ${money(p.contract.previous)} → 요구 ${money(p.contract.demand)}</small></div>
      ${done ? `<span>계약 ${money(p.contract.offer)}</span>` : `<span class="offer-buttons">${[['accept', '수용'], ['compromise', '절충'], ['freeze', '동결']].map(([kind, label]) => `<button data-action="offer" data-id="${p.id}" data-kind="${kind}">${label} ${money(offer[kind])}</button>`).join('')}</span>`}</div>`;
  };
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">CONTRACTS</p><h2>연봉 협상</h2></div><span class="subtle">남은 선수 ${pending.length}명</span></div>
    <p class="condition">예상 연봉 총액 ${money(Math.round(projected * 10) / 10)} / 운영재정 ${money(mine.finance.operating)} (미협상 선수는 기존 연봉 기준)</p>
    ${pending.length ? `<div class="offer-buttons bulk">${[['accept', '모두 수용'], ['compromise', '모두 절충'], ['freeze', '모두 동결']].map(([kind, label]) => `<button data-action="offer-all" data-kind="${kind}">${label}</button>`).join('')}</div>` : ''}
    ${[...pending, ...players.filter(p => p.contract.status === 'done')].map(row).join('')}
    <p class="card-note">요구 연봉은 능력과 지난 시즌 활약으로 정해집니다. 요구의 100% 이상이면 사기 +15, 90% 이상이면 그대로, 그보다 낮으면 -20입니다. 사기가 나쁨 아래로 떨어지면 이적을 요청할 수 있습니다. 협상을 마치고 연봉 총액이 운영재정 안이어야 시즌을 시작할 수 있습니다.</p></section>`;
}

function moralePanel() {
  const mine = team(state.teamId);
  const troubled = [...mine.hitters, ...mine.pitchers].filter(p => isUnhappy(p) || p.transferRequest || concerns(mine, p).length);
  if (!troubled.length || state.currentGame) return '';
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">SQUAD MORALE</p><h2>선수 면담</h2></div></div>
    ${state.moraleMessage ? `<p class="pause-hint">${state.moraleMessage}</p>` : ''}
    ${troubled.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${expectedRole(mine, p)} 기대 · 최근 출전 ${playShare(p) === null ? '—' : Math.round(playShare(p) * 100) + '%'} · ${concerns(mine, p).join(' · ') || '우려 없음'}</small></div>
      <span class="offer-buttons">${isUnhappy(p) || p.transferRequest ? `<button data-action="talk" data-id="${p.id}" ${p.talked ? 'disabled' : ''}>${p.talked ? '면담 완료' : '달래기'}</button>` : ''}<button data-action="promise" data-id="${p.id}" ${p.promise ? 'disabled' : ''}>${p.promise ? '약속 진행 중' : '출전 보장 약속'}</button><button data-action="sell" data-id="${p.id}">이적 허용</button></span></div>`).join('')}
    <p class="card-note">달래기는 시즌마다 한 번 할 수 있습니다. 출전 보장을 약속하면 사기가 바로 오르지만, 다음 5경기 중 4경기 이상 내보내지 못하면 크게 실망하고 이적을 요청합니다. 이적을 허용하면 이적료를 받고 상대 구단 선수 한 명이 합류합니다.</p></section>`;
}

function marketRow(p, seller) {
  const cost = acquisitionCost(p, seller);
  return `<div class="market-row"><div><strong>${p.name}</strong><small>${seller ? seller.short : 'FA'} · ${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>연봉 ${money(p.salary)}<small>${seller ? '이적료' : '계약금'} ${money(cost)}</small></span><button data-action="acquire" data-id="${p.id}">영입</button></div>`;
}

function marketPanel() {
  if (state.round !== 0 || state.currentGame) return '';
  const mine = team(state.teamId);
  const releaseSelect = group => {
    const list = mine[group];
    const chosen = state.marketRelease[group] ?? list.reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b)).id;
    return `<label>내보낼 ${group === 'hitters' ? '타자' : '투수'}<select data-release-group="${group}">${list.map(p => `<option value="${p.id}" ${p.id === chosen ? 'selected' : ''}>${p.name} · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}</option>`).join('')}</select></label>`;
  };
  const agents = [...state.market.freeAgents].sort((a, b) => playerOverall(b) - playerOverall(a));
  const targets = teams.filter(c => c.id !== mine.id).flatMap(c => [...c.hitters, ...c.pitchers].map(p => ({ p, c })))
    .sort((a, b) => playerOverall(b.p) - playerOverall(a.p)).slice(0, 10);
  const log = state.market.log.slice(0, 5).map(l => `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${team(l.sellerId).short}`}</div>`).join('');
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장</h2></div><span class="subtle">시즌 첫 경기 전까지</span></div>
    <div class="orders">${releaseSelect('hitters')}${releaseSelect('pitchers')}</div>
    ${state.marketMessage ? `<p class="pause-hint">${state.marketMessage}</p>` : ''}
    <h3>자유계약 선수</h3>${agents.map(p => marketRow(p, null)).join('')}
    <h3>다른 구단 선수 (트레이드)</h3>${targets.map(({ p, c }) => marketRow(p, c)).join('')}
    ${log ? `<h3>최근 이적</h3>${log}` : ''}
    <p class="card-note">같은 그룹(타자·투수)의 선수 한 명을 내보내야 영입할 수 있습니다. 트레이드는 내보낸 선수가 상대 구단으로 가고, 상대는 종합 능력 차이가 10 이내일 때만 받아들입니다. 영입 후 총 연봉이 예산 안이어야 합니다.</p></section>`;
}

function ratingsPanel() {
  const mine = team(state.teamId);
  const all = teams.map(club => ({ id: club.id, ...ratingsOf(club) }));
  const labels = [['overall', '종합'], ['batting', '타격'], ['pitching', '투수'], ['running', '주루']];
  const rows = labels.map(([key, name]) => {
    const value = all[mine.id][key];
    const rank = all.filter(r => r[key] > value).length + 1;
    const avg = Math.round(all.reduce((sum, r) => sum + r[key], 0) / all.length);
    return `<div class="rating-row"><span>${name}</span><div class="rating-bar"><i style="width:${value}%"></i></div><strong>${value}</strong><small>리그 ${rank}위 · 평균 ${avg}</small></div>`;
  }).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM RATING</p><h2>팀 능력치</h2></div></div>${rows}<p class="card-note">타격은 정교·장타·선구안, 투수는 구위·제구·변화구·위기관리, 주루는 주력·도루로 계산합니다. 오늘의 타순 기준입니다.</p></section>`;
}

function rankRows() {
  return teams.map(t => ({ ...t, ...state.standings[t.id] })).sort((a, b) => (b.w - a.w) || (a.l - b.l) || ((b.runs - b.allowed) - (a.runs - a.allowed)));
}

function nextOpponent() {
  const pair = schedule[state.round]?.find(pair => pair.includes(state.teamId));
  return pair ? { opponent: team(pair[0] === state.teamId ? pair[1] : pair[0]), home: pair[0] === state.teamId } : null;
}

function brandButton() {
  return `<button class="brand" data-action="nav" data-to="${state.teamId === null ? 'intro' : 'home'}" aria-label="${state.teamId === null ? '처음 화면' : '홈'}"><span class="brand-mark">P</span><span>PENNANT</span></button>`;
}

function backButton() {
  return `<button class="back-button" data-action="back" aria-label="뒤로가기">← 뒤로</button>`;
}

// 받침에 따라 '로/으로', '와/과'를 고른다. ㄹ 받침은 '로'.
function josa(word, withFinal, withoutFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return withoutFinal;
  const final = code % 28;
  if (withFinal === '으로' && final === 8) return withoutFinal;
  return final ? withFinal : withoutFinal;
}

function clubPreview(club) {
  const ratings = teams.map(t => ({ id: t.id, ...teamRatings(t) }));
  const mine = ratings[club.id];
  const rankOf = key => ratings.filter(r => r[key] > mine[key]).length + 1;
  const overallRank = rankOf('overall');
  const difficulty = overallRank <= 2 ? ['쉬움', '리그 최상위 전력입니다. 우승을 노려볼 만합니다.'] : overallRank <= 5 ? ['보통', '중위권 전력입니다. 운영에 따라 포스트시즌이 갈립니다.'] : ['어려움', '하위권 전력입니다. 선수 기용과 이적시장 활용이 중요합니다.'];
  const pay = payroll(club);
  const f = club.finance;
  const top = (list, n) => [...list].sort((a, b) => playerOverall(b) - playerOverall(a)).slice(0, n);
  const playerRow = p => `<div class="market-row"><div><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${handLabel(p)} · ${p.age}세${p.bench ? ` · ${p.bench}` : ''}</small></div><span>종합 ${playerOverall(p)}<small>연봉 ${money(p.salary)}</small></span></div>`;
  const ratingRow = (key, label) => `<div class="rating-row"><span>${label}</span><div class="rating-bar"><i style="width:${mine[key]}%"></i></div><strong>${mine[key]}</strong><small>리그 ${rankOf(key)}위</small></div>`;
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="clubs">← 다른 구단 보기</button></div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="club-strip club-preview-head" style="--club:${club.color}"><span class="match-icon">${club.short.slice(0, 1)}</span><div><h1>${club.name}</h1><p>${club.city} 연고 · 전력 <b>${overallRank}위</b> / 8 · 난이도 <b>${difficulty[0]}</b></p></div></section>
  <div class="content-grid club-preview">
    <div>
      <section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM RATING</p><h2>팀 능력치</h2></div></div>
        ${ratingRow('overall', '종합')}${ratingRow('batting', '타격')}${ratingRow('pitching', '투수')}${ratingRow('running', '주루')}
        <p class="card-note">${difficulty[1]}</p></section>
      <section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">KEY PLAYERS</p><h2>주요 선수</h2></div></div>
        <h3>타자</h3>${top(club.hitters, 3).map(playerRow).join('')}
        <h3>투수</h3>${top(club.pitchers, 2).map(playerRow).join('')}</section>
      <section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">ROSTER</p><h2>선수단</h2></div><span class="subtle">타자 ${club.hitters.length} · 투수 ${club.pitchers.length}</span></div>
        <details class="orders-toggle"><summary>전체 선수 보기</summary>${[...club.hitters, ...club.pitchers].map(playerRow).join('')}</details></section>
    </div>
    <div class="league-side">
      <section class="panel"><div class="panel-heading"><div><p class="eyebrow">FINANCE</p><h2>구단 재정</h2></div></div>
        <div class="rating-row finance-row"><span>운영</span><div class="rating-bar"><i style="width:${Math.min(100, pay / f.operating * 100)}%"></i></div><strong>${money(f.operating)}</strong><small>연봉 총액 ${money(pay)} · 여유 ${money(Math.round((f.operating - pay) * 10) / 10)}</small></div>
        <div class="rating-row finance-row"><span>이적</span><div></div><strong>${money(f.transfer)}</strong><small>계약금·이적료 전용</small></div>
        <p class="card-note">운영재정은 연봉 예산, 이적재정은 FA 계약금과 트레이드 이적료에 씁니다.</p></section>
      <section class="panel next-card"><p class="eyebrow">START</p><h2>${club.short}${josa(club.short, '과', '와')} 함께 시즌 1을 시작할까요?</h2>
        <button class="primary" data-action="select" data-id="${club.id}">이 구단으로 시작 →</button>
        <p class="card-note">목표는 포스트시즌 진출(4위 이내)입니다. 시작한 뒤에는 처음 화면의 "새 구단으로 시작"으로만 구단을 바꿀 수 있습니다.</p></section>
    </div>
  </div>
  <div class="mobile-cta"><button class="primary" data-action="select" data-id="${club.id}">${club.short}${josa(club.short, '으로', '로')} 시작 →</button></div>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
}

function renderPicker() {
  if (state.pickStep === 'club' && teams[state.pickClubId]) return clubPreview(teams[state.pickClubId]);
  if (state.pickStep === 'clubs') {
    return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero pick-step"><button class="back-button" data-action="nav" data-to="intro">← 처음으로</button><p class="eyebrow">STEP 1 · CHOOSE YOUR CLUB</p><h1>운영할 구단을 고르세요</h1><p>8개 가상 구단 중 하나를 맡아 14경기 정규시즌과 포스트시즌에 도전합니다. 팀 능력치는 선수 능력치로 계산한 값입니다.</p></section>
  <section class="pick-grid">${teams.map(t => `<button class="club-card" data-action="preview" data-id="${t.id}" style="--club:${t.color}"><span class="club-icon">${t.short.slice(0, 1)}</span><span class="club-city">${t.city}</span><strong>${t.short}</strong><span class="club-rating">종합 ${teamRatings(t).overall} · 타격 ${teamRatings(t).batting} · 투수 ${teamRatings(t).pitching}</span><span class="club-arrow">구단 정보 보기 ↗</span></button>`).join('')}</section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
  }
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero"><p class="eyebrow">YOUR CLUB. YOUR CALL.</p><h1>야구의 다음 장면을<br><em>직접 결정하세요.</em></h1><p>컴퓨터가 운영하는 7개 구단과 홈·원정 14경기를 치러 리그 우승에 도전하세요.</p><button class="primary guest-start" data-action="guest-start">게스트로 바로 시작 →</button></section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
}

function renderStandings() {
  return `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>무</th><th>득실</th><th>종합</th></tr></thead><tbody>${rankRows().map((row, i) => `<tr class="${row.id === state.teamId ? 'mine' : ''}"><td>${i + 1}</td><td><span class="team-dot" style="background:${row.color}"></span>${row.short}</td><td>${row.w}</td><td>${row.l}</td><td>${row.t}</td><td>${row.runs - row.allowed > 0 ? '+' : ''}${row.runs - row.allowed}</td><td>${ratingsOf(row).overall}</td></tr>`).join('')}</tbody></table></div>`;
}

function playerPlan(player, plan, open = false) {
  const batting = player.position !== undefined;
  const choices = tacticOptions[batting ? 0 : 1].choices;
  const ratings = batting
    ? { 정교: player.contact, 장타: player.power, 선구안: player.eye, 찬스: player.clutch, 주력: player.speed, 도루: player.steal }
    : { 구위: player.stuff, 제구: player.control, 변화구: player.breaking, 위기관리: player.composure, 체력: player.stamina };
  const left = batting ? '좌투 상대' : '좌타 상대';
  const right = batting ? '우투 상대' : '우타 상대';
  ratings[left] = player.left;
  ratings[right] = player.right;
  const order = plan.orders?.[player.id] ?? {};
  const controls = [['normal', '평소'], ['scoring', '득점권'], ['left', left], ['right', right]].map(([key, title]) => `
    <label>${title}<select aria-label="${player.name} ${title}" data-player="${player.id}" data-order="${key}">
      <option value="">${key === 'normal' ? '팀 방침' : '기존 지시'}</option>
      ${choices.map(([value, name]) => `<option value="${value}" ${order[key] === value ? 'selected' : ''}>${name}</option>`).join('')}
    </select></label>`).join('');
  return `<div class="player-plan">
    <div class="skills">${Object.entries(ratings).map(([name, score]) => `<span style="--score:${score}%">${name} <b class="${score >= 75 ? 'elite' : ''}">${score}</b></span>`).join('')}</div>
    <details class="orders-toggle" ${open ? 'open' : ''}><summary>개인 지시${Object.values(order).filter(Boolean).length ? ` · ${Object.values(order).filter(Boolean).length}개 설정` : ''}</summary><div class="orders">${controls}</div></details>
  </div>`;
}

function handLabel(p) {
  return (p.hand === 'left' ? '좌' : '우') + (p.position ? '타' : '투');
}

function seasonLine(p) {
  const line = state.stats[p.id];
  if (p.position) {
    const average = line?.ab ? (line.h / line.ab).toFixed(3) : '—';
    return `타율 ${average} · ${line?.hr ?? 0}홈런 · ${line?.rbi ?? 0}타점`;
  }
  return `${line?.games ?? 0}경기 · ${line?.faced ?? 0}타자 · ${line?.k ?? 0}탈삼진`;
}

function readiness(p, load) {
  const limit = fatigueLimit(p, load);
  if (limit < 0) return '피로 누적 · 등판 즉시 구위 저하';
  return `${load?.[p.id] ? '회복 중' : '정상'} · ${limit}타자 초과 시 구위 저하`;
}

function benchControl(p, mine) {
  return `<label class="bench-select">선발 기용<select aria-label="${p.name} 선발 기용" data-bench="${p.id}">
    <option value="">교체할 타자</option>
    ${state.lineup.map((id, i) => `<option value="${i}">${i + 1}번 ${mine.hitters.find(h => h.id === id).name}</option>`).join('')}
  </select></label>`;
}

function playerCard(p, index, mine, bench = false) {
  const starter = p.id === state.pitcherId;
  const number = p.position ? mine.hitters.indexOf(p) + 1 : 21 + index;
  const role = bench ? `후보 · ${p.bench ?? p.position}` : p.position ? `${index + 1}번 · ${p.position}` : starter ? '선발' : '불펜';
  return `<article class="player-card ${starter ? 'starter' : ''}" style="--club:${mine.color}">
    <header>
      <svg viewBox="0 0 42 40" aria-hidden="true">${playerSprite(19, 35, mine.id, p.position ? 'batter' : 'pitcher')}</svg>
      <div><small>${role} · ${handLabel(p)} · ${p.age}세${p.rookie ? ' · 신인' : ''}</small><strong>${p.name} <small>#${number}</small></strong>${moraleBadge(p)}</div>
      ${bench ? benchControl(p, mine) : p.position ? `<div class="lineup-controls">
        <button title="위로" data-action="move" data-from="${index}" data-to="${index - 1}" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button title="아래로" data-action="move" data-from="${index}" data-to="${index + 1}" ${index === 8 ? 'disabled' : ''}>↓</button>
      </div>` : `<label><input type="radio" name="starter" value="${p.id}" ${starter ? 'checked' : ''}>선발</label>`}
    </header>
    <small>${seasonLine(p)} · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}</small>
    <small class="role-line">${expectedRole(mine, p)} 기대${leaders(mine).includes(p) ? ' · 리더' : ''}${concerns(mine, p).length ? ` · ${concerns(mine, p).join(' · ')}` : ''}</small>
    ${p.position ? '' : `<div class="condition">${readiness(p, state.load)}</div>`}
    ${playerPlan(p, state.tactics)}
  </article>`;
}

function renderLineup() {
  const mine = team(state.teamId);
  const ordered = state.lineup.map(id => mine.hitters.find(p => p.id === id));
  return `<section class="panel lineup-panel">
    <div class="panel-heading"><h2>오늘의 타순</h2><span class="subtle">↑ ↓ 타순 변경</span></div>
    <div class="card-grid">${ordered.map((p, i) => playerCard(p, i, mine)).join('')}</div>
    <h2>후보 선수</h2>
    <div class="card-grid">${mine.hitters.filter(p => !state.lineup.includes(p.id)).map((p, i) => playerCard(p, i, mine, true)).join('')}</div>
    <h2>투수진</h2>
    <div class="card-grid">${mine.pitchers.map((p, i) => playerCard(p, i, mine)).join('')}</div>
  </section>`;
}

const tacticOptions = [
  { group: 'batting', title: '타격 방침', choices: [
    ['balanced', '균형', '기본 타격 확률'],
    ['contact', '정교', '안타↑ · 홈런↓ · 삼진↓'],
    ['power', '장타', '장타↑ · 안타↓ · 삼진↑']
  ] },
  { group: 'pitching', title: '투구 방침', choices: [
    ['balanced', '균형', '기본 투구 확률'],
    ['attack', '공격', '삼진↑ · 볼넷·홈런↑'],
    ['control', '제구', '볼넷↓ · 피안타↑ · 삼진↓']
  ] },
  { group: 'late', title: '7회 이후 운영', choices: [
    ['balanced', '기본', '기존 방침 유지'],
    ['chase', '역전 우선', '뒤질 때 장타·공격 투구'],
    ['protect', '리드 수비', '앞설 때 정교·제구 중심']
  ] }
];

function renderTactics() {
  return `<section class="panel tactics-panel"><div class="panel-heading"><div><p class="eyebrow">GAME PLAN</p><h2>전술 보드</h2></div><span class="subtle">경기 시작 전 설정</span></div>${tacticOptions.map(group => `<div class="tactic-group"><h3>${group.title}</h3><div class="tactic-choices">${group.choices.map(([value, label, note]) => `<button class="tactic-choice ${state.tactics[group.group] === value ? 'selected' : ''}" data-action="tactic" data-group="${group.group}" data-value="${value}" aria-pressed="${state.tactics[group.group] === value}"><strong>${label}</strong><small>${note}</small></button>`).join('')}</div></div>`).join('')}<p class="tactic-note">지시 우선순위 · 득점권 개인 지시 → 후반 운영 → 좌우 상성 → 평소 개인 지시 → 팀 방침</p>
    <p class="tactic-note">좌우 상대 능력치는 상대 투수의 투구 손과 타자의 타석 방향에 따라 단타 확률에 반영됩니다. 선구안은 볼넷과 삼진, 변화구는 탈삼진에 영향을 줍니다. 2·3루에 주자가 있으면 타자의 찬스와 투수의 위기관리가 안타 확률을 바꿉니다. 도루 성공률은 주력과 도루 기술로 결정됩니다.</p></section>`;
}

function postseasonPanel(rank) {
  const ps = state.postseason;
  const stageName = { semi: '4강', final: '결승' };
  const games = (ps?.games ?? []).map(g => `<div class="recent-row"><span>${stageName[g.stage]}</span><strong>${team(g.awayId).short} ${g.awayScore} : ${g.homeScore} ${team(g.homeId).short}</strong><em class="${g.winnerId === state.teamId ? 'win' : ''}">${team(g.winnerId).short} ${g.stage === 'final' ? '우승' : '진출'}</em></div>`).join('');
  if (ps?.stage === 'done') {
    const finish = postseasonFinish(state.teamId);
    return `<section class="panel next-card">
      <p class="eyebrow">시즌 종료 · 정규시즌 ${rank}위 · ${finish}</p>
      <h2>${ps.champion === state.teamId ? '포스트시즌 우승을 축하합니다!' : team(ps.champion).name + ' 우승'}</h2>
      ${games}
      <p class="condition">구단주 목표 · ${GOALS[ps.goal.id].text} · ${ps.goal.achieved ? '달성' : '실패'} · 신뢰도 ${state.trust}</p>
      <p class="card-note">${ps.goal.achieved ? '목표를 달성해 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다. ' : ''}선수는 나이와 출전 기록에 따라 성장하거나 하락하고, 노장은 은퇴하면 신인이 들어옵니다.</p>
      <button class="primary" data-action="next-season">시즌 ${state.season + 1} 시작 →</button>
    </section>`;
  }
  const seeds = ps?.seeds ?? rankRows().slice(0, 4).map(t => t.id);
  const pairs = ps ? postseasonPairs() : [[seeds[0], seeds[3]], [seeds[1], seeds[2]]];
  const stage = ps?.stage ?? 'semi';
  const mine = pairs.some(pair => pair.includes(state.teamId));
  return `<section class="panel next-card">
    <p class="eyebrow">정규시즌 종료 · ${rank}위 · 포스트시즌 ${stageName[stage]}</p>
    <h2>${seeds.includes(state.teamId) ? (mine ? `${stageName[stage]} 진출!` : '탈락') : '포스트시즌 진출 실패'}</h2>
    ${games}
    ${pairs.map(([h, a]) => `<div class="recent-row"><span>${stageName[stage]}</span><strong>${team(a).short} vs ${team(h).short}</strong><em>${seeds.indexOf(h) + 1}위 홈</em></div>`).join('')}
    <button class="primary" data-action="postseason">${stageName[stage]} ${mine ? '경기 시작' : '결과 보기'} →</button>
    <p class="card-note">단판 승부입니다. 비기면 정규시즌 순위가 높은 팀이 올라갑니다.</p>
  </section>`;
}

function roundPanel(next, rank) {
  if (state.currentGame) {
    const game = state.currentGame;
    return `<section class="panel next-card"><p class="eyebrow">${game.postseason ? '포스트시즌' : `${state.round}라운드`} · 진행 중</p>
      <h2>${team(game.awayId).short} ${game.score[game.awayId]} : ${game.score[game.homeId]} ${team(game.homeId).short}</h2>
      <p class="condition">${game.finished ? '경기가 끝났습니다. 결과를 확인하세요.' : `${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃`}</p>
      <button class="primary" data-action="nav" data-to="game">경기로 돌아가기 →</button></section>`;
  }
  if (!next) return postseasonPanel(rank);
  const mine = team(state.teamId);
  const opponent = next.opponent;
  const pitcher = starterFor(opponent);
  return `<section class="panel next-card">
    <p class="eyebrow">${state.round + 1}라운드 · ${next.home ? '홈' : '원정'}</p>
    <div class="matchup">${[mine, opponent].map(club => `<div>
      <span class="match-icon" style="--club:${club.color}">${club.short.slice(0, 1)}</span>
      <strong>${club.short}</strong><span>${starterFor(club).name} · ${handLabel(starterFor(club))}</span><span>종합 ${ratingsOf(club).overall} · 타격 ${ratingsOf(club).batting} · 투수 ${ratingsOf(club).pitching}</span>
    </div>`).join('<span class="versus">VS</span>')}</div>
    <p class="condition">상대 선발 · 구위 ${pitcher.stuff} / 제구 ${pitcher.control} / 변화구 ${pitcher.breaking}</p>
    <p class="condition">내 선발 · ${readiness(starterFor(mine), state.load)}</p>
    ${seasonBlocker() ? `<p class="pause-hint">${seasonBlocker()} · 해결해야 시즌을 시작할 수 있습니다. <button class="link-button" data-action="view" data-view="${pendingContracts(team(state.teamId)).length ? 'contracts' : 'market'}">해결하러 가기 ›</button></p>` : ''}
    <button class="primary" data-action="play" ${seasonBlocker() ? 'disabled' : ''}>경기 시작 →</button>
    <p class="card-note">상대한 타자 수만큼 피로가 쌓이고 매 경기 후 9타자분을 회복합니다.</p>
  </section>`;
}

function seasonPanel() {
  const leaders = teams.flatMap(club => club.hitters.map(p => ({ p, club, line: state.stats[p.id] })))
    .filter(row => row.line?.ab).sort((a, b) => b.line.hr - a.line.hr || b.line.rbi - a.line.rbi || b.line.h - a.line.h);
  return `<section class="panel">
    <h2>리그 홈런 순위</h2>
    <p class="subtle">${state.trackedFrom > schedule.length ? '다음 시즌부터 집계 · ' : state.trackedFrom > 1 ? state.trackedFrom + '라운드부터 집계 · ' : ''}동률 시 타점, 안타 순</p>
    ${leaders.slice(0, 5).map(({ p, club, line }) => `<div class="recent-row"><strong>${club.short} · ${p.name}</strong>${line.hr}홈런 · ${line.rbi}타점</div>`).join('') || '<p class="empty">첫 경기 후 선수 기록이 표시됩니다.</p>'}
    ${state.history.length ? '<h2>지난 시즌</h2>' : ''}
    ${state.history.map(h => `<div class="recent-row"><strong>시즌 ${h.season} · ${h.rank}위</strong>${h.w}승 ${h.l}패 ${h.t}무${h.finish ? ` · ${h.finish}` : ''}${h.goal ? ` · 목표 ${h.achieved ? '달성' : '실패'}` : ''} · ${team(h.champion).short} 우승</div>`).join('')}
  </section>`;
}

function offseasonPanel() {
  const report = state.offseason;
  if (!report || report.season !== state.season) return '';
  const grown = report.changes.filter(c => c.kind === 'develop').sort((a, b) => b.delta - a.delta);
  const row = c => `<div class="recent-row"><strong>${c.name} · ${c.age}세</strong>능력 평균 ${c.delta > 0 ? '+' : ''}${c.delta}</div>`;
  const retired = report.changes.filter(c => c.kind === 'retire');
  return `<section class="panel offseason-panel"><div class="panel-heading"><div><p class="eyebrow">OFFSEASON</p><h2>시즌 ${report.season} 선수단 변화</h2></div></div>
    <h3>성장</h3>${grown.filter(c => c.delta > 0).slice(0, 3).map(row).join('') || '<p class="empty">눈에 띄게 성장한 선수가 없습니다.</p>'}
    <h3>하락</h3>${grown.filter(c => c.delta < 0).slice(-3).reverse().map(row).join('') || '<p class="empty">능력이 떨어진 선수가 없습니다.</p>'}
    ${retired.length ? `<h3>은퇴와 신인</h3>${retired.map(c => `<div class="recent-row"><strong>${c.name} 은퇴 (${c.age}세)</strong>신인 ${c.rookieName} 입단</div>`).join('')}` : ''}
  </section>`;
}

const VIEWS = [
  ['home', '홈'], ['squad', '라커룸'], ['tactics', '전술'], ['contracts', '연봉 협상'],
  ['market', '이적시장'], ['league', '리그'], ['club', '구단']
];

function inboxItems() {
  const mine = team(state.teamId);
  const items = [];
  const pending = pendingContracts(mine).length;
  const m = squadMorale(mine);
  if (pending) items.push(['contracts', `연봉 협상이 남은 선수 ${pending}명`, '협상을 마쳐야 시즌 첫 경기를 시작할 수 있습니다.']);
  if (state.round === 0 && payroll(mine) > mine.finance.operating) items.push(['market', '연봉 총액이 운영재정을 넘었습니다', `연봉 총액 ${money(payroll(mine))} / 운영재정 ${money(mine.finance.operating)}`]);
  const players = [...mine.hitters, ...mine.pitchers];
  if (m.requests) items.push(['squad', `이적을 요청한 선수 ${m.requests}명`, '달래거나 출전을 약속하거나 이적을 허용하세요.']);
  else if (m.unhappy) items.push(['squad', `사기가 나쁜 선수 ${m.unhappy}명`, '사기가 낮으면 경기력이 떨어집니다.']);
  const benched = players.filter(p => concerns(mine, p).includes('출전 시간 부족')).length;
  if (benched) items.push(['squad', `출전 시간에 불만인 선수 ${benched}명`, '기대 역할만큼 내보내지 않으면 사기가 계속 떨어집니다.']);
  const promised = players.filter(p => p.promise);
  if (promised.length) items.push(['squad', `출전 약속 진행 중 ${promised.length}명`, promised.map(p => `${p.name} ${p.promise.played}/${p.promise.needed}경기`).join(' · ')]);
  if (state.round === 0 && !state.currentGame) items.push(['market', '이적시장이 열려 있습니다', '시즌 첫 경기 전까지 FA 영입과 트레이드를 할 수 있습니다.']);
  if (state.offseason?.season === state.season && state.round === 0) items.push(['club', `시즌 ${state.season} 선수단 변화`, '성장·하락한 선수와 은퇴·신인을 확인하세요.']);
  return items;
}

function inboxPanel() {
  const items = inboxItems();
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">INBOX</p><h2>할 일</h2></div></div>
    ${items.map(([view, title, note]) => `<button class="inbox-item" data-action="view" data-view="${view}"><strong>${title}</strong><small>${note}</small><span>${VIEWS.find(v => v[0] === view)[1]} ›</span></button>`).join('') || '<p class="empty">처리할 일이 없습니다. 다음 경기를 준비하세요.</p>'}</section>`;
}

function recentPanel() {
  return `<section class="panel recent"><div class="panel-heading"><div><p class="eyebrow">RECENT GAMES</p><h2>경기 기록</h2></div></div>${state.results.length ? state.results.map(r => `<div class="recent-row"><span>${r.round}R</span><strong>${team(r.awayId).short} ${r.awayScore} : ${r.homeScore} ${team(r.homeId).short}</strong><em class="${r.winnerId === state.teamId ? 'win' : ''}">${r.winnerId === null ? '무' : r.winnerId === state.teamId ? '승' : '패'}</em></div>`).join('') : '<p class="empty">아직 치른 경기가 없습니다.</p>'}</section>`;
}

function standingsPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">LEAGUE TABLE</p><h2>리그 순위</h2></div></div>${renderStandings()}</section>`;
}

function contractsOverview() {
  const mine = team(state.teamId);
  const rows = [...mine.hitters, ...mine.pitchers].sort((a, b) => b.salary - a.salary);
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">PAYROLL</p><h2>선수 계약</h2></div><span class="subtle">연봉 순</span></div>
    ${rows.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>${money(p.salary)}</span></div>`).join('')}
    <p class="card-note">연봉 협상은 시즌이 끝난 뒤 새 시즌 첫 경기 전에 열립니다.</p></section>`;
}

function closedMarket() {
  const log = state.market.log.slice(0, 8).map(l => `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${team(l.sellerId).short}`}</div>`).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장 마감</h2></div></div>
    <p class="empty">이적시장은 시즌이 끝난 뒤 새 시즌 첫 경기 전까지 열립니다.</p>${log ? `<h3>이번 시즌 이적</h3>${log}` : ''}</section>`;
}

function goalPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">BOARD</p><h2>구단주 목표</h2></div></div>
    <div class="rating-row finance-row"><span>목표</span><div></div><strong>${GOALS[state.goal].text}</strong></div>
    <div class="rating-row"><span>신뢰</span><div class="rating-bar"><i style="width:${state.trust}%"></i></div><strong>${state.trust}</strong></div>
    <p class="card-note">목표를 달성하면 신뢰도가 오르고 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다.</p></section>`;
}

function renderView(view, next, rank) {
  if (view === 'squad') return `<div class="content-grid"><div>${moralePanel()}${renderLineup()}</div><div class="league-side">${moraleSummary()}${ratingsPanel()}</div></div>`;
  if (view === 'tactics') return `<div class="content-grid"><div>${renderTactics()}</div><div class="league-side">${ratingsPanel()}</div></div>`;
  if (view === 'contracts') return `<div class="content-grid"><div>${negotiationPanel() || contractsOverview()}</div><div class="league-side">${financePanel()}${moraleSummary()}</div></div>`;
  if (view === 'market') return `<div class="content-grid"><div>${marketPanel() || closedMarket()}</div><div class="league-side">${financePanel()}</div></div>`;
  if (view === 'league') return `<div class="content-grid"><div>${standingsPanel()}${recentPanel()}</div><div class="league-side">${seasonPanel()}</div></div>`;
  if (view === 'club') return `<div class="content-grid"><div>${goalPanel()}${offseasonPanel()}</div><div class="league-side">${financePanel()}${ratingsPanel()}</div></div>`;
  return `<div class="content-grid"><div>${inboxPanel()}${recentPanel()}</div><div class="league-side">${roundPanel(next, rank)}${standingsPanel()}</div></div>`;
}

function renderDashboard() {
  const mine = team(state.teamId);
  const next = nextOpponent();
  const rank = rankRows().findIndex(t => t.id === mine.id) + 1;
  const rec = state.standings[mine.id];
  const view = VIEWS.some(([id]) => id === state.view) ? state.view : 'home';
  const badges = { contracts: pendingContracts(mine).length, squad: squadMorale(mine).unhappy + squadMorale(mine).requests, home: inboxItems().length };
  const nav = `<nav class="side-nav" aria-label="구단 메뉴">${VIEWS.map(([id, label]) => `<button data-action="view" data-view="${id}" class="${view === id ? 'selected' : ''}" aria-current="${view === id ? 'page' : 'false'}">${label}${badges[id] ? `<span class="nav-badge">${badges[id]}</span>` : ''}</button>`).join('')}</nav>`;
  return `<div class="shell"><header class="topbar"><div class="top-left">${brandButton()}${view !== 'home' ? backButton() : ''}</div><span class="top-meta">SEASON ${String(state.season).padStart(2, '0')} <span class="divider">/</span> ${state.round} OF ${schedule.length} GAMES</span></header>
  <div class="manager">${nav}<main>
  <section class="club-strip" style="--club:${mine.color}"><span class="match-icon">${mine.short.slice(0, 1)}</span><div><h1>${mine.name}</h1><p><b>${ordinal(rank)}</b> · ${rec.w}승 ${rec.l}패 ${rec.t}무 · 사기 ${squadMorale(mine).label}<span class="strip-goal"> · 목표 ${GOALS[state.goal].text}</span></p></div><span class="next-chip">${next ? `다음 · ${next.home ? '홈' : '원정'} ${next.opponent.short}` : '정규시즌 종료'}</span></section>
  ${state.currentGame ? `<button class="live-banner" data-action="nav" data-to="game"><span>${state.currentGame.finished ? '경기 종료 · 결과 확인' : '경기 진행 중'} · ${team(state.currentGame.awayId).short} ${state.currentGame.score[state.currentGame.awayId]} : ${state.currentGame.score[state.currentGame.homeId]} ${team(state.currentGame.homeId).short}</span><strong>경기로 돌아가기 →</strong></button>` : ''}
  ${renderView(view, next, rank)}</main></div><footer class="foot"><span>가상 구단과 가상 선수로 구성된 독립 작품</span><button data-action="reset">새 구단으로 시작</button></footer></div>`;
}

const basesOnField = [[200, 254], [309, 171], [200, 91], [91, 171]];
const fielders = {
  LF: [69, 96], CF: [200, 51], RF: [331, 96],
  '3B': [77, 156], SS: [154, 124], '2B': [246, 124], '1B': [323, 156],
  P: [200, 161], C: [200, 270]
};

function defensivePlay(event) {
  const targets = {};
  const play = { targets, flight: '', relay: '' };
  if (!event) return play;
  const { outcome } = event;
  if ((outcome === 'SB' || outcome === 'CS') && event.base === 2) {
    targets['3B'] = [99, 165];
    targets.C = [196, 259];
    play.relay = 'M196 247 L99 165';
    return play;
  }
  if (outcome === 'SB' || outcome === 'CS') {
    targets.SS = [190, 91];
    targets['2B'] = [218, 78];
    targets.C = [207, 259];
    play.relay = 'M207 247 L190 81';
    return play;
  }
  if (['SAC', 'BH', 'BF'].includes(outcome)) {
    targets.P = [200, 218];
    targets['1B'] = [312, 172];
    targets['3B'] = [150, 206];
    play.flight = 'M200 247 L200 222';
    play.relay = outcome === 'BF' ? `M200 222 L${event.beforeBases[1] ? '91 171' : '309 171'}` : 'M200 222 L309 168';
    return play;
  }
  if (!['GO', 'DP', 'FO', 'SF', '1B', '2B', '3B', 'HR'].includes(outcome)) return play;

  const x = event.hitX ?? 200;
  if (outcome === 'GO' || outcome === 'DP') {
    const pickupX = Math.max(107, Math.min(281, x));
    const pickupY = 133 + Math.round(Math.abs(pickupX - 200) * .32);
    const position = pickupX < 128 ? '3B' : pickupX < 200 ? 'SS' : '2B';
    targets[position] = [pickupX, pickupY + 5];
    targets['1B'] = [314, 169];
    targets.P = [232, 183];
    play.flight = `M200 247 L${pickupX} ${pickupY}`;
    play.relay = outcome === 'DP' ? `M${pickupX} ${pickupY} L200 91 L314 158` : `M${pickupX} ${pickupY} L314 158`;
    if (outcome === 'DP') targets[position === '2B' ? 'SS' : '2B'] = [200, 97];
    return play;
  }

  const wall = 16 + Math.round((x - 200) ** 2 / 364);
  const depth = outcome === '1B' ? 55 : outcome === 'FO' || outcome === 'SF' ? 20 + (event.hitY ?? 80) % 36 : 12;
  const y = Math.min(121, wall + depth);
  const outfielder = x < 135 ? 'LF' : x > 265 ? 'RF' : 'CF';
  targets[outfielder] = [x, y + 12];
  const backup = outfielder === 'CF' ? (x < 200 ? 'LF' : 'RF') : 'CF';
  const [startX, startY] = fielders[backup];
  targets[backup] = [Math.round((startX * 2 + x) / 3), startY - 6];
  if (outcome !== 'HR') targets[x < 200 ? 'SS' : '2B'] = [x < 200 ? 180 : 220, 106];
  const endY = outcome === 'HR' ? wall - 9 : y;
  play.flight = `M200 247 Q200 ${endY - 35} ${x} ${endY}`;
  if (outcome === 'SF' || event.note?.includes('홈에서 아웃')) play.relay = `M${x} ${y} L200 247`;
  return play;
}

// 구단마다 고유 유니폼을 입는다. 두 팀 상의 색이 비슷하면 원정팀만 보조 유니폼으로 갈아입는다.
function colorDistance(a, b) {
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

function uniform(teamId, game) {
  const club = team(teamId);
  const kit = club.kit ?? TEAM_INFO[teamId].kit;
  if (!game || teamId === game.homeId) return kit;
  const home = team(game.homeId).kit ?? TEAM_INFO[game.homeId].kit;
  return colorDistance(kit.jersey, home.jersey) < 110 ? (club.alt ?? TEAM_INFO[teamId].alt) : kit;
}

function playerSprite(x, y, kit, role, path = '', action = '') {
  if (typeof kit === 'number') kit = uniform(kit);
  const position = path ? `class="sprite-route" style="offset-path:path('${path}')"` : `transform="translate(${x} ${y})"`;
  return `<g data-role="${role}" ${position} color="${kit.jersey}">
    <ellipse cy="2" rx="8" ry="3" fill="#102a21" opacity=".57"/>
    <g class="pixel-player ${action}">
      <path d="M-5 0v-4h2v-4h-3v-6h-2v-5h3v-6h3v-2h7v2h3v5h-2v5h3v5h-4v6h3v4h-7v-5h-3v5z" fill="#163039"/>
      <path d="M-5-19h10v5H-5z" fill="#efb989"/>
      <path d="M-5-24h10v5H-5zm10 4h4v2H5z" fill="${kit.cap}"/>
      <path d="M-5-14H5v8H-5zm-2 1h2v5h-2zm12 0h3v5H5z" fill="${kit.jersey}"/>
      <path d="M-5-12h10v1H-5zm-2 3h2v1h-2zm12 0h3v1H5z" fill="${kit.trim}"/>
      <path d="M-4-6h9v2H3v3H0v-3h-1v3h-3z" fill="${kit.pants}"/>
      ${role === 'batter' ? '<path d="M8-13h2v-4h2v-4h2v-4h2v6h-2v4h-2v4h-4z" fill="#e8bf82"/>' : ''}
    </g></g>`;
}

function runnerPath(from, to) {
  const points = basesOnField.concat([basesOnField[0]]).slice(from, to + 1);
  return points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
}

function renderField(game, event, animate) {
  const bases = event?.bases ?? game.bases;
  const offenseId = event?.offenseId ?? (game.half === 'top' ? game.awayId : game.homeId);
  const defenseId = offenseId === game.homeId ? game.awayId : game.homeId;
  const attackColor = team(offenseId).color;
  const attack = uniform(offenseId, game);
  const defense = uniform(defenseId, game);
  const isSteal = event?.outcome === 'SB' || event?.outcome === 'CS';
  const inPlay = ['1B', '2B', '3B', 'HR', 'GO', 'DP', 'FO', 'SF', 'SAC', 'BH', 'BF'].includes(event?.outcome);
  const hit = ['1B', '2B', '3B', 'HR', 'BH', 'BF'].includes(event?.outcome);
  const moving = animate && event;
  const groundOut = moving && ['GO', 'DP', 'SAC'].includes(event.outcome);
  const swing = hit || groundOut ? 'swing-motion batter-exit' : 'swing-motion';
  const before = event?.beforeBases ?? [];
  const runners = bases.map((id, i) => {
    if (!id) return '';
    const previous = before.indexOf(id) + 1;
    const base = i + 1;
    return playerSprite(...basesOnField[base], attack, 'runner', moving && previous < base ? runnerPath(previous, base) : '');
  }).join('');
  const scoring = moving && event.runs ? before.map((id, i) => id && !bases.includes(id)
    ? playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(i + 1, 4), 'runner-exit') : '').join('') : '';
  const extraRunner = moving && event.outcome === 'HR'
    ? playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(0, 4), 'runner-exit')
    : moving && event.outcome === 'CS'
      ? playerSprite(...basesOnField[event.base + 1], attack, 'caught-runner', runnerPath(event.base, event.base + 1), 'runner-exit') : '';
  const { targets, flight, relay } = defensivePlay(moving ? event : null);
  const defenders = Object.entries(fielders).map(([position, [x, y]]) => {
    const target = targets[position];
    const route = target ? `M${x} ${y} L${target[0]} ${target[1]}` : '';
    const pitching = moving && !isSteal && position === 'P';
    return playerSprite(x, y, defense, position === 'P' ? 'pitcher' : 'fielder', route, pitching ? 'pitch-motion' : '');
  }).join('');
  const contact = flight ? `<path class="ball-trail" d="${flight}"/>
    <circle class="field-ball ball-hit" r="3.5" style="offset-path:path('${flight}')"/>` : '';
  const throwBall = relay ? `<circle class="field-ball ball-throw" r="3.5" style="offset-path:path('${relay}')"/>` : '';
  const caption = event ? `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.outs ?? event.beforeOuts}아웃` : '경기 시작 전';
  return `<div class="field" data-play="${event?.outcome ?? ''}">
    <svg viewBox="0 0 400 302" role="img" aria-label="${caption}, ${bases.map((id, i) => id ? `${i + 1}루 주자 있음` : '').filter(Boolean).join(', ') || '주자 없음'}">
      <defs><pattern id="mowing" width="40" height="24" patternUnits="userSpaceOnUse"><rect width="40" height="24" fill="#2d6448"/><path d="M0 0h40v12H0z" fill="#376e4e"/></pattern></defs>
      <rect width="400" height="302" fill="#18342e"/>
      <path d="M200 270 L8 117 Q200 -86 392 117 Z" fill="url(#mowing)" stroke="#c7a879" stroke-width="4"/>
      <path d="M200 264 L72 165 Q200 42 328 165 Z" fill="#a77951"/>
      <path d="M200 240 L112 171 L200 104 L288 171 Z" fill="#32664a"/>
      <path d="M11 117 L200 254 L389 117" fill="none" stroke="#e4d5ac" stroke-width="1.5"/>
      <ellipse cx="200" cy="159" rx="16" ry="8" fill="#a77951"/>
      ${basesOnField.map(([x, y], i) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" transform="rotate(45 ${x} ${y})" fill="${i && bases[i - 1] ? '#ffd387' : '#f6e9c6'}"/>`).join('')}
      ${defenders}
      ${playerSprite(184, 253, attack, 'batter', '', moving && inPlay ? swing : '')}
      ${runners}${scoring}${extraRunner}
      ${groundOut ? playerSprite(309, 171, attack, 'out-runner', runnerPath(0, 1), 'runner-exit') : ''}
      ${moving ? `<circle class="field-ball ball-pitch" r="3.5" style="offset-path:path('M200 150 L200 247')"/>${contact}${throwBall}` : ''}
    </svg>
    <div class="field-caption">${caption}</div>
    ${moving ? scoringEffect(event, attackColor) : ''}
    ${event ? `<strong aria-hidden="true" class="field-result ${moving ? 'field-result-pop' : ''}" data-outcome="${event.outcome}">${labels[event.outcome]}${event.runs ? ` · +${event.runs}점` : ''}</strong>` : ''}
  </div>`;
}

function renderLineScore(game, current, animate = false) {
  const shownScore = current?.score ?? { [game.homeId]: 0, [game.awayId]: 0 };
  const bump = id => (animate && current?.runs && current.offenseId === id ? ` class="score-bump" style="--fx:${team(id).color}"` : '');
  return `<div class="line-score"><div class="score-team"><span>${team(game.awayId).short}</span><strong${bump(game.awayId)}>${shownScore[game.awayId]}</strong></div><span class="score-colon">:</span><div class="score-team"><span>${team(game.homeId).short}</span><strong${bump(game.homeId)}>${shownScore[game.homeId]}</strong></div></div>`;
}

// 득점·홈런 연출. 홈런은 외야 위로 불꽃과 큰 문구, 그 밖의 득점은 '+N점' 문구가 떠오른다.
function scoringEffect(event, color) {
  if (!event?.runs) return '';
  if (event.outcome === 'HR') {
    const sparks = Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg;--d:${48 + (i % 3) * 18}px;--c:${i % 2 ? color : '#ffd387'}"></i>`).join('');
    return `<div class="fx-homer" aria-hidden="true" style="--fx:${color}"><span class="fx-flash"></span><span class="fx-sparks">${sparks}</span><strong class="fx-title">${event.runs === 4 ? 'GRAND SLAM!' : 'HOME RUN!'}</strong><em class="fx-runs">+${event.runs}점</em></div>`;
  }
  return `<div class="fx-run" aria-hidden="true" style="--fx:${color}"><strong>+${event.runs}</strong><span>득점</span></div>`;
}

function renderBoxScore(game) {
  const rows = [game.awayId, game.homeId];
  const max = Math.max(...rows.map(id => game.innings[id].length));
  const inningHeads = Array.from({ length: max }, (_, i) => `<th>${i + 1}</th>`).join('');
  const scoreRows = rows.map(id => `<tr><th>${team(id).short}</th>${Array.from({ length: max }, (_, i) => `<td>${game.innings[id][i] ?? (game.innings[id][i] === null ? '–' : '')}</td>`).join('')}<td class="total">${game.score[id]}</td><td>${game.hits[id]}</td></tr>`).join('');
  const hitters = rows.map(id => `<div class="batting-group"><h3>${team(id).name}</h3><table class="batting-table"><thead><tr><th>타자</th><th>타수</th><th>안타</th><th>타점</th><th>홈런</th></tr></thead><tbody>${team(id).hitters.filter(p => game.lineups[id].includes(p.id) || game.removedHitters?.[id]?.includes(p.id)).map(p => { const s = game.batting[p.id]; return `<tr><td>${p.name}</td><td>${s.ab}</td><td>${s.h}</td><td>${s.rbi}</td><td>${s.hr}</td></tr>`; }).join('')}</tbody></table></div>`).join('');
  return `<section class="panel box-panel"><div class="panel-heading"><div><p class="eyebrow">BOX SCORE</p><h2>경기 기록</h2></div></div><div class="table-wrap"><table class="inning-table"><thead><tr><th>팀</th>${inningHeads}<th>R</th><th>H</th></tr></thead><tbody>${scoreRows}</tbody></table></div><div class="batting-grid">${hitters}</div></section>`;
}

function renderTacticReview(game) {
  const plan = game.tactics[state.teamId] ?? DEFAULT_TACTICS;
  const label = (group, value) => tacticOptions.find(item => item.group === group).choices.find(([id]) => id === value)?.[1] ?? '균형';
  const sources = game.events.map(e => e.offenseId === state.teamId ? e.battingSource : e.pitchingSource).filter(Boolean);
  const summary = ['팀', '개인', '상성', '후반', '득점권'].map(name => `${name} ${sources.filter(source => source === name).length}타석`).join(' · ');
  const decisions = game.decisions?.filter(item => item.teamId === state.teamId).length ?? 0;
  return `<section class="panel tactics-review"><div><p class="eyebrow">GAME PLAN REVIEW</p><h2>적용된 전술</h2></div><div class="review-tags"><span>타격 · ${label('batting', plan.batting)}</span><span>투구 · ${label('pitching', plan.pitching)}</span><span>후반 · ${label('late', plan.late)}</span><span>경기 중 변경 · ${decisions}회</span></div><p>${sources.length ? summary : '' }</p></section>`;
}

function renderPlays(game, batting) {
  const mine = team(state.teamId);
  if (!batting) return `<div class="steal-call"><span>다음 타자를 거르고 1루를 채웁니다.</span><button data-action="ibb">고의사구</button></div>`;
  const steals = [1, 2].map(base => {
    const chance = stealChance(game, mine, base);
    if (chance === null) return '';
    const runner = mine.hitters.find(player => player.id === game.bases[base - 1]);
    return `<div class="steal-call"><span>${runner.name} · 주력 ${runner.speed} · 도루 ${runner.steal} · 성공 확률 ${Math.round(chance * 100)}%</span><button data-action="steal" data-base="${base}">${base + 1}루 도루 지시</button></div>`;
  }).join('');
  const buntRate = buntChance(game, mine);
  const sacrifice = buntRate === null ? '' : `<div class="steal-call"><span>희생번트 · 성공 확률 ${Math.round(buntRate * 100)}% · 실패하면 선두 주자 아웃</span><button data-action="bunt">번트 지시</button></div>`;
  const ordered = game.hitAndRun === mine.id;
  const hitAndRun = hitAndRunAvailable(game, mine) ? `<div class="steal-call"><span>히트앤드런 · 다음 타석 정교 타격 · 땅볼이면 주자 진루, 삼진이면 주자 위험</span><button data-action="hit-and-run" aria-pressed="${ordered}" class="${ordered ? 'selected' : ''}">${ordered ? '지시 취소' : '히트앤드런'}</button></div>` : '';
  return steals + sacrifice + hitAndRun;
}

function renderSubstitutes(game, mine, batting, player) {
  const bench = benchPlayers(game, mine);
  if (!batting || !bench.length) return '';
  const option = p => `<option value="${p.id}">${p.name} · ${p.bench ?? p.position} · 정교 ${p.contact} / 장타 ${p.power} / 주력 ${p.speed}</option>`;
  const runners = game.bases.map((id, i) => id ? `<label>${i + 1}루 대주자 · ${mine.hitters.find(p => p.id === id).name}<select data-sub-out="${id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>` : '').join('');
  return `<div class="substitutes"><label>대타 · ${player.name} 대신<select data-sub-out="${player.id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>${runners}<p>교체된 선수는 이 경기에 다시 나올 수 없습니다.</p></div>`;
}

const PITCH_LABELS = { B: '볼', C: '루킹 스트라이크', S: '헛스윙', F: '파울', X: '인플레이' };
const rate = value => value.toFixed(3).replace(/^0/, '');

function pitchLog(event) {
  if (!event?.pitches) return '';
  let balls = 0, strikes = 0;
  const chips = [...event.pitches].map((code, i) => {
    if (code === 'B') balls++;
    if (code === 'C' || code === 'S' || (code === 'F' && strikes < 2)) strikes++;
    return `<span class="pitch pitch-${code}" title="${i + 1}구 ${PITCH_LABELS[code]}">${i + 1}구 ${PITCH_LABELS[code]}</span>`;
  }).join('');
  return `<div class="pitch-log" aria-label="투구 기록">${chips}<small>${event.pitches.length}구 · 최종 ${Math.min(balls, 4)}볼 ${Math.min(strikes, 3)}스트라이크</small></div>`;
}

function matchupLine(hitter, pitcher, batting, pitching) {
  const { score, grade } = matchup(hitter, pitcher);
  const line = expectedLine(hitter, pitcher, batting, pitching);
  return `<p class="matchup-line"><b class="grade-${score >= 8 ? 'hitter' : score <= -8 ? 'pitcher' : 'even'}">상성 · ${grade} (${score > 0 ? '+' : ''}${score})</b> · ${hitter.hand === pitcher.hand ? '같은 손' : '반대 손'} 대결 · 예상 출루율 ${rate(line.obp)} · 피안타율 ${rate(line.avg)} · 삼진율 ${Math.round(line.k * 100)}%</p>`;
}

function renderLiveControls(game) {
  if (game.finished) return '';
  const mine = team(state.teamId);
  const plan = game.tactics[mine.id] ?? DEFAULT_TACTICS;
  const current = game.pitcherIds[mine.id];
  const batting = (game.half === 'top' ? game.awayId : game.homeId) === mine.id;
  const player = batting
    ? mine.hitters.find(p => p.id === game.lineups[mine.id][game.cursor[mine.id] % 9])
    : mine.pitchers.find(p => p.id === current);
  const other = team(mine.id === game.homeId ? game.awayId : game.homeId);
  const rival = batting ? nextPitcher(game, other)
    : other.hitters.find(p => p.id === game.lineups[other.id][game.cursor[other.id] % 9]);
  const next = resolvePlan(game, mine.id, player, batting ? 'batting' : 'pitching', rival);
  const instruction = tacticOptions[batting ? 0 : 1].choices.find(([value]) => value === next.value)[1];
  return `<div class="live-controls"><h3>벤치 지시</h3>${game.pauseReason ? `<div class="pause-hint">${game.pauseReason}</div>` : ''}${renderPlays(game, batting)}${renderSubstitutes(game, mine, batting, player)}
    <div class="next-order"><strong>${player.name} ${moraleBadge(player)} · ${batting ? '타격' : '투구'} ${batting && game.hitAndRun === mine.id ? '히트앤드런' : instruction}</strong> (${batting && game.hitAndRun === mine.id ? '작전' : next.source})
    <p>상대 ${rival.name} · ${handLabel(rival)} · 상성 능력치 ${player[rival.hand]} 대 ${rival[player.hand]}</p>
    ${batting ? matchupLine(player, rival, next.value, (game.tactics[other.id] ?? DEFAULT_TACTICS).pitching) : matchupLine(rival, player, (game.tactics[other.id] ?? DEFAULT_TACTICS).batting, next.value)}
    ${playerPlan(player, plan, true)}</div><label for="live-pitcher">마운드 · ${game.pitchCount?.[current] ?? 0}구 · ${game.pitcherFaced[current]}타자 상대 / 피로 기준 ${Math.max(0, fatigueLimit(mine.pitchers.find(p => p.id === current), game.load))}타자</label><select id="live-pitcher">${mine.pitchers.map(p => `<option value="${p.id}" ${p.id === current ? 'selected' : ''} ${game.removedPitchers[mine.id].includes(p.id) ? 'disabled' : ''}>${p.name} · 구위 ${p.stuff} / 제구 ${p.control}${game.removedPitchers[mine.id].includes(p.id) ? ' · 교체됨' : ' · ' + readiness(p, game.load)}</option>`).join('')}</select>${tacticOptions.map(group => `<div class="live-tactic"><span>${group.title}</span><div>${group.choices.map(([value, label]) => `<button data-action="live-tactic" data-group="${group.group}" data-value="${value}" class="${plan[group.group] === value ? 'selected' : ''}" aria-pressed="${plan[group.group] === value}">${label}</button>`).join('')}</div></div>`).join('')}<p>변경한 지시는 다음 타석부터 적용됩니다.</p></div>`;
}

function moraleChangesPanel(game) {
  const all = game.moraleChanges ?? [];
  if (!all.length) return '';
  const players = team(state.teamId).hitters.length + team(state.teamId).pitchers.length;
  const average = Math.round(all.reduce((sum, c) => sum + c.delta, 0) / players * 10) / 10;
  const personal = all.filter(c => c.reasons.some(r => r !== '승리' && r !== '패배'))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 8);
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">DRESSING ROOM</p><h2>사기 변화</h2></div><span class="subtle">선수단 평균 ${average > 0 ? '+' : ''}${average}</span></div>
    ${personal.map(c => `<div class="recent-row"><strong>${c.name}</strong><em class="${c.delta > 0 ? 'win' : ''}">${c.delta > 0 ? '+' : ''}${c.delta} · ${c.reasons.filter(r => r !== '승리' && r !== '패배').join(', ')}</em></div>`).join('') || '<p class="empty">개인 사유로 사기가 크게 바뀐 선수는 없습니다.</p>'}</section>`;
}

function renderGame(animate) {
  const game = state.currentGame;
  const event = game.events.at(-1) ?? null;
  const ended = game.finished;
  const offense = team(game.half === 'top' ? game.awayId : game.homeId);
  const nextBatterId = game.lineups?.[offense.id]?.[(game.cursor?.[offense.id] ?? 0) % 9];
  const nextBatter = offense.hitters.find(player => player.id === nextBatterId);
  const nextSituation = !ended && nextBatter ? `다음 · ${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃 · ${nextBatter.name} 타석` : '';
  const mine = team(state.teamId);
  const progress = ended ? 100 : Math.min(98, Math.round(((game.inning - 1 + (game.half === 'bottom' ? 0.5 : 0)) / 9) * 100));
  return `<div class="shell"><header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="home">← 구단 화면</button></div><span class="top-meta">SEASON ${String(state.season).padStart(2, '0')} <span class="divider">/</span> ${game.postseason ? `POSTSEASON ${game.postseason === 'semi' ? 'SEMIFINAL' : 'FINAL'}` : `GAME ${state.round}`}</span></header>
    <main><div class="game-top"><div><p class="eyebrow">LIVE MATCH CENTER</p><h1>${team(game.awayId).short} <span>vs</span> ${team(game.homeId).short}</h1></div><span class="game-status">${ended ? 'FINAL' : 'IN PROGRESS'}</span></div>
    <div class="game-grid"><section class="panel watch-panel">${renderLineScore(game, event, animate)}${renderField(game, event, animate)}<div class="play-call"><span>${event ? event.runnerName ?? `${event.batterName} · ${event.pitcherName} 상대` : '플레이 버튼을 눌러 경기를 관전하세요.'}</span><strong>${event ? `${labels[event.outcome]}${event.runs ? ` · ${event.runs}득점` : ''}` : 'PLAY BALL'}</strong>${event?.note ? `<span>${event.hitAndRun ? '히트앤드런 · ' : ''}${event.note}</span>` : ''}${pitchLog(event)}${nextSituation ? `<span>${nextSituation}</span>` : ''}</div><div class="watch-controls"><button data-action="step" ${ended ? 'disabled' : ''}>다음 타석 ›</button><button data-action="auto" ${ended ? 'disabled' : ''}>${timer ? '일시정지' : '자동 관전 ▶'}</button><button data-action="decision" ${ended ? 'disabled' : ''}>승부처로 ›</button><button data-action="skip" ${ended ? 'disabled' : ''}>결과 바로 보기 »</button></div><div class="speed-controls" role="group" aria-label="자동 관전 속도"><span>자동 관전 속도</span>${SPEEDS.map(v => `<button data-action="speed" data-value="${v}" class="${state.speed === v ? 'selected' : ''}" aria-pressed="${state.speed === v}">${v}x</button>`).join('')}</div><div class="progress"><div style="width:${progress}%"></div></div></section>
    <aside class="panel game-side">${renderLiveControls(game)}${ended ? `<div class="result-callout"><span>${game.winnerId === null ? '무승부' : game.winnerId === mine.id ? '승리' : '패배'}</span><strong>${team(game.awayId).short} ${game.score[game.awayId]} : ${game.score[game.homeId]} ${team(game.homeId).short}</strong></div><button class="primary" data-action="continue">${game.postseason ? '포스트시즌으로 →' : state.round === schedule.length ? '시즌 결과 보기 →' : '다음 경기 준비 →'}</button>` : ''}<p class="eyebrow">MATCH FEED</p><h2>주요 장면</h2><div class="feed">${game.events.filter(e => e.runs || e.runnerName).slice(-7).reverse().map(e => `<div class="feed-item"><small>${e.inning}회 ${e.half === 'top' ? '초' : '말'}</small><strong>${e.runnerName ?? e.batterName} ${labels[e.outcome]}</strong><span>${e.runs ? `${e.runs}득점` : ''}</span></div>`).join('') || '<p class="empty">경기가 시작되면 주요 장면이 여기에 표시됩니다.</p>'}</div></aside></div>${ended ? `${moraleChangesPanel(game)}${renderTacticReview(game)}${renderBoxScore(game)}` : ''}</main><footer class="foot">경기 장면과 기록표는 동일한 시뮬레이션 결과를 사용합니다.</footer></div>`;
}

// 화면 경로: intro·clubs(구단 선택 전), game(경기), 그 밖에는 구단 메뉴 이름. 주소 해시와 브라우저 기록에 맞춘다.
let currentRoute = null;
let navDepth = 0;
let fromHistory = false;

function routeOf() {
  if (state.teamId === null) {
    if (state.pickStep === 'club' && teams[state.pickClubId]) return `club-${state.pickClubId}`;
    return state.pickStep === 'clubs' ? 'clubs' : 'intro';
  }
  if (state.currentGame && !state.gameHidden) return 'game';
  return VIEWS.some(([id]) => id === state.view) ? state.view : 'home';
}

function applyRoute(route) {
  if (state.teamId === null) {
    const club = /^club-(\d+)$/.exec(route);
    if (club && teams[Number(club[1])]) { state.pickStep = 'club'; state.pickClubId = Number(club[1]); return; }
    state.pickStep = route === 'clubs' ? 'clubs' : 'intro';
    return;
  }
  if (route === 'game') { if (state.currentGame) state.gameHidden = false; return; }
  if (!VIEWS.some(([id]) => id === route)) route = 'home';
  if (state.currentGame) { stop(); state.gameHidden = true; }
  state.view = route;
}

function navigate(route) {
  applyRoute(route);
  persist();
  render();
  window.scrollTo?.(0, 0);
}

function syncHistory() {
  const route = routeOf();
  if (route === currentRoute) return;
  const history = window.history;
  if (currentRoute === null || fromHistory) history?.replaceState?.(null, '', `#${route}`);
  else { history?.pushState?.(null, '', `#${route}`); navDepth++; }
  currentRoute = route;
}

function render(animate = false) {
  document.getElementById('app').innerHTML = state.teamId === null ? renderPicker() : state.currentGame && !state.gameHidden ? renderGame(animate) : renderDashboard();
  syncHistory();
  document.querySelector?.('.side-nav .selected')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
}

window.addEventListener?.('popstate', () => {
  const route = (window.location?.hash ?? '').replace('#', '');
  navDepth = Math.max(0, navDepth - 1);
  fromHistory = true;
  applyRoute(route);
  persist();
  render();
  fromHistory = false;
});

document.getElementById('app').addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (action === 'select') selectTeam(Number(button.dataset.id));
  if (action === 'preview') navigate(`club-${button.dataset.id}`);
  if (action === 'guest-start') navigate('clubs');
  if (action === 'nav') navigate(button.dataset.to);
  if (action === 'back') { if (navDepth > 0 && window.history?.back) window.history.back(); else navigate('home'); }
  if (action === 'move') {
    const from = Number(button.dataset.from), to = Number(button.dataset.to);
    [state.lineup[from], state.lineup[to]] = [state.lineup[to], state.lineup[from]];
    persist(); render();
  }
  if (action === 'tactic') { state.tactics[button.dataset.group] = button.dataset.value; persist(); render(); }
  if (action === 'next-season') startNextSeason();
  if (action === 'postseason') playPostseason();
  if (action === 'view') navigate(button.dataset.view);
  if (action === 'offer' || action === 'offer-all') {
    const mine = team(state.teamId);
    const targets = action === 'offer' ? pendingContracts(mine).filter(p => p.id === button.dataset.id) : pendingContracts(mine);
    const random = rng(6100 + state.season * 31 + pendingContracts(mine).length);
    for (const p of targets) negotiate(p, button.dataset.kind, random);
    persist(); render();
  }
  if (action === 'talk') {
    const p = [...team(state.teamId).hitters, ...team(state.teamId).pitchers].find(x => x.id === button.dataset.id);
    const result = talk(p, rng(6500 + state.season * 31 + state.round * 7 + p.name.length));
    state.moraleMessage = result === null ? '' : result ? `${p.name}이(가) 마음을 돌렸습니다.` : `${p.name}이(가) 설득되지 않았습니다.`;
    persist(); render();
  }
  if (action === 'promise') {
    const p = [...team(state.teamId).hitters, ...team(state.teamId).pitchers].find(x => x.id === button.dataset.id);
    state.moraleMessage = makePromise(p) ? `${p.name}에게 다음 5경기 중 4경기 출전을 약속했습니다.` : '';
    persist(); render();
  }
  if (action === 'sell') {
    const result = sellPlayer(state.market, teams, team(state.teamId), button.dataset.id);
    state.moraleMessage = result.message;
    if (result.ok) {
      state.lineup = state.lineup.map(id => id === result.outId ? result.inId : id);
      if (state.pitcherId === result.outId) state.pitcherId = result.inId;
      delete state.tactics.orders?.[result.outId];
    }
    persist(); render();
  }
  if (action === 'acquire') {
    const mine = team(state.teamId);
    const target = [...state.market.freeAgents, ...teams.flatMap(c => [...c.hitters, ...c.pitchers])].find(p => p.id === button.dataset.id);
    const group = groupOf(target);
    const releaseId = state.marketRelease[group] ?? mine[group].reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b)).id;
    const result = acquire(state.market, teams, mine, target.id, releaseId);
    state.marketMessage = result.message;
    if (result.ok) {
      state.lineup = state.lineup.map(id => id === result.outId ? result.inId : id);
      if (state.pitcherId === result.outId) state.pitcherId = result.inId;
      delete state.tactics.orders?.[result.outId];
      delete state.marketRelease[group];
    }
    persist(); render();
  }
  if (action === 'play') playRound();
  if (action === 'step') advanceGame();
  const game = state.currentGame;
  const play = {
    steal: () => steal(game, team(state.teamId), Number(button.dataset.base ?? 1)),
    bunt: () => bunt(game, team(game.homeId), team(game.awayId)),
    ibb: () => intentionalWalk(game, team(game.homeId), team(game.awayId), state.teamId)
  }[action];
  if (game && play && play()) {
    stop();
    game.pauseReason = '';
    reportGame();
    persist();
    render(true);
  }
  if (action === 'hit-and-run' && game) {
    stop();
    orderHitAndRun(game, team(state.teamId), game.hitAndRun !== state.teamId);
    persist(); render();
  }
  if (action === 'speed') {
    state.speed = Number(button.dataset.value);
    if (timer) startAuto();
    persist(); render();
  }
  if (action === 'decision') { stop(); advanceGame('decision'); }
  if (action === 'skip') { stop(); advanceGame('finish'); }
  if (action === 'auto') {
    if (timer) { stop(); render(); }
    else { startAuto(); render(); }
  }
  if (action === 'live-tactic') { stop(); changeTactic(state.currentGame, state.teamId, button.dataset.group, button.dataset.value); persist(); render(); }
  if (action === 'continue') { stop(); state.currentGame = null; state.gameHidden = false; state.view = 'home'; persist(); render(); }
  if (action === 'reset' && window.confirm('현재 구단과 지난 시즌 기록을 모두 지우고 새로 시작할까요?')) {
    stop();
    localStorage.setItem(key, JSON.stringify({ ...freshLeague(), cup: state.cup }));
    window.location.reload();
  }
});

document.getElementById('app').addEventListener('change', (e) => {
  const { player, order } = e.target.dataset ?? {};
  if (player && order) {
    stop();
    const game = state.currentGame;
    const plan = game ? game.tactics[state.teamId] : state.tactics;
    plan.orders ??= {};
    plan.orders[player] ??= {};
    if (e.target.value) plan.orders[player][order] = e.target.value;
    else delete plan.orders[player][order];
    if (game) game.decisions.push({ afterEvent: game.events.length, teamId: state.teamId, kind: order, player, value: e.target.value });
    persist();
    if (game) render();
  }
  if (e.target.dataset?.bench && e.target.value !== '') {
    state.lineup[Number(e.target.value)] = e.target.dataset.bench;
    persist(); render();
  }
  if (e.target.dataset?.subOut && e.target.value) {
    stop();
    substitute(state.currentGame, team(state.teamId), e.target.dataset.subOut, e.target.value);
    persist(); render();
  }
  if (e.target.dataset?.releaseGroup) { state.marketRelease[e.target.dataset.releaseGroup] = e.target.value; persist(); }
  if (e.target.name === 'starter') { state.pitcherId = e.target.value; persist(); render(); }
  if (e.target.id === 'live-pitcher') { stop(); changePitcher(state.currentGame, team(state.teamId), e.target.value); persist(); render(); }
});


render();
