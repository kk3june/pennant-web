import { parkFor } from '../parks.js';

export function parkSummary(clubId, factors = parkFor(clubId)) {
  return `<span class="nb">${parkFor(clubId).name}</span> · <span class="nb">홈런 ${Number(factors.homeRuns)}</span> · <span class="nb">2·3루타 ${Number(factors.extraBases)}</span>`;
}

export function parkPanel(clubId) {
  return `<section class="panel"><div class="panel-heading"><h2>홈구장</h2></div>
    <p>${parkSummary(clubId)}</p>
    <p class="card-note">100을 기준으로 지수가 높을수록 해당 타구 결과가 더 자주 나옵니다. 홈팀과 원정팀에 같은 지수가 적용됩니다.</p>
  </section>`;
}
