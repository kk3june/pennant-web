// 이적 매물: 내 선수를 시장에 내놓으면 CPU 구단의 문의(제안)가 들어오고, 수락·역제안·거절로 협의한다.
// 팔리지 않으면 방출하거나 매물에서 내려 계속 데리고 간다. 매물 등록과 결과는 선수 사기에 영향을 준다.
import { payroll, playerOverall } from './data.js';
import { groupOf, lockedThisWindow, salePrice } from './market.js';
import { changeMood, leaders } from './morale.js';
import { GROUP_NAMES, canLose, hasRoom } from './roster.js';

const round1 = value => Math.round(value * 10) / 10;

// 사기 변화. listed: 원치 않는데 매물로 내놓음, wanted: 이적을 원하던 선수를 내놓음, unlisted: 매물에서 내림,
// blocked: 이적을 원하던 선수를 내리거나 제안을 거절함, leaderListed: 리더를 내놓으면 나머지 선수,
// leaderSold: 리더를 팔면 나머지 선수, perGame: 매물로 있는 동안 경기마다
export const LISTING_MOOD = { listed: -10, wanted: 6, unlisted: 5, blocked: -6, leaderListed: -2, leaderSold: -3, perGame: -1 };
// 제안. chance: 관심도 1일 때 한 번에 문의할 확률, life: 제안 유효 기간(시장 진행 횟수), maxOffers: 선수당 동시 제안 수,
// counter: 역제안 인상률, stretch: 관심도 1일 때 구단이 더 낼 수 있는 비율
export const OFFER = { chance: 0.2, life: 3, maxOffers: 3, counter: 0.15, stretch: 0.35 };

const playersOf = club => [...club.hitters, ...club.pitchers];
const findOwn = (club, id) => playersOf(club).find(p => p.id === id);

export function ensureOffers(market) {
  market.offers ??= [];
  market.tick ??= 0;
  return market.offers;
}

export const offersFor = (market, player) => ensureOffers(market).filter(o => o.playerId === player.id);

// 관심도 0~1: 그 구단 같은 그룹 평균보다 나을수록 크고, 노장은 덜 원한다.
export function interestOf(club, player) {
  const group = groupOf(player);
  const average = club[group].reduce((sum, p) => sum + playerOverall(p), 0) / club[group].length;
  const age = player.age >= 33 ? 0.15 : player.age <= 25 ? -0.05 : 0;
  return Math.max(0.05, Math.min(1, 0.5 + (playerOverall(player) - average) / 20 - age));
}

// 문의할 수 있는 구단: 자리와 연봉 여유가 있고, 그 그룹의 가장 약한 선수보다 나아야 한다.
export function suitors(clubs, seller, player) {
  const group = groupOf(player);
  return clubs.filter(c => c !== seller && hasRoom(c, group) && payroll(c) + player.salary <= c.finance.operating)
    .filter(c => playerOverall(player) >= Math.min(...c[group].map(playerOverall)) + 2);
}

export function listPlayer(market, club, player) {
  if (!player || player.listed) return { ok: false, message: '' };
  if (lockedThisWindow(market, player)) return { ok: false, message: `${player.name}은(는) 이번 이적시장에 영입해 다음 시즌까지 내놓을 수 없습니다.` };
  if (!canLose(club, groupOf(player))) return { ok: false, message: `${GROUP_NAMES[groupOf(player)]}가 최소 인원이라 내놓을 수 없습니다.` };
  player.listed = true;
  if (player.transferRequest) changeMood(player, LISTING_MOOD.wanted);
  else changeMood(player, LISTING_MOOD.listed);
  if (leaders(club).includes(player)) for (const p of playersOf(club)) if (p !== player) changeMood(p, LISTING_MOOD.leaderListed);
  return { ok: true, message: player.transferRequest ? `${player.name}을(를) 매물로 내놓았습니다. 이적을 원하던 선수라 반깁니다.` : `${player.name}을(를) 매물로 내놓았습니다. 선수가 서운해합니다.` };
}

export function unlistPlayer(market, club, player) {
  if (!player?.listed) return { ok: false, message: '' };
  delete player.listed;
  market.offers = ensureOffers(market).filter(o => o.playerId !== player.id);
  changeMood(player, player.transferRequest ? LISTING_MOOD.blocked : LISTING_MOOD.unlisted);
  return { ok: true, message: `${player.name}을(를) 매물에서 내렸습니다.` };
}

