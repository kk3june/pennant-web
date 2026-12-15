import { negotiate, pendingContracts, talk } from './contract.js';
import { playerOverall, rng } from './data.js';
import { playPostseason, playRound, progressGame, reportGame, startNextSeason } from './league.js';
import { acquire, groupOf, sellPlayer } from './market.js';
import { makePromise } from './morale.js';
import { freshLeague, saveLeague } from './save.js';
import { DEFAULT_TACTICS, bunt, changePitcher, changeTactic, intentionalWalk, orderHitAndRun, steal, substitute } from './sim.js';
import { persist, setStorageNotice, state, storageNotice, team, teams } from './store.js';
import { VIEWS, renderDashboard, renderPicker } from './views/dashboard.js';
import { renderGame } from './views/game.js';
import { patch } from './dom.js';
import { shortcutFor } from './keys.js';

let timer = null;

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

function stop() { if (timer) clearTimeout(timer); timer = null; }

function selectTeam(id) {
  state.teamId = id;
  state.lineup = team(id).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(id).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };
  persist();
  render();
}

// 화면 경로: intro·clubs(구단 선택 전), game(경기), 그 밖에는 구단 메뉴 이름. 주소 해시와 브라우저 기록에 맞춘다.
function advanceGame(mode = 'step') {
  const game = progressGame(mode, Boolean(timer));
  if (game.pauseReason || game.finished) stop();
  render(mode !== 'finish');
}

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

const STORAGE_NOTICES = {
  corrupt: '저장된 진행 기록을 읽을 수 없어 새 리그로 시작했습니다. 원래 기록은 백업해 두었습니다.',
  'unknown-version': '이 버전에서 열 수 없는 저장 기록이 있어 새 리그로 시작했습니다. 원래 기록은 백업해 두었습니다.',
  unavailable: '브라우저 저장소를 쓸 수 없어 진행 상황이 저장되지 않습니다.',
  'save-failed': '진행 상황을 저장하지 못했습니다. 브라우저 저장 공간이나 시크릿 모드 설정을 확인해 주세요.'
};

function renderStorageNotice() {
  if (!storageNotice) return '';
  return `<div class="storage-notice" role="alert"><span>${STORAGE_NOTICES[storageNotice]}</span><button type="button" data-action="dismiss-notice" aria-label="알림 닫기">닫기</button></div>`;
}

// 새 구단으로 시작하기 전 확인 창. 저장하지 않는 화면 상태다.
let confirmingReset = false;

function renderResetDialog() {
  if (!confirmingReset) return '';
  return `<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-desc">
    <h2 id="reset-title">새 구단으로 시작할까요?</h2>
    <p id="reset-desc">현재 구단과 지난 시즌 기록이 모두 지워지고 되돌릴 수 없습니다.</p>
    <div class="modal-actions"><button data-action="reset-cancel">취소</button><button class="danger" data-action="reset-confirm">모두 지우고 새로 시작</button></div>
  </div></div>`;
}

function focusSoon(selector) { document.querySelector?.(selector)?.focus?.(); }

function render(animate = false) {
  patch(document.getElementById('app'), renderStorageNotice() + (state.teamId === null ? renderPicker() : state.currentGame && !state.gameHidden ? renderGame(animate, Boolean(timer)) : renderDashboard()) + renderResetDialog());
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
  if (action === 'dismiss-notice') { setStorageNotice(null); render(); return; }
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
  if (action === 'next-season') { startNextSeason(); render(); }
  if (action === 'postseason') { playPostseason(); render(); }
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
  if (action === 'play') { playRound(); render(); }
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
  if (action === 'reset') { stop(); confirmingReset = true; render(); focusSoon('[data-action="reset-cancel"]'); }
  if (action === 'reset-cancel') { confirmingReset = false; render(); focusSoon('[data-action="reset"]'); }
  if (action === 'reset-confirm') {
    stop();
    saveLeague(localStorage, freshLeague());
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

document.addEventListener?.('keydown', (e) => {
  const inGame = Boolean(state.teamId !== null && state.currentGame && !state.gameHidden && !state.currentGame.finished);
  const action = shortcutFor(e, { inGame, dialogOpen: confirmingReset });
  if (!action) return;
  const button = document.querySelector?.(`[data-action="${action}"]`);
  if (!button || button.disabled) return;
  e.preventDefault();
  button.click();
});
