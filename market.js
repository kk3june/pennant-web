import { payroll, playerOverall, salaryFor } from './data.js';
import { GROUP_NAMES, canLose, hasRoom } from './roster.js';

export { payroll };

const round1 = value => Math.round(value * 10) / 10;

export function groupOf(player) {
  return player.position ? 'hitters' : 'pitchers';
}

// 값은 연봉의 배수. signing: FA 계약금, trade: 선수를 주고받는 트레이드의 이적료, buy: 선수 없이 현금으로 사 올 때,
// core: 상대 핵심 선수(그룹 종합 능력 상위)를 현금으로 살 때 더 붙는 배수, sell: CPU 구단에 현금으로 팔 때, severance: 방출 위약금
export const PRICE = { signing: 0.5, trade: 2, buy: 3, core: 1.5, sell: 2, severance: 0.5 };
const CORE_RANK = { hitters: 3, pitchers: 2 };

// FA는 연봉의 절반을 계약금으로, 다른 구단 선수는 연봉의 두 배를 이적료로 낸다(선수를 주고받는 트레이드).
export function acquisitionCost(player, fromClub) {
  return round1(player.salary * (fromClub ? PRICE.trade : PRICE.signing));
}

export function isCore(club, player) {
  const group = groupOf(player);
  return [...club[group]].sort((a, b) => playerOverall(b) - playerOverall(a)).indexOf(player) < CORE_RANK[group];
}

// 선수를 내주지 않고 사 올 때의 값: FA는 계약금, 다른 구단 선수는 연봉의 세 배(핵심 선수는 1.5배 더)
export function buyPrice(player, fromClub) {
  if (!fromClub) return acquisitionCost(player, null);
  return round1(player.salary * PRICE.buy * (isCore(fromClub, player) ? PRICE.core : 1));
}

export const salePrice = player => round1(player.salary * PRICE.sell);
export const severance = player => round1(player.salary * PRICE.severance);

// 이번 이적시장에 데려온 선수는 다음 시즌까지 되팔 수 없다(싸게 사서 비싸게 파는 것을 막는다).
export const lockedThisWindow = (market, player) => player.joinedSeason !== undefined && player.joinedSeason === market.season;

export function findPlayer(market, clubs, playerId) {
  const agent = market.freeAgents.find(p => p.id === playerId);
  if (agent) return { player: agent, seller: null };
  for (const club of clubs) {
    const player = [...club.hitters, ...club.pitchers].find(p => p.id === playerId);
    if (player) return { player, seller: club };
  }
  return null;
}

// 구단을 옮긴 선수는 사기 관련 기록을 새로 시작한다.
function freshStart(p) {
  for (const key of ['transferRequest', 'promise', 'brokenPromise', 'apps', 'talked', 'contract']) delete p[key];
  p.mood = 55;
}

function remove(list, player) { list.splice(list.indexOf(player), 1); }

// 영입(맞바꾸기): 같은 그룹(타자/투수)의 선수 한 명을 내보내고 데려온다.
// FA 영입이면 내보낸 선수는 FA가 되고, 트레이드면 내보낸 선수가 상대 구단으로 간다.
export function acquire(market, clubs, buyer, playerId, releaseId) {
  const found = findPlayer(market, clubs, playerId);
  if (!found || found.seller === buyer) return { ok: false, message: '영입할 수 없는 선수입니다.' };
  const { player, seller } = found;
  const group = groupOf(player);
  const release = buyer[group].find(p => p.id === releaseId);
  if (!release) return { ok: false, message: `${GROUP_NAMES[group]}끼리만 맞바꿀 수 있습니다. 내보낼 선수를 고르세요.` };
  const cost = acquisitionCost(player, seller);
  const nextPayroll = round1(payroll(buyer) - release.salary + player.salary);
  if (nextPayroll > buyer.finance.operating) return { ok: false, message: `운영재정 초과 · 영입 후 연봉 ${nextPayroll}억 / 예산 ${buyer.finance.operating}억` };
  if (cost > buyer.finance.transfer) return { ok: false, message: `이적재정 부족 · 필요 ${cost}억 / 보유 ${buyer.finance.transfer}억` };
  if (seller && playerOverall(release) < playerOverall(player) - 10) return { ok: false, message: `${seller.short}가 거절했습니다. 내보낼 선수의 종합 능력이 ${playerOverall(player) - 10} 이상이어야 합니다.` };
  const slot = buyer[group].indexOf(release);
  if (seller) {
    seller[group][seller[group].indexOf(player)] = release;
    seller.finance.transfer = round1(seller.finance.transfer + cost);
  } else {
    remove(market.freeAgents, player);
    market.freeAgents.push(release);
  }
  buyer[group][slot] = player;
  buyer.finance.transfer = round1(buyer.finance.transfer - cost);
  freshStart(release);
  if (seller) freshStart(player);
  player.joinedSeason = market.season;
  market.log.unshift({ kind: 'trade', buyerId: buyer.id, sellerId: seller?.id ?? null, inName: player.name, outName: release.name, cost });
  return { ok: true, message: `${player.name} 영입 · ${release.name} ${seller ? `${seller.short}로 이적` : '방출'} · ${cost}억 지출`, inId: player.id, outId: release.id };
}

