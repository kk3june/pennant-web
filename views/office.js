import { offersFor, pendingContracts } from '../contract.js';
import { playerOverall } from '../data.js';
import { money } from '../format.js';
import { acquisitionCost } from '../market.js';
import { state, team, teams } from '../store.js';
import { moraleBadge } from './common.js';

export function negotiationPanel() {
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

export function marketRow(p, seller) {
  const cost = acquisitionCost(p, seller);
  return `<div class="market-row"><div><strong>${p.name}</strong><small>${seller ? seller.short : 'FA'} · ${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>연봉 ${money(p.salary)}<small>${seller ? '이적료' : '계약금'} ${money(cost)}</small></span><button data-action="acquire" data-id="${p.id}">영입</button></div>`;
}

export function marketPanel() {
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

export function contractsOverview() {
  const mine = team(state.teamId);
  const rows = [...mine.hitters, ...mine.pitchers].sort((a, b) => b.salary - a.salary);
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">PAYROLL</p><h2>선수 계약</h2></div><span class="subtle">연봉 순</span></div>
    ${rows.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>${money(p.salary)}</span></div>`).join('')}
    <p class="card-note">연봉 협상은 시즌이 끝난 뒤 새 시즌 첫 경기 전에 열립니다.</p></section>`;
}

export function closedMarket() {
  const log = state.market.log.slice(0, 8).map(l => `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${team(l.sellerId).short}`}</div>`).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장 마감</h2></div></div>
    <p class="empty">이적시장은 시즌이 끝난 뒤 새 시즌 첫 경기 전까지 열립니다.</p>${log ? `<h3>이번 시즌 이적</h3>${log}` : ''}</section>`;
}
