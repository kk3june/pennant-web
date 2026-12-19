import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { PLAY_TIME, defensivePlay, playerSprite, relayThrows, runnerPath, basesOnField, playTimeline } = await import('./views/field.js');
const sprites = await import('./views/sprite.js');
const kit = { jersey: '#234567', cap: '#123456' };
const event = (outcome, extra = {}) => ({ outcome, hitX: 150, beforeBases: ['r', null, null], bases: ['b', null, null], runs: 0, ...extra });

test('2루타는 타자가 2루에 도착한 뒤 송구가 닿고 별도의 홈 아웃 송구는 홈으로 간다', async () => {
  const { closeCalls, PLAY_TIME } = await import('./views/field.js');
  const double = event('2B', { bases: [null, 'b', 'r'] });
  const timeline = playTimeline(double);
  const [throwLeg] = relayThrows(double, defensivePlay(double).relay, timeline.throwStart, timeline.throwTime);
  const reach = timeline.runStart + 2 * PLAY_TIME.base;
  assert.deepEqual(throwLeg.to, basesOnField[2]);
  assert.ok(throwLeg.at > reach);
  assert.deepEqual(closeCalls(double, [throwLeg], timeline), [{ point: basesOnField[2], at: reach, safe: true }]);
  const homeOut = { ...double, bases: [null, 'b', null], note: '주자 홈에서 아웃' };
  const homeTiming = playTimeline(homeOut);
  const homeThrows = relayThrows(homeOut, defensivePlay(homeOut).relay, homeTiming.throwStart, homeTiming.throwTime);
  assert.equal(defensivePlay(homeOut).receivers.at(-1), 'C');
  assert.equal(closeCalls(homeOut, homeThrows, homeTiming)[0].safe, false);
});

test('땅볼 포스 아웃의 송구와 판정은 기록된 베이스를 따른다', async () => {
  const { closeCalls } = await import('./views/field.js');
  const { commentary } = await import('./views/commentary.js');
  for (const forceBase of [2, 3, 4]) {
    const play = event('FC', { hitX: 150, forceBase, beforeBases: ['r', 's', 't'], bases: ['b', null, null] });
    const defense = defensivePlay(play);
    const timeline = playTimeline(play);
    const legs = relayThrows(play, defense.relay, timeline.throwStart, timeline.throwTime);
    const [call] = closeCalls(play, legs, timeline);
    const base = basesOnField[forceBase % 4];
    assert.deepEqual(legs[0].to, base);
    assert.deepEqual(call.point, base);
    assert.equal(call.at, legs[0].at);
    assert.equal(call.safe, false);
    assert.match(commentary({ events: [play] }, play), new RegExp(`${forceBase === 4 ? '홈' : `${forceBase}루`}에서 선행 주자 포스 아웃`));
  }
});

test('외야수는 추가 진루하는 선행 주자의 베이스로 던진다', async () => {
  const { closeCalls } = await import('./views/field.js');
  const singleToThird = event('1B', { bases: ['b', null, 'r'] });
  const singleToHome = event('1B', { beforeBases: [null, 's', null], bases: ['b', null, null], runs: 1 });
  for (const [play, base, receiver] of [[singleToThird, 3, '3B'], [singleToHome, 4, 'C']]) {
    const defense = defensivePlay(play);
    const t = playTimeline(play);
    const legs = relayThrows(play, defense.relay, t.throwStart, t.throwTime);
    const [call] = closeCalls(play, legs, t);
    assert.equal(defense.receivers[0], receiver);
    assert.deepEqual(call.point, basesOnField[base % 4]);
    assert.ok(call.safe && call.at < legs[0].at);
  }
});