// 시장이 한 번 진행될 때(매물 등록 직후, 경기일마다): 기한 지난 제안을 지우고, 매물마다 새 문의를 받는다.
// only: 이 선수만 문의를 받는다(방금 등록한 선수).
export function marketTick(market, clubs, seller, random, only = null) {
  const offers = ensureOffers(market);
  if (!only) {
    market.tick++;
    market.offers = offers.filter(o => o.expires > market.tick);
  }
  const listed = only ? [only] : playersOf(seller).filter(p => p.listed);
  const fresh = [];
  for (const player of listed) {
    for (const club of suitors(clubs, seller, player)) {
      const mine = offersFor(market, player);
      if (mine.length >= OFFER.maxOffers || mine.some(o => o.clubId === club.id)) continue;
      const interest = interestOf(club, player);
      if (random() >= interest * OFFER.chance) continue;
      const amount = round1(Math.min(club.finance.transfer, salePrice(player) * (0.5 + interest * 0.6)));
      if (amount <= 0) continue;
      const offer = { id: `o${market.tick}-${player.id}-${club.id}`, playerId: player.id, clubId: club.id, amount, ceiling: round1(Math.min(club.finance.transfer, amount * (1 + interest * OFFER.stretch))), expires: market.tick + OFFER.life };
      market.offers.push(offer);
      fresh.push(offer);
    }
  }
  return fresh;
}

function completeSale(market, clubs, seller, offer) {
  const buyer = clubs.find(c => c.id === offer.clubId);
  const player = findOwn(seller, offer.playerId);
  const group = groupOf(player);
  if (!canLose(seller, group)) return { ok: false, message: `${GROUP_NAMES[group]}가 최소 인원이라 팔 수 없습니다.` };
  if (!hasRoom(buyer, group) || payroll(buyer) + player.salary > buyer.finance.operating || buyer.finance.transfer < offer.amount) {
    market.offers = market.offers.filter(o => o !== offer);
    return { ok: false, message: `${buyer.short}가 더는 ${player.name}을(를) 데려갈 여력이 없어 제안을 거둬들였습니다.` };
  }
  const wasLeader = leaders(seller).includes(player);
  seller[group].splice(seller[group].indexOf(player), 1);
  buyer[group].push(player);
  buyer.finance.transfer = round1(buyer.finance.transfer - offer.amount);
  seller.finance.transfer = round1(seller.finance.transfer + offer.amount);
  market.offers = market.offers.filter(o => o.playerId !== player.id);
  for (const key of ['listed', 'transferRequest', 'promise', 'brokenPromise', 'apps', 'talked', 'contract']) delete player[key];
  player.mood = 55;
  if (wasLeader) for (const p of playersOf(seller)) changeMood(p, LISTING_MOOD.leaderSold);
  market.log.unshift({ kind: 'buy', buyerId: buyer.id, sellerId: seller.id, inName: player.name, outName: null, cost: offer.amount });
  return { ok: true, message: `${player.name} → ${buyer.short} 이적 · 이적료 ${offer.amount}억${wasLeader ? ' · 리더가 떠나 선수단이 동요합니다' : ''}`, outId: player.id };
}

// 제안에 답한다. kind: accept(수락), counter(역제안: 금액을 올려 다시 묻는다. 한 번만), reject(거절)
export function respondOffer(market, clubs, seller, offerId, kind, random) {
  const offer = ensureOffers(market).find(o => o.id === offerId);
  if (!offer) return { ok: false, message: '이미 끝난 제안입니다.' };
  const player = findOwn(seller, offer.playerId);
  const buyer = clubs.find(c => c.id === offer.clubId);
  if (!player) { market.offers = market.offers.filter(o => o !== offer); return { ok: false, message: '이미 떠난 선수입니다.' }; }
  if (kind === 'accept') return completeSale(market, clubs, seller, offer);
  if (kind === 'reject') {
    market.offers = market.offers.filter(o => o !== offer);
    if (player.transferRequest) changeMood(player, LISTING_MOOD.blocked);
    return { ok: true, message: `${buyer.short}의 제안을 거절했습니다.${player.transferRequest ? ` 이적을 원하던 ${player.name}이(가) 실망합니다.` : ''}` };
  }
  if (kind === 'counter' && !offer.countered) {
    const ask = round1(offer.amount * (1 + OFFER.counter));
    offer.countered = true;
    if (ask <= offer.ceiling) {
      offer.amount = ask;
      const sale = completeSale(market, clubs, seller, offer);
      return sale.ok ? { ...sale, message: `${buyer.short}가 ${ask}억 역제안을 받아들였습니다. ${sale.message}` } : sale;
    }
    if (random() < 0.5) {
      market.offers = market.offers.filter(o => o !== offer);
      return { ok: true, message: `${buyer.short}가 ${ask}억은 무리라며 제안을 거둬들였습니다.` };
    }
    return { ok: true, message: `${buyer.short}가 ${ask}억은 어렵다며 처음 제안 ${offer.amount}억을 고수합니다.` };
  }
  return { ok: false, message: '' };
}

// 이적 마감: 매물과 제안을 모두 정리한다.
export function closeListings(market, club) {
  ensureOffers(market);
  market.offers = [];
  for (const p of playersOf(club)) delete p.listed;
}
