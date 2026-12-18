// 구단 수입 내역과 경쟁균형세.
// 한 시즌 수입 = 중계권 + 스폰서·광고 + 관중 입장 + 굿즈. 구단의 기준 매출(finance.revenue)을 나눠 정한다.
//   중계권: 리그가 모든 구단에 똑같이 나눈다(시즌 시작에 한 번).
//   스폰서·광고: 구단이 시즌 시작에 계약한다(감독은 결과만 본다). 기준 매출에서 중계권을 뺀 몫의 SPLIT.sponsor.
//   관중 입장·굿즈: 홈경기마다 들어온다. 성적(승률·연승)과 스타 선수, 주말에 따라 늘고 준다.
//   보통 성적이면 시즌 합계가 기준 매출과 비슷해지고, 시즌 길이(72·144경기)와 상관없이 한 시즌 규모는 같다.
// 시즌이 끝나면(settleSeason) 내역을 기록으로 넘기고, 다음 시즌 기준 매출은 이번 시즌 실제 수입 쪽으로 움직인다.
// 경쟁균형세: 신인을 뺀 연봉 총액이 상한을 넘은 채 시즌을 마치면 초과분에 세금을 매겨 이적재정에서 낸다.
//   상한은 2026년(시즌 1) 143.97억에서 2028년까지 해마다 5% 오르고 그 뒤로는 그대로다(KBO 2025년 9월 발표).
//   세율은 2025년 개정 전 규정을 따른다: 처음 50%, 2년 연속 100%, 3년 연속부터 150%.
//   실제 규정의 신인 지명 순서 불이익은 신인 지명 제도가 생기면 붙인다.
import { playerOverall } from './data.js';

export const TV_SHARE = 90;
export const SPLIT = { sponsor: 0.6, gate: 0.28, goods: 0.12 };
export const STAR = 74;
export const TAX = { base: 143.97, growth: 0.05, growthYears: 2, rates: [0.5, 1, 1.5] };
// 연고지 구장 좌석 수와 보통 성적일 때 좌석이 차는 비율
export const STADIUM = { 서울: 24000, 부산: 23000, 인천: 23000, 대전: 17000, 광주: 20500, 대구: 24000, 수원: 18700, 창원: 18000, 울산: 12000 };
export const FILL = 0.62;

const round1 = value => Math.round(value * 10) / 10;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const players = club => [...club.hitters, ...club.pitchers];

export const capFor = season => Math.round(TAX.base * (1 + TAX.growth) ** Math.min(Math.max(season - 1, 0), TAX.growthYears) * 100) / 100;
// 경쟁균형세 계산 연봉: 신인은 뺀다.
export const capPayroll = club => round1(players(club).filter(p => !p.rookie).reduce((sum, p) => sum + p.salary, 0));
export const starsOf = club => players(club).filter(p => playerOverall(p) >= STAR).length;

// 이번 시즌 내역. 없으면(새 시즌·예전 세이브) 시즌 시작 몫으로 만든다.
export function ledgerOf(club, season) {
  const f = club.finance;
  if (f.ledger?.season !== season) {
    const rest = Math.max(0, f.revenue - TV_SHARE);
    f.ledger = { season, tv: TV_SHARE, sponsor: Math.round(rest * SPLIT.sponsor), gate: 0, goods: 0, homeGames: 0, attendance: [], form: [] };
  }
  return f.ledger;
}

export const ledgerTotal = l => round1(l.tv + l.sponsor + l.gate + l.goods);

// 성적이 관중·굿즈에 주는 배수: 승률(초반에는 5할 쪽으로 당김), 최근 연승·연패, 스타 선수
export function demand(club, record, form) {
  const games = record.w + record.l + record.t;
  const pct = (record.w + record.t / 2 + 5) / (games + 10);
  let streak = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === form[form.length - 1] && form[i] !== 'T'; i--) streak++;
  const hot = streak >= 3 ? clamp((streak - 2) * 0.04, 0, 0.16) * (form[form.length - 1] === 'W' ? 1 : -1) : 0;
  const stars = clamp((starsOf(club) - 1) * 0.03, -0.03, 0.12);
  return clamp(1 + (pct - 0.5) * 1.2 + hot + stars, 0.55, 1.5);
}

