// 재정 화면: 이번 시즌 수입 내역, 홈 관중, 예산, 경쟁균형세, 시즌별 수입(finance.js)
import { playerOverall } from '../data.js';
import { money } from '../format.js';
import { payroll } from '../market.js';
import { FILL, STADIUM, STAR, capFor, capPayroll, ledgerOf, ledgerTotal, taxPreview } from '../finance.js';
import { schedule, state, team } from '../store.js';

const PARTS = [
  ['sponsor', '스폰서·광고', '#6e8cff'],
  ['gate', '관중 입장', '#e2ac68'],
  ['tv', '중계권', '#4fc2b0'],
  ['goods', '굿즈', '#d46fae']
];
const round1 = value => Math.round(value * 10) / 10;
const count = n => n.toLocaleString('ko-KR');

export function financeView() {
  const mine = team(state.teamId);
  const f = mine.finance;
  const ledger = ledgerOf(mine, state.season);
  const record = state.standings[state.teamId];
  const played = record.w + record.l + record.t;
  const total = ledgerTotal(ledger);
  const stars = [...mine.hitters, ...mine.pitchers].filter(p => playerOverall(p) >= STAR).sort((a, b) => playerOverall(b) - playerOverall(a)).slice(0, 2).map(p => p.name);
  const fans = ledger.attendance;
  const seats = STADIUM[mine.city] ?? 18000;
  const average = fans.length ? Math.round(fans.reduce((a, b) => a + b, 0) / fans.length) : 0;
  const notes = {
    sponsor: '구단이 성적·인기로 맺은 계약 · 시즌 시작에 들어옴',
    gate: ledger.homeGames ? `홈 ${ledger.homeGames}경기 · 평균 ${count(average)}명` : '홈경기마다 들어옴',
    tv: '리그가 모든 구단에 똑같이 나눔',
    goods: stars.length ? `성적과 스타 선수(${stars.join('·')})가 이끎` : '성적과 스타 선수가 이끎'
  };
  const revenue = `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">REVENUE · 시즌 ${state.season}</p><h2>이번 시즌 수입</h2></div><span class="subtle">${played} / ${schedule.length}경기</span></div>
    <div class="fin-total"><b>${money(total)}</b><small>기준 매출 ${money(f.revenue)}${f.history?.[0] ? ` · 지난 시즌 ${money(f.history[0].total)}` : ''}</small></div>
    <div class="fin-stack" role="img" aria-label="수입 비중">${PARTS.map(([key, , color]) => `<i style="width:${total ? ledger[key] / total * 100 : 0}%;background:${color}"></i>`).join('')}</div>
    <div class="fin-legend">${PARTS.map(([key, label, color]) => `<div><s style="background:${color}"></s>${label}<strong>${money(ledger[key])}</strong><em>${total ? Math.round(ledger[key] / total * 100) : 0}%</em><small>${notes[key]}</small></div>`).join('')}</div>
  </section>`;

  const last = fans.at(-1);
  const trend = last && average ? (last >= average * 1.08 ? '<span class="up">▲ 평균보다 많음</span>' : last <= average * 0.92 ? '<span class="down">▼ 평균보다 적음</span>' : '') : '';
  const bars = fans.slice(-24);
  const attendance = `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">ATTENDANCE</p><h2>홈 관중</h2></div><span class="subtle">${count(seats)}석</span></div>
    ${fans.length ? `<div class="fin-kpis"><div><b>${count(average)}</b><small>평균 관중</small></div><div><b>${Math.round(average / seats * 100)}%</b><small>좌석 점유</small></div><div><b>${count(last)}</b><small>최근 홈경기</small>${trend}</div></div>
    <div class="spark" aria-hidden="true">${bars.map((n, i) => `<i class="${i === bars.length - 1 ? 'hi' : ''}" style="height:${Math.max(8, n / seats * 100)}%"></i>`).join('')}</div>` : '<p class="empty">첫 홈경기를 치르면 관중 기록이 쌓입니다.</p>'}
    <p class="card-note fin-note">이기고 스타가 뛸수록 관중이 늘어납니다. 주말에는 더 찹니다. 보통 성적이면 좌석의 ${Math.round(FILL * 100)}%가 찹니다.</p>
  </section>`;

  const pay = payroll(mine);
  const budget = `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">BUDGET</p><h2>예산</h2></div></div>
    <div class="budget">
      <div><span>운영</span><div class="rating-bar"><i style="width:${Math.min(100, pay / f.operating * 100)}%"></i></div><strong>${money(f.operating)}</strong><small>연봉 총액 ${money(pay)} · 여유 ${money(round1(f.operating - pay))}</small></div>
      <div><span>이적</span><span></span><strong>${money(f.transfer)}</strong><small>계약금·이적료 전용 · 시즌 끝에 수입의 2%와 순위 보너스가 들어옵니다</small></div>
    </div>
    <p class="card-note fin-note">다음 시즌 운영재정은 이번 시즌 수입을 따라 오르내립니다.</p>
  </section>`;

  const cap = capFor(state.season);
  const counted = capPayroll(mine);
  const preview = taxPreview(mine, state.season);
  const ordinalYear = ['처음', '2년 연속', `${preview.streak}년 연속`][Math.min(preview.streak, 3) - 1];
  const tax = `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">LUXURY TAX</p><h2>경쟁균형세</h2></div></div>
    <div class="cap-row"><span>상한 계산 연봉 <b>${money(counted)}</b></span><span>상한 ${cap.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}억</span></div>
    <div class="cap-bar${preview.over > 0 ? ' over' : ''}"><i style="width:${Math.min(100, counted / cap * 100)}%"></i><u style="left:${Math.min(100, cap / Math.max(counted, cap) * 100)}%"></u></div>
    ${preview.over > 0
      ? `<div class="cap-note">상한을 ${money(preview.over)} 넘었습니다. 시즌이 끝날 때 넘어 있으면 ${ordinalYear} 초과라 초과분의 ${Math.round(preview.rate * 100)}%(${money(preview.tax)})를 이적재정에서 냅니다.</div>`
      : `<p class="cap-ok">상한까지 ${money(round1(cap - counted))} 남았습니다.</p>`}
    <p class="card-note fin-note">신인 연봉은 계산에서 빠집니다. 넘으면 처음 50%, 2년 연속 100%, 3년 연속부터 150%를 냅니다. 상한은 2028년까지 해마다 5%씩 오릅니다.</p>
  </section>`;

  const rows = [{ season: state.season, now: true, ...ledger, total, tax: null }, ...(f.history ?? [])];
  const history = `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">HISTORY</p><h2>시즌별 수입</h2></div><span class="subtle">억 원</span></div>
    <div class="table-wrap"><table class="fin-table"><thead><tr><th>시즌</th><th>스폰서</th><th>관중</th><th>중계</th><th>굿즈</th><th>합계</th><th>세금</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.now ? 'now' : ''}"><td>${r.season}${r.now ? ' (진행)' : ''}</td>${['sponsor', 'gate', 'tv', 'goods', 'total'].map(k => `<td>${Math.round(r[k])}</td>`).join('')}<td>${r.tax ? Math.round(r.tax * 10) / 10 : '—'}</td></tr>`).join('')}
    </tbody></table></div>
  </section>`;

  return `<div class="content-grid"><div>${revenue}${attendance}</div><div class="league-side">${budget}${tax}${history}</div></div>`;
}
