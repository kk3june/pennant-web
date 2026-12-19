import test from 'node:test';
import assert from 'node:assert/strict';

test('다음 공과 다음 타석 버튼: 투구 중 다음 타석은 그 타석 결과부터 보여 주고, 벤치 지시도 결과를 먼저 공개한다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  globalThis.window = { location: {} };
  await import('./app.js?pitch');
  globalThis.__pitchListeners = listeners;
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  const game = () => JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
  click('select', { id: '2' });
  click('preseason-auto');
  click('play');
  let guard = 0;
  do { click('pitch'); } while (!/data-view="pitch"/.test(root.innerHTML) && ++guard < 400);
  const atBats = game().events.length;
  const event = game().events.at(-1);
  assert.match(root.innerHTML, /타석 진행 중/);
  assert.match(root.innerHTML, /타석 결과/);
  assert.doesNotMatch(root.innerHTML, /data-action="reveal"|결과 확인 후 작전 선택/);
  assert.match(root.innerHTML, /투구 기록 · 1구/);
  assert.match(root.innerHTML, new RegExp(`data-replay="${atBats}-1"`));
  click('step');
  assert.equal(game().events.length, atBats, '다음 타석이 아니라 지금 타석의 결과');
  assert.match(root.innerHTML, new RegExp(`data-play="${event.outcome}"`));
  click('step');
  assert.equal(game().events.length, atBats + 1);
  guard = 0;
  do { click('pitch'); } while (!/data-view="pitch"/.test(root.innerHTML) && ++guard < 400);
  click('live-tactic', { group: 'batting', value: 'power' });
  assert.doesNotMatch(root.innerHTML, /data-view="pitch"/);
});

test('진행 중인 경기가 없을 때 경기 진행 버튼이 눌려도 멈추지 않는다', async () => {
  const { state } = await import('./store.js');
  const listeners = globalThis.__pitchListeners;
  assert.ok(listeners, '앞 테스트가 앱을 띄운다');
  const saved = state.currentGame;
  state.currentGame = null;
  for (const action of ['pitch', 'step', 'decision', 'skip']) {
    listeners.click({ target: { closest() { return { dataset: { action }, disabled: false }; } } });
  }
  state.currentGame = saved;
});

test('결과 장면은 타구와 주루 거리에 따라 길이가 다르고, 땅볼은 송구가 타자 주자보다 먼저 1루에 닿는다', async () => {
  const { PLAY_TIME, playTimeline, runnerLegs } = await import('./views/field.js');
  const { AUTO_MS, resultDelay } = await import('./views/game.js');
  const ev = (outcome, extra = {}) => ({ outcome, beforeBases: [null, null, null], bases: [null, null, null], runs: 0, pitchTypes: [['FF', 145]], pitches: 'X', ...extra });
  const single = ev('1B', { bases: ['b', null, null] });
  const double = ev('2B', { bases: [null, 'b', null] });
  const homer = ev('HR', { runs: 1 });
  const ground = ev('GO');
  assert.deepEqual(runnerLegs(double), [[0, 2]]);
  assert.deepEqual(runnerLegs(homer), [[0, 4]]);
  const end = e => playTimeline(e).end;
  assert.ok(end(ground) < end(single) && end(single) < end(double) && end(double) < end(homer));
  // 단타 이상은 공 하나 던지는 장면보다 확실히 길다.
  assert.ok(resultDelay(single) > AUTO_MS.pitch + 500, `${resultDelay(single)}`);
  assert.ok(resultDelay(homer) > resultDelay(double) && resultDelay(double) > resultDelay(single));
  // 땅볼: 송구 도착이 타자 주자의 1루 도착보다 빠르다.
  const t = playTimeline(ground);
  assert.ok(t.landed + t.throwTime < t.runStart + PLAY_TIME.base);
  // 득점 연출은 주자가 홈을 밟는 시점에 맞춘다: 2루 주자가 단타에 홈인.
  const scored = ev('1B', { beforeBases: [null, 'r', null], bases: ['b', null, null], runs: 1 });
  const s = playTimeline(scored);
  assert.equal(s.scoreAt.toFixed(2), (s.runStart + 2 * PLAY_TIME.base).toFixed(2));
  // 삼진은 시간표를 쓰지 않는다.
  assert.equal(playTimeline(ev('K')), null);
});

