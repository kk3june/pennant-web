// 클릭·선택 입력 처리: data-action 이름(또는 data-* 속성) → 처리 함수.
import { negotiate, pendingContracts, talk } from '../contract.js';
import { playerOverall, rng } from '../data.js';
import { positionOf } from '../fielding.js';
import { myAlignment, playPostseason, playRound, reportGame, startNextSeason } from '../league.js';
import { acquire, groupOf, sellPlayer } from '../market.js';
import { makePromise } from '../morale.js';
import { freshLeague, saveLeague } from '../save.js';
import { DEFAULT_TACTICS, bunt, changePitcher, changeTactic, intentionalWalk, orderHitAndRun, steal, substitute } from '../sim.js';
import { persist, setSeasonLength, setStorageNotice, state, team, teams } from '../store.js';
import { closeDialog, confirmImport, exportLeague, importLeague, openDialog } from './dialog.js';
import { ui } from './hooks.js';
import { goBack, navigate } from './routes.js';
import { advanceGame, autoOn, nextPitch, revealResult, startAuto, stop } from './watch.js';

const save = (animate = false) => { persist(); ui.render(animate); };
const myPlayer = id => [...team(state.teamId).hitters, ...team(state.teamId).pitchers].find(p => p.id === id);

function selectTeam(id) {
  state.teamId = id;
  state.lineup = team(id).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(id).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };
  save();
}

// 수비 위치 바꾸기: 그 자리에 있던 선수는 바뀐 선수의 원래 자리로 옮긴다.
function setPosition(id, pos) {
  const align = myAlignment();
  const from = positionOf(align, id);
  const holder = align[pos];
  state.positions ??= {};
  for (const [p, playerId] of Object.entries(align)) state.positions[playerId] = p;
  state.positions[id] = pos;
  if (holder && holder !== id && from) state.positions[holder] = from;
}

// 선수가 팀을 떠나면 타순·선발·개인 지시에서 빼고 들어온 선수로 채운다.
function replaceInRoster(outId, inId) {
  state.lineup = state.lineup.map(id => id === outId ? inId : id);
  if (state.pitcherId === outId) state.pitcherId = inId;
  delete state.tactics.orders?.[outId];
}

function negotiateOffers(button) {
  const mine = team(state.teamId);
  const targets = button.dataset.action === 'offer' ? pendingContracts(mine).filter(p => p.id === button.dataset.id) : pendingContracts(mine);
  const random = rng(6100 + state.season * 31 + pendingContracts(mine).length);
  for (const p of targets) negotiate(p, button.dataset.kind, random);
  save();
}

// 경기 중 벤치 작전(도루·번트·고의사구): 성공하면 결과를 보여 준다.
function benchPlay(run) {
  const game = state.currentGame;
  if (!game || !run(game)) return;
  stop();
  game.pauseReason = '';
  reportGame();
  save(true);
}

