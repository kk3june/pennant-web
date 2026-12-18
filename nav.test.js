import test from 'node:test';
import assert from 'node:assert/strict';

test('화면 이동이 브라우저 기록에 남고 뒤로가기로 이전 화면에 돌아간다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const popListeners = [];
  const entries = [];
  let index = -1;
  const location = { hash: '' };
  const history = {
    pushState(_, __, url) { entries.splice(index + 1); entries.push(url); index++; location.hash = url; },
    replaceState(_, __, url) { if (index < 0) { entries.push(url); index = 0; } else entries[index] = url; location.hash = url; },
    back() { if (index > 0) { index--; location.hash = entries[index]; popListeners.forEach(fn => fn()); } }
  };
  globalThis.window = { confirm: () => true, location, history, addEventListener(type, fn) { if (type === 'popstate') popListeners.push(fn); }, scrollTo() {} };
  await import('./app.js?nav');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });

  assert.equal(location.hash, '#intro');
  click('guest-start');
  assert.equal(location.hash, '#clubs');
  history.back();
  assert.equal(location.hash, '#intro');
  assert.match(root.innerHTML, /게스트로 바로 시작/);
  click('guest-start');
  click('preview', { id: '2' });
  assert.equal(location.hash, '#club-2');
  // 구단 미리보기의 선수를 누르면 카드 창이 열리고, 뒤로가기는 화면 대신 창을 닫는다.
  assert.match(root.innerHTML, /data-action="card-open" data-id="t2h0"/);
  click('card-open', { id: 't2h0' });
  assert.match(root.innerHTML, /pcard-modal/);
  history.back();
  assert.doesNotMatch(root.innerHTML, /pcard-modal/);
  assert.equal(location.hash, '#club-2');
  // 창 안을 누르면 닫히지 않고, 바깥(배경)이나 닫기 버튼을 누르면 닫힌다. 닫은 뒤 뒤로가기는 이전 화면으로 간다.
  click('card-open', { id: 't2h0' });
  const backdrop = { dataset: { action: 'dialog-cancel', backdrop: '' }, disabled: false };
  backdrop.closest = () => backdrop;
  listeners.click({ target: { closest: () => backdrop } });
  assert.match(root.innerHTML, /pcard-modal/);
  listeners.click({ target: backdrop });
  assert.doesNotMatch(root.innerHTML, /pcard-modal/);
  assert.equal(location.hash, '#club-2');
  history.back();
  assert.equal(location.hash, '#clubs');
  assert.match(root.innerHTML, /운영할 구단을 고르세요/);
  click('preview', { id: '2' });
  click('select', { id: '2' });
  click('preseason-auto');
  assert.equal(location.hash, '#home');
  click('view', { view: 'squad' });
  click('view', { view: 'market' });
  assert.equal(location.hash, '#market');
  click('back');
  assert.equal(location.hash, '#squad');
  assert.match(root.innerHTML, /aria-current="page">(?:(?!<\/button>)[\s\S])*<span>선수단<\/span>/);
  click('nav', { to: 'home' });
  assert.equal(location.hash, '#home');
  click('play');
  assert.equal(location.hash, '#game');
  click('nav', { to: 'league' });
  assert.match(root.innerHTML, /경기로 돌아가기/);
  history.back();
  assert.equal(location.hash, '#game');
  assert.match(root.innerHTML, /LIVE MATCH CENTER/);
  click('skip');
  click('continue');
  assert.equal(location.hash, '#home');
  assert.doesNotMatch(root.innerHTML, /LIVE MATCH CENTER/);
});