test('아슬아슬한 판정: 병살은 2루와 1루에서 아웃 도장, 도루는 슬로모션으로 보여 주고 그만큼 더 머문다', async () => {
  const { closeCalls, defensivePlay, playTimeline, relayThrows, slowExtraMs, slowWindow } = await import('./views/field.js');
  const { resultDelay } = await import('./views/game.js');
  const ev = (outcome, extra = {}) => ({ outcome, beforeBases: [null, null, null], bases: [null, null, null], runs: 0, pitchTypes: [['FF', 145]], pitches: 'X', ...extra });
  const dp = ev('DP', { beforeBases: ['r', null, null], hitX: 180 });
  const t = playTimeline(dp);
  const throws = relayThrows(dp, defensivePlay(dp).relay, t.landed, t.throwTime);
  assert.equal(throws.length, 2, '중계를 거쳐 1루까지 두 번 던진다');
  assert.ok(throws[0].at < throws[1].at && Math.abs(throws[1].at - (t.landed + t.throwTime)) < 1e-9);
  const calls = closeCalls(dp, throws, t);
  assert.deepEqual(calls.map(c => c.safe), [false, false]);
  assert.equal(slowWindow(dp, calls), null, '병살은 슬로모션 없이 도장만');
  const steal = ev('SB', { base: 1, beforeBases: ['r', null, null], bases: [null, 'r', null] });
  const [call] = closeCalls(steal, [], null);
  assert.ok(call.safe && call.tag && call.close);
  const [from, to] = slowWindow(steal, [call]);
  assert.ok(from < call.at && call.at < to);
  assert.ok(slowExtraMs(steal) > 500 && resultDelay(steal) >= 2400 + slowExtraMs(steal));
});

test('송구 아웃: 단타에 1루 주자가 3루에서, 2루 주자가 홈에서 태그 아웃되고, 외야 뜬공은 그쪽 외야수가 잡는다', async () => {
  const { closeCalls, defensivePlay, playTimeline, relayThrows, thrownOut, PLAY_TIME } = await import('./views/field.js');
  const ev = (outcome, extra = {}) => ({ outcome, beforeBases: ['a', null, null], bases: ['b', null, null], runs: 0, pitchTypes: [['FF', 145]], pitches: 'X', hitX: 150, ...extra });
  const third = ev('1B', { note: 'a 3루에서 아웃', outs: 1 });
  assert.deepEqual(thrownOut(third), { from: 1, to: 3 });
  const t = playTimeline(third);
  const { relay, targets } = defensivePlay(third);
  assert.match(relay, /L91 171$/, '3루로 던진다');
  assert.ok(targets['3B']);
  const [call] = closeCalls(third, relayThrows(third, relay, t.landed, t.throwTime), t);
  assert.ok(!call.safe && call.tag && call.close);
  assert.ok(call.at >= t.runStart + 2 * PLAY_TIME.base - 0.05, '주자가 3루에 닿을 때 태그');
  assert.ok(t.end >= call.at, '장면은 태그가 끝날 때까지 이어진다');
  assert.deepEqual(thrownOut(ev('1B', { beforeBases: [null, 'a', null], note: 'a 홈에서 아웃' })), { from: 2, to: 4 });
  // 외야 뜬공: 공이 떨어지는 자리로 그쪽 외야수가 간다.
  for (const [x, fielder] of [[80, 'LF'], [200, 'CF'], [320, 'RF']]) {
    const play = defensivePlay(ev('FO', { hitX: x, hitY: 60 }));
    const end = play.flight.match(/(-?[\d.]+) (-?[\d.]+)$/).slice(1).map(Number);
    assert.equal(end[0], x);
    assert.ok(Math.abs(play.targets[fielder][0] - x) < 1, `${x} → ${fielder}`);
  }
});
