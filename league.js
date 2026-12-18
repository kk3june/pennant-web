import { ROSTER, rosterProblem, rosterSize, rotationOf } from './roster.js';
import { gameDate } from './calendar.js';
import { traitOf, traitShift } from './traits.js';
import { DEFAULT_TRAINING, trainRound } from './training.js';
import { alignDefense, positionOf } from './fielding.js';
import { pendingContracts, startNegotiation } from './contract.js';
import { DEFAULT_SEASON_LENGTH, SEASON_LENGTHS, developPlayers, makeFreeAgents, rng, teamRatings } from './data.js';
import { money } from './format.js';
import { cpuSignings, payroll, renewSalaries, settleFinances } from './market.js';
import { recordGameIncome } from './finance.js';
import { applyGameMorale, feudRound } from './morale.js';
import { autoMentors, cleanRelations } from './relations.js';
import { closeListings, ensureOffers, marketTick } from './transfer.js';
import { expandLeague, freshLeague } from './save.js';
import { benchPlayers, createGame, fatigueLimit, finishGame, secondBaseStealChance, simulateGame, stepGame } from './sim.js';
import { archiveSeason, batch, flushArchive, persist, schedule, setSeasonLength, state, team, teams } from './store.js';
import { buildSeasonArchive } from './archive.js';
import { available, passDay, rolesInGame } from './condition.js';
import { INSIGHT_KEYS } from './insights.js';

export const GOALS = {
  winrate: { text: '5할 승률 이상', check: rec => rec.w >= rec.l },
  postseason: { text: '포스트시즌 진출 (4위 이내)', check: (rec, rank) => rank <= 4 },
  final: { text: '결승 진출', check: (rec, rank, finish) => finish === '우승' || finish === '준우승' },
  champion: { text: '포스트시즌 우승', check: (rec, rank, finish) => finish === '우승' }
};

export function nextGoal(last) {
  if (!last) return 'postseason';
  if (last.finish === '우승') return 'champion';
  if (last.rank <= 2 || last.finish === '준우승') return 'final';
  if (last.rank >= 6) return 'winrate';
  return 'postseason';
}

state.goal ??= nextGoal(state.history[0]);

// number: 경기 번호(1부터). 홈 구단의 관중·굿즈 수입도 여기서 쌓는다(finance.js).
export function updateStandings(game, number) {
  recordPlayers(game);
  recordGameIncome(team(game.homeId), team(game.awayId), game,
    { season: state.season, gamesPerTeam: schedule.length, weekday: gameDate(state.season, number, schedule.length).weekday, standings: state.standings });
  const home = state.standings[game.homeId];
  const away = state.standings[game.awayId];
  home.runs += game.score[game.homeId];
  home.allowed += game.score[game.awayId];
  away.runs += game.score[game.awayId];
  away.allowed += game.score[game.homeId];
  if (game.winnerId === null) { home.t++; away.t++; }
  else { state.standings[game.winnerId].w++; state.standings[game.winnerId === game.homeId ? game.awayId : game.homeId].l++; }
}

export function starterFor(club) {
  if (club.id === state.teamId) return club.pitchers.find(p => p.id === state.pitcherId);
  const staff = rotationOf(club).filter(available);
  const pool = staff.length ? staff : club.pitchers.filter(available);
  const rotation = pool.map((_, i) => pool[(state.round + i) % pool.length]);
  return rotation.find(p => !state.load[p.id]) ?? rotation[0] ?? club.pitchers[0];
}

// 경기일 하루의 몸 상태: 두 구단 선수의 컨디션·부상·결장 일수(condition.js). 내 구단 소식은 injuryLog에 남긴다.
function trainingBody() {
  const plan = state.training ?? {};
  return (plan.intensity === 'hard' ? -1 : plan.intensity === 'light' ? 1 : 0) + (plan.team === 'rest' ? 2 : 0);
}
export function passBodyDay(game) {
  for (const club of [team(game.homeId), team(game.awayId)]) {
    const mine = club.id === state.teamId;
    const { injured, healed } = passDay(club, rolesInGame(game, club), rng(9100 + state.season * 1000 + state.round * 13 + club.id), mine ? trainingBody() : 0);
    if (!mine) continue;
    state.injuryLog ??= [];
    for (const i of injured) { state.injuryLog.unshift({ kind: 'injury', round: state.round, ...i }); learnInsight(i.id, 'durability'); }
    for (const h of healed) state.injuryLog.unshift({ kind: 'healed', round: state.round, ...h });
    state.injuryLog = state.injuryLog.slice(0, 20);
  }
}