// 클릭 동작: data-action 이름 → 처리 함수(button을 받는다)
export const ACTIONS = {
  'dismiss-notice': () => { setStorageNotice(null); ui.render(); },
  // 화면 이동
  select: b => selectTeam(Number(b.dataset.id)),
  preview: b => navigate(`club-${b.dataset.id}`),
  'guest-start': () => navigate('clubs'),
  nav: b => navigate(b.dataset.to),
  view: b => navigate(b.dataset.view),
  back: () => goBack(),
  // 구단 운영
  move: b => {
    const from = Number(b.dataset.from), to = Number(b.dataset.to);
    [state.lineup[from], state.lineup[to]] = [state.lineup[to], state.lineup[from]];
    save();
  },
  tactic: b => { state.tactics[b.dataset.group] = b.dataset.value; save(); },
  offer: negotiateOffers,
  'offer-all': negotiateOffers,
  talk: b => {
    const p = myPlayer(b.dataset.id);
    const result = talk(p, rng(6500 + state.season * 31 + state.round * 7 + p.name.length));
    state.moraleMessage = result === null ? '' : result ? `${p.name}이(가) 마음을 돌렸습니다.` : `${p.name}이(가) 설득되지 않았습니다.`;
    save();
  },
  promise: b => {
    const p = myPlayer(b.dataset.id);
    state.moraleMessage = makePromise(p) ? `${p.name}에게 다음 5경기 중 4경기 출전을 약속했습니다.` : '';
    save();
  },
  sell: b => {
    const result = sellPlayer(state.market, teams, team(state.teamId), b.dataset.id);
    state.moraleMessage = result.message;
    if (result.ok) replaceInRoster(result.outId, result.inId);
    save();
  },
  acquire: b => {
    const mine = team(state.teamId);
    const target = [...state.market.freeAgents, ...teams.flatMap(c => [...c.hitters, ...c.pitchers])].find(p => p.id === b.dataset.id);
    const group = groupOf(target);
    const releaseId = state.marketRelease[group] ?? mine[group].reduce((x, y) => (playerOverall(x) <= playerOverall(y) ? x : y)).id;
    const result = acquire(state.market, teams, mine, target.id, releaseId);
    state.marketMessage = result.message;
    if (result.ok) { replaceInRoster(result.outId, result.inId); delete state.marketRelease[group]; }
    save();
  },
  'season-length': b => {
    const games = Number(b.dataset.value);
    const now = state.teamId === null || (state.round === 0 && !state.currentGame && !state.postseason);
    if (now) { setSeasonLength(games); delete state.nextSeasonLength; }
    else if (games === state.seasonLength) delete state.nextSeasonLength;
    else state.nextSeasonLength = games;
    save();
  },
  'training-team': b => { state.training.team = b.dataset.value; save(); },
  'training-intensity': b => { state.training.intensity = b.dataset.value; save(); },
  'dismiss-month': () => { state.monthReport = null; save(); },
  // 시즌 진행
  play: () => { playRound(); ui.render(); },
  'next-season': () => { startNextSeason(); ui.render(); },
  postseason: () => { playPostseason(); ui.render(); },
  // 경기 관전
  step: () => advanceGame(),
  pitch: () => nextPitch(),
  decision: () => { stop(); advanceGame('decision'); },
  skip: () => { stop(); advanceGame('finish'); },
  auto: () => { if (autoOn()) stop(); else startAuto(); ui.render(); },
  speed: b => { state.speed = Number(b.dataset.value); if (autoOn()) startAuto(); save(); },
  // 벤치 지시: 지금 보던 타석의 결과를 먼저 보여 준 뒤 적용한다(REVEAL_FIRST).
  steal: b => benchPlay(game => steal(game, team(state.teamId), Number(b.dataset.base ?? 1))),
  bunt: () => benchPlay(game => bunt(game, team(game.homeId), team(game.awayId))),
  ibb: () => benchPlay(game => intentionalWalk(game, team(game.homeId), team(game.awayId), state.teamId)),
  'hit-and-run': () => {
    const game = state.currentGame;
    if (!game) return;
    stop();
    orderHitAndRun(game, team(state.teamId), game.hitAndRun !== state.teamId);
    save();
  },
  'live-tactic': b => { stop(); changeTactic(state.currentGame, state.teamId, b.dataset.group, b.dataset.value); save(); },
  continue: () => { stop(); state.currentGame = null; state.gameHidden = false; state.view = 'home'; save(); },
  // 기록·확인 창
  export: () => exportLeague(),
  reset: () => { stop(); openDialog({ kind: 'reset', returnFocus: '[data-action="reset"]' }); },
  'dialog-cancel': () => closeDialog(),
  'import-confirm': () => confirmImport(),
  'reset-confirm': () => { stop(); saveLeague(localStorage, freshLeague()); window.location.reload(); }
};
const REVEAL_FIRST = new Set(['steal', 'bunt', 'ibb', 'hit-and-run', 'live-tactic', 'continue']);

export function onClick(e) {
  const button = e.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (REVEAL_FIRST.has(action)) revealResult();
  ACTIONS[action]?.(button);
}

// 선택 목록·파일 입력이 바뀌었을 때
export function onChange(e) {
  const target = e.target;
  const data = target.dataset ?? {};
  if (data.import !== undefined) { importLeague(target); return; }
  if (data.positionPlayer) { setPosition(data.positionPlayer, target.value); save(); return; }
  if (data.trainFocus) {
    if (target.value) state.training.focus[data.trainFocus] = target.value; else delete state.training.focus[data.trainFocus];
    save();
    return;
  }
  if (state.currentGame) revealResult();
  const { player, order } = data;
  if (player && order) {
    stop();
    const game = state.currentGame;
    const plan = game ? game.tactics[state.teamId] : state.tactics;
    plan.orders ??= {};
    plan.orders[player] ??= {};
    if (target.value) plan.orders[player][order] = target.value;
    else delete plan.orders[player][order];
    if (game) game.decisions.push({ afterEvent: game.events.length, teamId: state.teamId, kind: order, player, value: target.value });
    persist();
    if (game) ui.render();
  }
  if (data.bench && target.value !== '') { state.lineup[Number(target.value)] = data.bench; save(); }
  if (data.subOut && target.value) { stop(); substitute(state.currentGame, team(state.teamId), data.subOut, target.value); save(); }
  if (data.releaseGroup) { state.marketRelease[data.releaseGroup] = target.value; persist(); }
  if (target.name === 'starter') { state.pitcherId = target.value; save(); }
  if (target.id === 'live-pitcher') { stop(); changePitcher(state.currentGame, team(state.teamId), target.value); save(); }
}
