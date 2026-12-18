import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSchedule } from './data.js';

test('시즌 일정은 14경기 단위로 반복되고 모든 팀이 홈·원정을 같은 수만큼 치른다', () => {
  for (const cycles of [1, 2, 3]) {
    const schedule = makeSchedule(8, cycles);
    assert.equal(schedule.length, 14 * cycles);
    for (let id = 0; id < 8; id++) {
      const games = schedule.flat().filter(pair => pair.includes(id));
      assert.equal(games.length, 14 * cycles);
      assert.equal(games.filter(([home]) => home === id).length, 7 * cycles);
    }
    for (const round of schedule) assert.equal(new Set(round.flat()).size, 8, '한 라운드에 모든 팀이 한 번씩');
  }
});

test('시즌 길이를 고르면 그 경기 수로 시즌을 치르고, 시즌 중에 바꾸면 다음 시즌부터 적용한다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  globalThis.window = { location: {} };
  await import('./app.js?season');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  const saved = () => JSON.parse(storage.get('pennant-mvp-v1'));

  click('guest-start');
  assert.match(root.innerHTML, /144경기 정규시즌/);
  click('preview', { id: '4' });
  assert.match(root.innerHTML, /시즌 길이/);
  click('season-length', { value: '72' });
  assert.equal(saved().seasonLength, 72);
  assert.match(root.innerHTML, /data-value="72" class="selected"/);
  click('select', { id: '4' });
  click('preseason-auto');
  click('view', { view: 'league' });
  assert.match(root.innerHTML, /0 \/ 72경기/);
  // 훈련: 개인 훈련을 지정하면 그 능력치가 시즌 중에 오른다.
  click('view', { view: 'training' });
  assert.match(root.innerHTML, /팀 훈련/);
  assert.match(root.innerHTML, /잠재력 [SABCD]/);
  const young = saved().teams[4].hitters.filter(p => p.age <= 25).sort((a, b) => a.age - b.age)[0];
  listeners.change({ target: { dataset: { trainFocus: young.id }, value: 'power' } });
  assert.equal(saved().training.focus[young.id], 'power');
  click('training-team', { value: 'batting' });
  // 수비 위치: 1번 타자를 다른 자리로 옮기면 그 자리 선수와 맞바꾸고, 경기에도 반영된다.
  click('view', { view: 'squad' });
  assert.match(root.innerHTML, /data-position-player=/);
  const lineup = saved().lineup;
  const first = lineup[0];
  const firstPos = saved().teams[4].hitters.find(p => p.id === first).position;
  const target = firstPos === 'SS' ? '2B' : 'SS';
  const holder = saved().teams[4].hitters.find(p => lineup.includes(p.id) && p.position === target)?.id;
  listeners.change({ target: { dataset: { positionPlayer: first }, value: target } });
  assert.equal(saved().positions[first], target);
  if (holder) assert.equal(saved().positions[holder], firstPos);
  assert.equal(saved().training.team, 'batting');
  click('view', { view: 'league' });
  assert.match(root.innerHTML, /다음 경기 4월 1일\(수\)/);
  assert.match(root.innerHTML, /SEASON CALENDAR/);
  click('view', { view: 'home' });

  for (let i = 0; i < 72; i++) {
    click('play');
    if (i === 0) assert.equal(Object.entries(saved().currentGame.defense[4]).find(([, id]) => id === first)[0], target, '경기 수비 위치에 반영');
    click('skip');
    click('continue');
    if (i === 3) {
      click('view', { view: 'club' });
      click('season-length', { value: '144' });
      assert.equal(saved().seasonLength, 72, '시즌 중에는 이번 시즌 길이를 바꾸지 않는다');
      assert.equal(saved().nextSeasonLength, 144);
      assert.match(root.innerHTML, /다음 시즌부터 144경기/);
      click('view', { view: 'home' });
    }
  }
  const season = saved();
  assert.equal(season.round, 72);
  const grown = season.teams[4].hitters.find(p => p.id === young.id);
  assert.ok(grown.power > young.power, `${young.power} → ${grown.power}`);
  assert.ok(season.training.gains.some(g => g.id === young.id && g.key === 'power'));
  // 월간 결산: 4~9월 여섯 번, 성적 합계는 시즌 성적과 같고 선수 월별 기록 합은 시즌 기록과 같다.
  assert.equal(season.monthReports.length, 6);
  assert.deepEqual(season.monthReports.map(r => r.month), [4, 5, 6, 7, 8, 9]);
  const mineRow = season.standings[4];
  for (const key of ['w', 'l', 't']) assert.equal(season.monthReports.reduce((sum, r) => sum + r[key], 0), mineRow[key]);
  assert.equal(season.monthReports.reduce((sum, r) => sum + r.runs, 0), mineRow.runs);
  for (const p of season.teams[4].hitters) {
    const ab = Object.values(season.monthly).reduce((sum, box) => sum + (box.players[p.id]?.ab ?? 0), 0);
    assert.equal(ab, season.stats[p.id]?.ab ?? 0, p.name);
  }
  assert.equal(season.monthReport.month, 9);
  assert.match(root.innerHTML, /9월 결산/);
  assert.match(root.innerHTML, /월간 MVP 타자/);
  // 코치 보고로 알아낸 특성은 선수 카드에 표시된다.
  const found = season.monthReports.flatMap(r => r.discoveries);
  assert.equal(found.length, Object.keys(season.traitsKnown).length);
  assert.ok(found.length > 0, '72경기 시즌에 한 명 이상 알아낸다');
  click('view', { view: 'squad' });
  assert.match(root.innerHTML, /class="trait/);
  click('view', { view: 'home' });
  click('dismiss-month');
  assert.equal(saved().monthReport, null);
  assert.doesNotMatch(root.innerHTML, /9월 결산/);
  assert.ok(season.standings.every(row => row.w + row.l + row.t === 72));
  // 재정: 홈 36경기의 관중 수입이 쌓이고 재정 화면에 수입 내역과 경쟁균형세가 보인다.
  assert.equal(season.teams[4].finance.ledger.homeGames, 36);
  click('view', { view: 'finance' });
  assert.match(root.innerHTML, /이번 시즌 수입/);
  assert.match(root.innerHTML, /경쟁균형세/);
  assert.match(root.innerHTML, /평균 관중/);
  click('view', { view: 'home' });

  click('next-season');
  for (let i = 0; i < 4 && !root.innerHTML.includes('data-action="next-season"'); i++) {
    click('postseason');
    if (saved().currentGame) { click('skip'); click('continue'); }
  }
  click('next-season');
  const next = saved();
  assert.equal(next.season, 2);
  assert.equal(next.seasonLength, 144);
  assert.equal(next.nextSeasonLength, undefined);
  assert.equal(next.teams[4].finance.history[0].season, 1, '지난 시즌 수입이 기록으로 남는다');
  assert.deepEqual(next.monthReports, [], '새 시즌은 월별 기록을 비운다');
  assert.deepEqual(next.traitsKnown, season.traitsKnown, '알아낸 특성은 다음 시즌에도 남는다');
  click('view', { view: 'league' });
  assert.match(root.innerHTML, /다음 경기 4월 1일\(목\)/, '2027년 4월 1일은 목요일');
  // 지난 시즌은 보관함(테스트에서는 localStorage 대체 경로)에 한 덩어리로 남고, 진행 중 세이브의 대기열은 비워진다.
  await new Promise(r => setTimeout(r));
  const record = JSON.parse(storage.get('pennant-season-1'));
  assert.equal(record.season, 1);
  assert.equal(record.games, 72);
  assert.equal(record.teamId, 4);
  assert.equal(record.results.length, 72);
  assert.equal(record.monthReports.length, 6);
  assert.deepEqual(record.standings, season.standings);
  for (const [id, line] of Object.entries(season.stats)) assert.deepEqual(record.players[id]?.stats, line, id);
  assert.equal(record.players[young.id].ratings.power, grown.power, '시즌 끝 능력치(나이 들기 전)');
  assert.equal(record.players[young.id].age, grown.age);
  assert.equal(record.gains[young.id].power, season.training.gains.filter(g => g.id === young.id && g.key === 'power').length);
  assert.ok(record.postseason.champion !== undefined);
  assert.equal(saved().archivePending, undefined);
});
