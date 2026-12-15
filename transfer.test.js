import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, playerOverall, rng } from './data.js';
import { releasePlayer, salePrice } from './market.js';
import { applyGameMorale, concerns, leaders } from './morale.js';
import { LISTING_MOOD, OFFER, closeListings, listPlayer, marketTick, offersFor, respondOffer, unlistPlayer } from './transfer.js';

const setup = () => {
  const teams = createTeams();
  for (const c of teams) { c.finance.transfer = 300; c.finance.operating = 999; }
  return { teams, mine: teams[0], market: { season: 1, freeAgents: [], log: [] } };
};
const best = club => club.hitters.reduce((a, b) => (playerOverall(a) >= playerOverall(b) ? a : b));
const weakest = club => club.hitters.reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b));
// 제안이 하나라도 들어올 때까지 시장을 돌린다.
function untilOffer(market, teams, mine, player) {
  for (let i = 0; i < 30 && !offersFor(market, player).length; i++) marketTick(market, teams, mine, rng(40 + i));
  return offersFor(market, player);
}

test('매물 등록은 원치 않는 선수의 사기를 떨어뜨리고, 이적을 원하던 선수는 반긴다', () => {
  const { teams, mine, market } = setup();
  const head = leaders(mine).find(p => p.position);
  const others = [...mine.hitters, ...mine.pitchers].filter(p => p !== head);
  const before = others.map(p => p.mood ?? 55);
  assert.equal(listPlayer(market, mine, head).ok, true);
  assert.equal(head.mood, 55 + LISTING_MOOD.listed);
  assert.ok(others.every((p, i) => p.mood === before[i] + LISTING_MOOD.leaderListed), '리더를 내놓으면 선수단이 동요한다');
  assert.ok(concerns(mine, head).includes('이적 매물'));
  assert.equal(listPlayer(market, mine, head).ok, false, '이미 매물');

  const unhappy = mine.hitters.find(p => !leaders(mine).includes(p));
  unhappy.mood = 30; unhappy.transferRequest = true;
  listPlayer(market, mine, unhappy);
  assert.equal(unhappy.mood, 30 + LISTING_MOOD.wanted);
  unlistPlayer(market, mine, unhappy);
  assert.equal(unhappy.mood, 30 + LISTING_MOOD.wanted + LISTING_MOOD.blocked, '이적을 원하던 선수를 내리면 실망한다');
  assert.equal(unhappy.listed, undefined);
});

test('좋은 선수에게는 시세 근처의 제안이 들어오고, 약한 선수에게는 들어오지 않는다', () => {
  const { teams, mine, market } = setup();
  const star = best(mine);
  const weak = weakest(mine);
  weak.contact = weak.power = weak.eye = weak.speed = weak.clutch = 15;
  listPlayer(market, mine, star);
  listPlayer(market, mine, weak);
  const offers = untilOffer(market, teams, mine, star);
  assert.ok(offers.length >= 1 && offers.length <= OFFER.maxOffers);
  for (const o of offers) {
    assert.ok(o.amount >= salePrice(star) * 0.5 - 0.1 && o.amount <= salePrice(star) * 1.1 + 0.1, `${o.amount}`);
    assert.ok(o.ceiling >= o.amount);
  }
  assert.equal(offersFor(market, weak).length, 0);
  // 기한이 지나면 제안이 사라진다.
  for (let i = 0; i < OFFER.life + 1; i++) market.tick++;
  marketTick(market, teams, mine, () => 1);
  assert.equal(offersFor(market, star).length, 0);
});

