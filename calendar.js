// 시즌 달력. 정규시즌 경기를 4월 1일부터 9월 28일까지 고르게 펼친다.
// 시즌 1은 2026년이고, 요일은 실제 달력을 따른다.
export const SEASON_MONTHS = [4, 5, 6, 7, 8, 9];
const DAY = 86400000;

export const seasonYear = season => 2025 + season;

function seasonRange(season) {
  const year = seasonYear(season);
  return { year, start: Date.UTC(year, 3, 1), end: Date.UTC(year, 8, 28) };
}

// game: 1부터 세는 경기 번호, total: 정규시즌 경기 수
export function gameDate(season, game, total) {
  const { year, start, end } = seasonRange(season);
  const days = Math.round((end - start) / DAY);
  const offset = total <= 1 ? 0 : Math.round((Math.min(Math.max(game, 1), total) - 1) * days / (total - 1));
  const date = new Date(start + offset * DAY);
  return { year, month: date.getUTCMonth() + 1, day: date.getUTCDate(), weekday: '일월화수목금토'[date.getUTCDay()] };
}

export function dateLabel(date) {
  return `${date.month}월 ${date.day}일(${date.weekday})`;
}

export function shortDate(date) {
  return `${date.month}/${date.day}`;
}

// 그 달에 잡힌 경기 번호 목록
export function gamesInMonth(season, month, total) {
  return Array.from({ length: total }, (_, i) => i + 1).filter(game => gameDate(season, game, total).month === month);
}
