import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, playerOverall } from './data.js';
import { createGame, finishGame } from './sim.js';
import { applyGameMorale, concerns, expectedRole, leaders, makePromise, moodLabel, moodOf, squadMood } from './morale.js';

const play = (home, away, seed, managedTeamId = 0) => finishGame(createGame(home, away, { seed, managedTeamId }), home, away);

test('사기는 0~100 점수를 7단계로 보여 준다', () => {
  const labels = [5, 20, 35, 50, 65, 80, 95].map(mood => moodLabel({ mood }));
  assert.deepEqual(labels, ['최악', '매우 나쁨', '나쁨', '보통', '좋음', '매우 좋음', '최고']);
  assert.equal(moodOf({}), 55);
});

test('승리하면 사기가 오르고 패배하면 내려가며 연승·연패는 더 크게 움직인다', () => {
  const [home, away] = createTeams();
  let game;
  for (let seed = 1; ; seed++) { game = play(home, away, seed); if (game.winnerId !== null) break; }
  const club = game.winnerId === home.id ? home : away;
  const sample = club.pitchers.find(p => !game.pitcherFaced[p.id]);
  const before = moodOf(sample);
  applyGameMorale(club, game, 1);
  assert.ok(moodOf(sample) > before || leaders(club).some(l => moodOf(l) < before));
  const other = club === home ? away : home;
  const loser = other.pitchers.find(p => !game.pitcherFaced[p.id]);
  applyGameMorale(other, game, -3);
  assert.ok(moodOf(loser) < 55);
});

test('기대 역할만큼 출전하지 못하면 사기가 떨어지고 우려가 표시된다', () => {
  const [home, away] = createTeams();
  const starter = [...home.hitters].sort((a, b) => playerOverall(b) - playerOverall(a))[0];
  assert.equal(expectedRole(home, starter), '주전');
  const lineup = home.hitters.filter(p => p !== starter).slice(0, 9).map(p => p.id);
  for (let seed = 1; seed <= 4; seed++) {
    const game = finishGame(createGame(home, away, { seed, lineups: { [home.id]: lineup }, managedTeamId: home.id }), home, away);
    applyGameMorale(home, game, 0);
  }
  assert.deepEqual(starter.apps, [false, false, false, false]);
  assert.ok(concerns(home, starter).includes('출전 시간 부족'));
  const game = finishGame(createGame(home, away, { seed: 9, lineups: { [home.id]: lineup }, managedTeamId: home.id }), home, away);
  starter.mood = 55;
  const change = applyGameMorale(home, { ...game, winnerId: null }, 0).find(c => c.id === starter.id);
  assert.ok(change.reasons.includes('출전 시간 부족'));
  assert.ok(change.delta <= -4);
});

test('출전 약속은 지키면 보상하고 어기면 크게 실망해 이적을 요청한다', () => {
  const [home, away] = createTeams();
  const kept = home.hitters[0];
  const broken = home.hitters[12];
  assert.equal(makePromise(kept), true);
  assert.equal(makePromise(kept), false);
  makePromise(broken);
  assert.equal(moodOf(broken), 67);
  for (let seed = 1; seed <= 4; seed++) applyGameMorale(home, play(home, away, seed), 0);
  assert.equal(kept.promise, undefined);
  assert.equal(broken.promise, undefined);
  assert.equal(broken.transferRequest, true);
  assert.ok(concerns(home, broken).includes('약속 위반'));
});

test('리더는 영향력 상위 3명이고 리더의 기분이 선수단으로 퍼진다', () => {
  const [home, away] = createTeams();
  const heads = leaders(home);
  assert.equal(heads.length, 3);
  for (const p of heads) p.mood = 10;
  const follower = [...home.hitters, ...home.pitchers].find(p => !heads.includes(p) && !p.position);
  const game = play(home, away, 3);
  const before = moodOf(follower);
  applyGameMorale(home, { ...game, winnerId: null }, 0);
  assert.ok(moodOf(follower) < before);
  assert.ok(squadMood(home) < 55);
});

test('후보로 뽑힌 타자는 백업을, 로테이션 투수는 선발 차례만큼을 기대해 정상 운영에는 불만이 없다', () => {
  const [home, away] = createTeams();
  const bench = home.hitters.filter(p => p.bench);
  assert.ok(bench.length > 0);
  for (const p of bench) assert.equal(expectedRole(home, p), '백업', `${p.name} ${p.bench}`);
  const rotation = home.pitchers.slice(0, 5);
  for (const p of rotation) assert.equal(expectedRole(home, p), '선발');
  // 로테이션을 차례대로 돌리면 선발 투수에게 출전 시간 불만이 생기지 않는다.
  for (let seed = 1; seed <= 8; seed++) {
    const starter = rotation[(seed - 1) % rotation.length];
    const game = finishGame(createGame(home, away, { seed, pitchers: { [home.id]: starter.id }, managedTeamId: home.id }), home, away);
    applyGameMorale(home, game, 0);
  }
  for (const p of rotation) assert.ok(!concerns(home, p).includes('출전 시간 부족'), p.name);
});
