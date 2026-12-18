// 승리 확률: 점수 차, 남은 이닝, 지금 주자·아웃 상황으로 홈팀이 이길 확률을 어림한다.
// 반 이닝 득점은 평균 RUNS_PER_HALF, 분산 VAR_PER_HALF인 정규분포로 보고, 지금 공격 중인 반 이닝은 주자·아웃별 기대 득점(RE)을 쓴다.
const RUNS_PER_HALF = 0.53, VAR_PER_HALF = 0.95;
// 기대 득점: [아웃][주자(1루=1, 2루=2, 3루=4를 더한 값)]
const RE = [
  [0.48, 0.85, 1.1, 1.43, 1.32, 1.8, 1.97, 2.29],
  [0.25, 0.5, 0.66, 0.88, 0.94, 1.13, 1.4, 1.54],
  [0.1, 0.22, 0.32, 0.43, 0.36, 0.48, 0.57, 0.75]
];

function normal(z) {
  // 표준정규분포 누적확률(Abramowitz-Stegun 근사)
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

// 상황 하나: { inning, half, outs, bases: [1루, 2루, 3루], home, away }(점수). 3아웃이면 다음 반 이닝 시작으로 본다.
export function homeWinChance({ inning, half, outs, bases, home, away }) {
  if (outs >= 3) { [inning, half, outs, bases] = half === 'top' ? [inning, 'bottom', 0, []] : [inning + 1, 'top', 0, []]; }
  const diff = home - away;
  // 9회 이후 말 공격에서 홈팀이 앞서면 끝, 9회 이후 초가 끝났는데 홈팀이 앞서도 끝.
  if (inning >= 9 && half === 'bottom' && diff > 0) return 1;
  const mask = (bases?.[0] ? 1 : 0) + (bases?.[1] ? 2 : 0) + (bases?.[2] ? 4 : 0);
  const now = RE[Math.min(2, outs)][mask];
  const last = Math.max(9, inning);
  // 남은 반 이닝 수(지금 반 이닝 제외)
  const awayLeft = half === 'top' ? last - inning : last - inning;
  const homeLeft = half === 'top' ? last - inning + 1 : last - inning;
  let mean = diff + (homeLeft - awayLeft) * RUNS_PER_HALF;
  let variance = (homeLeft + awayLeft) * VAR_PER_HALF;
  if (half === 'top') mean -= now; else mean += now;
  variance += VAR_PER_HALF * 0.7;
  return Math.min(0.995, Math.max(0.005, normal(mean / Math.sqrt(variance))));
}

// 경기 흐름: 시작(0.5)과 타석마다 [진행(반 이닝 단위), 홈팀 승리 확률]. upto: 앞에서부터 이만큼의 장면만.
export function winSeries(game, upto = game.events.length) {
  const points = [[0, 0.5]];
  for (const e of game.events.slice(0, upto)) {
    const x = (e.inning - 1) * 2 + (e.half === 'bottom' ? 1 : 0) + Math.min(3, e.outs) / 3;
    const ended = game.finished && e === game.events.at(-1) && upto === game.events.length;
    const p = ended ? (game.winnerId === game.homeId ? 1 : game.winnerId === null ? 0.5 : 0)
      : homeWinChance({ inning: e.inning, half: e.half, outs: e.outs, bases: e.bases, home: e.score[game.homeId], away: e.score[game.awayId] });
    points.push([x, p]);
  }
  return points;
}

// 승리 확률 그래프. mine: 보는 쪽 구단(이 구단의 승리 확률로 그린다).
export function winGraph(game, mineId, upto) {
  const series = winSeries(game, upto);
  const flip = mineId !== game.homeId;
  const W = 300, H = 84, span = Math.max(18, Math.ceil(series.at(-1)[0] / 2) * 2);
  const pt = ([x, p]) => [(x / span) * W, (flip ? p : 1 - p) * H];
  const line = series.map(pt).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const now = flip ? 1 - series.at(-1)[1] : series.at(-1)[1];
  const mine = flip ? game.awayId : game.homeId;
  const ticks = Array.from({ length: span / 2 - 1 }, (_, i) => `<line x1="${((i + 1) * 2 / span) * W}" x2="${((i + 1) * 2 / span) * W}" y1="0" y2="${H}"/>`).join('');
  const [lastX] = pt(series.at(-1));
  return `<div class="win-graph"><div class="win-head"><span>우리 팀 승리 확률</span><strong data-trend="${now >= 0.5 ? 'up' : 'down'}">${Math.round(now * 100)}%</strong></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="우리 팀 승리 확률 ${Math.round(now * 100)}%">
      <g class="win-ticks">${ticks}</g><line class="win-mid" x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}"/>
      <clipPath id="win-up"><rect width="${W}" height="${H / 2}"/></clipPath><clipPath id="win-down"><rect y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath>
      <path d="${line} L${lastX.toFixed(1)} ${H / 2} L0 ${H / 2} Z" class="win-area up" clip-path="url(#win-up)" style="--c:${mine === game.homeId ? 'var(--home)' : 'var(--away)'}"/>
      <path d="${line} L${lastX.toFixed(1)} ${H / 2} L0 ${H / 2} Z" class="win-area down" clip-path="url(#win-down)"/>
      <path d="${line}" class="win-line"/>
    </svg><div class="win-axis"><span>1회</span><span>${span / 2}회</span></div></div>`;
}
