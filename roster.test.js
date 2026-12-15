import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, makeFreeAgents, playerOverall } from './data.js';
import { PRICE, cpuSignings, buyPlayer, buyPrice, cashBuyerFor, releasePlayer, salePrice, sellForCash, severance } from './market.js';
import { ROSTER, ROTATION_SIZE, canLose, hasRoom, rosterProblem, rotationOf } from './roster.js';
import { createGame, nextPitcher } from './sim.js';

const freshMarket = () => ({ season: 1, freeAgents: makeFreeAgents(1), log: [] });
const rich = clubs => { for (const c of clubs) { c.finance.operating = 999; c.finance.transfer = 500; } };

test('자리가 있으면 아무도 내보내지 않고 FA와 다른 구단 선수를 현금으로 영입한다', () => {
  const teams = createTeams();
  rich(teams);
  const [mine, other] = teams;
  const market = freshMarket();
  const agent = market.freeAgents.find(p => !p.position);
  const funds = mine.finance.transfer;
  const r = buyPlayer(market, teams, mine, agent.id);
  assert.equal(r.ok, true, r.message);
  assert.equal(mine.pitchers.length, 5);
  assert.ok(!market.freeAgents.includes(agent));
  assert.equal(mine.finance.transfer, Math.round((funds - agent.salary * PRICE.signing) * 10) / 10);

  // 다른 구단 선수: 연봉의 3배, 핵심 선수면 1.5배 더. 파는 구단 인원이 하나 줄고 이적료를 받는다.
  const best = other.hitters.reduce((a, b) => (playerOverall(a) >= playerOverall(b) ? a : b));
  const weakest = other.hitters.reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b));
  assert.equal(buyPrice(best, other), Math.round(best.salary * PRICE.buy * PRICE.core * 10) / 10);
  assert.equal(buyPrice(weakest, other), Math.round(weakest.salary * PRICE.buy * 10) / 10);
  const otherFunds = other.finance.transfer;
  assert.equal(buyPlayer(market, teams, mine, weakest.id).ok, true);
  assert.equal(other.hitters.length, 12);
  assert.ok(other.finance.transfer > otherFunds);
  assert.equal(weakest.joinedSeason, 1);
});

test('최대·최소 인원을 넘지 않는다', () => {
  const teams = createTeams();
  rich(teams);
  const [mine, other] = teams;
  const market = freshMarket();
  // 투수는 최대 인원까지만 사 온다.
  for (const p of market.freeAgents.filter(x => !x.position)) buyPlayer(market, teams, mine, p.id);
  while (mine.pitchers.length < ROSTER.pitchers.max) mine.pitchers.push({ ...mine.pitchers[0], id: `extra${mine.pitchers.length}` });
  market.freeAgents.push({ ...mine.pitchers[0], id: 'fa-extra' });
  assert.equal(hasRoom(mine, 'pitchers'), false);
  assert.match(buyPlayer(market, teams, mine, 'fa-extra').message, /자리가 없습니다/);
  // 최소 인원인 구단은 팔지 않는다.
  const short = teams.find(c => c !== mine && c.pitchers.length === ROSTER.pitchers.min);
  assert.ok(short);
  const buyer = teams.find(c => c !== mine && c !== short);
  assert.match(buyPlayer(market, teams, buyer, short.pitchers[0].id).message, /팔지 않습니다/);
  // 최소 인원 아래로는 방출할 수 없다.
  while (canLose(other, 'hitters')) releasePlayer(market, other, other.hitters[0].id);
  assert.equal(other.hitters.length, ROSTER.hitters.min);
  assert.match(releasePlayer(market, other, other.hitters[0].id).message, /최소 인원/);
  assert.ok(teams.every(c => rosterProblem(c) === ''));
});

