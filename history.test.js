import test from 'node:test';
import assert from 'node:assert/strict';

const map = new Map();
globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
const { createTeams } = await import('./data.js');
const { makePastSeasons, PAST_SEASONS } = await import('./history.js');
const store = await import('./store.js');
const { recordsPanel, seasonLines, hitterRates, sumLines, HITTER_KEYS } = await import('./views/records.js');

test('새 리그 선수의 지난 3시즌: 20세 이후만, 어릴수록 능력치가 낮고, 같은 리그면 같은 기록이다', () => {
  const teams = createTeams();
  const seasons = makePastSeasons(teams);
  assert.equal(seasons.length, PAST_SEASONS);
  assert.deepEqual(seasons.map(r => r.season), [-2, -1, 0]);
  assert.deepEqual(makePastSeasons(createTeams()), seasons, '같은 리그면 같은 기록');
  const players = teams.flatMap(c => [...c.hitters, ...c.pitchers]);
  for (const r of seasons) for (const p of players) {
    const line = r.players[p.id];
    const age = p.age - (1 - r.season);
    if (age < 20) { assert.equal(line, undefined, `${p.name} ${age}세는 프로 전`); continue; }
    assert.equal(line.age, age);
    assert.ok(line.stats.ab > 0 || line.stats.outs > 0);
  }
  const young = players.find(p => p.position && p.age <= 24 && p.age >= 23);
  assert.ok(seasons[2].players[young.id].ratings.power <= young.power, '젊은 선수는 지난해에 더 약했다');
  // 리그 전체 타격 환경은 경기 엔진의 시즌과 비슷하다(타율 .25~.31).
  const lines = Object.values(seasons[2].players).filter(l => l.position && l.stats.ab > 300).map(l => l.stats);
  const total = sumLines(lines, HITTER_KEYS);
  assert.ok(total.h / total.ab > 0.25 && total.h / total.ab < 0.31, (total.h / total.ab).toFixed(3));
});

test('선수 카드 기록표: 지난 시즌·진행 중 시즌·통산을 보이고, 새 리그의 지난 시즌은 한 번만 만든다', () => {
  assert.equal(store.ensurePastSeasons(), true);
  assert.equal(store.ensurePastSeasons(), false, '리그마다 한 번');
  assert.equal(store.archived.length, PAST_SEASONS);
  const club = store.teams[0];
  const p = club.hitters.find(h => !h.bench && h.age >= 23);
  store.state.stats = { [p.id]: { g: 2, ab: 8, h: 3, d: 1, t: 0, hr: 1, rbi: 2, bb: 2, so: 1, sb: 1 } };
  const rows = seasonLines(p, club);
  assert.equal(rows[0].label, '2026*');
  assert.ok(rows[0].current);
  assert.deepEqual(rows.slice(1).map(r => r.label), ['2025', '2024', '2023']);
  assert.deepEqual(hitterRates(rows[0].stats), { avg: '.375', ops: '1.375' });
  const html = recordsPanel(p, club);
  assert.match(html, /<td>통산<\/td>|colspan="3">통산/);
  assert.match(html, /진행 중인 시즌/);
  const pitcher = club.pitchers[0];
  assert.match(recordsPanel(pitcher, club), /평균자책/);
});
