import { SEASON_MONTHS, shortDate } from '../calendar.js';
import { era, innings } from '../format.js';
import { rankRows, ratingsOf } from '../league.js';
import { schedule, state, team, teams } from '../store.js';
import { dateOf } from './common.js';

export function renderStandings() {
  return `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>무</th><th>득실</th><th>종합</th></tr></thead><tbody>${rankRows().map((row, i) => `<tr class="${row.id === state.teamId ? 'mine' : ''}"><td>${i + 1}</td><td><span class="team-dot" style="background:${row.color}"></span>${row.short}</td><td>${row.w}</td><td>${row.l}</td><td>${row.t}</td><td>${row.runs - row.allowed > 0 ? '+' : ''}${row.runs - row.allowed}</td><td>${ratingsOf(row).overall}</td></tr>`).join('')}</tbody></table></div>`;
}

// 리그 기록 순위. 타율은 팀 경기당 2.5타수, 평균자책점은 팀 경기당 1이닝 이상인 선수만.
export function leaderBoards() {
  const tracked = Math.max(0, Math.min(state.round, schedule.length) - (state.trackedFrom - 1));
  const rows = group => teams.flatMap(club => club[group].map(p => ({ p, club, line: state.stats[p.id] }))).filter(row => row.line);
  const hitters = rows('hitters').filter(r => r.line.ab);
  const pitchers = rows('pitchers').filter(r => r.line.faced);
  const avg = line => line.h / line.ab;
  const boards = [
    ['홈런', hitters.sort((a, b) => b.line.hr - a.line.hr || b.line.rbi - a.line.rbi || b.line.h - a.line.h).slice(0, 3), r => `${r.line.hr}홈런 · ${r.line.rbi}타점`],
    ['타율', hitters.filter(r => r.line.ab >= 2.5 * tracked).sort((a, b) => avg(b.line) - avg(a.line) || b.line.ab - a.line.ab).slice(0, 3), r => `${avg(r.line).toFixed(3).replace(/^0/, '')} · ${r.line.ab}타수`],
    ['평균자책점', pitchers.filter(r => (r.line.outs ?? 0) >= 3 * tracked && r.line.outs).sort((a, b) => b.line.outs * a.line.er - a.line.outs * b.line.er || b.line.outs - a.line.outs).slice(0, 3), r => `${era(r.line)} · ${innings(r.line.outs)}이닝`],
    ['탈삼진', pitchers.sort((a, b) => b.line.k - a.line.k || (b.line.outs ?? 0) - (a.line.outs ?? 0)).slice(0, 3), r => `${r.line.k}탈삼진 · ${innings(r.line.outs)}이닝`]
  ];
  if (!hitters.length) return '<p class="empty">첫 경기 후 선수 기록이 표시됩니다.</p>';
  return `<div class="leader-grid">${boards.map(([title, list, text]) => `<div class="leader-board"><h3>${title}</h3>${list.map(r => `<div class="recent-row${r.club.id === state.teamId ? ' mine' : ''}"><strong>${r.club.short} · ${r.p.name}</strong>${text(r)}</div>`).join('') || '<p class="empty">규정 기록 충족 선수 없음</p>'}</div>`).join('')}</div>`;
}

export function seasonPanel() {
  return `<section class="panel">
    <h2>리그 기록 순위</h2>
    <p class="subtle">${state.trackedFrom > schedule.length ? '다음 시즌부터 집계 · ' : state.trackedFrom > 1 ? state.trackedFrom + '라운드부터 집계 · ' : ''}타율은 팀 경기당 2.5타수, 평균자책점은 팀 경기당 1이닝 이상</p>
    ${leaderBoards()}
    ${state.history.length ? '<h2>지난 시즌</h2>' : ''}
    ${state.history.map(h => `<div class="recent-row"><strong>시즌 ${h.season} · ${h.rank}위</strong>${h.w}승 ${h.l}패 ${h.t}무${h.finish ? ` · ${h.finish}` : ''}${h.goal ? ` · 목표 ${h.achieved ? '달성' : '실패'}` : ''} · ${team(h.champion).short} 우승</div>`).join('')}
  </section>`;
}

export function recentPanel() {
  return `<section class="panel recent"><div class="panel-heading"><div><p class="eyebrow">RECENT GAMES</p><h2>경기 기록</h2></div></div>${state.results.length ? state.results.map(r => `<div class="recent-row"><span title="${r.round}라운드">${shortDate(dateOf(r.round))}</span><strong>${team(r.awayId).short} ${r.awayScore} : ${r.homeScore} ${team(r.homeId).short}</strong><em class="${r.winnerId === state.teamId ? 'win' : ''}">${r.winnerId === null ? '무' : r.winnerId === state.teamId ? '승' : '패'}</em></div>`).join('') : '<p class="empty">아직 치른 경기가 없습니다.</p>'}</section>`;
}

export function standingsPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">LEAGUE TABLE</p><h2>리그 순위</h2></div></div>${renderStandings()}</section>`;
}

// 리그 화면의 월별 성적표
export function monthlyPanel() {
  const rows = SEASON_MONTHS.filter(m => state.monthly?.[m]).map(m => {
    const box = state.monthly[m];
    const report = state.monthReports?.find(r => r.month === m);
    return `<tr><th>${m}월</th><td>${box.w}-${box.l}${box.t ? `-${box.t}` : ''}</td><td>${box.runs}</td><td>${box.allowed}</td><td>${report ? `${report.rank}위` : '진행 중'}</td></tr>`;
  }).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">MONTHLY</p><h2>월별 성적</h2></div></div>
    ${rows ? `<div class="table-wrap"><table class="month-table"><thead><tr><th>월</th><th>승-패</th><th>득점</th><th>실점</th><th>월말 순위</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">첫 경기 후 월별 성적이 표시됩니다.</p>'}</section>`;
}