// 현금 영입: 선수를 내주지 않고 사 온다. 내 선수단에 자리가 있어야 하고, 상대 구단은 최소 인원이 남아야 판다.
export function buyPlayer(market, clubs, buyer, playerId) {
  const found = findPlayer(market, clubs, playerId);
  if (!found || found.seller === buyer) return { ok: false, message: '영입할 수 없는 선수입니다.' };
  const { player, seller } = found;
  const group = groupOf(player);
  if (!hasRoom(buyer, group)) return { ok: false, message: `선수단에 자리가 없습니다. ${GROUP_NAMES[group]}를 내보내거나 맞바꾸기로 영입하세요.` };
  if (seller && !canLose(seller, group)) return { ok: false, message: `${seller.short}는 ${GROUP_NAMES[group]}가 부족해 팔지 않습니다.` };
  const cost = buyPrice(player, seller);
  const nextPayroll = round1(payroll(buyer) + player.salary);
  if (nextPayroll > buyer.finance.operating) return { ok: false, message: `운영재정 초과 · 영입 후 연봉 ${nextPayroll}억 / 예산 ${buyer.finance.operating}억` };
  if (cost > buyer.finance.transfer) return { ok: false, message: `이적재정 부족 · 필요 ${cost}억 / 보유 ${buyer.finance.transfer}억` };
  if (seller) {
    remove(seller[group], player);
    seller.finance.transfer = round1(seller.finance.transfer + cost);
    freshStart(player);
  } else remove(market.freeAgents, player);
  buyer[group].push(player);
  buyer.finance.transfer = round1(buyer.finance.transfer - cost);
  player.joinedSeason = market.season;
  market.log.unshift({ kind: 'buy', buyerId: buyer.id, sellerId: seller?.id ?? null, inName: player.name, outName: null, cost });
  return { ok: true, message: `${player.name} 영입 · ${seller ? `${seller.short}에 이적료` : '계약금'} ${cost}억 지출`, inId: player.id };
}

// 이 선수를 현금으로 사 갈 CPU 구단: 자리와 돈이 있고, 그 그룹의 가장 약한 선수보다 나아야 산다. 이적재정이 가장 많은 구단부터.
export function cashBuyerFor(clubs, seller, player) {
  const group = groupOf(player);
  const fee = salePrice(player);
  return clubs.filter(c => c !== seller && hasRoom(c, group) && c.finance.transfer >= fee && payroll(c) + player.salary <= c.finance.operating)
    .filter(c => playerOverall(player) >= Math.min(...c[group].map(playerOverall)) + 2)
    .sort((a, b) => b.finance.transfer - a.finance.transfer)[0] ?? null;
}

// 현금 판매: 선수를 받지 않고 이적료만 받는다.
export function sellForCash(market, clubs, seller, playerId) {
  const player = [...seller.hitters, ...seller.pitchers].find(p => p.id === playerId);
  if (!player) return { ok: false, message: '팔 수 없는 선수입니다.' };
  const group = groupOf(player);
  if (lockedThisWindow(market, player)) return { ok: false, message: `${player.name}은(는) 이번 이적시장에 영입해 다음 시즌까지 팔 수 없습니다.` };
  if (!canLose(seller, group)) return { ok: false, message: `${GROUP_NAMES[group]}가 최소 인원이라 더 내보낼 수 없습니다.` };
  const buyer = cashBuyerFor(clubs, seller, player);
  const fee = salePrice(player);
  if (!buyer) return { ok: false, message: `${player.name}을(를) ${fee}억에 사 갈 구단이 없습니다.` };
  remove(seller[group], player);
  buyer[group].push(player);
  buyer.finance.transfer = round1(buyer.finance.transfer - fee);
  seller.finance.transfer = round1(seller.finance.transfer + fee);
  freshStart(player);
  market.log.unshift({ kind: 'buy', buyerId: buyer.id, sellerId: seller.id, inName: player.name, outName: null, cost: fee });
  return { ok: true, message: `${player.name} → ${buyer.short} 이적 · 이적료 ${fee}억`, outId: player.id };
}

// 방출: 연봉의 절반을 위약금으로 이적재정에서 내고, 선수는 FA가 된다.
export function releasePlayer(market, club, playerId) {
  const player = [...club.hitters, ...club.pitchers].find(p => p.id === playerId);
  if (!player) return { ok: false, message: '방출할 수 없는 선수입니다.' };
  const group = groupOf(player);
  if (!canLose(club, group)) return { ok: false, message: `${GROUP_NAMES[group]}가 최소 인원이라 더 내보낼 수 없습니다.` };
  const cost = severance(player);
  if (cost > club.finance.transfer) return { ok: false, message: `이적재정 부족 · 위약금 ${cost}억 / 보유 ${club.finance.transfer}억` };
  remove(club[group], player);
  club.finance.transfer = round1(club.finance.transfer - cost);
  freshStart(player);
  market.freeAgents.push(player);
  market.log.unshift({ kind: 'release', buyerId: club.id, sellerId: null, inName: null, outName: player.name, cost });
  return { ok: true, message: `${player.name} 방출 · 위약금 ${cost}억`, outId: player.id };
}

