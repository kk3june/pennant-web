// 화면 경로: intro·clubs·club-N(구단 선택 전), game(경기), 그 밖에는 구단 메뉴 이름. 주소 해시와 브라우저 기록에 맞춘다.
import { persist, state, teams } from '../store.js';
import { VIEWS } from '../views/common.js';
import { dialogPopState } from './dialog.js';
import { ui } from './hooks.js';
import { stop } from './watch.js';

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

export function navigate(route) {
  applyRoute(route);
  persist();
  ui.render();
  window.scrollTo?.(0, 0);
}

// 앱 안에서 한 번이라도 이동했으면 브라우저 뒤로가기, 아니면 홈으로
export function goBack() {
  if (navDepth > 0 && window.history?.back) window.history.back();
  else navigate('home');
}

// 그린 화면을 주소 해시와 브라우저 기록에 남긴다.
export function syncHistory() {
  const route = routeOf();
  if (route === currentRoute) return;
  const history = window.history;
  if (currentRoute === null || fromHistory) history?.replaceState?.(null, '', `#${route}`);
  else { history?.pushState?.(null, '', `#${route}`); navDepth++; }
  currentRoute = route;
}

export function onPopState() {
  if (dialogPopState()) return;
  const route = (window.location?.hash ?? '').replace('#', '');
  navDepth = Math.max(0, navDepth - 1);
  fromHistory = true;
  applyRoute(route);
  persist();
  ui.render();
  fromHistory = false;
}
