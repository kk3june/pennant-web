import test from 'node:test';
import assert from 'node:assert/strict';
import { SEASON_MONTHS, dateLabel, gameDate, gamesInMonth } from './calendar.js';

test('정규시즌은 4월 1일부터 9월 28일까지 펼쳐지고, 날짜는 경기 순서대로 늘어난다', () => {
  for (const total of [14, 28, 42]) {
    assert.equal(dateLabel(gameDate(1, 1, total)), '4월 1일(수)', '2026년 4월 1일은 수요일');
    assert.equal(dateLabel(gameDate(1, total, total)), '9월 28일(월)');
    const stamps = Array.from({ length: total }, (_, i) => gameDate(1, i + 1, total)).map(d => d.month * 100 + d.day);
    assert.ok(stamps.every((v, i) => i === 0 || v > stamps[i - 1]), '같은 날 두 경기 없음');
    const perMonth = SEASON_MONTHS.map(m => gamesInMonth(1, m, total).length);
    assert.equal(perMonth.reduce((a, b) => a + b, 0), total);
    assert.ok(Math.max(...perMonth) - Math.min(...perMonth) <= 1, `${total}경기: ${perMonth}`);
  }
  assert.equal(gameDate(2, 1, 14).year, 2027);
});