// 경기 전: 내 라인업의 다친 타자는 같은 포지션(없으면 가장 나은) 후보로, 다친 선발은 다음 로테이션 투수로 바꾼다.
// 바꿔 넣은 기록(injuryCover: 다친 선수 → 대신 나간 선수)을 남겨, 다 나으면 원래 자리로 되돌린다
// (그 사이 사용자가 라인업을 바꿔 대신 나간 선수가 빠졌으면 되돌리지 않는다).
export function coverInjuries() {
  const mine = team(state.teamId);
  const notes = [];
  state.lineupNote = '';
  state.injuryCover ??= {};
  for (const [hurtId, subId] of Object.entries(state.injuryCover)) {
    const p = mine.hitters.find(h => h.id === hurtId);
    if (p && !available(p)) continue;
    const slot = state.lineup.indexOf(subId);
    if (p && slot >= 0 && !state.lineup.includes(hurtId)) { state.lineup[slot] = hurtId; notes.push(`${p.name} 복귀`); }
    delete state.injuryCover[hurtId];
  }
  state.lineup = state.lineup.map(id => {
    const p = mine.hitters.find(h => h.id === id);
    if (!p || available(p)) return id;
    const bench = mine.hitters.filter(h => available(h) && !state.lineup.includes(h.id));
    const sub = bench.find(h => h.position === p.position) ?? [...bench].sort((a, b) => b.contact + b.power - a.contact - a.power)[0];
    if (!sub) return id;
    notes.push(`${p.name} 대신 ${sub.name}`);
    state.injuryCover[p.id] = sub.id;
    return sub.id;
  });
  const starter = mine.pitchers.find(p => p.id === state.pitcherId);
  if (!starter || !available(starter)) {
    const next = rotationOf(mine).find(p => available(p) && p.id !== state.pitcherId) ?? mine.pitchers.find(available);
    if (next) { notes.push(`선발 ${starter?.name ?? ''} 대신 ${next.name}`); state.pitcherId = next.id; }
  }
  if (notes.length) state.lineupNote = `부상 때문에 라인업을 바꿈: ${notes.join(', ')}`;
}

export function recordPlayers(game) {
  // 타자: 경기(타석에 서거나 도루한 경기), 타수·안타·2루타·3루타·홈런·타점·볼넷·삼진·도루
  for (const [id, line] of Object.entries(game.batting)) {
    const total = state.stats[id] ??= { ab: 0, h: 0, hr: 0, rbi: 0 };
    if (line.ab || line.bb || line.sb) total.g = (total.g ?? 0) + 1;
    for (const key of ['ab', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'so', 'sb']) total[key] = (total[key] ?? 0) + (line[key] ?? 0);
  }
  for (const [id, faced] of Object.entries(game.pitcherFaced)) {
    const total = state.stats[id] ??= { games: 0, faced: 0, k: 0 };
    if (faced) total.games++;
    total.faced += faced;
  }
  for (const [id, n] of Object.entries(game.fieldErrors ?? {})) { const total = state.stats[id] ??= { ab: 0, h: 0, hr: 0, rbi: 0 }; total.e = (total.e ?? 0) + n; }
  applyLoad(game);
  if (game.pitching) {
    for (const [id, line] of Object.entries(game.pitching)) {
      const total = state.stats[id];
      for (const key of ['outs', 'r', 'er', 'h', 'bb', 'hr', 'k']) total[key] = (total[key] ?? 0) + line[key];
    }
  } else {
    // 투수 기록 집계 전에 시작한 경기: 탈삼진만 이벤트에서 센다.
    for (const event of game.events) if (event.outcome === 'K') state.stats[event.pitcherId].k++;
  }
}

// 투수 피로: 나온 투수는 상대한 타자 수에 몸 풀기 몫(APPEARANCE_LOAD)을 더해 쌓이고, 모두 경기마다 9씩 회복한다.
// 선발(타자 25명 안팎)은 나흘쯤 쉬어야 풀리고, 구원 투수는 이틀 연투하면 지쳐(RELIEF_TIRED 이상) 하루 쉰다.
export const APPEARANCE_LOAD = 10;
export function applyLoad(game) {
  for (const [id, faced] of Object.entries(game.pitcherFaced)) {
    state.load[id] = Math.min(24, Math.max(0, (state.load[id] ?? 0) + (faced ? faced + APPEARANCE_LOAD : 0) - 9));
  }
}

// 정규시즌 1~4위가 단판 4강(1-4, 2-3)과 결승을 치른다. 비기면 정규시즌 상위 팀이 올라간다.
export function postseasonPairs() {
  const ps = state.postseason;
  const bySeed = pair => pair.sort((a, b) => ps.seeds.indexOf(a) - ps.seeds.indexOf(b));
  if (ps.stage === 'semi') return [[ps.seeds[0], ps.seeds[3]], [ps.seeds[1], ps.seeds[2]]];
  if (ps.stage === 'final') return [bySeed(ps.games.filter(g => g.stage === 'semi').map(g => g.winnerId))];
  return [];
}

