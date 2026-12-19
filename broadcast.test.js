import test from 'node:test';
import assert from 'node:assert/strict';
import { homeWinChance, winSeries } from './views/winprob.js';
import { commentary, countLine } from './views/commentary.js';

test('승리 확률: 시작은 반반, 앞설수록·경기가 끝나 갈수록 높고, 주자가 있으면 공격 팀 쪽으로 기운다', () => {
  const at = (inning, half, home, away, outs = 0, bases = []) => homeWinChance({ inning, half, outs, bases, home, away });
  assert.ok(Math.abs(at(1, 'top', 0, 0) - 0.5) < 0.03);
  assert.ok(at(2, 'top', 1, 0) > 0.55 && at(7, 'top', 1, 0) > at(2, 'top', 1, 0) && at(9, 'top', 1, 0) > at(7, 'top', 1, 0));
  assert.ok(at(9, 'bottom', 2, 2, 2, [null, null, 'r']) > at(9, 'bottom', 2, 2, 2, []), '끝내기 주자가 3루에 있으면 홈팀이 유리');
  assert.equal(at(9, 'bottom', 3, 2), 1, '9회말 홈팀이 앞서면 끝');
  assert.ok(at(5, 'top', 0, 3) < 0.2);
  const game = { homeId: 0, awayId: 1, finished: true, winnerId: 0, events: [
    { inning: 1, half: 'top', outs: 1, bases: [null, null, null], score: { 0: 0, 1: 0 } },
    { inning: 9, half: 'bottom', outs: 1, bases: [null, null, null], score: { 0: 1, 1: 0 } }
  ] };
  const series = winSeries(game);
  assert.deepEqual(series[0], [0, 0.5]);
  assert.equal(series.at(-1)[1], 1, '끝난 경기는 이긴 쪽 100%');
});

test('중계 문구: 결과·방향·점수 흐름을 한 줄로 말한다', () => {
  const game = { finished: false, events: [] };
  const ev = (outcome, extra = {}) => ({ outcome, offenseId: 0, defenseId: 1, hitX: 120, runs: 0, beforeBases: [null, null, null], beforeScore: { 0: 0, 1: 1 }, score: { 0: 0, 1: 1 }, ...extra });
  assert.match(commentary(game, ev('2B', { runs: 1, beforeBases: [null, 'r', null], score: { 0: 1, 1: 1 } }), 0), /좌중간.*2루타.*1점!.*동점!/);
  assert.match(commentary(game, ev('HR', { runs: 2, score: { 0: 2, 1: 1 } }), 0), /2점 홈런!.*역전!/);
  assert.match(commentary(game, ev('GO', { hitX: 110 }), 0), /3루수 앞 땅볼/);
  assert.match(commentary(game, ev('K', { pitches: 'SSC', beforeBases: [null, 'r', null] }), 0), /^위기에서 .*루킹 삼진/);
  assert.equal(commentary(game, ev('BB', { beforeBases: ['a', 'b', 'c'] }), 0), '밀어내기 볼넷, 1점!');
  assert.equal(countLine({ beforeBases: [null, null, null] }, 3, 2), '풀카운트 승부.');
  assert.equal(countLine({ beforeBases: [null, null, null] }, 0, 0), '');
});

test('득점 전후 점수로 선취점, 동점, 역전, 끝내기를 구분한다', async () => {
  const { scoringTurn } = await import('./views/commentary.js');
  for (const [before,against,runs,expected] of [[0,0,1,'선취점'],[1,2,1,'동점'],[1,2,2,'역전'],[2,2,1,'리드'],[2,1,1,'']]) {
    const play = { offenseId:0, defenseId:1, half:'bottom', runs, beforeScore:{0:before,1:against},score:{0:before+runs,1:against} };
    assert.equal(scoringTurn({finished:false},play),expected);
    if (before+runs>against) assert.equal(scoringTurn({finished:true,winnerId:0,events:[play]},play),'끝내기');
  }
});
