import { negotiate, pendingContracts, talk } from './contract.js';
import { playerOverall, rng } from './data.js';
import { myAlignment, playPostseason, playRound, progressGame, reportGame, startNextSeason } from './league.js';
import { acquire, groupOf, sellPlayer } from './market.js';
import { makePromise } from './morale.js';
import { BACKUP_KEY, MAX_IMPORT_BYTES, SAVE_KEY, exportSave, freshLeague, parseImport, saveLeague } from './save.js';
import { DEFAULT_TACTICS, bunt, changePitcher, changeTactic, intentionalWalk, orderHitAndRun, steal, substitute } from './sim.js';
import { persist, setSeasonLength, setStorageNotice, state, storageNotice, team, teams } from './store.js';
import { VIEWS, renderDashboard, renderPicker } from './views/dashboard.js';
import { AUTO_MS, renderGame } from './views/game.js';
import { positionOf } from './fielding.js';
import { patch } from './dom.js';
import { shortcutFor } from './keys.js';

let timer = null;

// 마지막 타석에서 지금까지 보여 준 공 수. null이면 타석 결과까지 모두 보여 준 상태다. 화면 상태라 저장하지 않는다.
let shownPitches = null;
const lastEvent = () => state.currentGame?.events.at(-1) ?? null;
const pitchTotal = event => event?.pitches?.length ?? 0;
const revealing = () => shownPitches !== null && shownPitches < pitchTotal(lastEvent());

function autoDelay() {
  const event = lastEvent();
  let ms = AUTO_MS.pitch;
  if (event && !revealing()) ms = (['K', 'BB', 'IBB'].includes(event.outcome) ? AUTO_MS.quickResult : AUTO_MS.result) + (event.runs ? AUTO_MS.runs : 0);
  return Math.round(ms / state.speed);
}

// 다음 공 하나를 보여 준다. 지금 타석의 공을 다 보여 줬으면 다음 타석을 계산하고 첫 공부터 보여 준다.
function nextPitch() {
  const game = state.currentGame;
  // 경기가 끝나 화면을 나간 뒤 남은 버튼·타이머가 눌려도 아무 일도 하지 않는다.
  if (!game) { stop(); return; }
  if (revealing()) shownPitches++;
  else if (!game.finished) shownPitches = pitchTotal(progressGame('step').events.at(-1)) > 1 ? 1 : null;
  if (!revealing()) {
    shownPitches = null;
    if (game.finished) stop();
  }
  render(true);
}

function startAuto() {
  stop();
  const tick = () => { timer = setTimeout(() => { nextPitch(); if (timer) tick(); }, autoDelay()); };
  tick();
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
  if (!state.currentGame) { stop(); return; }
  // 공을 보여 주던 타석이 있으면 '다음 타석'은 먼저 그 타석의 결과를 보여 준다.
  if (mode === 'step' && revealing()) {
    shownPitches = null;
    if (state.currentGame.finished) stop();
    render(true);
    return;
  }
  shownPitches = null;
  const game = progressGame(mode);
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

// 확인 창. 저장하지 않는 화면 상태다.
// kind: reset(새 구단으로 시작), import(기록 불러오기 확인), error(알림만). returnFocus: 닫은 뒤 포커스를 돌려줄 요소.
let dialog = null;

function renderDialog() {
  if (!dialog) return '';
  const content = {
    reset: ['새 구단으로 시작할까요?', '현재 구단과 지난 시즌 기록이 모두 지워지고 되돌릴 수 없습니다.', '<button class="danger" data-action="reset-confirm">모두 지우고 새로 시작</button>'],
    import: ['이 기록을 불러올까요?', `${dialog.summary?.clubName ?? '구단 선택 전'} · 시즌 ${dialog.summary?.season} · ${dialog.summary?.round}경기 진행. 지금 진행 중인 기록은 이 기록으로 바뀝니다(직전 기록은 브라우저에 백업).`, '<button class="danger" data-action="import-confirm">불러오기</button>'],
    error: ['기록을 불러오지 못했습니다', dialog.message, '']
  }[dialog.kind];
  return `<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-desc">
    <h2 id="dialog-title">${content[0]}</h2>
    <p id="dialog-desc">${content[1]}</p>
    <div class="modal-actions"><button data-action="dialog-cancel">${content[2] ? '취소' : '확인'}</button>${content[2]}</div>
  </div></div>`;
}

function openDialog(next) { dialog = next; render(); focusSoon('[data-action="dialog-cancel"]'); }

function closeDialog() {
  const back = dialog?.returnFocus;
  dialog = null;
  render();
  if (back) focusSoon(back);
}

function exportLeague() {
  const { text, filename } = exportSave(state);
  if (!document.createElement || typeof Blob === 'undefined') return;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importLeague(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  stop();
  const text = file.size > MAX_IMPORT_BYTES ? null : await file.text();
  const result = parseImport(text, teams.length);
  if (result.error) openDialog({ kind: 'error', message: result.error, returnFocus: '[data-import]' });
  else openDialog({ kind: 'import', data: result.data, summary: result.summary, returnFocus: '[data-import]' });
}

function confirmImport() {
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current !== null) localStorage.setItem(BACKUP_KEY, current);
  } catch { /* 백업에 실패해도 불러오기는 계속한다 */ }
  if (!saveLeague(localStorage, dialog.data)) {
    openDialog({ kind: 'error', message: '브라우저에 기록을 저장하지 못했습니다. 저장 공간이나 시크릿 모드 설정을 확인해 주세요.' });
    return;
  }
  window.location.reload();
}

