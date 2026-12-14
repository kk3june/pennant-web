import { payroll, playerOverall, salaryFor } from './data.js';

export { payroll };

const round1 = value => Math.round(value * 10) / 10;

export function groupOf(player) {
  return player.position ? 'hitters' : 'pitchers';
}

// FA는 연봉의 절반을 계약금으로, 다른 구단 선수는 연봉의 두 배를 이적료로 낸다.
export function acquisitionCost(player, fromClub) {
  return round1(player.salary * (fromClub ? 2 : 0.5));
}

export function findPlayer(market, clubs, playerId) {
  const agent = market.freeAgents.find(p => p.id === playerId);
  if (agent) return { player: agent, seller: null };
  for (const club of clubs) {
    const player = [...club.hitters, ...club.pitchers].find(p => p.id === playerId);
    if (player) return { player, seller: club };
  }
  return null;
}

// 영입: 같은 포지션 그룹(타자/투수)의 선수 한 명을 내보내야 한다.
// FA 영입이면 내보낸 선수는 FA가 되고, 트레이드면 내보낸 선수가 상대 구단으로 간다.
export function acquire(market, clubs, buyer, playerId, releaseId) {
  const found = findPlayer(market, clubs, playerId);
  if (!found || found.seller === buyer) return { ok: false, message: '영입할 수 없는 선수입니다.' };
  const { player, seller } = found;
  const group = groupOf(player);
  const release = buyer[group].find(p => p.id === releaseId);
  if (!release) return { ok: false, message: `${group === 'hitters' ? '타자' : '투수'}끼리만 맞바꿀 수 있습니다. 내보낼 선수를 고르세요.` };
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
    market.freeAgents.splice(market.freeAgents.indexOf(player), 1);
    market.freeAgents.push(release);
  }
  buyer[group][slot] = player;
  buyer.finance.transfer = round1(buyer.finance.transfer - cost);
  market.log.unshift({ buyerId: buyer.id, sellerId: seller?.id ?? null, inName: player.name, outName: release.name, cost });
  return { ok: true, message: `${player.name} 영입 · ${release.name} ${seller ? `${seller.short}로 이적` : '방출'} · ${cost}억 지출`, inId: player.id, outId: release.id };
}

// CPU 구단은 오프시즌에 그룹별로 가장 약한 선수보다 확실히 나은 FA를 예산 안에서 한 명씩 영입한다.
export function cpuSignings(market, clubs, managedId) {
  for (const club of clubs.filter(c => c.id !== managedId)) {
    for (const group of ['hitters', 'pitchers']) {
      const worst = club[group].reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b));
      const target = market.freeAgents
        .filter(p => groupOf(p) === group && playerOverall(p) > playerOverall(worst) + 3)
        .sort((a, b) => playerOverall(b) - playerOverall(a))
        .find(p => payroll(club) - worst.salary + p.salary <= club.finance.operating && acquisitionCost(p, null) <= club.finance.transfer);
      if (target) acquire(market, clubs, club, target.id, worst.id);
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
  for (const p of [player, back]) { delete p.transferRequest; delete p.promise; delete p.brokenPromise; delete p.apps; p.mood = 55; }
  delete back.contract;
  market.log.unshift({ buyerId: buyer.id, sellerId: seller.id, inName: player.name, outName: back.name, cost: fee });
  return { ok: true, message: `${player.name} → ${buyer.short} 이적 · ${back.name} 합류 · 이적료 ${fee}억`, inId: back.id, outId: player.id };
}