// CPU 구단은 오프시즌에 그룹별로 먼저 가장 약한 선수보다 확실히 나은 FA와 맞바꾸고,
// 그래도 목표 인원보다 적고 자리가 있으면 그룹 평균 이상인 FA를 한 명 더 영입한다. 모두 예산 안에서.
// (약한 투수를 머릿수로만 채우면 그 투수가 불펜에서 던져 실점이 늘어나므로 평균 이상만 더한다.)
const CPU_DEPTH = { hitters: 13, pitchers: 5 };
export function cpuSignings(market, clubs, managedId) {
  const poolOf = group => market.freeAgents.filter(p => groupOf(p) === group).sort((a, b) => playerOverall(b) - playerOverall(a));
  for (const club of clubs.filter(c => c.id !== managedId)) {
    for (const group of ['hitters', 'pitchers']) {
      const worst = club[group].reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b));
      const target = poolOf(group)
        .filter(p => playerOverall(p) > playerOverall(worst) + 3)
        .find(p => payroll(club) - worst.salary + p.salary <= club.finance.operating && acquisitionCost(p, null) <= club.finance.transfer);
      if (target) acquire(market, clubs, club, target.id, worst.id);
      if (club[group].length >= CPU_DEPTH[group] || !hasRoom(club, group)) continue;
      const average = club[group].reduce((sum, p) => sum + playerOverall(p), 0) / club[group].length;
      const add = poolOf(group).find(p => playerOverall(p) >= average && payroll(club) + p.salary <= club.finance.operating && buyPrice(p, null) <= club.finance.transfer);
      if (add) buyPlayer(market, clubs, club, add.id);
    }
  }
}

const POSTSEASON_BONUS = { 우승: 20, 준우승: 12, 결승: 12, '4강': 6 };

// 시즌 결산: 매출이 성적에 따라 움직이고, 운영재정은 매출 변동률만큼 오르내린다(남은 예산은 넘어가지 않는다).
// 이적재정에는 매출의 2%와 순위·포스트시즌 보너스를 배정한다.
export function settleFinances(clubs, rankOf, finishOf, random) {
  for (const club of clubs) {
    const rank = rankOf(club.id);
    club.finance.transfer = round1(club.finance.transfer + club.finance.revenue * 0.02 + (9 - rank) + (POSTSEASON_BONUS[finishOf(club.id)] ?? 0));
    const revenue = Math.round(club.finance.revenue * (1 + (random() - 0.5) * 0.06 + (rank <= 4 ? 0.02 : -0.01)));
    club.finance.operating = Math.round(club.finance.operating * revenue / club.finance.revenue);
    club.finance.revenue = revenue;
  }
}

export function renewSalaries(clubs) {
  for (const p of clubs.flatMap(c => [...c.hitters, ...c.pitchers])) p.salary = salaryFor(p);
}

// 이적 허용: 이적재정과 운영재정에 여유가 있는 CPU 구단이 같은 그룹의 가장 약한 선수를 내주고 이적료(연봉의 2배)를 낸다.
export function sellPlayer(market, clubs, seller, playerId) {
  const player = [...seller.hitters, ...seller.pitchers].find(p => p.id === playerId);
  if (!player) return { ok: false, message: '내보낼 수 없는 선수입니다.' };
  const group = groupOf(player);
  if (lockedThisWindow(market, player)) return { ok: false, message: `${player.name}은(는) 이번 이적시장에 영입해 다음 시즌까지 내보낼 수 없습니다.` };
  const fee = acquisitionCost(player, seller);
  const buyers = clubs.filter(c => c !== seller).map(c => ({ c, back: c[group].reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b)) }))
    .filter(({ c, back }) => c.finance.transfer >= fee && payroll(c) - back.salary + player.salary <= c.finance.operating)
    .sort((a, b) => b.c.finance.transfer - a.c.finance.transfer);
  if (!buyers.length) return { ok: false, message: `${player.name}을(를) 데려갈 구단이 없습니다. 이적료 ${fee}억을 낼 수 있는 구단이 없습니다.` };
  const { c: buyer, back } = buyers[0];
  buyer[group][buyer[group].indexOf(back)] = player;
  seller[group][seller[group].indexOf(player)] = back;
  buyer.finance.transfer = round1(buyer.finance.transfer - fee);
  seller.finance.transfer = round1(seller.finance.transfer + fee);
  freshStart(player);
  freshStart(back);
  market.log.unshift({ kind: 'trade', buyerId: buyer.id, sellerId: seller.id, inName: player.name, outName: back.name, cost: fee });
  return { ok: true, message: `${player.name} → ${buyer.short} 이적 · ${back.name} 합류 · 이적료 ${fee}억`, inId: back.id, outId: player.id };
}