export function recordPostseason(game) {
  applyLoad(game);
  const ps = state.postseason;
  const higher = ps.seeds.indexOf(game.homeId) < ps.seeds.indexOf(game.awayId) ? game.homeId : game.awayId;
  ps.games.push({ stage: ps.stage, homeId: game.homeId, awayId: game.awayId, homeScore: game.score[game.homeId], awayScore: game.score[game.awayId], winnerId: game.winnerId ?? higher });
}

export function postseasonFinish(id) {
  const ps = state.postseason;
  if (!ps?.seeds.includes(id)) return '진출 실패';
  if (ps.champion === id) return '우승';
  if (ps.games.some(g => g.stage === 'final' && (g.homeId === id || g.awayId === id))) return ps.stage === 'done' ? '준우승' : '결승';
  return '4강';
}

export function advancePostseason() {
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

export function playPostseason() {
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
      managedTeamId: isMine ? state.teamId : null,
      positions: isMine ? { [state.teamId]: state.positions ?? {} } : {},
      month: 10
    };
    if (isMine) {
      state.currentGame = createGame(team(homeId), team(awayId), options);
      state.currentGame.postseason = ps.stage;
      state.gameHidden = false;
    } else { const game = simulateGame(team(homeId), team(awayId), options); recordPostseason(game); passBodyDay(game); }
  }
  if (!state.currentGame) advancePostseason();
  persist();
}

export function startNextSeason() {
  if (state.currentGame || state.round !== schedule.length || state.postseason?.stage !== 'done') return;
  // 시즌 기록은 나이·능력치가 바뀌고 기록을 비우기 전에 묶어 둔다.
  archiveSeason(buildSeasonArchive(state, teams));
  const rows = rankRows();
  const ps = state.postseason;
  state.history.unshift({ season: state.season, rank: rows.findIndex(t => t.id === state.teamId) + 1,
    champion: ps.champion, finish: postseasonFinish(state.teamId), goal: ps.goal.id, achieved: ps.goal.achieved, ...state.standings[state.teamId] });
  settleFinances(teams, id => rows.findIndex(t => t.id === id) + 1, postseasonFinish, rng(8800 + state.season), state.season, schedule.length);
  state.season++;
  const changes = developPlayers(teams, state.stats, state.season, 7000 + state.season * 131, { boostTeamId: ps.goal.achieved ? state.teamId : null, seasonGames: schedule.length, trained: true });
  // 예전 8구단 리그는 새 시즌에 새 구단이 합류한다.
  const joined = expandLeague(state) ? teams.slice(8).map(club => club.name) : [];
  state.postseason = null;
  state.goal = nextGoal(state.history[0]);
  for (const change of changes.filter(c => c.kind === 'retire' && c.teamId === state.teamId)) {
    state.lineup = state.lineup.map(id => id === change.id ? change.replacedBy : id);
    delete state.tactics.orders?.[change.id];
  }
  state.offseason = { season: state.season, changes: changes.filter(c => c.teamId === state.teamId), ...(joined.length ? { joined } : {}) };
  renewSalaries(teams.filter(c => c.id !== state.teamId));
  startNegotiation(team(state.teamId), state.stats, schedule.length);
  // 연봉 협상에서 부르는 값으로 선수의 연봉 성향을 알게 된다.
  for (const p of [...team(state.teamId).hitters, ...team(state.teamId).pitchers]) if (p.contract) learnInsight(p.id, 'greed');
  state.market = { season: state.season, freeAgents: makeFreeAgents(state.season), log: [] };
  cpuSignings(state.market, teams, state.teamId);
  state.marketMessage = '';
  delete state.quickReport;
  state.view = 'home';
  // 일정은 구단 수와 시즌 길이로 다시 만든다(확장으로 구단 수가 바뀌었을 수 있다).
  setSeasonLength(state.nextSeasonLength ?? (SEASON_LENGTHS.includes(state.seasonLength) ? state.seasonLength : DEFAULT_SEASON_LENGTH));
  delete state.nextSeasonLength;
  state.round = 0;
  state.trackedFrom = 1;
  state.load = {};
  state.stats = {};
  state.results = [];
  state.training ??= structuredClone(DEFAULT_TRAINING);
  state.training.gains = [];
  const alive = new Set(teams.flatMap(c => [...c.hitters, ...c.pitchers]).map(p => p.id));
  for (const id of Object.keys(state.training.progress)) if (!alive.has(id)) delete state.training.progress[id];
  for (const id of Object.keys(state.training.focus)) if (!alive.has(id)) delete state.training.focus[id];
  state.relationLog = [];
  startPreseason();
  state.monthly = {};
  state.monthReports = [];
  state.monthReport = null;
  state.monthStartRank = null;
  state.standings = freshLeague().standings;
  state.pitcherId = team(state.teamId).pitchers[0].id;
  persist();
  flushArchive();
}

