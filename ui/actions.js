// 클릭·선택 입력 처리: data-action 이름(또는 data-* 속성) → 처리 함수.
import { toggleSound } from './sound.js';
import { affinityFor } from '../affinity.js';
import { feudOf, setMentor } from '../relations.js';
import { negotiate, pendingContracts, talk } from '../contract.js';
import { SEASON_LENGTHS, rng } from '../data.js';
import { positionOf } from '../fielding.js';
import { completePreseason, learnInsight, playExhibition, seasonBlocker, startPreseason, myAlignment, playPostseason, playRound, quickPlay, reportGame, startNextSeason, syncMyRoster, transferWindowOpen } from '../league.js';
import { acquire, buyPlayer, releasePlayer } from '../market.js';
import { listPlayer, marketTick, respondOffer, unlistPlayer } from '../transfer.js';
import { makePromise, reconcile } from '../morale.js';
import { DEFAULT_TACTICS, bunt, changePitcher, changeTactic, intentionalWalk, normalizeTactic, orderHitAndRun, steal, substitute, tacticLevel } from '../sim.js';
import { persist, setSeasonLength, setStorageNotice, state, team, teams } from '../store.js';
import { closeDialog, confirmImport, dismissDialog, exportLeague, importLeague, openDialog, resetLeague } from './dialog.js';
import { ui } from './hooks.js';
import { goBack, navigate } from './routes.js';
import { closeSheet, openSheet, resetSheet, sheetOpen } from './sheet.js';
import { advanceGame, autoOn, nextPitch, revealResult, startAuto, stop } from './watch.js';

const save = (animate = false) => { persist(); ui.render(animate); };
const myPlayer = id => [...team(state.teamId).hitters, ...team(state.teamId).pitchers].find(p => p.id === id);

function selectTeam(id) {
  state.teamId = id;
  state.lineup = team(id).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(id).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };
  // 팀을 고르면 바로 개막하지 않고 프리시즌(구단주 면담·선수단·연봉·라인업·시범경기)을 거친다.
  startPreseason();
  state.view = 'home';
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

// 이적 결과를 메시지로 보여 주고, 성공했으면 타순·선발 등에서 떠난 선수를 정리한다.
function afterMarket(result, key = 'marketMessage') {
  state[key] = result.message;
  // 좋아하는 구단에 온 선수는 그 마음을 숨기지 않는다(코치 판단의 애정 항목을 바로 알게 된다).
  if (result.ok && result.inId && affinityFor(myPlayer(result.inId), state.teamId)) { learnInsight(result.inId, 'affinity'); state[key] += ' 이 구단을 좋아하던 선수라 기뻐합니다.'; }
  if (result.ok) syncMyRoster(result.outId && result.inId ? { [result.outId]: result.inId } : {});
  save();
}

// 투수 명단 순서 바꾸기: 앞쪽 다섯 명이 선발 로테이션이다.
function movePitcher(id, step) {
  const staff = team(state.teamId).pitchers;
  const from = staff.findIndex(p => p.id === id), to = from + step;
  if (from < 0 || to < 0 || to >= staff.length) return;
  [staff[from], staff[to]] = [staff[to], staff[from]];
  save();
}

function negotiateOffers(button) {
  const mine = team(state.teamId);
  const targets = button.dataset.action === 'offer' ? pendingContracts(mine).filter(p => p.id === button.dataset.id) : pendingContracts(mine);
  const random = rng(6100 + state.season * 31 + pendingContracts(mine).length);
  for (const p of targets) negotiate(p, button.dataset.kind, random);
  save();
}

