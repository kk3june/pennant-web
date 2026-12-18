import test from 'node:test';
import assert from 'node:assert/strict';

const map = new Map();
let writes = 0;
globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { writes++; map.set(k, v); }, removeItem: k => map.delete(k) };
const { state, team } = await import('./store.js');
const { quickPlay } = await import('./league.js');
const { gameDate } = await import('./calendar.js');
const { DEFAULT_TACTICS } = await import('./sim.js');
const saved = () => JSON.parse(map.get('pennant-mvp-v1'));

test('한꺼번에 진행: 내 경기도 결과만 내며 치르고, 끝날 때 한 번만 저장하고, 멈춘 이유를 남긴다', async () => {
  assert.equal(state.seasonLength, 144, '새 리그는 144경기');
  state.teamId = 0;
  state.lineup = team(0).hitters.slice(0, 9).map(p => p.id);
  state.pitcherId = team(0).pitchers[0].id;
  state.tactics = { ...DEFAULT_TACTICS };

  writes = 0;
  const week = quickPlay('week');
  assert.ok(week.games >= 4 && week.games <= 7, `${week.games}경기`);
  assert.equal(week.w + week.l + week.t, week.games);
  assert.equal(state.currentGame, null);
  assert.equal(state.results.length, week.games, '내 경기 결과가 남는다');
  assert.equal(writes, 1, '진행이 끝날 때 한 번만 저장');
  assert.equal(saved().round, week.games);
  assert.deepEqual(saved().quickReport, week);
  const first = gameDate(1, 1, 144), last = gameDate(1, week.games, 144);
  assert.ok(Date.UTC(last.year, last.month - 1, last.day) - Date.UTC(first.year, first.month - 1, first.day) < 7 * 86400000);

  const month = quickPlay('month');
  assert.match(month.reason, /4월 결산|이적|정규시즌/);
  if (/결산/.test(month.reason)) assert.equal(state.monthReport.month, 4);

  // 결정할 일까지는 월간 결산을 지나친다: 시즌이 끝나거나 이적 제안·요청·마감에서 멈춘다.
  // 관리하지 않아도 정상 운영이면 이적 요청으로 자주 멈추지 않는다(144경기 사기 균형).
  let guard = 0, requests = 0;
  while (state.round < 144 && guard++ < 200) {
    const r = quickPlay('decision');
    assert.doesNotMatch(r.reason, /결산/);
    if (/이적을 요청/.test(r.reason)) requests++;
  }
  assert.ok(requests <= 3, `이적 요청으로 ${requests}번 멈춤`);
  assert.equal(state.round, 144);
  assert.equal(quickPlay('week'), null, '정규시즌이 끝나면 진행하지 않는다');
  // 투수 사용량이 현실적이다: 선발(26경기 이상 등판, 부상 결장 제외)은 평균 140~200이닝이고 누구도 220이닝을 넘지 않으며,
  // 어떤 투수도 90경기를 넘게 나오지 않는다.
  const { rotationOf } = await import('./roster.js');
  const starters = state.teams.flatMap(club => rotationOf(club)).map(p => state.stats[p.id]).filter(s => (s?.games ?? 0) >= 26);
  const innings = starters.map(s => s.outs / 3);
  const average = innings.reduce((a, b) => a + b, 0) / innings.length;
  assert.ok(average >= 140 && average <= 200, `선발 평균 ${average.toFixed(0)}이닝`);
  assert.ok(Math.max(...innings) <= 220, `가장 많이 던진 선발 ${Math.max(...innings).toFixed(0)}이닝`);
  for (const club of state.teams) for (const p of club.pitchers) assert.ok((state.stats[p.id]?.games ?? 0) <= 90, `${club.short} ${p.name} ${state.stats[p.id]?.games}경기`);
});
