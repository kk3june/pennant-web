import { rosterProblem } from './roster.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_FINANCE, PAYROLL_SHARE, createTeams, makeFreeAgents, playerOverall, rng, salaryFor } from './data.js';
import { acquire, cpuSignings, payroll, renewSalaries, settleFinances } from './market.js';
import { taxPreview } from './finance.js';

test('구단 재정은 연고지 기준 범위 안에서 무작위로 정해진다', () => {
  for (const club of createTeams()) {
    const ref = CITY_FINANCE[club.city];
    assert.ok(club.finance.revenue >= ref.revenue[0] * 0.92 - 1 && club.finance.revenue <= ref.revenue[1] * 1.05 + 1);
    assert.ok(club.finance.operating >= Math.round(club.finance.revenue * PAYROLL_SHARE));
    assert.ok(club.finance.transfer > 0);
    assert.ok(payroll(club) <= club.finance.operating);
    assert.ok([...club.hitters, ...club.pitchers].every(p => p.salary >= 0.3));
  }
  const teams = createTeams();
  const best = teams[0].hitters.reduce((a, b) => (playerOverall(a) > playerOverall(b) ? a : b));
  const worst = teams[0].hitters.reduce((a, b) => (playerOverall(a) < playerOverall(b) ? a : b));
  assert.ok(best.salary > worst.salary);
});

test('FA 영입은 예산과 자금을 지키고 내보낸 선수는 FA가 된다', () => {
  const teams = createTeams();
  const buyer = teams[1];
  const market = { freeAgents: makeFreeAgents(1), log: [] };
  const agent = market.freeAgents.find(p => p.position);
  const release = buyer.hitters[12];
  buyer.finance.operating = 999;
  buyer.finance.transfer = 100;
  const before = payroll(buyer);
  const result = acquire(market, teams, buyer, agent.id, release.id);
  assert.equal(result.ok, true);
  assert.equal(buyer.hitters[12], agent);
  assert.ok(market.freeAgents.includes(release));
  assert.equal(buyer.finance.transfer, Math.round((100 - Math.round(agent.salary * 5) / 10) * 10) / 10);
  assert.equal(payroll(buyer), Math.round((before - release.salary + agent.salary) * 10) / 10);
  assert.equal(buyer.hitters.length, 13);

  const pitcher = market.freeAgents.find(p => !p.position);
  assert.equal(acquire(market, teams, buyer, pitcher.id, buyer.hitters[0].id).ok, false);
  buyer.finance.operating = 1;
  assert.match(acquire(market, teams, buyer, pitcher.id, buyer.pitchers[0].id).message, /운영재정 초과/);
  buyer.finance.operating = 999;
  buyer.finance.transfer = 0;
  assert.match(acquire(market, teams, buyer, pitcher.id, buyer.pitchers[0].id).message, /이적재정 부족/);
});

test('트레이드는 내보낸 선수를 상대 구단에 주고 이적료를 넘기며, 격차가 크면 거절된다', () => {
  const teams = createTeams();
  const [buyer, seller] = teams;
  buyer.finance.operating = 999;
  buyer.finance.transfer = 200;
  const market = { freeAgents: [], log: [] };
  const target = seller.pitchers[0];
  const fair = buyer.pitchers.find(p => playerOverall(p) >= playerOverall(target) - 10);
  const sellerCash = seller.finance.transfer;
  const result = acquire(market, teams, buyer, target.id, fair.id);
  assert.equal(result.ok, true);
  assert.ok(buyer.pitchers.includes(target) && seller.pitchers.includes(fair));
  assert.equal(seller.finance.transfer, Math.round((sellerCash + Math.round(target.salary * 20) / 10) * 10) / 10);

  const star = seller.hitters.reduce((a, b) => (playerOverall(a) > playerOverall(b) ? a : b));
  const weak = { ...buyer.hitters[12], contact: 30, power: 30, eye: 30, clutch: 30, speed: 30 };
  buyer.hitters[12] = weak;
  assert.match(acquire(market, teams, buyer, star.id, weak.id).message, /거절/);
});

test('CPU 구단은 더 나은 FA를 예산 안에서 영입하고 시즌 결산은 자금과 예산을 갱신한다', () => {
  const teams = createTeams();
  for (const club of teams) { club.finance.operating = 999; club.finance.transfer = 200; }
  const market = { freeAgents: makeFreeAgents(3), log: [] };
  cpuSignings(market, teams, 0);
  assert.ok(market.log.length > 0);
  assert.ok(market.log.every(l => l.buyerId !== 0));
  assert.ok(teams.every(c => rosterProblem(c) === ''));

  const club = teams[3];
  const funds = club.finance.transfer;
  const revenue = club.finance.revenue;
  const operating = club.finance.operating;
  const { tax } = taxPreview(club, 1);
  settleFinances(teams, id => id + 1, id => (id === 3 ? '우승' : '진출 실패'), rng(1), 1, 144);
  assert.equal(club.finance.transfer, Math.round(Math.max(0, funds + revenue * 0.02 + 5 + 20 - tax) * 10) / 10);
  assert.equal(club.finance.operating, Math.round(operating * club.finance.revenue / revenue));
});

test('운영재정 보정은 처음 시작할 때만 하고 시즌 재계약에서는 하지 않는다', () => {
  for (const club of createTeams()) {
    const total = payroll(club);
    assert.ok(club.finance.operating > total);
    if (club.finance.operating > Math.round(club.finance.revenue * PAYROLL_SHARE)) {
      assert.ok(club.finance.operating >= total * 1.01 && club.finance.operating <= Math.ceil(total * 1.2));
    }
  }
  assert.ok(createTeams().some(club => club.finance.operating > Math.round(club.finance.revenue * PAYROLL_SHARE)));
  const teams = createTeams();
  for (const club of teams) club.finance.operating = 50;
  renewSalaries(teams);
  for (const club of teams) {
    assert.equal(club.finance.operating, 50);
    assert.ok([...club.hitters, ...club.pitchers].every(p => p.salary === salaryFor(p)));
  }
});
