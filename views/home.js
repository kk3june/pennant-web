import { SEASON_MONTHS, dateLabel } from '../calendar.js';
import { pendingContracts } from '../contract.js';
import { money } from '../format.js';
import { GOALS, QUICK_UNTIL, postseasonFinish, postseasonPairs, rankRows, ratingsOf, seasonBlocker, starterFor } from '../league.js';
import { payroll } from '../market.js';
import { concerns } from '../morale.js';
import { schedule, state, team } from '../store.js';
import { TRAITS } from '../traits.js';
import { VIEWS, calendarMeta, dateOf, handLabel, hitterLine, pitchNames, pitcherLine, readiness, squadMorale } from './common.js';
import { gainText, seasonGains } from './training.js';
import { clubPrimary } from './logo.js';
import { INSIGHTS } from '../insights.js';
import { feudOf } from '../relations.js';

export function postseasonPanel(rank) {
  const ps = state.postseason;
  const stageName = { semi: '4강', final: '결승' };
  const games = (ps?.games ?? []).map(g => `<div class="recent-row"><span>${stageName[g.stage]}</span><strong>${team(g.awayId).short} ${g.awayScore} : ${g.homeScore} ${team(g.homeId).short}</strong><em class="${g.winnerId === state.teamId ? 'win' : ''}">${team(g.winnerId).short} ${g.stage === 'final' ? '우승' : '진출'}</em></div>`).join('');
  if (ps?.stage === 'done') {
    const finish = postseasonFinish(state.teamId);
    return `<section class="panel next-card">
      <p class="eyebrow">시즌 종료 · 정규시즌 ${rank}위 · ${finish}</p>
      <h2>${ps.champion === state.teamId ? '포스트시즌 우승을 축하합니다!' : team(ps.champion).name + ' 우승'}</h2>
      ${games}
      <p class="condition">구단주 목표 · ${GOALS[ps.goal.id].text} · ${ps.goal.achieved ? '달성' : '실패'} · 신뢰도 ${state.trust}</p>
      <p class="card-note">${ps.goal.achieved ? '목표를 달성해 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다. ' : ''}선수는 나이와 출전 기록에 따라 성장하거나 하락하고, 노장은 은퇴하면 신인이 들어옵니다.</p>
      <button class="primary" data-action="next-season">시즌 ${state.season + 1} 시작 →</button>
    </section>`;
  }
  const seeds = ps?.seeds ?? rankRows().slice(0, 4).map(t => t.id);
  const pairs = ps ? postseasonPairs() : [[seeds[0], seeds[3]], [seeds[1], seeds[2]]];
  const stage = ps?.stage ?? 'semi';
  const mine = pairs.some(pair => pair.includes(state.teamId));
  return `<section class="panel next-card">
    <p class="eyebrow">정규시즌 종료 · ${rank}위 · 포스트시즌 ${stageName[stage]}</p>
    <h2>${seeds.includes(state.teamId) ? (mine ? `${stageName[stage]} 진출!` : '탈락') : '포스트시즌 진출 실패'}</h2>
    ${games}
    ${pairs.map(([h, a]) => `<div class="recent-row"><span>${stageName[stage]}</span><strong>${team(a).short} vs ${team(h).short}</strong><em>${seeds.indexOf(h) + 1}위 홈</em></div>`).join('')}
    <button class="primary" data-action="postseason">${stageName[stage]} ${mine ? '경기 시작' : '결과 보기'} →</button>
    <p class="card-note">단판 승부입니다. 비기면 정규시즌 순위가 높은 팀이 올라갑니다.</p>
  </section>`;
}