test('수락하면 이적료를 받고 선수가 상대 구단으로 간다. 리더를 팔면 선수단 사기가 떨어진다', () => {
  const { teams, mine, market } = setup();
  const head = leaders(mine).find(p => p.position);
  listPlayer(market, mine, head);
  const [offer] = untilOffer(market, teams, mine, head);
  assert.ok(offer, '제안이 들어와야 한다');
  const buyer = teams.find(c => c.id === offer.clubId);
  const funds = mine.finance.transfer;
  const mate = [...mine.hitters, ...mine.pitchers].find(p => p !== head);
  const mood = mate.mood;
  const result = respondOffer(market, teams, mine, offer.id, 'accept', rng(1));
  assert.equal(result.ok, true, result.message);
  assert.ok([...buyer.hitters, ...buyer.pitchers].includes(head));
  assert.equal(mine.finance.transfer, Math.round((funds + offer.amount) * 10) / 10);
  assert.equal(head.listed, undefined);
  assert.equal(offersFor(market, head).length, 0);
  assert.equal(mate.mood, mood + LISTING_MOOD.leaderSold);
});

test('역제안은 한 번만, 구단 한도 안이면 바로 이적하고 넘으면 거둬들이거나 고수한다', () => {
  const { teams, mine, market } = setup();
  const star = best(mine);
  listPlayer(market, mine, star);
  const [offer] = untilOffer(market, teams, mine, star);
  offer.ceiling = offer.amount * 2;
  const ask = Math.round(offer.amount * (1 + OFFER.counter) * 10) / 10;
  const r = respondOffer(market, teams, mine, offer.id, 'counter', rng(1));
  assert.equal(r.ok, true, r.message);
  assert.ok(!mine.hitters.includes(star));
  assert.match(r.message, new RegExp(`${ask}억`));

  const next = setup();
  const p = best(next.mine);
  listPlayer(next.market, next.mine, p);
  const [o] = untilOffer(next.market, next.teams, next.mine, p);
  o.ceiling = o.amount;
  respondOffer(next.market, next.teams, next.mine, o.id, 'counter', () => 0.9);
  assert.ok(next.mine.hitters.includes(p));
  const held = offersFor(next.market, p).find(x => x.id === o.id);
  assert.ok(held?.countered, '고수하면 제안이 남고 다시 역제안할 수 없다');
  assert.equal(respondOffer(next.market, next.teams, next.mine, o.id, 'counter', () => 0.9).ok, false);
});

test('이적을 원하던 선수의 제안을 거절하면 실망하고, 매물로 있는 동안 원치 않는 선수는 경기마다 처진다', () => {
  const { teams, mine, market } = setup();
  const p = best(mine);
  p.mood = 35; p.transferRequest = true;
  listPlayer(market, mine, p);
  const [offer] = untilOffer(market, teams, mine, p);
  const mood = p.mood;
  respondOffer(market, teams, mine, offer.id, 'reject', rng(1));
  assert.equal(p.mood, mood + LISTING_MOOD.blocked);

  const [listed, control] = mine.hitters.filter(h => h !== p && !leaders(mine).includes(h)).slice(-2);
  listed.mood = 55;
  listPlayer(market, mine, listed);
  control.mood = listed.mood;
  const game = { winnerId: null, lineups: { [mine.id]: [] }, removedHitters: {}, pitcherFaced: {}, batting: {}, events: [] };
  const changes = applyGameMorale(mine, game, 0);
  assert.ok(listed.mood < control.mood);
  assert.ok(changes.find(c => c.id === listed.id).reasons.includes('이적 매물'));
});

test('이번 시장에 영입한 선수는 내놓을 수 없고, 방출·마감하면 매물과 제안이 정리된다', () => {
  const { teams, mine, market } = setup();
  const fresh = mine.hitters[5];
  fresh.joinedSeason = 1;
  assert.match(listPlayer(market, mine, fresh).message, /다음 시즌까지/);
  const star = best(mine);
  listPlayer(market, mine, star);
  untilOffer(market, teams, mine, star);
  assert.equal(releasePlayer(market, mine, star.id).ok, true);
  assert.equal(offersFor(market, star).length, 0);
  const other = mine.hitters[1];
  listPlayer(market, mine, other);
  closeListings(market, mine);
  assert.equal(other.listed, undefined);
  assert.equal(market.offers.length, 0);
});
