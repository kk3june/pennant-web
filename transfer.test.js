import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, playerOverall, rng } from './data.js';
import { releasePlayer, salePrice } from './market.js';
import { applyGameMorale, concerns, leaders } from './morale.js';
import { LISTING_MOOD, OFFER, askLimit, closeListings, effectiveCeiling, interestLabel, listPlayer, marketTick, offersFor, respondOffer, unlistPlayer } from './transfer.js';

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
  // 가장 좋은 타자를 나이와 연봉으로 라커룸 리더로 만든다(투수진이 커서 리더가 투수만 되는 경우를 피한다).
  const head = best(mine);
  Object.assign(head, { age: 32, salary: 14 });
  assert.ok(leaders(mine).includes(head), '고참·고연봉 타자는 라커룸 리더');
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
  // 가장 좋은 타자를 나이와 연봉으로 라커룸 리더로 만든다(투수진이 커서 리더가 투수만 되는 경우를 피한다).
  const head = best(mine);
  Object.assign(head, { age: 32, salary: 14 });
  assert.ok(leaders(mine).includes(head), '고참·고연봉 타자는 라커룸 리더');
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

test('역제안: 한도 안이면 그 금액에 이적, 조금 넘으면 중간 금액, 많이 넘으면 물러나고 두 번까지만', () => {
  const fresh = () => {
    const ctx = setup();
    const p = best(ctx.mine);
    listPlayer(ctx.market, ctx.mine, p);
    const [offer] = untilOffer(ctx.market, ctx.teams, ctx.mine, p);
    for (const o of offersFor(ctx.market, p)) if (o !== offer) ctx.market.offers.splice(ctx.market.offers.indexOf(o), 1);
    return { ...ctx, p, offer };
  };
  // 한도 안: 부른 금액으로 이적
  let c = fresh();
  c.offer.ceiling = c.offer.amount * 2;
  const ask = Math.round(c.offer.amount * 1.3 * 10) / 10;
  let r = respondOffer(c.market, c.teams, c.mine, c.offer.id, 'counter', rng(1), ask);
  assert.equal(r.ok, true, r.message);
  assert.ok(!c.mine.hitters.includes(c.p));
  assert.match(r.message, new RegExp(`${ask}억`));

  // 한도를 조금 넘음: 중간 금액으로 다시 제안하고 제안이 남는다
  c = fresh();
  c.offer.ceiling = Math.round(c.offer.amount * 1.2 * 10) / 10;
  const before = c.offer.amount;
  r = respondOffer(c.market, c.teams, c.mine, c.offer.id, 'counter', rng(1), Math.round(c.offer.ceiling * 1.1 * 10) / 10);
  assert.match(r.message, /이면 하겠습니다/);
  assert.ok(c.offer.amount > before && c.offer.amount <= c.offer.ceiling);
  assert.equal(c.offer.counters, 1);
  // 두 번째(마지막)도 한도를 크게 넘으면 물러나고, 이번 시즌 다시 제안하지 않는다
  c.offer.ceiling = c.offer.amount / 1.3;
  r = respondOffer(c.market, c.teams, c.mine, c.offer.id, 'counter', () => 0.99, askLimit(c.offer, c.p));
  assert.match(r.message, /물러났습니다/);
  assert.equal(offersFor(c.market, c.p).length, 0);
  for (let i = 0; i < 30; i++) marketTick(c.market, c.teams, c.mine, rng(500 + i));
  assert.ok(offersFor(c.market, c.p).every(o => o.clubId !== c.offer.clubId));

  // 많이 넘지만 운이 좋으면 처음 금액을 고수한다
  c = fresh();
  c.offer.ceiling = c.offer.amount;
  r = respondOffer(c.market, c.teams, c.mine, c.offer.id, 'counter', () => 0.99, Math.round(c.offer.amount * 1.3 * 10) / 10);
  assert.match(r.message, /고수합니다/);
  assert.ok(offersFor(c.market, c.p).includes(c.offer));
  // 역제안은 시세의 150%를 넘겨 부를 수 없다
  assert.equal(askLimit(c.offer, c.p), Math.max(c.offer.amount, Math.round(salePrice(c.p) * OFFER.askMax * 10) / 10));
});

test('경쟁 제안이 있으면 구단 한도가 오르고, 관심도를 단계로 보여 준다', () => {
  const { teams, mine, market } = setup();
  const p = best(mine);
  listPlayer(market, mine, p);
  const offer = { id: 'x', playerId: p.id, clubId: 1, amount: 10, ceiling: 12, counters: 0, expires: 99 };
  market.offers = [offer];
  const alone = effectiveCeiling(market, offer, teams[1]);
  market.offers.push({ ...offer, id: 'y', clubId: 2 }, { ...offer, id: 'z', clubId: 3 });
  assert.ok(effectiveCeiling(market, offer, teams[1]) > alone);
  assert.deepEqual([0.8, 0.5, 0.2].map(interestLabel), ['높음', '보통', '낮음']);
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