// 프리시즌: 팀을 고른 뒤와 매 오프시즌 뒤, 개막전 전에 거치는 준비 단계(state.preseason = { season, owner, roster, lineup, exhibitions }).
// 필수: 구단주 면담 → 선수단 확정(28명 규정·운영재정 안) → 연봉 협상 → 라인업·로테이션 확정. 시범경기는 선택이며 기록에 남지 않는다.
export const EXHIBITIONS = 3;
export function preseasonSteps() {
  const ps = state.preseason;
  if (!ps || ps.season !== state.season || state.round !== 0) return null;
  const mine = team(state.teamId);
  const pending = pendingContracts(mine).length;
  const problem = rosterProblem(mine) || (payroll(mine) > mine.finance.operating ? `연봉 총액이 운영재정을 넘습니다` : '');
  return [
    { id: 'owner', label: '구단주 면담', view: 'club', done: Boolean(ps.owner), required: true, note: ps.owner ? `목표 · ${GOALS[state.goal].text}` : '시즌 목표와 예산을 듣습니다' },
    { id: 'roster', label: '선수단 확정', view: 'market', done: Boolean(ps.roster) && !problem, required: true, note: problem || `${rosterSize(mine)}/${ROSTER.total}명 · 영입·방출로 선수단을 꾸립니다` },
    { id: 'contracts', label: '연봉 협상', view: 'contracts', done: !pending, required: true, note: pending ? `남은 선수 ${pending}명` : state.season === 1 ? '첫 시즌은 계약이 끝나 있습니다' : '모두 마쳤습니다' },
    { id: 'lineup', label: '라인업·로테이션 확정', view: 'squad', done: Boolean(ps.lineup), required: true, note: '타순·수비 위치·선발 순서를 정합니다' },
    { id: 'exhibition', label: '시범경기', view: 'home', done: (ps.exhibitions?.length ?? 0) > 0, required: false, note: `${ps.exhibitions?.length ?? 0}/${EXHIBITIONS}경기 · 선택 · 기록에 남지 않습니다` }
  ];
}
export const preseasonReady = () => (preseasonSteps() ?? []).every(step => step.done || !step.required);

export function startPreseason() { state.preseason = { season: state.season, exhibitions: [] }; }

// 프리시즌 단계 표시: owner·roster·lineup. 선수단은 규정에 맞아야 확정된다.
export function completePreseason(step) {
  const ps = state.preseason;
  if (!ps || ps.season !== state.season) return false;
  if (step === 'roster' && (rosterProblem(team(state.teamId)) || payroll(team(state.teamId)) > team(state.teamId).finance.operating)) return false;
  ps[step] = true;
  return true;
}

// 시범경기: 다른 구단과 한 경기를 결과만 낸다. 순위·기록·피로·부상에는 남지 않는다.
export function playExhibition() {
  const ps = state.preseason;
  if (!preseasonSteps() || (ps.exhibitions ??= []).length >= EXHIBITIONS) return null;
  const mine = team(state.teamId);
  const others = teams.filter(c => c.id !== mine.id);
  const opponent = others[(state.season * 7 + ps.exhibitions.length * 3) % others.length];
  const home = ps.exhibitions.length % 2 === 0;
  const [h, a] = home ? [mine, opponent] : [opponent, mine];
  const game = simulateGame(structuredClone(h), structuredClone(a), {
    seed: 70000 + state.season * 100 + ps.exhibitions.length,
    pitchers: { [h.id]: starterFor(h).id, [a.id]: starterFor(a).id },
    lineups: { [mine.id]: state.lineup }, tactics: { [mine.id]: state.tactics }, positions: { [mine.id]: state.positions ?? {} }
  });
  const lines = Object.entries(game.batting).filter(([id]) => mine.hitters.some(p => p.id === id)).sort((x, y) => (y[1].h * 2 + (y[1].hr ?? 0) * 3) - (x[1].h * 2 + (x[1].hr ?? 0) * 3));
  const star = lines[0] && mine.hitters.find(p => p.id === lines[0][0]);
  const result = { opponentId: opponent.id, home, mine: game.score[mine.id], theirs: game.score[opponent.id], star: star ? `${star.name} ${lines[0][1].ab}타수 ${lines[0][1].h}안타${lines[0][1].hr ? ` ${lines[0][1].hr}홈런` : ''}` : '' };
  ps.exhibitions.push(result);
  return result;
}

