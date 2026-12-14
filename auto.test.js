import test from 'node:test';
import assert from 'node:assert/strict';

test('자동 관전은 1배속에서 타석마다 3.4초에 공 하나당 0.75초를 더해 진행하고 배속만큼 빨라진다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  globalThis.window = { confirm: () => true, location: {} };
  const timers = [];
  const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  globalThis.clearTimeout = () => {};
  try {
    await import('./app.js?auto');
    const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
    const game = () => JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
    click('select', { id: '1' });
    click('play');
    click('auto');
    assert.equal(timers.at(-1).ms, 4150);
    timers.at(-1).fn();
    const pitches = game().events.at(-1).pitches.length;
    assert.equal(game().events.length, 1);
    assert.equal(timers.at(-1).ms, 3400 + pitches * 750);
    click('speed', { value: '2' });
    assert.equal(timers.at(-1).ms, Math.round((3400 + pitches * 750) / 2));
    click('auto');
    const count = timers.length;
    click('step');
    assert.equal(timers.length, count);
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
});
