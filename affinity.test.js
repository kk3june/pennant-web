import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { AFFINITY, affinities, affinityFor, arrivalMood, markDeparture } from './affinity.js';
import { acquisitionCost, buyPlayer, releasePlayer } from './market.js';
import { startNegotiation } from './contract.js';

const clubs = createTeams();
const players = clubs.flatMap(c => [...c.hitters, ...c.pitchers]);

test('구단 우호도: 선수 넷 중 하나쯤이 고향 구단이나 어릴 적 응원한 구단이 있고, 처음 뛴 구단에서 오래 뛰고 떠나면 친정팀이 생긴다', () => {
  const share = players.filter(p => affinities(p).length).length / players.length;
  assert.ok(share > 0.15 && share < 0.35, `${share}`);
  const kinds = new Set(players.flatMap(p => affinities(p).map(a => a.kind)));
  assert.ok(kinds.has('hometown') && kinds.has('fan'));
  const p = { id: 'x1' };
  markDeparture(p, 3, 5);
  assert.equal(p.originClub, 3, '처음부터 뛴 구단');
  markDeparture(p, 4, 9);
  assert.equal(p.originClub, 3, '친정팀은 하나');
  const short = { id: 'x2', joinedSeason: 4 };
  markDeparture(short, 2, 5);
  assert.equal(short.originClub, undefined, '한 시즌만 뛰고 떠나면 친정팀이 아니다');
});

test('좋아하는 구단과는 연봉을 덜 부르고, FA 계약금이 싸고, 그 구단에 오면 기분이 좋고 떠나면 처진다', () => {
  const fan = players.find(p => affinities(p).length && affinities(p)[0].kind !== 'origin');
  const loved = affinities(fan)[0].clubId, other = (loved + 1) % clubs.length;
  assert.equal(acquisitionCost(fan, null, loved), Math.round(fan.salary * 0.5 * AFFINITY.signing * 10) / 10);
  assert.ok(acquisitionCost(fan, null, loved) < acquisitionCost(fan, null, other));
  assert.ok(arrivalMood(fan, null, loved) > arrivalMood(fan, null, other));
  assert.ok(arrivalMood(fan, loved, other) < arrivalMood(fan, null, other));
  // 연봉 협상: 같은 선수를 좋아하는 구단과 아닌 구단에서 협상시키면 요구액이 다르다.
  const demandAt = clubId => {
    const club = { id: clubId, hitters: [{ ...fan }], pitchers: [] };
    startNegotiation(club, {}, 144);
    return club.hitters[0].contract.demand;
  };
  assert.ok(demandAt(loved) < demandAt(other));
  // 방출하면 떠난 구단이 친정팀이 된다(처음부터 뛴 선수).
  const [club] = createTeams();
  const market = { season: 1, freeAgents: [], log: [] };
  club.finance.transfer = 999;
  const gone = club.hitters.at(-1);
  assert.ok(releasePlayer(market, club, gone.id).ok);
  assert.equal(affinityFor(gone, club.id), affinities(gone).find(a => a.clubId === club.id)?.kind ?? null);
  assert.equal(gone.originClub, club.id);
  // 친정팀이 FA 영입하면 기뻐한다.
  const back = createTeams()[0];
  back.finance.transfer = 999; back.finance.operating = 999;
  back.hitters.pop();
  assert.ok(buyPlayer(market, [back], back, gone.id).ok);
  assert.ok(gone.mood > 55);
});