export function seasonBlocker() {
  if (state.round !== 0) return '';
  const mine = team(state.teamId);
  const pending = pendingContracts(mine).length;
  if (pending) return `연봉 협상이 남은 선수 ${pending}명`;
  const roster = rosterProblem(mine);
  if (roster) return roster;
  if (payroll(mine) > mine.finance.operating) return `연봉 총액 ${money(payroll(mine))}이 운영재정 ${money(mine.finance.operating)}을 넘습니다`;
  if (!preseasonReady()) return `개막 준비가 남았습니다 · ${preseasonSteps().filter(s => s.required && !s.done).map(s => s.label).join(' · ')}`;
  return '';
}

export function playRound() {
  if (state.round >= schedule.length || state.currentGame || seasonBlocker()) return;
  coverInjuries();
  const roundPairs = schedule[state.round];
  for (const [homeId, awayId] of roundPairs) {
    const isMine = homeId === state.teamId || awayId === state.teamId;
    const options = {
      seed: 5000 + (state.season - 1) * 10000 + state.round * 97 + homeId * 11 + awayId,
      load: state.load,
      pitchers: { [homeId]: starterFor(team(homeId)).id, [awayId]: starterFor(team(awayId)).id },
      lineups: isMine ? { [state.teamId]: state.lineup } : {},
      tactics: isMine ? { [state.teamId]: state.tactics } : {},
      managedTeamId: isMine ? state.teamId : null,
      positions: isMine ? { [state.teamId]: state.positions ?? {} } : {},
      month: gameDate(state.season, state.round + 1, schedule.length).month
    };
    if (isMine) { state.currentGame = createGame(team(homeId), team(awayId), options); state.gameHidden = false; }
    else { const game = simulateGame(team(homeId), team(awayId), options); updateStandings(game, state.round + 1); passBodyDay(game); }
  }
  state.round++;
  runTraining();
  marketDay();
  persist();
}

// 한꺼번에 진행: 내 경기도 결과만 내며 여러 경기를 치르고, 끝날 때 한 번만 저장한다.
// until: week(7일), month(그달 결산까지), decision(판단할 일이 생길 때까지, 월간 결산은 지나친다).
// 어느 방식이든 판단할 일이 생기면 멈춘다: 새 이적 제안, 선수의 새 이적 요청, 이적 마감, 정규시즌 끝.
export const QUICK_UNTIL = { week: '일주일', month: '월말까지', decision: '결정할 일까지' };

export function quickPlay(until) {
  if (!QUICK_UNTIL[until] || state.currentGame || state.round >= schedule.length || seasonBlocker()) return null;
  const mine = team(state.teamId);
  const requests = () => [...mine.hitters, ...mine.pitchers].filter(p => p.transferRequest).length;
  const day = n => { const d = gameDate(state.season, n, schedule.length); return Date.UTC(d.year, d.month - 1, d.day); };
  const startDay = day(state.round + 1);
  const report = { until, games: 0, w: 0, l: 0, t: 0, reason: '' };
  batch(() => {
    while (state.round < schedule.length) {
      const injuries = () => (state.injuryLog ?? []).filter(e => e.kind === 'injury').length;
      const feuds = () => (state.relationLog ?? []).filter(e => e.kind === 'feud').length;
      const before = { requests: requests(), month: state.monthReports?.length ?? 0, open: transferWindowOpen(), injuries: injuries(), feuds: feuds() };
      playRound();
      if (state.currentGame) {
        progressGame('finish');
        const game = state.currentGame;
        if (game.winnerId === null) report.t++; else if (game.winnerId === state.teamId) report.w++; else report.l++;
        state.currentGame = null;
        state.gameHidden = false;
      }
      report.games++;
      if (state.listingMessage?.startsWith('새 이적 제안')) report.reason = state.listingMessage;
      else if (requests() > before.requests) report.reason = '이적을 요청한 선수가 생겼습니다.';
      else if (feuds() > before.feuds) { const f = state.relationLog.find(e => e.kind === 'feud'); report.reason = `${f.a}와(과) ${f.b} 사이가 틀어졌습니다.`; }
      else if (injuries() > before.injuries) report.reason = `${state.injuryLog.find(e => e.kind === 'injury').name}이(가) 다쳤습니다.`;
      else if (until !== 'decision' && (state.monthReports?.length ?? 0) > before.month) report.reason = `${state.monthReport.month}월 결산이 나왔습니다.`;
      else if (before.open && !transferWindowOpen() && state.round < schedule.length) report.reason = '이적 시장이 마감됐습니다.';
      else if (state.round >= schedule.length) report.reason = '정규시즌이 끝났습니다.';
      else if (until === 'week' && day(state.round + 1) - startDay >= 7 * 86400000) report.reason = '일주일이 지났습니다.';
      if (report.reason) break;
    }
    state.quickReport = report;
  });
  return report;
}

