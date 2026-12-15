import { offersFor, pendingContracts } from '../contract.js';
import { playerOverall } from '../data.js';
import { money } from '../format.js';
import { PRICE, acquisitionCost, buyPrice, cashBuyerFor, findPlayer, groupOf, isCore, lockedThisWindow, payroll, salePrice, severance } from '../market.js';
import { GROUP_NAMES, ROSTER, canLose, hasRoom, rosterSize } from '../roster.js';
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

// 이적 기록 한 줄. kind가 없는 예전 기록은 맞바꾸기로 본다.
export function marketLogLine(l) {
  const from = l.sellerId === null ? 'FA' : team(l.sellerId).short;
  if (l.kind === 'release') return `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.outName} 방출</strong>위약금 ${money(l.cost)}</div>`;
  if (l.kind === 'buy') return `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${from}에서 현금 ${money(l.cost)}</div>`;
  return `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${from}`}</div>`;
}

function rosterLine(club) {
  const count = group => `${GROUP_NAMES[group]} ${club[group].length}명 (${ROSTER[group].min}~${ROSTER[group].max})`;
  return `${count('hitters')} · ${count('pitchers')} · 전체 ${rosterSize(club)}/${ROSTER.total}명`;
}

export function marketRow(p, seller) {
  const mine = team(state.teamId);
  const group = groupOf(p);
  const room = hasRoom(mine, group);
  const cost = buyPrice(p, seller);
  const sellerShort = seller && !canLose(seller, group);
  const buyNote = !room ? '자리 없음' : sellerShort ? `${seller.short} 인원 부족` : '';
  return `<div class="market-row"><div><strong>${p.name}</strong><small>${seller ? seller.short : 'FA'} · ${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}${seller && isCore(seller, p) ? ' · 핵심 선수' : ''}</small></div>
    <span>연봉 ${money(p.salary)}<small>${seller ? '현금 이적료' : '계약금'} ${money(cost)}</small></span>
    <span class="offer-buttons"><button data-action="buy" data-id="${p.id}" ${buyNote ? `disabled title="${buyNote}"` : ''}>${buyNote || (seller ? '현금 영입' : '영입')}</button><button data-action="trade-pick" data-id="${p.id}">${seller ? `트레이드 ${money(acquisitionCost(p, seller))}` : '맞바꾸기'}</button></span></div>`;
}

// 내 선수 정리: 현금 판매와 방출
function ownRow(p, mine) {
  const group = groupOf(p);
  const locked = lockedThisWindow(state.market, p);
  const short = !canLose(mine, group);
  const buyer = locked || short ? null : cashBuyerFor(teams, mine, p);
  const sellLabel = locked ? '이번 시장 영입' : short ? '최소 인원' : buyer ? `판매 ${money(salePrice(p))}` : '살 구단 없음';
  return `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}${buyer ? ` · 관심 ${buyer.short}` : ''}</small></div>
    <span class="offer-buttons"><button data-action="sell-cash" data-id="${p.id}" ${buyer ? '' : 'disabled'}>${sellLabel}</button><button data-action="release" data-id="${p.id}" ${short ? 'disabled' : ''}>방출 ${money(severance(p))}</button></span></div>`;
}

// 목록이 길면 앞 shown개만 보여 주고 나머지는 펼쳐 보게 한다.
function foldRows(rows, shown, noun) {
  if (rows.length <= shown + 1) return rows.join('');
  return `${rows.slice(0, shown).join('')}<details class="orders-toggle more-rows"><summary>${noun} ${rows.length - shown}명 더 보기</summary>${rows.slice(shown).join('')}</details>`;
}

export function marketPanel() {
  if (state.round !== 0 || state.currentGame) return '';
  const mine = team(state.teamId);
  const agents = [...state.market.freeAgents].sort((a, b) => playerOverall(b) - playerOverall(a));
  const targets = teams.filter(c => c.id !== mine.id).flatMap(c => [...c.hitters, ...c.pitchers].map(p => ({ p, c })))
    .sort((a, b) => playerOverall(b.p) - playerOverall(a.p)).slice(0, 12);
  const own = group => [...mine[group]].sort((a, b) => playerOverall(a) - playerOverall(b)).map(p => ownRow(p, mine)).join('');
  const log = state.market.log.slice(0, 6).map(marketLogLine).join('');
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장</h2></div><span class="subtle">시즌 첫 경기 전까지</span></div>
    <p class="condition">${rosterLine(mine)} · 이적재정 ${money(mine.finance.transfer)} · 연봉 ${money(payroll(mine))} / 운영재정 ${money(mine.finance.operating)}</p>
    ${state.marketMessage ? `<p class="pause-hint">${state.marketMessage}</p>` : ''}
    <h3>자유계약 선수</h3>${agents.length ? foldRows(agents.map(p => marketRow(p, null)), 6, 'FA') : '<p class="empty">남은 FA가 없습니다.</p>'}
    <h3>다른 구단 선수</h3>${foldRows(targets.map(({ p, c }) => marketRow(p, c)), 5, '선수')}
    <details class="orders-toggle"><summary>내 선수 팔기·방출</summary><h3>타자</h3>${own('hitters')}<h3>투수</h3>${own('pitchers')}</details>
    ${log ? `<h3>최근 이적</h3>${log}` : ''}
    <p class="card-note">선수단은 타자 ${ROSTER.hitters.min}~${ROSTER.hitters.max}명, 투수 ${ROSTER.pitchers.min}~${ROSTER.pitchers.max}명, 전체 ${ROSTER.total}명 안에서 자유롭게 꾸립니다.
      자리가 있으면 현금으로 영입합니다(FA는 연봉의 ${PRICE.signing}배 계약금, 다른 구단 선수는 연봉의 ${PRICE.buy}배, 핵심 선수는 그 ${PRICE.core}배).
      맞바꾸기·트레이드는 같은 그룹 선수 한 명을 내보내고 데려옵니다(트레이드는 연봉의 ${PRICE.trade}배, 상대는 종합 능력 차이 10 이내만 받음).
      내 선수는 더 필요로 하는 구단에 연봉의 ${PRICE.sell}배로 팔거나, 연봉의 ${PRICE.severance}배 위약금을 내고 방출할 수 있습니다. 이번 시장에 데려온 선수는 다음 시즌까지 팔 수 없습니다.</p></section>`;
}

