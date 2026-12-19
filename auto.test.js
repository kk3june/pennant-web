import test from 'node:test';
import assert from 'node:assert/strict';

test('자동 관전은 공을 하나씩 보여 주고, 결과는 마지막 공에서 공개하며 배속만큼 빨라진다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  globalThis.window = { location: {} };
  const timers = [];
  const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  globalThis.clearTimeout = () => {};
  try {
    await import('./app.js?auto');
    const { AUTO_MS, resultDelay } = await import('./views/game.js');
    const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
    const game = () => JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
    const resultMs = resultDelay;
    click('select', { id: '1' });
    click('preseason-auto');
    click('play');
    click('auto');
    assert.equal(timers.at(-1).ms, AUTO_MS.pitch);

    // 공이 여러 개인 타석이 나올 때까지 진행하며 한 타석을 따라간다.
    let event;
    for (let guard = 0; guard < 400; guard++) {
      timers.at(-1).fn();
      event = game().events.at(-1);
      if (event.pitches?.length >= 3 && /data-view="pitch"/.test(root.innerHTML)) break;
    }
    const total = event.pitches.length;
    const scheduled = timers.length, beforeToggle = game().events.length;
    click('camera');
    assert.match(root.innerHTML, /data-camera="full"/);
    assert.match(root.innerHTML, /data-action="camera" aria-pressed="true"/);
    click('camera');
    assert.match(root.innerHTML, /data-camera="broadcast"/);
    assert.equal(timers.length, scheduled);
    assert.equal(game().events.length, beforeToggle);
    const atBats = game().events.length;
    assert.match(root.innerHTML, /1구 /);
    assert.match(root.innerHTML, /class="count-board"/);
    assert.equal(timers.at(-1).ms, AUTO_MS.pitch, '투구 사이 간격');
    assert.doesNotMatch(root.innerHTML, /data-play="(1B|2B|3B|HR|K|BB|GO|FO|DP|SF)"/, '결과는 아직 공개하지 않는다');
    for (let shown = 2; shown < total; shown++) {
      timers.at(-1).fn();
      assert.match(root.innerHTML, new RegExp(`${shown}구 `));
      assert.equal(game().events.length, atBats, '공을 보여 주는 동안 다음 타석을 계산하지 않는다');
    }
    timers.at(-1).fn();
    assert.match(root.innerHTML, new RegExp(`data-play="${event.outcome}"`), '마지막 공에서 결과 공개');
    assert.equal(timers.at(-1).ms, resultMs(event));
    click('speed', { value: '2' });
    assert.equal(timers.at(-1).ms, Math.round(resultMs(event, 2) / 2));
    click('auto');
    const count = timers.length;
    click('step');
    assert.equal(timers.length, count, '수동 진행은 자동 관전을 다시 켜지 않는다');

    // 자동 관전은 승부처에서도 멈추지 않고 경기 끝까지 간다(여러 경기).
    for (let played = 0; played < 6; played++) {
      if (played) { click('continue'); click('play'); }
      click('auto');
      for (let guard = 0; guard < 2000 && !game().finished; guard++) {
        const before = timers.length;
        timers.at(-1).fn();
        assert.ok(game().finished || timers.length === before + 1, `${played + 1}경기: 자동 관전이 멈추지 않는다`);
      }
      assert.ok(game().finished);
    }
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
});
