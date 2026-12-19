import { pendingContracts } from '../contract.js';
import { money, ordinal } from '../format.js';
import { GOALS, rankRows } from '../league.js';
import { schedule, state, team } from '../store.js';
import { goalPanel, offseasonPanel } from './club.js';
import { financeView } from './finance.js';
import { VIEWS, dateOf, financePanel, importControl, moraleSummary, nextOpponent, ratingsPanel, seasonLengthPanel, squadMorale } from './common.js';
import { calendarPanel, inboxItems, inboxPanel, miniStandings, monthReportPanel, preseasonPanel, roundPanel } from './home.js';
import { closedMarket, contractsOverview, listingPanel, marketPanel, negotiationPanel } from './office.js';
import { lineupBoard, moralePanel, renderLineup, renderTactics } from './squad.js';
import { monthlyPanel, recentPanel, seasonPanel, standingsPanel } from './standings.js';
import { trainingPanel } from './training.js';
import { clubMark, clubPrimary } from './logo.js';
import { dateLabel } from '../calendar.js';
import { preseasonSteps } from '../league.js';
import { parkPanel } from './park.js';


// 화면 묶음: 아래 탭 바의 다섯 칸과 그 안의 하위 화면. 하위 화면이 여럿이면 위에 하위 탭이 붙는다.
const ICON = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  squad: '<circle cx="9" cy="8" r="3.2"/><circle cx="16.5" cy="9" r="2.6"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M14 14.4c3.3-.6 6.5 1.4 6.5 5.6"/>',
  tactics: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M9 10l2 2 4-4M9 16h6"/>',
  club: '<path d="M12 3 4 6v6c0 4.4 3.4 7.8 8 9 4.6-1.2 8-4.6 8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  league: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 13v4M8 20h8M9.5 17h5"/>'
};
export const TABS = [
  { id: 'home', label: '홈', views: ['home'] },
  { id: 'squad', label: '선수단', views: ['squad', 'training'] },
  { id: 'tactics', label: '전술', views: ['tactics'] },
  { id: 'club', label: '구단', views: ['club', 'finance', 'contracts', 'market'] },
  { id: 'league', label: '리그', views: ['league'] }
];
const SUB_LABELS = { squad: '라인업·선수', training: '훈련', club: '구단주', finance: '재정', contracts: '연봉 협상', market: '이적시장' };
export const tabOf = view => TABS.find(tab => tab.views.includes(view)) ?? TABS[0];
const icon = id => `<svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>`;

export function renderView(view, next, rank) {
  const steps = preseasonSteps();
  const step = id => steps?.find(s => s.id === id);
  // 프리시즌 단계마다 그 화면 맨 위에 확정 막대를 둔다.
  const confirmBar = (id, action, label, note) => step(id) && !step(id).done ? `<section class="panel confirm-bar"><div><strong>프리시즌 · ${step(id).label}</strong><small>${note}</small></div><button class="primary" data-action="${action}">${label}</button></section>` : '';
  if (view === 'squad') return `${confirmBar('lineup', 'confirm-lineup', '라인업 확정', '타순·수비 위치·선발 로테이션을 정한 뒤 확정하세요.')}<div class="content-grid"><div>${lineupBoard()}${moralePanel()}${renderLineup()}</div><div class="league-side">${moraleSummary()}${ratingsPanel()}</div></div>`;
  if (view === 'tactics') return `<div class="content-grid"><div>${renderTactics()}</div><div class="league-side">${ratingsPanel()}</div></div>`;
  if (view === 'contracts') return `<div class="content-grid"><div>${negotiationPanel() || contractsOverview()}</div><div class="league-side">${financePanel()}${moraleSummary()}</div></div>`;
  if (view === 'training') return `<div class="training-view">${trainingPanel()}</div>`;
  if (view === 'market') return `${confirmBar('roster', 'confirm-roster', '선수단 확정', `${step('roster')?.note ?? ''} · 영입·방출을 마친 뒤 확정하세요.`)}<div class="content-grid"><div>${marketPanel() || closedMarket()}${listingPanel()}</div><div class="league-side">${financePanel()}</div></div>`;
  if (view === 'league') return `<div class="content-grid"><div>${standingsPanel()}${monthlyPanel()}${recentPanel()}</div><div class="league-side">${calendarPanel()}${seasonPanel()}</div></div>`;
  if (view === 'club') return `${ownerMeeting(step('owner'))}<div class="content-grid"><div>${goalPanel()}${offseasonPanel()}${seasonLengthPanel()}</div><div class="league-side">${parkPanel(state.teamId)}${ratingsPanel()}</div></div>`;
  if (view === 'finance') return financeView();
  if (steps) return `<div class="content-grid"><div>${preseasonPanel()}${offseasonPanel()}</div><div class="league-side">${inboxPanel()}${miniStandings()}</div></div>`;
  return `<div class="content-grid"><div>${monthReportPanel()}${roundPanel(next, rank)}${inboxPanel()}</div><div class="league-side">${miniStandings()}${recentPanel()}</div></div>`;
}