// 이적 마감: 8월 경기부터는 매물을 받지 않는다. 시즌이 끝나면 새 시즌 첫 경기 전까지 다시 열린다.
export const TRANSFER_DEADLINE_MONTH = 7;

export function transferWindowOpen() {
  if (state.postseason || state.round >= schedule.length) return false;
  return state.round === 0 || gameDate(state.season, state.round + 1, schedule.length).month <= TRANSFER_DEADLINE_MONTH;
}

// 경기일마다 매물에 대한 문의를 받는다. 마감이 지나면 매물을 모두 내린다.
export function marketDay() {
  const mine = team(state.teamId);
  const listed = [...mine.hitters, ...mine.pitchers].some(p => p.listed);
  if (!listed && !ensureOffers(state.market).length) return;
  if (!transferWindowOpen()) {
    closeListings(state.market, mine);
    state.listingMessage = '이적 마감으로 매물을 모두 내렸습니다.';
    return;
  }
  const fresh = marketTick(state.market, teams, mine, rng(8800 + state.season * 1000 + state.round));
  state.listingMessage = fresh.length ? `새 이적 제안 ${fresh.length}건이 들어왔습니다.` : '';
}

// 내 구단 타순 9명의 수비 위치
export function myAlignment() {
  const mine = team(state.teamId);
  return alignDefense(state.lineup.map(id => mine.hitters.find(p => p.id === id)).filter(Boolean), state.positions ?? {});
}

// 라운드마다 모든 구단이 훈련한다. 내 구단의 성장 기록은 월별로 남긴다.
export function runTraining() {
  state.training ??= structuredClone(DEFAULT_TRAINING);
  const plan = state.training;
  const alignments = Object.fromEntries(teams.map(club => [club.id, club.id === state.teamId ? myAlignment() : alignDefense(club.hitters.slice(0, 9))]));
  // CPU 구단은 유망주에게 멘토를 알아서 붙인다. 떠난 선수와의 관계는 정리한다.
  for (const club of teams) { cleanRelations(club); if (club.id !== state.teamId) autoMentors(club); }
  const gains = trainRound(teams, { teamId: state.teamId, plan, seasonGames: schedule.length, progress: plan.progress, random: rng(6100 + state.season * 1000 + state.round), positionOf: (p, club) => positionOf(alignments[club.id], p.id) });
  const month = gameDate(state.season, state.round, schedule.length).month;
  for (const g of gains) if (g.teamId === state.teamId) plan.gains.push({ id: g.id, key: g.key, month });
  // 우리 팀에서 지낸 만큼 코치가 잠재력을 더 정확히 본다(training.js potentialRange).
  state.potentialSeen ??= {};
  for (const p of [...team(state.teamId).hitters, ...team(state.teamId).pitchers]) state.potentialSeen[p.id] = Math.round(((state.potentialSeen[p.id] ?? 0) + 1 / schedule.length) * 1000) / 1000;
  if (plan.team === 'rest') for (const p of team(state.teamId).pitchers) state.load[p.id] = Math.max(0, (state.load[p.id] ?? 0) - 4);
}

// 월별 기록: 내 구단의 그달 성적과 선수 기록. 그달 마지막 경기가 끝나면 월간 결산을 만든다.
export function recordMonth(game) {
  const number = state.round;
  const month = gameDate(state.season, number, schedule.length).month;
  const mine = team(state.teamId);
  const other = game.homeId === mine.id ? game.awayId : game.homeId;
  state.monthly ??= {};
  const box = state.monthly[month] ??= { w: 0, l: 0, t: 0, runs: 0, allowed: 0, players: {} };
  if (game.winnerId === null) box.t++; else if (game.winnerId === mine.id) box.w++; else box.l++;
  box.runs += game.score[mine.id];
  box.allowed += game.score[other];
  for (const p of mine.hitters) {
    const line = game.batting[p.id];
    if (!line || (!line.ab && !line.bb)) continue;
    const total = box.players[p.id] ??= { ab: 0, h: 0, hr: 0, rbi: 0, bb: 0 };
    for (const key of ['ab', 'h', 'hr', 'rbi', 'bb']) total[key] += line[key] ?? 0;
  }
  for (const p of mine.pitchers) {
    const line = game.pitching?.[p.id];
    if (!line) continue;
    const total = box.players[p.id] ??= { outs: 0, er: 0, h: 0, bb: 0, k: 0 };
    for (const key of ['outs', 'er', 'h', 'bb', 'k']) total[key] += line[key];
  }
  const nextMonth = number < schedule.length ? gameDate(state.season, number + 1, schedule.length).month : null;
  if (nextMonth !== month) closeMonth(month);
}