export function roundPanel(next, rank) {
  if (state.currentGame) {
    const game = state.currentGame;
    return `<section class="panel next-card"><p class="eyebrow">${game.postseason ? '포스트시즌' : `${state.round}라운드 · ${dateLabel(dateOf(state.round))}`} · 진행 중</p>
      <h2>${team(game.awayId).short} ${game.score[game.awayId]} : ${game.score[game.homeId]} ${team(game.homeId).short}</h2>
      <p class="condition">${game.finished ? '경기가 끝났습니다. 결과를 확인하세요.' : `${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃`}</p>
      <button class="primary" data-action="nav" data-to="game">경기로 돌아가기 →</button></section>`;
  }
  if (!next) return postseasonPanel(rank);
  const mine = team(state.teamId);
  const opponent = next.opponent;
  const pitcher = starterFor(opponent);
  return `<section class="panel next-card">
    <p class="eyebrow">${state.round + 1}라운드 · ${dateLabel(dateOf(state.round + 1))} · ${next.home ? '홈' : '원정'}</p>
    <div class="matchup">${[mine, opponent].map(club => `<div>
      ${clubPrimary(club)}
      <strong>${club.short}</strong><span>${starterFor(club).name} · ${handLabel(starterFor(club))}</span><span>종합 ${ratingsOf(club).overall} · 타격 ${ratingsOf(club).batting} · 투수 ${ratingsOf(club).pitching}</span>
    </div>`).join('<span class="versus">VS</span>')}</div>
    <p class="condition">상대 선발 · 구위 ${pitcher.stuff} / 제구 ${pitcher.control} / 변화구 ${pitcher.breaking} · ${pitchNames(pitcher)}</p>
    <p class="condition">내 선발 · ${readiness(starterFor(mine), state.load)}</p>
    ${seasonBlocker() ? `<p class="pause-hint">${seasonBlocker()} · 해결해야 시즌을 시작할 수 있습니다. <button class="link-button" data-action="view" data-view="${pendingContracts(team(state.teamId)).length ? 'contracts' : 'market'}">해결하러 가기 ›</button></p>` : ''}
    <button class="primary" data-action="play" ${seasonBlocker() ? 'disabled' : ''}>경기 시작 →</button>
    <div class="quick-play" role="group" aria-label="한꺼번에 진행"><span>빠르게</span>${Object.entries(QUICK_UNTIL).map(([until, label]) => `<button data-action="quick" data-until="${until}" ${seasonBlocker() ? 'disabled' : ''}>${label}</button>`).join('')}</div>
    ${quickReportNote()}
    <p class="card-note">상대한 타자 수만큼 피로가 쌓이고 매 경기 후 9타자분을 회복합니다.</p>
  </section>`;
}

// 한꺼번에 진행한 결과: 몇 경기를 치렀고 왜 멈췄는지
function quickReportNote() {
  const r = state.quickReport;
  if (!r) return '';
  return `<p class="quick-report" role="status">${r.games}경기 진행 · ${r.w}승 ${r.l}패${r.t ? ` ${r.t}무` : ''} · ${r.reason}</p>`;
}

export function inboxItems() {
  const mine = team(state.teamId);
  const items = [];
  const pending = pendingContracts(mine).length;
  const m = squadMorale(mine);
  if (pending) items.push(['contracts', `연봉 협상이 남은 선수 ${pending}명`, '협상을 마쳐야 시즌 첫 경기를 시작할 수 있습니다.']);
  if (state.round === 0 && payroll(mine) > mine.finance.operating) items.push(['market', '연봉 총액이 운영재정을 넘었습니다', `연봉 총액 ${money(payroll(mine))} / 운영재정 ${money(mine.finance.operating)}`]);
  const players = [...mine.hitters, ...mine.pitchers];
  if (m.requests) items.push(['squad', `이적을 요청한 선수 ${m.requests}명`, '달래거나 출전을 약속하거나 이적을 허용하세요.']);
  else if (m.unhappy) items.push(['squad', `사기가 나쁜 선수 ${m.unhappy}명`, '사기가 낮으면 경기력이 떨어집니다.']);
  const benched = players.filter(p => concerns(mine, p).includes('출전 시간 부족')).length;
  if (benched) items.push(['squad', `출전 시간에 불만인 선수 ${benched}명`, '기대 역할만큼 내보내지 않으면 사기가 계속 떨어집니다.']);
  const feuding = players.filter(p => p.feud && feudOf(mine, p) && p.id < p.feud.with);
  if (feuding.length) items.push(['squad', `불화 ${feuding.length}건`, feuding.map(p => `${p.name} ↔ ${feudOf(mine, p).name} (${p.feud.reason ?? '갈등'}, ${p.feud.games}경기 남음)`).join(' · ')]);
  const hurt = players.filter(p => p.injury);
  if (hurt.length) items.push(['squad', `부상자 ${hurt.length}명`, hurt.map(p => `${p.name} ${p.injury.kind} ${p.injury.days}일`).join(' · ') + (state.lineupNote ? ` · ${state.lineupNote}` : '')]);
  const promised = players.filter(p => p.promise);
  if (promised.length) items.push(['squad', `출전 약속 진행 중 ${promised.length}명`, promised.map(p => `${p.name} ${p.promise.played}/${p.promise.needed}경기`).join(' · ')]);
  const offers = state.market.offers ?? [];
  if (offers.length) items.push(['market', `이적 제안 ${offers.length}건`, [...new Set(offers.map(o => players.find(p => p.id === o.playerId)?.name).filter(Boolean))].join(' · ') + ' · 수락·역제안·거절을 정하세요.']);
  if (state.round === 0 && !state.currentGame) items.push(['market', '이적시장이 열려 있습니다', '시즌 첫 경기 전까지 FA 영입과 트레이드를 할 수 있습니다.']);
  if (state.offseason?.season === state.season && state.round === 0) items.push(['club', `시즌 ${state.season} 선수단 변화`, '성장·하락한 선수와 은퇴·신인을 확인하세요.']);
  return items;
}

export function inboxPanel() {
  const items = inboxItems();
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">INBOX</p><h2>할 일</h2></div></div>
    ${items.map(([view, title, note]) => `<button class="inbox-item" data-action="view" data-view="${view}"><strong>${title}</strong><small>${note}</small><span>${VIEWS.find(v => v[0] === view)[1]} ›</span></button>`).join('') || '<p class="empty">처리할 일이 없습니다. 다음 경기를 준비하세요.</p>'}</section>`;
}

// 시즌 진행 막대: 4~9월 칸마다 그달 내 성적, 지금 위치 표시
export function calendarPanel() {
  const done = Math.min(state.round, schedule.length);
  const months = SEASON_MONTHS.map(month => {
    const games = Array.from({ length: schedule.length }, (_, i) => i + 1).filter(n => dateOf(n).month === month);
    const played = games.filter(n => n <= done).length;
    const box = state.monthly?.[month];
    const status = played === 0 ? 'upcoming' : played === games.length ? 'done' : 'current';
    return `<li class="month month-${status}" style="--fill:${games.length ? played / games.length * 100 : 0}%"><span>${month}월</span><i></i><small>${box ? `${box.w}승 ${box.l}패${box.t ? ` ${box.t}무` : ''}` : `${games.length}경기`}</small></li>`;
  }).join('');
  return `<section class="panel calendar-panel"><div class="panel-heading"><div><p class="eyebrow">SEASON CALENDAR</p><h2>${calendarMeta()}</h2></div><span class="subtle">${done} / ${schedule.length}경기</span></div>
    <ol class="season-months" aria-label="월별 시즌 진행">${months}</ol></section>`;
}

// 월간 결산. 확인을 누를 때까지 홈 맨 위에 둔다.
export function monthReportPanel() {
  const r = state.monthReport;
  if (!r) return '';
  const mine = team(state.teamId);
  const players = state.monthly?.[r.month]?.players ?? {};
  const name = id => [...mine.hitters, ...mine.pitchers].find(p => p.id === id)?.name ?? '—';
  const change = r.rankBefore === null ? `개막 첫 달 ${r.rank}위` : r.rankBefore === r.rank ? `${r.rank}위 유지` : `${r.rankBefore}위 → ${r.rank}위 ${r.rank < r.rankBefore ? '▲' : '▼'}`;
  return `<section class="panel month-report"><div class="panel-heading"><div><p class="eyebrow">MONTHLY REPORT</p><h2>${r.month}월 결산</h2></div><button data-action="dismiss-month">확인</button></div>
    <p class="month-summary"><b>${r.w}승 ${r.l}패${r.t ? ` ${r.t}무` : ''}</b> · 득점 ${r.runs} / 실점 ${r.allowed} · ${change}</p>
    ${r.hitter ? `<div class="recent-row"><strong>월간 MVP 타자 · ${name(r.hitter)}</strong>${hitterLine(players[r.hitter])}</div>` : ''}
    ${r.pitcher ? `<div class="recent-row"><strong>월간 MVP 투수 · ${name(r.pitcher)}</strong>${pitcherLine(players[r.pitcher])}</div>` : ''}
    ${(() => { const rows = Object.entries(seasonGains(g => g.month === r.month)).map(([id, row]) => [[...mine.hitters, ...mine.pitchers].find(p => p.id === id), row]).filter(([p]) => p).sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0)).slice(0, 3); return rows.length ? `<div class="recent-row"><strong>이달의 성장</strong>${rows.map(([p, row]) => `${p.name} ${gainText(p, row)}`).join(' / ')}</div>` : ''; })()}
    ${(r.discoveries ?? []).map(d => { const p = [...mine.hitters, ...mine.pitchers].find(x => x.id === d.id); const line = players[d.id]; return p ? `<div class="coach-note"><strong>코치 보고 · ${p.name}</strong><span>${TRAITS[d.trait].name}: ${TRAITS[d.trait].hint}. ${r.month}월 ${p.position ? hitterLine(line) : pitcherLine(line)}</span></div>` : ''; }).join('')}
    ${(r.insights ?? []).map(d => { const p = [...mine.hitters, ...mine.pitchers].find(x => x.id === d.id); return p ? `<div class="coach-note"><strong>코치 판단 · ${p.name} · ${INSIGHTS[d.key].name}</strong><span>${INSIGHTS[d.key].report(p)}</span></div>` : ''; }).join('')}
  </section>`;
}