// 프리시즌 첫 단계: 구단주 면담. 목표와 예산을 듣고 받아들인다.
function ownerMeeting(step) {
  if (!step || step.done) return '';
  const mine = team(state.teamId);
  return `<section class="panel owner-meeting"><div class="owner-face" aria-hidden="true">구단주</div><div><p class="eyebrow">구단주 면담</p>
    <h2>"올 시즌 목표는 ${GOALS[state.goal].text}입니다."</h2>
    <p>운영재정 ${money(mine.finance.operating)} 안에서 연봉을 맞추고, 이적재정 ${money(mine.finance.transfer)}으로 선수단을 보강하세요. 목표를 이루면 신뢰가 오르고 젊은 선수들이 더 크게 자랍니다.</p>
    <button class="primary" data-action="meet-owner">알겠습니다</button></div></section>`;
}

export function renderDashboard() {
  const mine = team(state.teamId);
  const next = nextOpponent();
  const rank = rankRows().findIndex(t => t.id === mine.id) + 1;
  const rec = state.standings[mine.id];
  const view = VIEWS.some(([id]) => id === state.view) ? state.view : 'home';
  const tab = tabOf(view);
  const morale = squadMorale(mine);
  const badges = { contracts: pendingContracts(mine).length, squad: morale.unhappy + morale.requests, home: inboxItems().length };
  // 위쪽 상태 바: 구단·전적·순위·날짜·구단주 신뢰. 어느 화면에서나 보인다.
  const hud = `<header class="hud" style="--club:${mine.color}">
    <button class="hud-club" data-action="view" data-view="home" aria-label="홈">${clubMark(mine, 30)}<span>${mine.short}</span></button>
    <span class="hud-stat"><b>${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''}</b><small>전적</small></span>
    <span class="hud-stat"><b>${rec.w + rec.l + rec.t ? ordinal(rank) : '—'}</b><small>순위</small></span>
    <span class="hud-stat hud-date"><b>${hudDate()}</b><small>시즌 ${state.season}</small></span>
    <span class="hud-trust" title="구단주 신뢰 ${state.trust}"><small>신뢰</small><i style="--v:${state.trust}%"></i></span>
  </header>`;
  const tabbar = `<nav class="tabbar" aria-label="구단 메뉴">${TABS.map(t => {
    const count = t.views.reduce((sum, id) => sum + (badges[id] ?? 0), 0);
    const on = t === tab;
    return `<button data-action="view" data-view="${on ? view : t.views[0]}" class="${on ? 'selected' : ''}" aria-current="${on ? 'page' : 'false'}">${icon(t.id)}<span>${t.label}</span>${count ? `<em class="nav-badge">${count}</em>` : ''}</button>`;
  }).join('')}</nav>`;
  const subtabs = tab.views.length > 1 ? `<div class="subtabs" role="tablist">${tab.views.map(id => `<button role="tab" data-action="view" data-view="${id}" class="${id === view ? 'selected' : ''}" aria-selected="${id === view}">${SUB_LABELS[id]}${badges[id] ? `<em class="nav-badge">${badges[id]}</em>` : ''}</button>`).join('')}</div>` : '';
  return `<div class="shell game-shell">${hud}
  <main class="screen"><div class="page-head"><h1>${tab.label}</h1>${next && view === 'home' && !preseasonSteps() ? `<span class="next-chip">다음 · ${next.home ? '홈' : '원정'} ${next.opponent.short}</span>` : ''}</div>${subtabs}
  ${state.currentGame && view !== 'home' ? `<button class="live-banner" data-action="nav" data-to="game"><span>${state.currentGame.finished ? '경기 종료 · 결과 확인' : '경기 진행 중'} · ${team(state.currentGame.awayId).short} ${state.currentGame.score[state.currentGame.awayId]} : ${state.currentGame.score[state.currentGame.homeId]} ${team(state.currentGame.homeId).short}</span><strong>경기로 돌아가기 →</strong></button>` : ''}
  ${renderView(view, next, rank)}
  <footer class="foot"><span>가상 구단과 가상 선수로 구성된 독립 작품</span><div class="foot-actions"><button data-action="export">기록 내보내기</button>${importControl('기록 불러오기')}<button data-action="reset">새 구단으로 시작</button></div></footer></main>
  ${tabbar}</div>`;
}

// 상태 바의 날짜: 다음 경기 날짜, 프리시즌, 포스트시즌
function hudDate() {
  if (preseasonSteps()) return '프리시즌';
  if (state.postseason) return '포스트시즌';
  if (state.round >= schedule.length) return '시즌 종료';
  return dateLabel(dateOf(state.round + 1)).replace(/\(.\)/, '');
}
