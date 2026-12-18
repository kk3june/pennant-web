import test from 'node:test';
import assert from 'node:assert/strict';

test('구단 선택부터 시즌 종료까지 화면 흐름이 이어진다', async () => {
  const listeners = {};
  const root = { innerHTML: '', addEventListener(type, callback) { listeners[type] = callback; } };
  globalThis.document = { getElementById() { return root; } };
  const storage = new Map();
  globalThis.localStorage = { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, value); }, removeItem(key) { storage.delete(key); } };
  globalThis.window = { confirm() { return true; }, location: { reload() {} } };
  await import('./app.js');
  const click = (action, extras = {}) => listeners.click({ target: { closest() { return { dataset: { action, ...extras }, disabled: false }; } } });
  assert.match(root.innerHTML, /게스트로 바로 시작/);
  assert.doesNotMatch(root.innerHTML, /data-action="select"/);
  click('guest-start');
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).teamId, null);
  assert.match(root.innerHTML, /운영할 구단을 고르세요/);
  assert.match(root.innerHTML, /종합 \d+ · 타격 \d+ · 투수 \d+/);
  click('nav', { to: 'intro' });
  assert.match(root.innerHTML, /게스트로 바로 시작/);
  click('guest-start');
  click('preview', { id: '0' });
  assert.match(root.innerHTML, /서울 유니콘즈/);
  assert.match(root.innerHTML, /주요 선수/);
  assert.match(root.innerHTML, /구단 재정/);
  assert.match(root.innerHTML, /난이도 <b>(쉬움|보통|어려움)<\/b>/);
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).teamId, null);
  click('nav', { to: 'clubs' });
  assert.match(root.innerHTML, /운영할 구단을 고르세요/);
  click('preview', { id: '0' });
  click('season-length', { value: '72' });
  click('select', { id: '0' });
  click('preseason-auto');
  assert.match(root.innerHTML, /받은 메시지/);
  assert.match(root.innerHTML, /이적시장이 열려 있습니다/);
  assert.match(root.innerHTML, /data-action="play"/);
  assert.doesNotMatch(root.innerHTML, /타순과 선수/);
  click('view', { view: 'squad' });
  assert.match(root.innerHTML, /aria-current="page">(?:(?!<\/button>)[\s\S])*<span>선수단<\/span>/);
  click('back');
  assert.match(root.innerHTML, /받은 메시지/);
  click('view', { view: 'squad' });
  assert.match(root.innerHTML, /타순과 선수/);
  assert.match(root.innerHTML, /\d+세/);
  assert.match(root.innerHTML, /선수단 사기 · /);
  assert.equal(root.innerHTML.match(/title="사기 /g).length >= 25, true);
  assert.match(root.innerHTML, /팀 능력치/);
  assert.equal(root.innerHTML.match(/class="player-card /g).length, 25);
  assert.match(root.innerHTML, /후보 선수/);
  listeners.change({ target: { dataset: { bench: 't0h11' }, value: '8' } });
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).lineup[8], 't0h11');
  listeners.change({ target: { name: 'starter', value: 't0p2' } });
  click('view', { view: 'market' });
  assert.match(root.innerHTML, /TRANSFER MARKET/);
  assert.match(root.innerHTML, /구단 재정/);
  assert.doesNotMatch(root.innerHTML, /타순과 선수/);
  {
    const saved = JSON.parse(storage.get('pennant-mvp-v1'));
    // 트레이드: 다른 구단 선수를 누르면 내보낼 선수를 고르는 창이 열린다. FA에는 맞바꾸기가 없다.
    assert.doesNotMatch(root.innerHTML, /맞바꾸기/);
    const target = saved.teams[1].pitchers[0];
    click('trade-pick', { id: target.id });
    assert.match(root.innerHTML, /내보낼 투수/);
    assert.match(root.innerHTML, /class="trade-choice"/);
    click('dialog-cancel');
    assert.doesNotMatch(root.innerHTML, /class="modal"/);
    const after = saved;
    // 현금 영입: 자리가 있으면 아무도 내보내지 않고 데려온다.
    const next = after.market.freeAgents.filter(p => p.position).sort((a, b) => a.salary - b.salary)[0];
    click('buy', { id: next.id });
    const bought = JSON.parse(storage.get('pennant-mvp-v1'));
    if (bought.teams[0].hitters.some(p => p.id === next.id)) assert.equal(bought.teams[0].hitters.length, after.teams[0].hitters.length + 1);
    else assert.match(root.innerHTML, /운영재정 초과|이적재정 부족/);
    // 타순에 있던 선수를 방출하면 타순은 후보 선수로 채워 9명을 유지한다.
    const cutId = bought.lineup[0];
    click('release', { id: cutId });
    const cut = JSON.parse(storage.get('pennant-mvp-v1'));
    assert.ok(!cut.teams[0].hitters.some(p => p.id === cutId));
    assert.equal(cut.lineup.length, 9);
    assert.ok(cut.lineup.every(id => cut.teams[0].hitters.some(p => p.id === id)));
    assert.match(root.innerHTML, /방출 · 위약금/);
    // 이적 매물: 등록하면 매물 목록에 오르고 선수 사기가 떨어진다. 내리면 다시 돌아온다.
    const candidate = cut.teams[0].hitters.filter(p => p.joinedSeason !== cut.season).at(-1);
    const listId = candidate.id;
    const moodBefore = candidate.mood ?? 55;
    click('list', { id: listId });
    const listed = JSON.parse(storage.get('pennant-mvp-v1'));
    const lp = listed.teams[0].hitters.find(p => p.id === listId);
    assert.equal(lp.listed, true);
    assert.ok(lp.mood < moodBefore);
    assert.match(root.innerHTML, /이적 매물/);
    assert.match(root.innerHTML, /data-action="unlist"/);
    for (const o of listed.market.offers ?? []) assert.match(root.innerHTML, new RegExp(`data-action="offer-accept" data-id="${o.id}"`));
    click('unlist', { id: listId });
    assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).teams[0].hitters.find(p => p.id === listId).listed, undefined);
  }
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).pitcherId, 't0p2');
  assert.doesNotMatch(root.innerHTML, /비동기 컵/);
  click('view', { view: 'contracts' });
  assert.match(root.innerHTML, /선수 계약/);
  click('view', { view: 'league' });
  assert.match(root.innerHTML, /리그 순위/);
  click('view', { view: 'club' });
  assert.match(root.innerHTML, /구단주 목표/);
  click('view', { view: 'tactics' });
  assert.match(root.innerHTML, /전술 보드/);
  click('tactic', { group: 'batting', value: 'power' });
  click('tactic', { group: 'late', value: 'protect' });
  assert.match(root.innerHTML, /<output>장타 2<\/output>/);
  // 슬라이더: 손을 떼면(change) 눈금 값으로 저장한다.
  listeners.change({ target: { dataset: { range: 'tactic', group: 'approach' }, value: '-1' } });
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).tactics.approach, -1);
  assert.match(root.innerHTML, /<output>기다리기 1<\/output>/);
  let reachedDecision = false;
  let playsTested = false;
  for (let round = 1; round <= 72; round++) {
    click('play');
    assert.match(root.innerHTML, new RegExp(`GAME ${round}`));
    if (round === 1) {
      assert.match(root.innerHTML, /data-role="pitcher"/);
      click('nav', { to: 'home' });
      assert.match(root.innerHTML, /경기로 돌아가기/);
      assert.doesNotMatch(root.innerHTML, /LIVE MATCH CENTER/);
      click('nav', { to: 'game' });
      assert.match(root.innerHTML, /LIVE MATCH CENTER/);
      assert.match(root.innerHTML, /data-role="batter"/);
      click('live-tactic', { group: 'pitching', value: 'attack' });
      // 모바일 작전 바와 작전 시트: 열고 닫고, 시트에서 수비 전술을 바로 바꾼다.
      assert.match(root.innerHTML, /class="bench-dock/);
      assert.doesNotMatch(root.innerHTML, /bench-sheet open/);
      click('sheet-open');
      assert.match(root.innerHTML, /bench-sheet open/);
      assert.match(root.innerHTML, /타구 성향 · /);
      click('live-tactic', { group: 'shift', value: 'all' });
      assert.match(root.innerHTML, /bench-sheet open/);
      assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).currentGame.tactics[0].shift, 'all');
      listeners.change({ target: { dataset: { range: 'live-tactic', group: 'running' }, value: '3' } });
      assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).currentGame.tactics[0].running, 3);
      assert.match(root.innerHTML, /<output>적극 3<\/output>/);
      click('sheet-close');
      assert.doesNotMatch(root.innerHTML, /bench-sheet open/);
      listeners.change({ target: { id: 'live-pitcher', value: 't0p1' } });
      listeners.change({ target: { dataset: { player: 't0p1', order: 'normal' }, value: '2' } });
      assert.match(root.innerHTML, /투구 정면 승부 2<\/strong> \(개인\)/);
      click('step');
      assert.match(root.innerHTML, /field-ball ball-pitch/);
      assert.match(root.innerHTML, /pitch-log/);
      assert.match(root.innerHTML, /상성 · (타자 우세|투수 우세|대등)/);
      assert.match(root.innerHTML, /예상 출루율 \.\d{3}/);
      click('speed', { value: '4' });
      assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).speed, 4);
      assert.match(root.innerHTML, /aria-pressed="true">4x/);
      const live = JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
      assert.equal(live.events[0].pitcherId, 't0p1');
      assert.equal(live.events[0].pitchingTactic, 2);
      // 작전 버튼은 늘 네 칸이고, 쓸 수 있을 때만 켜진다(레이아웃이 흔들리지 않게).
      assert.equal(root.innerHTML.match(/class="play-btn/g).length, 4);
      const stealReady = () => /class="play-btn" data-action="steal" data-base="1">/.test(root.innerHTML);
      for (let i = 0; i < 200 && !stealReady(); i++) click('step');
      assert.ok(stealReady());
      assert.equal(root.innerHTML.match(/class="play-btn/g).length, 4);
      assert.match(root.innerHTML, /대타 · /);
      assert.match(root.innerHTML, /1루 .+ → /);
      const runnerOut = JSON.parse(storage.get('pennant-mvp-v1')).currentGame.bases[0];
      listeners.change({ target: { dataset: { subPair: '' }, value: `${runnerOut}|t0h10` } });
      assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).currentGame.bases[0], 't0h10');
      assert.match(root.innerHTML, /주력 \d+ · 도루 \d+/);
      click('steal');
      assert.match(root.innerHTML, /도루 (성공|실패)/);
      assert.match(root.innerHTML, /sprite-route/);
      const afterSteal = JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
      assert.equal(afterSteal.decisions.at(-1).kind, 'steal');
      {
        let effect = false;
        for (let i = 0; i < 200 && !effect; i++) {
          if (JSON.parse(storage.get('pennant-mvp-v1')).currentGame.finished) break;
          click('step');
          const last = JSON.parse(storage.get('pennant-mvp-v1')).currentGame.events.at(-1);
          if (last.runs) {
            assert.match(root.innerHTML, last.outcome === 'HR' ? /class="fx-homer cut"/ : /class="fx-run"|WALK-OFF!/);
            assert.match(root.innerHTML, /class="score-bump"/);
            effect = true;
          } else if (last.outcome === 'K' && (last.beforeBases[1] || last.beforeBases[2])) assert.match(root.innerHTML, /STRIKE OUT!/);
          else assert.doesNotMatch(root.innerHTML, /fx-homer|fx-run/);
        }
        assert.ok(effect);
      }
    }
    if (round >= 2 && !playsTested) {
      for (let i = 0; i < 40 && !root.innerHTML.includes('data-action="ibb"'); i++) click('step');
      click('ibb');
      assert.match(root.innerHTML, /고의사구/);
      const ready = () => /class="play-btn" data-action="hit-and-run" aria-pressed="false">/.test(root.innerHTML) && /class="play-btn" data-action="bunt">/.test(root.innerHTML);
      for (let i = 0; i < 200 && !ready(); i++) click('step');
      if (ready()) {
        click('hit-and-run');
        assert.match(root.innerHTML, /data-action="hit-and-run" aria-pressed="true"><strong>히트앤드런 취소/);
        assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).currentGame.hitAndRun, 0);
        click('bunt');
        assert.match(root.innerHTML, /희생번트|번트 안타|번트 실패/);
        playsTested = true;
      }
    }
    if (round > 1 && !reachedDecision) {
      click('decision');
      const game = JSON.parse(storage.get('pennant-mvp-v1')).currentGame;
      if (!game.finished) {
        assert.ok(game.pauseReason);
        assert.ok(Math.abs(game.score[game.homeId] - game.score[game.awayId]) <= 2);
        assert.match(root.innerHTML, /pause-hint/);
        reachedDecision = true;
      }
    }
    click('skip');
    assert.match(root.innerHTML, /BOX SCORE/);
    assert.match(root.innerHTML, /사기 변화/);
    assert.match(root.innerHTML, /적용된 전술/);
    click('continue');
  }
  assert.match(root.innerHTML, /시즌 종료/);
  click('view', { view: 'league' });
  assert.match(root.innerHTML, /72 \/ 72경기/);
  click('view', { view: 'squad' });
  {
    const saved = JSON.parse(storage.get('pennant-mvp-v1'));
    const players = [...saved.teams[0].hitters, ...saved.teams[0].pitchers];
    assert.ok(players.every(p => p.apps?.length === 5));
    assert.ok(players.some(p => p.mood !== 55));
    const target = players.find(p => !p.promise);
    click('promise', { id: target.id });
    assert.ok(JSON.parse(storage.get('pennant-mvp-v1')).teams[0].hitters.concat(JSON.parse(storage.get('pennant-mvp-v1')).teams[0].pitchers).find(p => p.id === target.id).promise);
    assert.match(root.innerHTML, /라커룸 리더/);
  }
  click('view', { view: 'home' });
  assert.equal(reachedDecision, true);
  assert.equal(playsTested, true);
  await import('./app.js?guest-reload');
  await new Promise(resolve => setImmediate(resolve));
  assert.match(root.innerHTML, /시즌 종료/);
  const season = JSON.parse(storage.get('pennant-mvp-v1'));
  assert.ok(season.standings.every(row => row.w + row.l + row.t === 72));
  assert.ok(season.stats.t0p1.faced > 0);
  // 실책으로 들어온 득점은 타점이 아니므로 타점은 득점보다 조금 적을 수 있다.
  const totalRbi = Object.values(season.stats).reduce((sum, line) => sum + (line.rbi ?? 0), 0);
  const totalRuns = season.standings.reduce((sum, row) => sum + row.runs, 0);
  assert.ok(totalRbi <= totalRuns && totalRuns - totalRbi <= totalRuns * 0.05, `${totalRbi} / ${totalRuns}`);
  click('next-season');
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).season, 1);
  assert.match(root.innerHTML, /포스트시즌 4강/);
  for (let i = 0; i < 4 && !root.innerHTML.includes('data-action="next-season"'); i++) {
    click('postseason');
    if (JSON.parse(storage.get('pennant-mvp-v1')).currentGame) {
      assert.match(root.innerHTML, /POSTSEASON/);
      click('skip');
      assert.match(root.innerHTML, /포스트시즌으로/);
      click('continue');
    }
  }
  const post = JSON.parse(storage.get('pennant-mvp-v1')).postseason;
  assert.equal(post.stage, 'done');
  assert.equal(post.games.length, 3);
  assert.ok(post.seeds.includes(post.champion));
  assert.match(root.innerHTML, /구단주 목표 · /);
  assert.equal(JSON.parse(storage.get('pennant-mvp-v1')).trust, post.goal.achieved ? 65 : 35);
  click('next-season');
  const fresh = JSON.parse(storage.get('pennant-mvp-v1'));
  assert.equal(fresh.history[0].w, season.standings[0].w);
  assert.deepEqual(fresh.tactics, season.tactics);
  assert.deepEqual(fresh.load, {});
  assert.ok(fresh.teams[0].hitters.every(p => p.age === season.teams[0].hitters.find(q => q.id === p.id)?.age + 1 || p.rookie));
  assert.ok(fresh.lineup.every(id => fresh.teams[0].hitters.some(p => p.id === id)));
  assert.match(root.innerHTML, /시즌 2 선수단 변화/);
  assert.equal(fresh.history[0].champion, post.champion);
  assert.equal(fresh.postseason, null);
  assert.ok(fresh.goal);
  assert.equal(fresh.round, 0);
  assert.match(root.innerHTML, /연봉 협상/);
  assert.match(root.innerHTML, /data-action="play" disabled/);
  const firstPending = fresh.teams[0].hitters.find(p => p.contract?.status === 'pending');
  click('offer', { id: firstPending.id, kind: 'accept' });
  const accepted = JSON.parse(storage.get('pennant-mvp-v1')).teams[0].hitters.find(p => p.id === firstPending.id);
  assert.equal(accepted.mood, Math.min(100, (firstPending.mood ?? 55) + 15));
  click('offer-all', { kind: 'compromise' });
  const negotiated = JSON.parse(storage.get('pennant-mvp-v1'));
  assert.ok(negotiated.teams[0].hitters.every(p => p.contract?.status !== 'pending'));
  const pay = [...negotiated.teams[0].hitters, ...negotiated.teams[0].pitchers].reduce((sum, p) => sum + p.salary, 0);
  click('preseason-auto');
  click('play');
  if (pay <= negotiated.teams[0].finance.operating) assert.match(root.innerHTML, /SEASON 02/);
  else assert.match(root.innerHTML, /운영재정 .*을 넘습니다/);
});