// 월간 MVP: 타자는 안타·홈런·타점·볼넷, 투수는 이닝·탈삼진·자책점으로 매긴 점수가 가장 높은 선수.
export function monthMvp(players, mine) {
  const hitterScore = l => l.h + l.hr * 2 + l.rbi + l.bb * 0.5;
  const pitcherScore = l => l.outs / 3 + l.k * 0.4 - l.er * 1.5;
  const pick = (list, score) => list.filter(p => players[p.id]).sort((a, b) => score(players[b.id]) - score(players[a.id]))[0] ?? null;
  const hitter = pick(mine.hitters.filter(p => players[p.id]?.ab), hitterScore);
  const pitcher = pick(mine.pitchers.filter(p => players[p.id]?.outs), pitcherScore);
  return { hitter: hitter?.id ?? null, pitcher: pitcher?.id ?? null };
}

// 코치 보고: 그달 특성이 작용한 내 선수 중 충분히 뛴 선수의 특성을 DISCOVERY_CHANCE 확률로 알아낸다.
// 한 시즌에 다 드러나지 않도록 낮게 둔다(첫 시즌에 절반쯤).
export const DISCOVERY_CHANCE = 0.35;
export function discoverTraits(month, players) {
  state.traitsKnown ??= {};
  const mine = team(state.teamId);
  const random = rng(4100 + state.season * 37 + month);
  const found = [];
  for (const p of [...mine.hitters, ...mine.pitchers]) {
    const line = players[p.id];
    const enough = p.position ? (line?.ab ?? 0) >= 8 : (line?.outs ?? 0) >= 9;
    if (state.traitsKnown[p.id] || !traitShift(p, month) || !enough) continue;
    if (random() < DISCOVERY_CHANCE) { state.traitsKnown[p.id] = true; found.push({ id: p.id, trait: traitOf(p) }); }
  }
  return found;
}

// 코치 판단: 월간 결산 때 그달 뛴 우리 팀 선수 중 일부에게서 아직 모르는 성향 하나를 알아낸다(insights.js).
// 한 달에 INSIGHT_MAX건까지. 그 밖에 다친 선수의 몸, 연봉 협상을 시작한 선수의 연봉 성향도 알게 된다.
export const INSIGHT_CHANCE = 0.12;
export const INSIGHT_MAX = 4;
export function learnInsight(id, key) {
  state.insightsKnown ??= {};
  const known = state.insightsKnown[id] ??= {};
  if (known[key]) return false;
  known[key] = true;
  return true;
}
export function discoverInsights(month, players) {
  const mine = team(state.teamId);
  const random = rng(4700 + state.season * 41 + month);
  const found = [];
  for (const p of [...mine.hitters, ...mine.pitchers]) {
    if (found.length >= INSIGHT_MAX) break;
    const line = players[p.id];
    if (!(line?.ab || line?.outs) || random() >= INSIGHT_CHANCE) continue;
    const unknown = INSIGHT_KEYS.filter(key => !state.insightsKnown?.[p.id]?.[key]);
    if (!unknown.length) continue;
    const key = unknown[Math.floor(random() * unknown.length)];
    learnInsight(p.id, key);
    found.push({ id: p.id, key });
  }
  return found;
}

export function closeMonth(month) {
  const box = state.monthly[month];
  const rank = rankRows().findIndex(t => t.id === state.teamId) + 1;
  const report = { month, w: box.w, l: box.l, t: box.t, runs: box.runs, allowed: box.allowed, rank, rankBefore: state.monthStartRank ?? null, ...monthMvp(box.players, team(state.teamId)), discoveries: discoverTraits(month, box.players), insights: discoverInsights(month, box.players) };
  state.monthReports ??= [];
  state.monthReports.push(report);
  state.monthReport = report;
  state.monthStartRank = rank;
}

export function reportGame() {
  const game = state.currentGame;
  if (!game.finished || game.reported) return;
  if (game.postseason) {
    recordPostseason(game);
    advancePostseason();
  } else {
    updateStandings(game, state.round);
    state.results.unshift({ round: state.round, homeId: game.homeId, awayId: game.awayId, homeScore: game.score[game.homeId], awayScore: game.score[game.awayId], winnerId: game.winnerId });
    recordMonth(game);
  }
  passBodyDay(game);
  const outcome = r => (r.winnerId === null ? 0 : r.winnerId === state.teamId ? 1 : -1);
  let streak = game.winnerId === null ? 0 : game.winnerId === state.teamId ? 1 : -1;
  if (!game.postseason && streak) {
    streak = 0;
    for (const r of state.results) { if (outcome(r) !== outcome(state.results[0])) break; streak += outcome(r); }
  }
  game.moraleChanges = applyGameMorale(team(state.teamId), game, streak);
  // 불화가 생기거나 풀리면 소식으로 남긴다(relations.js, morale.js feudRound).
  const news = feudRound(team(state.teamId), rng(9300 + state.season * 1000 + state.round));
  if (news.length) state.relationLog = [...news.map(n => ({ ...n, round: state.round })), ...(state.relationLog ?? [])].slice(0, 10);
  const staff = rotationOf(team(state.teamId));
  const rotation = staff.map((_, i) => staff[(state.round + i) % staff.length]);
  state.pitcherId = (rotation.find(p => !state.load[p.id]) ?? rotation[0]).id;
  game.reported = true;
}