// 경기 중 벤치 작전(도루·번트·고의사구): 성공하면 결과를 보여 준다.
// 하단 작전 바에서 바로 지시했으면(시트가 닫혀 있으면) 자동 관전을 이어 간다.
function benchPlay(run) {
  const game = state.currentGame;
  const wasAuto = autoOn();
  if (!game || !run(game)) return;
  stop();
  game.pauseReason = '';
  reportGame();
  // 작전 시트에서 지시했으면 시트를 닫아 결과 장면을 보여 준다.
  if (sheetOpen()) closeSheet();
  else if (wasAuto) startAuto();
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
  tactic: b => {
    const value = normalizeTactic(b.dataset.group, b.dataset.value);
    if (value !== null) state.tactics[b.dataset.group] = value;
    save();
  },
  offer: negotiateOffers,
  'offer-all': negotiateOffers,
  talk: b => {
    const p = myPlayer(b.dataset.id);
    const result = talk(p, rng(6500 + state.season * 31 + state.round * 7 + p.name.length));
    state.moraleMessage = result === null ? '' : result ? `${p.name}이(가) 마음을 돌렸습니다.` : `${p.name}이(가) 설득되지 않았습니다.`;
    save();
  },
  reconcile: b => {
    const mine = team(state.teamId);
    const p = myPlayer(b.dataset.id);
    const other = feudOf(mine, p);
    const result = reconcile(mine, p, rng(6700 + state.season * 31 + state.round * 7 + p.name.length));
    state.moraleMessage = result === null ? '' : result ? `${p.name}와(과) ${other.name}이(가) 화해했습니다.` : `${p.name}와(과) ${other.name}의 화해 면담이 소득 없이 끝났습니다.`;
    save();
  },
  // 프리시즌 단계
  'meet-owner': () => { completePreseason('owner'); state.view = 'home'; save(); },
  'confirm-roster': () => { state.marketMessage = completePreseason('roster') ? '선수단을 확정했습니다.' : `선수단을 확정할 수 없습니다 · ${seasonBlocker()}`; save(); },
  'confirm-lineup': () => { completePreseason('lineup'); state.moraleMessage = '라인업과 선발 로테이션을 확정했습니다.'; save(); },
  exhibition: () => { playExhibition(); save(); },
  // 기본값으로 준비 마치기: 지금 선수단·라인업 그대로 필수 단계를 끝낸다(연봉 협상은 직접 해야 한다).
  'preseason-auto': () => { for (const step of ['owner', 'roster', 'lineup']) completePreseason(step); save(); },
  promise: b => {
    const p = myPlayer(b.dataset.id);
    state.moraleMessage = makePromise(p) ? `${p.name}에게 다음 5경기 중 4경기 출전을 약속했습니다.` : '';
    save();
  },
  // 이적시장: 현금 영입, 맞바꾸기(내보낼 선수 고르는 창), 현금 판매, 방출
  buy: b => afterMarket(buyPlayer(state.market, teams, team(state.teamId), b.dataset.id)),
  // 경기 중에 카드를 열면 자동 관전을 멈춘다.
  'card-open': b => { stop(); openDialog({ kind: 'card', playerId: b.dataset.id, returnFocus: `[data-action="card-open"][data-id="${b.dataset.id}"]` }); },
  'trade-pick': b => openDialog({ kind: 'trade', targetId: b.dataset.id, returnFocus: `[data-action="trade-pick"][data-id="${b.dataset.id}"]` }),
  'trade-confirm': b => { dismissDialog(); afterMarket(acquire(state.market, teams, team(state.teamId), b.dataset.id, b.dataset.release)); },
  // 이적 매물: 등록하면 바로 한 번 시장 반응(문의)을 받는다.
  list: b => {
    const mine = team(state.teamId);
    const p = myPlayer(b.dataset.id);
    if (!transferWindowOpen()) return;
    const result = listPlayer(state.market, mine, p);
    if (!result.ok) return;
    const fresh = marketTick(state.market, teams, mine, rng(8900 + state.season * 1000 + state.round * 31 + p.name.length), p);
    state.listingMessage = `${result.message}${fresh.length ? ` 바로 제안 ${fresh.length}건이 들어왔습니다.` : ''}`;
    state.moraleMessage = result.message;
    save();
  },
  unlist: b => {
    const result = unlistPlayer(state.market, team(state.teamId), myPlayer(b.dataset.id));
    state.listingMessage = state.moraleMessage = result.message;
    save();
  },
  'offer-accept': b => afterMarket(respondOffer(state.market, teams, team(state.teamId), b.dataset.id, 'accept', rng(1)), 'listingMessage'),
  'offer-counter': b => afterMarket(respondOffer(state.market, teams, team(state.teamId), b.dataset.id, 'counter', rng(9100 + state.season * 1000 + state.round * 17 + (state.market.tick ?? 0) * 7 + Number(b.dataset.ask ?? 0) * 10), b.dataset.ask), 'listingMessage'),
  'offer-reject': b => afterMarket(respondOffer(state.market, teams, team(state.teamId), b.dataset.id, 'reject', rng(1)), 'listingMessage'),
  release: b => afterMarket(releasePlayer(state.market, team(state.teamId), b.dataset.id)),
  'pitcher-up': b => movePitcher(b.dataset.id, -1),
  'pitcher-down': b => movePitcher(b.dataset.id, 1),
  'season-length': b => {
    const games = Number(b.dataset.value);
    if (!SEASON_LENGTHS.includes(games)) return;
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
  play: () => { delete state.quickReport; playRound(); ui.render(); },
  quick: b => { stop(); quickPlay(b.dataset.until); ui.render(); },
  'next-season': () => { startNextSeason(); ui.render(); },
  postseason: () => { playPostseason(); ui.render(); },
  // 경기 관전
  step: () => advanceGame(),
  pitch: () => nextPitch(),
  // 승부처에서 멈추면 작전 시트를 바로 띄운다.
  decision: button => { button.closest?.('details')?.removeAttribute('open'); stop(); advanceGame('decision'); if (state.currentGame?.pauseReason) { openSheet(); ui.render(); } },
  skip: () => { stop(); advanceGame('finish'); },
  auto: () => { if (autoOn()) stop(); else startAuto(); ui.render(); },
  speed: b => { state.speed = Number(b.dataset.value); if (autoOn()) startAuto(); save(); },
  camera: () => { ui.fullField = !ui.fullField; ui.render(false); },
  sound: () => { toggleSound(); ui.render(false); },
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
  'live-tactic': b => {
    const wasAuto = autoOn();
    stop();
    changeTactic(state.currentGame, state.teamId, b.dataset.group, b.dataset.value);
    if (wasAuto && !sheetOpen()) startAuto();
    save();
  },
  'sheet-open': () => { openSheet(); ui.render(); },
  'sheet-close': () => { closeSheet(); ui.render(); },
  continue: () => { stop(); resetSheet(); state.currentGame = null; state.gameHidden = false; state.view = 'home'; save(); },
  // 기록·확인 창
  export: () => exportLeague(),
  reset: () => { stop(); openDialog({ kind: 'reset', returnFocus: '[data-action="reset"]' }); },
  'dialog-cancel': () => closeDialog(),
  'import-confirm': () => confirmImport(),
  'reset-confirm': () => { stop(); resetLeague(); }
};
const REVEAL_FIRST = new Set(['steal', 'bunt', 'ibb', 'hit-and-run', 'live-tactic', 'continue']);

export function onClick(e) {
  const button = e.target.closest('[data-action]');
  if (!button || button.disabled) return;
  // 창 바깥(배경)을 누른 것만 배경의 동작으로 친다. 창 안을 누른 것은 무시한다.
  if (button.dataset.backdrop !== undefined && e.target !== button) return;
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
  if (data.mentor) { setMentor(team(state.teamId), myPlayer(data.mentor), target.value); save(); return; }
  if (data.trainFocus) {
    if (target.value) state.training.focus[data.trainFocus] = target.value; else delete state.training.focus[data.trainFocus];
    save();
    return;
  }
  if (state.currentGame) revealResult();
  // 역제안 금액 슬라이더: 손을 떼면 그 금액을 기억해 둔다.
  if (data.counter) {
    const offer = state.market.offers?.find(o => o.id === data.counter);
    if (offer) offer.draft = Math.round(Number(target.value) * 10) / 10;
    save();
    return;
  }
  // 전술 슬라이더: 손을 떼면 적용한다(tactic: 경기 전, live-tactic: 경기 중).
  if (data.range) {
    if (data.range === 'tactic') ACTIONS.tactic({ dataset: { group: data.group, value: target.value } });
    else ACTIONS['live-tactic']({ dataset: { group: data.group, value: Number(target.value) } });
    return;
  }
  const { player, order } = data;
  if (player && order) {
    stop();
    const game = state.currentGame;
    const plan = game ? game.tactics[state.teamId] : state.tactics;
    plan.orders ??= {};
    plan.orders[player] ??= {};
    if (target.value !== '') plan.orders[player][order] = tacticLevel(target.value);
    else delete plan.orders[player][order];
    if (game) game.decisions.push({ afterEvent: game.events.length, teamId: state.teamId, kind: order, player, value: target.value });
    persist();
    if (game) ui.render();
  }
  if (data.bench && target.value !== '') { state.lineup[Number(target.value)] = data.bench; save(); }
  if (data.subOut && target.value) { stop(); substitute(state.currentGame, team(state.teamId), data.subOut, target.value); save(); }
  if (data.subPair !== undefined && target.value) {
    const [outId, inId] = target.value.split('|');
    stop();
    substitute(state.currentGame, team(state.teamId), outId, inId);
    save();
  }
  if (target.name === 'starter') { state.pitcherId = target.value; save(); }
  if (target.id === 'live-pitcher') { stop(); changePitcher(state.currentGame, team(state.teamId), target.value, true); save(); }
}