test('방출은 위약금을 내고 FA로 보내며, 현금 판매는 필요한 구단에만 팔고 이번 시장에 데려온 선수는 되팔 수 없다', () => {
  const teams = createTeams();
  rich(teams);
  const [mine] = teams;
  const market = freshMarket();
  const cut = mine.hitters.at(-1);
  const funds = mine.finance.transfer;
  assert.equal(releasePlayer(market, mine, cut.id).ok, true);
  assert.ok(market.freeAgents.includes(cut) && !mine.hitters.includes(cut));
  assert.equal(mine.finance.transfer, Math.round((funds - severance(cut)) * 10) / 10);

  const star = mine.hitters.reduce((a, b) => (playerOverall(a) >= playerOverall(b) ? a : b));
  const buyer = cashBuyerFor(teams, mine, star);
  assert.ok(buyer, '좋은 선수는 사 갈 구단이 있다');
  const before = mine.finance.transfer;
  const r = sellForCash(market, teams, mine, star.id);
  assert.equal(r.ok, true, r.message);
  assert.ok(buyer.hitters.includes(star) && !mine.hitters.includes(star));
  assert.equal(mine.finance.transfer, Math.round((before + salePrice(star)) * 10) / 10);

  // 약한 선수는 아무도 원하지 않는다.
  const weak = mine.hitters.reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b));
  weak.contact = weak.power = weak.eye = weak.speed = 20;
  assert.equal(cashBuyerFor(teams, mine, weak), null);

  // 이번 시장에 사 온 선수는 되팔 수 없다(FA를 싸게 사서 비싸게 파는 것을 막는다).
  const agent = market.freeAgents.filter(p => p.position).sort((a, b) => playerOverall(b) - playerOverall(a))[0];
  assert.equal(buyPlayer(market, teams, mine, agent.id).ok, true);
  assert.match(sellForCash(market, teams, mine, agent.id).message, /다음 시즌까지/);
  market.season = 2;
  assert.notEqual(sellForCash(market, teams, mine, agent.id).message.includes('다음 시즌까지'), true);
});

test('앞 다섯 명이 선발 로테이션이고, 경기 중 교체는 불펜 투수부터 올린다', () => {
  const teams = createTeams();
  rich(teams);
  const [home, away] = teams;
  const market = freshMarket();
  for (const p of market.freeAgents.filter(x => !x.position)) buyPlayer(market, teams, home, p.id);
  assert.ok(home.pitchers.length > ROTATION_SIZE);
  assert.deepEqual(rotationOf(home), home.pitchers.slice(0, ROTATION_SIZE));
  const game = createGame(home, away, { seed: 3, managedTeamId: away.id });
  game.pitcherFaced[game.pitcherIds[home.id]] = 200;
  game.inning = 7;
  const reliever = nextPitcher(game, home);
  assert.equal(home.pitchers.indexOf(reliever), ROTATION_SIZE);
});

test('CPU 구단은 약한 투수를 더 나은 FA와 맞바꾸고, 투수가 모자라면 그룹 평균 이상인 FA를 한 명 더한다', () => {
  const teams = createTeams();
  rich(teams);
  const market = { season: 1, freeAgents: [], log: [] };
  const base = teams[1].pitchers[0];
  const ace = n => ({ ...base, id: `fa-ace${n}`, stuff: 90, control: 90, breaking: 90, composure: 90 });
  const scrub = { ...base, id: 'fa-scrub', stuff: 30, control: 30, breaking: 30, composure: 30 };
  market.freeAgents.push(ace(1), ace(2), scrub);
  cpuSignings(market, teams, 0);
  const signed = teams.find(c => c.pitchers.some(p => p.id === 'fa-ace1'));
  assert.ok(signed, '좋은 FA 투수는 데려간다');
  assert.ok(signed.pitchers.some(p => p.id === 'fa-ace2'), '맞바꾼 뒤에도 투수가 모자라면 한 명 더 영입한다');
  assert.equal(signed.pitchers.length, 5);
  assert.ok(teams.every(c => !c.pitchers.some(p => p.id === 'fa-scrub')), '약한 투수로 머릿수를 채우지 않는다');
});
