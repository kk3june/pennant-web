import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { defensivePlay, playerSprite, relayThrows, runnerPath, basesOnField, playTimeline } = await import('./views/field.js');
const sprites = await import('./views/sprite.js');
const kit = { jersey: '#234567', cap: '#123456' };
const event = (outcome, extra = {}) => ({ outcome, hitX: 150, beforeBases: ['r', null, null], bases: ['b', null, null], runs: 0, ...extra });

test('2·3루 송구는 공의 도착 위치를 커버하는 수비수가 받는다', () => {
  for (const e of [event('1B'), event('2B'), event('3B'), event('SB', { base: 1 }), event('CS', { base: 2 }), event('BF', { beforeBases: ['r', 's', null] })]) {
    const play = defensivePlay(e);
    const legs = relayThrows(e, play.relay, 1, 0.35);
    assert.equal(play.receivers.length, legs.length);
    legs.forEach((leg, i) => {
      const feet = play.targets[play.receivers[i]];
      assert.ok(feet, `${e.outcome}: 받는 수비수가 송구 위치로 이동`);
      assert.ok(Math.hypot(feet[0] - leg.to[0], feet[1] - leg.to[1]) <= 14);
    });
  }
});

test('병살은 2루 포구 후 공을 바꿔 쥐고 1루로 다시 던진다', () => {
  const e = event('DP');
  const play = defensivePlay(e), t = playTimeline(e);
  const legs = relayThrows(e, play.relay, t.landed, t.throwTime);
  assert.equal(play.receivers[1], '1B');
  assert.ok(['SS', '2B'].includes(play.receivers[0]));
  assert.ok(legs[1].start > legs[0].at, '포구와 재송구 사이 동작 시간');
  assert.ok(Math.abs(legs[1].at - (t.landed + t.throwTime)) < 1e-9);
});

test('주자 크기는 출발·경유·도착 지점의 원근을 따라 연속적으로 바뀐다', () => {
  const route = sprites.projectPath(runnerPath(1, 3));
  const depth = sprites.routeDepth(route);
  assert.equal(depth.length, 3);
  for (let i = 0; i < 3; i++) {
    const expected = sprites.heightAt(sprites.project(basesOnField[i + 1])[1]);
    assert.ok(Math.abs(depth[i].height - expected) < 0.02);
  }
  assert.equal(depth[0].offset, 0);
  assert.equal(depth.at(-1).offset, 1);
  assert.ok(depth[1].height < depth[0].height && depth[1].height < depth[2].height);
  const html = playerSprite(...basesOnField[3], kit, 'runner', runnerPath(1, 3), [1, 1.7]);
  assert.match(html, /class="spr-depth"/);
  assert.match(html, /@keyframes spr-depth-/);
  assert.match(html, /1\.00s linear both/);
});

test('만루 단타에서 홈 아웃된 2루 주자는 득점 주자로 다시 그리지 않는다', async () => {
  const { runnerLegs, renderField } = await import('./views/field.js');
  const e = event('1B', { offenseId: 1, beforeBases: ['a', 'c', 'd'], bases: ['b', 'a', null], runs: 1, note: '주자 홈에서 아웃' });
  assert.deepEqual(runnerLegs(e).filter(([, to]) => to === 4), [[3, 4]]);
  const html = renderField({ homeId: 0, awayId: 1, events: [e] }, e, true);
  assert.equal(html.match(/data-role="scoring-runner"/g)?.length, 1);
  assert.equal(html.match(/data-role="caught-runner"/g)?.length, 1);
});

test('마지막 타석 첫 공에서도 안타와 경기 종료를 미리 표시하지 않는다', async () => {
  const { state, team } = await import('./store.js');
  const { createGame } = await import('./sim.js');
  const { renderGame } = await import('./views/game.js');
  state.teamId = 0;
  const g = state.currentGame = createGame(team(0), team(1), { seed: 1 });
  const batterId = team(0).hitters[0].id, pitcherId = team(1).pitchers[0].id;
  g.finished = true;
  g.batting[batterId] = { ab: 1, h: 1 };
  g.pitchCount = { [pitcherId]: 12 };
  g.events.push(event('1B', { inning: 9, half: 'bottom', offenseId: 0, defenseId: 1, batterId, pitcherId, pitches: 'BCX', beforeScore: g.score, beforeOuts: 2 }));
  const html = renderGame(false, false, 1);
  assert.doesNotMatch(html, /오늘 1타수 1안타|FINAL</);
  assert.match(html, /투구 10</);
  assert.match(html, /타석 진행 중입니다/);
});

test('설정 변경은 현재 경기장 노드를 유지하고 다음 투구는 교체한다', async () => {
  const { patch } = await import('./dom.js');
  const field = (key, html) => ({
    nodeType: 1, nodeName: 'DIV', outerHTML: html,
    getAttribute: name => ({ class: 'field', 'data-replay': key })[name] ?? null,
    hasAttribute(name) { return this.getAttribute(name) !== null; },
    replaceWith(node) { root.childNodes[0] = node; }
  });
  const playing = field('2-1', '투구 중');
  const root = { childNodes: [playing], ownerDocument: {
    createElement: () => ({ set innerHTML(key) { this.content = { childNodes: [field(key, '정지 화면')] }; } })
  } };
  patch(root, '2-1');
  assert.equal(root.childNodes[0], playing);
  patch(root, '2-2');
  assert.notEqual(root.childNodes[0], playing);
});

test('볼카운트 판에 출루 상태: 주자가 있는 베이스를 밝히고 이름과 주력을 적는다', async () => {
  const { countBoard } = await import('./views/field.js');
  const empty = countBoard(1, 2, 0);
  assert.match(empty, /주자 없음/);
  assert.doesNotMatch(empty, /rect class="on"/);
  assert.doesNotMatch(empty, /base-runners/);
  const runners = [{ base: 3, player: { name: '이찬혁', speed: 51 } }, { base: 1, player: { name: '서지환', speed: 86 } }];
  const board = countBoard(0, 0, 1, runners);
  assert.equal(board.match(/rect class="on"/g).length, 2);
  assert.match(board, /aria-label="0볼 0스트라이크 1아웃, 3루 이찬혁, 1루 서지환"/);
  assert.match(board, /<b>3루<\/b><span>이찬혁<\/span><small>주력 51<\/small>/);
});
