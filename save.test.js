import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_KEY, SAVE_KEY, exportSave, freshLeague, loadLeague, migrate, parseImport, parseSave, saveLeague } from './save.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}

test('저장 문자열이 없거나 깨졌거나 모르는 버전이면 구분해서 알려 준다', () => {
  assert.deepEqual(parseSave(null), { data: null, problem: null });
  assert.equal(parseSave('{not json').problem, 'corrupt');
  assert.equal(parseSave('[]').problem, 'corrupt');
  assert.equal(parseSave('42').problem, 'corrupt');
  assert.equal(parseSave(JSON.stringify({ version: 99 })).problem, 'unknown-version');
  assert.equal(parseSave(JSON.stringify(freshLeague())).problem, null);
});

test('새 리그는 1시즌 FA 명단으로 시작하고 정리를 두 번 해도 바뀌지 않는다', () => {
  const state = migrate(null);
  assert.equal(state.season, 1);
  assert.equal(state.market.season, 1);
  assert.ok(state.market.freeAgents.every(p => p.id.startsWith('fa1')));
  const once = JSON.stringify(state);
  assert.equal(JSON.stringify(migrate(JSON.parse(once))), once);
});

test('시즌 정보가 빠진 예전 이적시장은 현재 시즌으로 채운다', () => {
  const state = migrate(null);
  delete state.market.season;
  assert.equal(migrate(state).market.season, 1);
});

test('버전 1 저장은 진행 중 경기를 끝난 것으로 정리하고 기본값을 채운다', () => {
  const old = { ...freshLeague(), version: 1, teamId: 2, currentGame: { finished: false, decisions: [{}] } };
  const state = migrate(old);
  assert.equal(state.version, 2);
  assert.equal(state.currentGame.finished, true);
  assert.equal(state.currentGame.reported, true);
  assert.deepEqual(state.currentGame.decisions, []);
  assert.equal(state.trust, 50);
  assert.equal(state.speed, 1);
});

test('깨진 저장은 백업해 두고 새 리그를 돌려준다', () => {
  const storage = memoryStorage({ [SAVE_KEY]: '{broken' });
  const { state, problem } = loadLeague(storage);
  assert.equal(problem, 'corrupt');
  assert.equal(state.teamId, null);
  assert.equal(storage.map.get(BACKUP_KEY), '{broken');
  assert.equal(storage.map.get(SAVE_KEY), '{broken');
});

test('저장소를 쓸 수 없어도 예외 없이 실패만 알린다', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const { state, problem } = loadLeague(broken);
  assert.equal(problem, 'unavailable');
  assert.equal(saveLeague(broken, state), false);
  const storage = memoryStorage();
  assert.equal(saveLeague(storage, state), true);
  assert.equal(JSON.parse(storage.map.get(SAVE_KEY)).season, 1);
});

test('앱은 깨진 저장과 저장 실패에도 화면을 그리고 알림을 보여 준다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const map = new Map([[SAVE_KEY, '{broken']]);
  let full = false;
  globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('quota'); map.set(k, v); } };
  globalThis.window = { confirm: () => true, location: {} };
  await import('./app.js?save');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  assert.match(root.innerHTML, /읽을 수 없어 새 리그로 시작/);
  assert.match(root.innerHTML, /게스트로 바로 시작/);
  click('dismiss-notice');
  assert.doesNotMatch(root.innerHTML, /storage-notice/);
  full = true;
  click('select', { id: '0' });
  click('preseason-auto');
  assert.match(root.innerHTML, /저장하지 못했습니다/);
  full = false;
  click('view', { view: 'squad' });
  assert.doesNotMatch(root.innerHTML, /storage-notice/);
});

test('내보낸 기록은 그대로 다시 가져올 수 있다', () => {
  const state = migrate(null);
  state.teamId = 4;
  const { text, filename } = exportSave(state, new Date('2026-12-15T09:00:00Z'));
  assert.equal(filename, 'pennant-season1-club4-2026-12-15.json');
  const result = parseImport(text, state.teams.length);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data, JSON.parse(JSON.stringify(state)));
  assert.deepEqual(result.summary, { season: 1, round: 0, clubName: '광주 재규어스' });
  assert.equal(parseImport(JSON.stringify(state), 10).error, undefined, '감싸지 않은 저장 데이터도 받는다');
});

test('기록 파일이 아니거나 구조가 다르거나 화면에 코드를 넣으려는 파일은 거부한다', () => {
  const good = () => JSON.parse(JSON.stringify(migrate(null)));
  const check = (data, pattern) => assert.match(parseImport(typeof data === 'string' ? data : JSON.stringify(data), 10).error ?? '', pattern);
  check('not json', /기록 파일이 아닙니다/);
  check([1, 2], /기록 파일이 아닙니다/);
  check({ ...good(), version: 99 }, /열 수 없는/);
  check({ ...good(), teams: good().teams.slice(1) }, /구단 정보/);
  check({ ...good(), teamId: 12 }, /구단 정보/);
  const xss = good(); xss.teams[0].hitters[0].name = '<img src=x onerror=alert(1)>';
  check(xss, /허용되지 않는/);
  const attr = good(); attr.teams[1].short = 'a" onmouseover="x';
  check(attr, /허용되지 않는/);
  const css = good(); css.teams[2].color = 'red;background:url(//evil)';
  check(css, /허용되지 않는/);
  const kit = good(); kit.teams[3].kit.jersey = 'url(//evil)';
  check(kit, /허용되지 않는/);
  const key = good(); key.stats['<b>'] = {};
  check(key, /허용되지 않는/);
  assert.match(parseImport('x'.repeat(21 * 1024 * 1024), 10).error, /너무 크거나/);
});

