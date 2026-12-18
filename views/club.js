import { GOALS } from '../league.js';
import { schedule, state, teams } from '../store.js';

export function offseasonPanel() {
  const report = state.offseason;
  if (!report || report.season !== state.season) return '';
  const grown = report.changes.filter(c => c.kind === 'develop').sort((a, b) => b.delta - a.delta);
  const row = c => `<div class="recent-row"><strong>${c.name} · ${c.age}세</strong>능력 평균 ${c.delta > 0 ? '+' : ''}${c.delta}</div>`;
  const retired = report.changes.filter(c => c.kind === 'retire');
  return `<section class="panel offseason-panel"><div class="panel-heading"><div><p class="eyebrow">OFFSEASON</p><h2>시즌 ${report.season} 선수단 변화</h2></div></div>
    <h3>성장</h3>${grown.filter(c => c.delta > 0).slice(0, 3).map(row).join('') || '<p class="empty">눈에 띄게 성장한 선수가 없습니다.</p>'}
    <h3>하락</h3>${grown.filter(c => c.delta < 0).slice(-3).reverse().map(row).join('') || '<p class="empty">능력이 떨어진 선수가 없습니다.</p>'}
    ${report.joined ? `<h3>리그 확장</h3><p class="card-note">${report.joined.join('·')}이(가) 새로 합류해 ${teams.length}구단 ${schedule.length}경기 체제가 됐습니다.</p>` : ''}
    ${retired.length ? `<h3>은퇴와 신인</h3>${retired.map(c => `<div class="recent-row"><strong>${c.name} 은퇴 (${c.age}세)</strong>신인 ${c.rookieName} 입단</div>`).join('')}` : ''}
  </section>`;
}

export function goalPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">BOARD</p><h2>구단주 목표</h2></div></div>
    <div class="rating-row finance-row"><span>목표</span><div></div><strong>${GOALS[state.goal].text}</strong></div>
    <div class="rating-row"><span>신뢰</span><div class="rating-bar"><i style="width:${state.trust}%"></i></div><strong>${state.trust}</strong></div>
    <p class="card-note">목표를 달성하면 신뢰도가 오르고 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다.</p></section>`;
}