function focusSoon(selector) { document.querySelector?.(selector)?.focus?.(); }

function render(animate = false) {
  patch(document.getElementById('app'), renderStorageNotice() + (state.teamId === null ? renderPicker() : state.currentGame && !state.gameHidden ? renderGame(animate, Boolean(timer), revealing() ? shownPitches : null) : renderDashboard()) + renderDialog());
  syncHistory();
  document.querySelector?.('.side-nav .selected')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  if (animate) matchAnimationSpeed();
}

// 자동 관전 중에는 야구장 애니메이션도 배속에 맞춰 재생한다. 그래야 4배속에서도 판정이 다음 공 전에 보인다.
function matchAnimationSpeed() {
  const rate = timer ? state.speed : 1;
  for (const el of document.querySelectorAll?.('.watch-panel') ?? []) {
    for (const animation of el.getAnimations?.({ subtree: true }) ?? []) animation.playbackRate = rate;
  }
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
  if (action === 'season-length') {
    const games = Number(button.dataset.value);
    const now = state.teamId === null || (state.round === 0 && !state.currentGame && !state.postseason);
    if (now) { setSeasonLength(games); delete state.nextSeasonLength; }
    else if (games === state.seasonLength) delete state.nextSeasonLength;
    else state.nextSeasonLength = games;
    persist(); render();
  }
  if (action === 'play') { playRound(); render(); }
  if (action === 'step') advanceGame();
  if (action === 'pitch') nextPitch();
  // 벤치 지시는 지금 보던 타석의 결과를 먼저 보여 준 뒤 적용한다.
  if (['steal', 'bunt', 'ibb', 'hit-and-run', 'live-tactic', 'continue'].includes(action)) shownPitches = null;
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
  if (action === 'reset') { stop(); openDialog({ kind: 'reset', returnFocus: '[data-action="reset"]' }); }
  if (action === 'training-team' || action === 'training-intensity') { state.training[action === 'training-team' ? 'team' : 'intensity'] = button.dataset.value; persist(); render(); }
  if (action === 'dismiss-month') { state.monthReport = null; persist(); render(); }
  if (action === 'dialog-cancel') closeDialog();
  if (action === 'export') exportLeague();
  if (action === 'import-confirm' && dialog?.kind === 'import') confirmImport();
  if (action === 'reset-confirm') {
    stop();
    saveLeague(localStorage, freshLeague());
    window.location.reload();
  }
});

document.getElementById('app').addEventListener('change', (e) => {
  if (e.target.dataset?.import !== undefined) { importLeague(e.target); return; }
  if (e.target.dataset?.positionPlayer) {
    setPosition(e.target.dataset.positionPlayer, e.target.value);
    persist(); render(); return;
  }
  if (e.target.dataset?.trainFocus) {
    const id = e.target.dataset.trainFocus;
    if (e.target.value) state.training.focus[id] = e.target.value; else delete state.training.focus[id];
    persist(); render(); return;
  }
  if (state.currentGame) shownPitches = null;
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
  const inGame = Boolean(state.teamId !== null && state.currentGame && !state.gameHidden && (!state.currentGame.finished || revealing()));
  const action = shortcutFor(e, { inGame, dialogOpen: Boolean(dialog) });
  if (!action) return;
  const button = document.querySelector?.(`[data-action="${action}"]`);
  if (!button || button.disabled) return;
  e.preventDefault();
  button.click();
});