test('타자는 스윙부터 출루까지 한 경로만 사용하며 정지 화면은 도착한 베이스만 그린다', async () => {
  const { renderField } = await import('./views/field.js');
  const { team } = await import('./store.js');
  const batterId = team(1).hitters[0].id;
  for (const [outcome, bases] of [['1B', [batterId, null, null]], ['2B', [null, batterId, null]], ['BB', [batterId, null, null]], ['HR', [null, null, null]]]) {
    const play = event(outcome, { offenseId: 1, batterId, beforeBases: [null, null, null], bases, runs: Number(outcome === 'HR') });
    const game = { homeId: 0, awayId: 1, events: [play] };
    const animated = renderField(game, play, true);
    assert.match(animated, /data-role="batter"[^>]+class="sprite-route"[^>]+offset-path:path\('M(?:178|222) 263 /);
    assert.doesNotMatch(animated, /data-role="(?:runner|scoring-runner)"/);
    const still = renderField(game, play, false);
    assert.doesNotMatch(still, /data-role="batter"/);
    assert.equal(still.match(/data-role="runner"/g)?.length ?? 0, Number(outcome !== 'HR'));
  }
});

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
  const legs = relayThrows(e, play.relay, t.throwStart, t.throwTime);
  assert.equal(play.receivers[1], '1B');
  assert.ok(legs[1].at < t.runStart + PLAY_TIME.base);
  assert.ok(['SS', '2B'].includes(play.receivers[0]));
  assert.ok(legs[1].start > legs[0].at, '포구와 재송구 사이 동작 시간');
  assert.ok(Math.abs(legs[1].at - (t.throwStart + t.throwTime)) < 1e-9);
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
  assert.match(html, /투구 10구</);
  assert.match(html, /타석 진행 중/);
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

test('수비 대형은 타자 방향에 맞춰 이동하고 이전 타석의 수비 위치는 보존한다', async () => {
  const { defensiveAlignment, fielders, renderPitchField, renderField } = await import('./views/field.js');
  const { team, state } = await import('./store.js');
  const { createGame, stepGame } = await import('./sim.js');
  const { renderBench } = await import('./views/controls.js');
  const left = defensiveAlignment({ shift: 'all' }, { hand: 'left' });
  const right = defensiveAlignment({ shift: 'all' }, { hand: 'right' });
  assert.ok(left.SS[0] > fielders.SS[0] && right.SS[0] < fielders.SS[0]);
  assert.deepEqual(defensiveAlignment({ shift: 'power' }, { power: 1 }), fielders);
  assert.ok(defensiveAlignment({ infield: 'dp' }).SS[0] > fielders.SS[0]);
  assert.ok(defensiveAlignment({ infield: 'in' }).SS[1] > fielders.SS[1]);
  state.teamId = 0;
  const game = createGame(team(0), team(1), { seed: 42, managedTeamId: 0 });
  game.tactics[0] = { infield: 'in', shift: 'all' };
  assert.match(renderBench(game), /전진 수비 · [좌우]측 시프트/);
  const play = stepGame(game, team(0), team(1));
  const pitch = renderPitchField(game, play, 1, false);
  const result = renderField(game, play, false);
  game.tactics[0] = { infield: 'normal', shift: 'none' };
  assert.equal(renderPitchField(game, play, 1, false), pitch);
  assert.equal(renderField(game, play, false), result);
  const normal = { ...play, ...game.tactics[0] };
  assert.notEqual(renderPitchField(game, normal, 1, false), pitch);
  assert.notEqual(renderField(game, normal, false), result);
});

test('깊은 장타 중계는 포구와 재송구를 거쳐 마지막 베이스에서 판정한다', async () => {
  const { PLAY_TIME, coverageTiming, closeCalls } = await import('./views/field.js');
  for (const hitX of [90, 290]) {
    for (const play of [event('3B', { hitX, bases: [null, null, 'b'] }),
      event('2B', { hitX, bases: [null, 'b', null], note: '주자 홈에서 아웃' })]) {
      const defense = defensivePlay(play);
      const t = playTimeline(play);
      const legs = relayThrows(play, defense.relay, t.throwStart, t.throwTime);
      assert.deepEqual(defense.receivers, [hitX < 200 ? 'SS' : '2B', play.outcome === '3B' ? '3B' : 'C']);
      assert.deepEqual(legs[0].to, legs[1].from);
      assert.ok(Math.abs(legs[1].start - legs[0].at - PLAY_TIME.transfer) < 1e-8);
      const [call] = closeCalls(play, legs, t);
      assert.equal(call.safe, play.outcome === '3B');
      assert.equal(call.at < legs[1].at, call.safe);
      const near = coverageTiming([100, 100], [105, 105], t, false);
      const far = coverageTiming([100, 100], [170, 170], t, false);
      assert.ok(near[1] < far[1]);
      const [start, duration] = coverageTiming([100, 100], [170, 170], t, true);
      assert.ok(Math.abs(start + duration - t.landed) < 1e-8);
    }
  }
});

test('병살에서 1루 주자는 2루까지 움직이고 두 송구와 두 아웃이 모두 보인다', async () => {
  const { renderField, thrownOut } = await import('./views/field.js');
  const { team } = await import('./store.js');
  const [batter, runner] = team(1).hitters;
  const play = event('DP', { offenseId: 1, batterId: batter.id, beforeBases: [runner.id, null, null], bases: [null,null,null] });
  const game = { homeId: 0, awayId: 1, events: [play] };
  const html = renderField(game, play, true);
  assert.deepEqual(thrownOut(play), { from: 1, to: 2 });
  assert.equal(html.match(/data-role="caught-runner"/g)?.length, 1);
  assert.equal(html.match(/call-stamp out/g)?.length, 2);
  assert.equal(html.match(/field-ball ball-throw/g)?.length, 2);
  assert.equal(html.match(/<circle r="1.35" class="ball-body"/g)?.length, 4);
  assert.match(html, /play-interim/);
  assert.match(html, /@keyframes pennant-track/);
  assert.doesNotMatch(renderField(game, play, false), /data-role="caught-runner"/);
});

test('투구·타구·송구는 동일한 공을 사용하며 타격 지점에서 경로가 이어진다', async () => {
  const { ballShape, pitchPath } = await import('./views/field.js');
  const shapes = ['ball-pitch','ball-hit','ball-throw','ball-foul'].map(kind=>ballShape(kind,'').replace(kind,''));
  assert.equal(new Set(shapes).size, 1);
  for (const kind of ['GO','1B','2B','HR','SAC']) {
    const start = defensivePlay(event(kind)).flight.match(/^M(\d+) (\d+)/).slice(1).map(Number);
    const contact = sprites.project(start);
    assert.ok(Math.abs(contact[1]-236) < 1);
    for (const type of ['FF','SL','CU']) assert.ok(pitchPath(type, true, true).endsWith(contact.join(' ')));
  }
});

test('새 구장에는 37개 고유 동작과 베이스 위치가 맞는 야간 배경을 사용한다', async () => {
  const { fieldGround } = await import('./views/field.js');
  const ground = fieldGround();
  assert.match(ground, /assets\/match\/night.svg/);
  assert.doesNotMatch(ground, /NaN|undefined/);
  assert.match(ground, /batter-studies\.png/);
  assert.equal(ground.match(/swing\.png/g)?.length, 4);
  assert.match(ground, /sprites\.webp/);
  const poses = new Set([...ground.matchAll(/id="athlete-(\d+)"/g)].map(m => +m[1]));
  assert.deepEqual([...poses], Array.from({length: sprites.CELL.count}, (_,i)=>i));
  for (const [i,base] of [[1,[329,174]], [2,[200,125]], [3,[71,174]]]) {
    const [x,y] = sprites.project(basesOnField[i]);
    assert.ok(Math.hypot(x-base[0], y-base[1]) < 1);
  }
});

test('주자 두 명과 타자의 홈런 득점은 홈을 밟는 순서로 점수판에 반영한다', async () => {
  const { renderLineScore } = await import('./views/boxscore.js');
  const play = event('HR', { offenseId:1, beforeBases:['r','s',null], bases:[null,null,null], runs:3, beforeScore:{0:0,1:2}, score:{0:0,1:5} });
  const game = {homeId:0, awayId:1, events:[play]};
  const html = renderLineScore(game,play,true);
  const steps = [...html.matchAll(/--arrival:([\d.]+)s">([0-9]+)/g)];
  assert.deepEqual(steps.map(m=>Number(m[2])), [3,4,5]);
  assert.deepEqual(steps.map(m=>Number(m[1])), [2,3,4].map(n=>Number((playTimeline(play).runStart+n*PLAY_TIME.base).toFixed(2))));
  assert.doesNotMatch(renderLineScore(game,play,false), /score-roll/);
});

test('공수 교대는 마지막 공 이후에만 표시하고 경기 종료 시에는 생략한다', async () => {
  const { state, team } = await import('./store.js');
  const { createGame } = await import('./sim.js');
  const { renderGame, resultDelay } = await import('./views/game.js');
  const { changeoverAt } = await import('./views/field.js');
  state.teamId = 0;
  const game = state.currentGame = createGame(team(0), team(1), {seed:42,managedTeamId:0});
  const play = event('K', {inning:1,half:'top',offenseId:1,defenseId:0,batterId:game.lineups[1][0],
    pitcherId:game.pitcherIds[0],beforeScore:game.score,score:game.score,pitches:'BCSS',beforeOuts:2,outs:3,
    beforeBases:[null,null,null],bases:[null,null,null]});
  game.events.push(play);
  game.half='bottom';
  assert.doesNotMatch(renderGame(true,false,2), /공수 교대/);
  assert.match(renderGame(true), /1회초 종료.*공수 교대[\s\S]*1회말 · 우리 팀 공격/);
  for (const outcome of ['K','DP','CS']) {
    const e = {...play,outcome,base:1,beforeBases:['r',null,null]};
    assert.ok(resultDelay(e,4)/4 >= changeoverAt(e)*250+1000);
  }
  Object.assign(play,{half:'bottom',offenseId:0,defenseId:1,outcome:'CS',runnerName:'주자',base:1});
  game.half='top';
  game.inning=2;
  assert.match(renderGame(false), /1회말 종료.*공수 교대[\s\S]*2회초 · 우리 팀 수비/);
  game.finished=true;
  assert.doesNotMatch(renderGame(false), /공수 교대/);
});