// 경기 하나의 수입: 홈 구단은 관중·굿즈를 벌고, 두 구단 모두 최근 성적에 결과를 남긴다.
// gamesPerTeam: 이번 시즌 구단당 경기 수(홈경기는 그 절반)
export function recordGameIncome(home, away, game, { season, gamesPerTeam, weekday, standings }) {
  const homeLedger = ledgerOf(home, season);
  const awayLedger = ledgerOf(away, season);
  const result = id => (game.winnerId === null ? 'T' : game.winnerId === id ? 'W' : 'L');
  const factor = demand(home, standings[home.id], homeLedger.form);
  const weekend = weekday === '토' || weekday === '일' ? 1.15 : 1;
  const seats = STADIUM[home.city] ?? 18000;
  const fans = Math.round(clamp(seats * FILL * factor * weekend, seats * 0.25, seats));
  const homeGames = Math.max(1, gamesPerTeam / 2);
  const rest = Math.max(0, home.finance.revenue - TV_SHARE);
  homeLedger.gate = round1(homeLedger.gate + rest * SPLIT.gate / homeGames * fans / (seats * FILL));
  homeLedger.goods = round1(homeLedger.goods + rest * SPLIT.goods / homeGames * factor);
  homeLedger.homeGames++;
  homeLedger.attendance.push(fans);
  homeLedger.form = [...homeLedger.form, result(home.id)].slice(-10);
  awayLedger.form = [...awayLedger.form, result(away.id)].slice(-10);
}

// 시즌 결산(market.js settleFinances에서 부른다): 세금을 매기고 내역을 기록으로 넘긴 뒤 다음 시즌 기준 매출을 정한다.
// 돌려주는 값은 낸 세금(억).
// gamesPerTeam: 이번 시즌 구단당 경기 수. 기록되지 않은 홈경기(내역이 생기기 전 세이브)는 기록된 경기 평균으로, 하나도 없으면 기본 몫으로 채운다.
export function settleSeason(club, season, gamesPerTeam) {
  const f = club.finance;
  const ledger = ledgerOf(club, season);
  const homeGames = Math.round(gamesPerTeam / 2);
  const missing = Math.max(0, homeGames - ledger.homeGames);
  if (missing) {
    const rest = Math.max(0, f.revenue - TV_SHARE);
    const per = key => (ledger.homeGames ? ledger[key] / ledger.homeGames : rest * SPLIT[key] / homeGames);
    ledger.gate = round1(ledger.gate + per('gate') * missing);
    ledger.goods = round1(ledger.goods + per('goods') * missing);
  }
  const over = round1(capPayroll(club) - capFor(season));
  let tax = 0;
  if (over > 0) {
    f.taxStreak = (f.taxStreak ?? 0) + 1;
    tax = round1(over * TAX.rates[Math.min(f.taxStreak, TAX.rates.length) - 1]);
  } else f.taxStreak = 0;
  const total = ledgerTotal(ledger);
  f.history = [{ season, tv: ledger.tv, sponsor: ledger.sponsor, gate: ledger.gate, goods: ledger.goods, total, tax,
    fans: ledger.attendance.length ? Math.round(ledger.attendance.reduce((a, b) => a + b, 0) / ledger.attendance.length) : 0 }, ...(f.history ?? [])].slice(0, 10);
  delete f.ledger;
  return { tax, total };
}

// 상한을 넘었을 때 시즌 끝에 낼 세금 예상
export function taxPreview(club, season) {
  const over = round1(capPayroll(club) - capFor(season));
  if (over <= 0) return { over, tax: 0, streak: 0 };
  const streak = (club.finance.taxStreak ?? 0) + 1;
  return { over, streak, rate: TAX.rates[Math.min(streak, TAX.rates.length) - 1], tax: round1(over * TAX.rates[Math.min(streak, TAX.rates.length) - 1]) };
}
