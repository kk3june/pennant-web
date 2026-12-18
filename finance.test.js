import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { SPLIT, TV_SHARE, capFor, capPayroll, ledgerOf, ledgerTotal, recordGameIncome, settleSeason, taxPreview } from './finance.js';

const blank = n => Array.from({ length: n }, () => ({ w: 0, l: 0, t: 0 }));

// 두 구단이 한 시즌을 번갈아 홈으로 치른다. winner: 경기 번호로 이긴 구단 ID(null이면 무승부)
function season(gamesPerTeam, winner) {
  const [home, away] = createTeams().slice(0, 2);
  const standings = blank(10);
  for (let i = 0; i < gamesPerTeam; i++) {
    const [h, a] = i % 2 ? [away, home] : [home, away];
    const game = { homeId: h.id, awayId: a.id, winnerId: winner(i, h, a) };
    recordGameIncome(h, a, game, { season: 1, gamesPerTeam, weekday: '수', standings });
    for (const club of [h, a]) {
      const row = standings[club.id];
      if (game.winnerId === null) row.t++; else if (game.winnerId === club.id) row.w++; else row.l++;
    }
  }
  return [home, away];
}

test('홈 구단만 관중·굿즈 수입을 벌고, 주말에는 관중이 더 많다', () => {
  const [home, away] = createTeams().slice(0, 2);
  const standings = blank(10);
  recordGameIncome(home, away, { homeId: home.id, awayId: away.id, winnerId: home.id }, { season: 1, gamesPerTeam: 144, weekday: '수', standings });
  recordGameIncome(home, away, { homeId: home.id, awayId: away.id, winnerId: home.id }, { season: 1, gamesPerTeam: 144, weekday: '토', standings });
  const l = ledgerOf(home, 1);
  assert.equal(l.homeGames, 2);
  assert.ok(l.gate > 0 && l.goods > 0);
  assert.ok(l.attendance[1] > l.attendance[0], '주말 관중');
  assert.equal(ledgerOf(away, 1).gate, 0);
  assert.equal(l.tv, TV_SHARE);
  assert.equal(l.sponsor, Math.round((home.finance.revenue - TV_SHARE) * SPLIT.sponsor));
});

test('보통 성적이면 시즌 수입이 기준 매출과 비슷하고, 시즌 길이와 상관없이 규모가 같다', () => {
  for (const games of [72, 144]) {
    const [home] = season(games, i => (i % 4 < 2 ? null : null));
    const ratio = ledgerTotal(ledgerOf(home, 1)) / home.finance.revenue;
    assert.ok(ratio > 0.93 && ratio < 1.07, `${games}경기: ${ratio}`);
  }
  const strong = season(144, (i, h, a) => (h.id === 0 || a.id === 0 ? 0 : null))[0];
  const weak = season(144, (i, h, a) => (h.id === 0 ? a.id : h.id))[0];
  assert.ok(ledgerTotal(ledgerOf(strong, 1)) > ledgerTotal(ledgerOf(weak, 1)), '잘하면 더 번다');
});

test('경쟁균형세: 신인은 빼고, 상한을 넘으면 처음 50%·2년 연속 100%·3년 연속부터 150%, 넘지 않으면 연속이 끊긴다', () => {
  assert.equal(capFor(1), 143.97);
  assert.equal(capFor(3), Math.round(143.97 * 1.05 ** 2 * 100) / 100);
  assert.equal(capFor(9), capFor(3), '2028년 뒤로는 그대로');
  const club = createTeams()[0];
  const people = [...club.hitters, ...club.pitchers];
  people[0].rookie = true;
  assert.equal(capPayroll(club), Math.round(people.slice(1).reduce((s, p) => s + p.salary, 0) * 10) / 10);
  const setPayroll = target => { const scale = target / capPayroll(club); for (const p of people) p.salary *= scale; };
  setPayroll(153.97);
  const over = Math.round((capPayroll(club) - capFor(1)) * 10) / 10;
  assert.equal(taxPreview(club, 1).tax, Math.round(over * 0.5 * 10) / 10);
  assert.equal(settleSeason(club, 1, 144).tax, Math.round(over * 0.5 * 10) / 10);
  assert.equal(settleSeason(club, 1, 144).tax, Math.round(over * 10) / 10);
  assert.equal(settleSeason(club, 1, 144).tax, Math.round(over * 1.5 * 10) / 10);
  setPayroll(100);
  assert.equal(settleSeason(club, 1, 144).tax, 0);
  assert.equal(club.finance.taxStreak, 0);
});

test('시즌 결산은 내역을 기록으로 넘기고, 기록되지 않은 홈경기는 평균으로 채운다', () => {
  const club = createTeams()[0];
  const { total } = settleSeason(club, 1, 144);
  const ratio = total / club.finance.revenue;
  assert.ok(ratio > 0.95 && ratio < 1.05, `${ratio}`);
  assert.equal(club.finance.history[0].season, 1);
  assert.equal(club.finance.ledger, undefined);
  assert.equal(ledgerOf(club, 2).gate, 0, '새 시즌 내역');
});