test('앱에서 기록을 불러오면 확인 후 지금 기록을 백업하고 바꾼다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const map = new Map();
  let reloaded = 0;
  globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  globalThis.window = { location: { reload() { reloaded++; } } };
  await import('./app.js?import');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  click('select', { id: '0' });
  click('preseason-auto');
  assert.match(root.innerHTML, /data-action="export"/);
  assert.match(root.innerHTML, /data-import/);
  const before = map.get(SAVE_KEY);
  const other = migrate(null); other.teamId = 6; other.season = 3;
  const upload = text => {
    const input = { dataset: { import: '' }, value: 'C:\\fakepath\\save.json', files: [{ size: text.length, text: async () => text }] };
    listeners.change({ target: input });
    return input;
  };
  await upload('{"broken');
  await new Promise(r => setTimeout(r));
  assert.match(root.innerHTML, /기록을 불러오지 못했습니다/);
  click('dialog-cancel');
  const input = await upload(exportSave(other).text);
  await new Promise(r => setTimeout(r));
  assert.equal(input.value, '');
  assert.match(root.innerHTML, /이 기록을 불러올까요\?/);
  assert.match(root.innerHTML, /시즌 3/);
  click('import-confirm');
  await new Promise(r => setTimeout(r));
  assert.equal(reloaded, 1);
  assert.equal(map.get(BACKUP_KEY), before);
  assert.equal(JSON.parse(map.get(SAVE_KEY)).teamId, 6);
});

test('저장된 구단명과 색상은 불러올 때 코드의 최신 값으로 바뀐다', () => {
  const old = JSON.parse(JSON.stringify(migrate(null)));
  Object.assign(old.teams[0], { name: '옛 구단', short: '옛', city: '옛도시', color: '#000000' });
  delete old.teams[0].kit;
  const state = migrate(old);
  assert.deepEqual([state.teams[0].name, state.teams[0].short, state.teams[0].city, state.teams[0].color], ['서울 유니콘즈', '유니콘즈', '서울', '#9b6dff']);
  assert.equal(state.teams[0].kit.jersey, '#4b2a7a');
});

test('이닝·평균자책점 표기', async () => {
  const { innings, era } = await import('./format.js');
  assert.equal(innings(0), '0');
  assert.equal(innings(7), '2.1');
  assert.equal(innings(27), '9');
  assert.equal(era({ outs: 27, er: 3 }), '3.00');
  assert.equal(era({ outs: 0, er: 0 }), '—');
});

test('예전 8구단 세이브: 시작 전이면 바로 10구단 144경기로, 진행 중이면 그 시즌을 마치고 다음 시즌부터 바꾼다', () => {
  assert.equal(migrate(null).seasonLength, 144);
  assert.equal(migrate(null).teams.length, 10);
  const legacy = (extra) => {
    const state = migrate(null);
    state.teams = state.teams.slice(0, 8);
    state.standings = state.standings.slice(0, 8);
    return Object.assign(state, extra);
  };
  const before = migrate(legacy({ seasonLength: 28, round: 0 }));
  assert.equal(before.teams.length, 10, '시작 전이면 바로 확장');
  assert.equal(before.standings.length, 10);
  assert.equal(before.seasonLength, 144);
  assert.equal(before.nextSeasonLength, undefined);
  const ids = before.teams.flatMap(c => [...c.hitters, ...c.pitchers].map(p => p.id));
  assert.equal(new Set(ids).size, ids.length, '새 구단 선수 ID가 겹치지 않는다');
  const during = migrate(legacy({ seasonLength: 140, round: 10 }));
  assert.equal(during.teams.length, 8, '진행 중인 시즌은 8구단으로 마친다');
  assert.equal(during.seasonLength, 140);
  assert.equal(during.nextSeasonLength, 144);
  const chosen = migrate(legacy({ seasonLength: 14, round: 3, nextSeasonLength: 72 }));
  assert.equal(chosen.nextSeasonLength, 72, '이미 고른 다음 시즌 길이는 둔다');
  const old = legacy({ round: 5 });
  delete old.seasonLength;
  migrate(old);
  assert.equal(old.seasonLength, 14, '길이가 없던 옛 세이브는 14경기였다');
  assert.equal(old.nextSeasonLength, 144);
});

test('투수가 4명뿐이던 예전 구단은 불러올 때 선발 5명·불펜 7명이 되도록 새 투수를 더하고, 늘어난 연봉 때문에 시즌을 막지 않는다', () => {
  const old = migrate(null);
  for (const club of old.teams) club.pitchers = club.pitchers.slice(0, 4);
  const state = migrate(old);
  for (const club of state.teams) {
    assert.equal(club.pitchers.length, 12, club.name);
    const ids = club.pitchers.map(p => p.id);
    assert.equal(new Set(ids).size, ids.length);
    const pay = [...club.hitters, ...club.pitchers].reduce((sum, p) => sum + p.salary, 0);
    assert.ok(pay <= club.finance.operating + 0.1, `${club.name} 연봉 ${pay.toFixed(1)} / 운영 ${club.finance.operating}`);
  }
});