// 맞바꾸기 창: 데려올 선수와 같은 그룹의 내 선수 중 내보낼 선수를 고른다.
export function tradeChoices(targetId) {
  const mine = team(state.teamId);
  const found = findPlayer(state.market, teams, targetId);
  if (!found) return null;
  const { player, seller } = found;
  const group = groupOf(player);
  const floor = playerOverall(player) - 10;
  const cost = acquisitionCost(player, seller);
  const rows = [...mine[group]].sort((a, b) => playerOverall(a) - playerOverall(b)).map(p => {
    const refused = seller && playerOverall(p) < floor;
    const locked = lockedThisWindow(state.market, p);
    const payrollAfter = Math.round((payroll(mine) - p.salary + player.salary) * 10) / 10;
    const over = payrollAfter > mine.finance.operating;
    const note = locked ? '이번 시장 영입' : refused ? `${seller.short} 거절` : over ? '운영재정 초과' : `연봉 합계 ${money(payrollAfter)}`;
    return `<button class="trade-choice" data-action="trade-confirm" data-id="${player.id}" data-release="${p.id}" ${refused || over || locked ? 'disabled' : ''}><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)} · ${note}</small></button>`;
  }).join('');
  return {
    title: `${player.name} 영입: 내보낼 ${GROUP_NAMES[group]}`,
    desc: `${seller ? `${seller.short}에 이적료 ${money(cost)}를 내고 고른 선수를 보냅니다. 종합 ${floor} 이상이어야 받아들입니다.` : `계약금 ${money(cost)}를 내고 고른 선수는 FA가 됩니다.`} 이적재정 ${money(mine.finance.transfer)}.`,
    body: `<div class="trade-choices">${rows}</div>`
  };
}

export function contractsOverview() {
  const mine = team(state.teamId);
  const rows = [...mine.hitters, ...mine.pitchers].sort((a, b) => b.salary - a.salary);
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">PAYROLL</p><h2>선수 계약</h2></div><span class="subtle">연봉 순</span></div>
    ${rows.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>${money(p.salary)}</span></div>`).join('')}
    <p class="card-note">연봉 협상은 시즌이 끝난 뒤 새 시즌 첫 경기 전에 열립니다.</p></section>`;
}

export function closedMarket() {
  const log = state.market.log.slice(0, 8).map(marketLogLine).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장 마감</h2></div></div>
    <p class="empty">이적시장은 시즌이 끝난 뒤 새 시즌 첫 경기 전까지 열립니다.</p>${log ? `<h3>이번 시즌 이적</h3>${log}` : ''}</section>`;
}