// 승부처 판단. 같은 상황으로는 한 번만 멈춘다: 투수 교체 검토는 투수마다 한 번,
// 득점권·도루 검토는 반 이닝마다 한 번. 이미 멈췄던 상황이면 빈 문자열을 돌려준다.
export function benchDecision(game) {
  if (game.finished) return '';
  const mine = team(state.teamId);
  const offenseId = game.half === 'top' ? game.awayId : game.homeId;
  const close = Math.abs(game.score[game.homeId] - game.score[game.awayId]) <= 2;
  if (!close) return '';
  game.pauseSeen ??= {};
  const once = (key, text) => {
    if (game.pauseSeen[key]) return '';
    game.pauseSeen[key] = true;
    return text;
  };
  const half = `${game.inning}${game.half}`;
  const pitcherId = game.pitcherIds[mine.id];
  if (offenseId !== mine.id && game.bases.some(Boolean) && game.pitcherFaced[pitcherId] > fatigueLimit(mine.pitchers.find(p => p.id === pitcherId), game.load)) {
    const text = once(`tired-${pitcherId}`, '주자가 나갔고 투수의 구위가 떨어지고 있습니다. 교체를 검토하세요.');
    if (text) return text;
  }
  if (game.inning < 7) return '';
  if (game.bases[1] || game.bases[2]) return once(`risp-${half}`, `후반 접전의 득점권입니다. 다음 타석의 전술${offenseId === mine.id && benchPlayers(game, mine).length ? '과 대타 기용' : ''}을 확인하세요.`);
  if (secondBaseStealChance(game, mine) !== null) return once(`steal-${half}`, '후반 접전입니다. 1루 주자의 도루를 검토하세요.');
  return '';
}

// 현재 경기를 진행한다. mode가 decision이면 다음 승부처(또는 경기 끝)까지 진행한다. 자동 관전은 승부처에서 멈추지 않는다.
export function progressGame(mode = 'step') {
  const game = state.currentGame;
  game.pauseReason = '';
  if (mode === 'finish') {
    finishGame(game, team(game.homeId), team(game.awayId));
  } else {
    do {
      stepGame(game, team(game.homeId), team(game.awayId));
      if (mode === 'decision') game.pauseReason = benchDecision(game);
    } while (mode === 'decision' && !game.finished && !game.pauseReason);
  }
  reportGame();
  persist();
  return game;
}

export function ratingsOf(club) {
  return teamRatings(club, club.id === state.teamId && state.lineup.length ? state.lineup : undefined);
}

export function rankRows() {
  return teams.map(t => ({ ...t, ...state.standings[t.id] })).sort((a, b) => (b.w - a.w) || (a.l - b.l) || ((b.runs - b.allowed) - (a.runs - a.allowed)));
}

// 선수를 사고팔거나 방출한 뒤 내 구단의 타순·선발 투수·수비 위치·개인 지시·훈련에서 떠난 선수를 빼고 빈자리를 채운다.
// replace: { 나간 선수 id: 들어온 선수 id } 맞바꾼 선수는 그 자리를 그대로 잇는다.
export function syncMyRoster(replace = {}) {
  const mine = team(state.teamId);
  const hitters = new Set(mine.hitters.map(p => p.id));
  const all = new Set([...hitters, ...mine.pitchers.map(p => p.id)]);
  state.lineup = state.lineup.map(id => replace[id] ?? id).filter((id, i, list) => hitters.has(id) && list.indexOf(id) === i);
  for (const p of mine.hitters) if (state.lineup.length < 9 && !state.lineup.includes(p.id)) state.lineup.push(p.id);
  if (replace[state.pitcherId]) state.pitcherId = replace[state.pitcherId];
  if (!mine.pitchers.some(p => p.id === state.pitcherId)) state.pitcherId = rotationOf(mine)[0].id;
  for (const id of Object.keys(state.tactics.orders ?? {})) if (!all.has(id)) delete state.tactics.orders[id];
  for (const id of Object.keys(state.positions ?? {})) if (!all.has(id)) delete state.positions[id];
  for (const id of Object.keys(state.training?.focus ?? {})) if (!all.has(id)) delete state.training.focus[id];
}
