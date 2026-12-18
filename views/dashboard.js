import { pendingContracts } from '../contract.js';
import { ordinal } from '../format.js';
import { GOALS, rankRows } from '../league.js';
import { schedule, state, team } from '../store.js';
import { goalPanel, offseasonPanel } from './club.js';
import { VIEWS, backButton, brandButton, calendarMeta, financePanel, importControl, moraleSummary, nextOpponent, ratingsPanel, seasonLengthPanel, squadMorale } from './common.js';
import { calendarPanel, inboxItems, inboxPanel, monthReportPanel, roundPanel } from './home.js';
import { closedMarket, contractsOverview, listingPanel, marketPanel, negotiationPanel } from './office.js';
import { moralePanel, renderLineup, renderTactics } from './squad.js';
import { monthlyPanel, recentPanel, seasonPanel, standingsPanel } from './standings.js';
import { trainingPanel } from './training.js';
import { clubPrimary } from './logo.js';


export function renderView(view, next, rank) {
  if (view === 'squad') return `<div class="content-grid"><div>${moralePanel()}${renderLineup()}</div><div class="league-side">${moraleSummary()}${ratingsPanel()}</div></div>`;
  if (view === 'tactics') return `<div class="content-grid"><div>${renderTactics()}</div><div class="league-side">${ratingsPanel()}</div></div>`;
  if (view === 'contracts') return `<div class="content-grid"><div>${negotiationPanel() || contractsOverview()}</div><div class="league-side">${financePanel()}${moraleSummary()}</div></div>`;
  if (view === 'training') return `<div class="training-view">${trainingPanel()}</div>`;
  if (view === 'market') return `<div class="content-grid"><div>${marketPanel() || closedMarket()}${listingPanel()}</div><div class="league-side">${financePanel()}</div></div>`;
  if (view === 'league') return `<div class="content-grid"><div>${standingsPanel()}${monthlyPanel()}${recentPanel()}</div><div class="league-side">${seasonPanel()}</div></div>`;
  if (view === 'club') return `<div class="content-grid"><div>${goalPanel()}${offseasonPanel()}${seasonLengthPanel()}</div><div class="league-side">${financePanel()}${ratingsPanel()}</div></div>`;
  return `<div class="content-grid"><div>${monthReportPanel()}${inboxPanel()}${recentPanel()}</div><div class="league-side">${roundPanel(next, rank)}${calendarPanel()}${standingsPanel()}</div></div>`;
}

export function renderDashboard() {
  const mine = team(state.teamId);
  const next = nextOpponent();
  const rank = rankRows().findIndex(t => t.id === mine.id) + 1;
  const rec = state.standings[mine.id];
  const view = VIEWS.some(([id]) => id === state.view) ? state.view : 'home';
  const badges = { contracts: pendingContracts(mine).length, squad: squadMorale(mine).unhappy + squadMorale(mine).requests, home: inboxItems().length };
  const nav = `<nav class="side-nav" aria-label="구단 메뉴">${VIEWS.map(([id, label]) => `<button data-action="view" data-view="${id}" class="${view === id ? 'selected' : ''}" aria-current="${view === id ? 'page' : 'false'}">${label}${badges[id] ? `<span class="nav-badge">${badges[id]}</span>` : ''}</button>`).join('')}</nav>`;
  return `<div class="shell"><header class="topbar"><div class="top-left">${brandButton()}${view !== 'home' ? backButton() : ''}</div><span class="top-meta"><span class="meta-season">SEASON ${String(state.season).padStart(2, '0')}</span> <span class="divider">/</span> <span class="meta-date">${calendarMeta()}</span> <span class="divider">/</span> <span class="meta-round">${state.round} OF ${schedule.length} GAMES</span></span></header>
  <div class="manager">${nav}<main>
  <section class="club-strip" style="--club:${mine.color}">${clubPrimary(mine)}<div><h1>${mine.name}</h1><p><b>${ordinal(rank)}</b> · ${rec.w}승 ${rec.l}패 ${rec.t}무 · 사기 ${squadMorale(mine).label}<span class="strip-goal"> · 목표 ${GOALS[state.goal].text}</span></p></div><span class="next-chip">${next ? `다음 · ${next.home ? '홈' : '원정'} ${next.opponent.short}` : '정규시즌 종료'}</span></section>
  ${state.currentGame ? `<button class="live-banner" data-action="nav" data-to="game"><span>${state.currentGame.finished ? '경기 종료 · 결과 확인' : '경기 진행 중'} · ${team(state.currentGame.awayId).short} ${state.currentGame.score[state.currentGame.awayId]} : ${state.currentGame.score[state.currentGame.homeId]} ${team(state.currentGame.homeId).short}</span><strong>경기로 돌아가기 →</strong></button>` : ''}
  ${renderView(view, next, rank)}</main></div><footer class="foot"><span>가상 구단과 가상 선수로 구성된 독립 작품</span><div class="foot-actions"><button data-action="export">기록 내보내기</button>${importControl('기록 불러오기')}<button data-action="reset">새 구단으로 시작</button></div></footer></div>`;
}
