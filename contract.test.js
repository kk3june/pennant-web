import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, rng, salaryFor } from './data.js';
import { demandFor, negotiate, offersFor, pendingContracts, startNegotiation, talk } from './contract.js';
import { payroll, sellPlayer } from './market.js';
import { createGame, moraleShift, stepGame } from './sim.js';

test('요구 연봉은 능력 기준 연봉에 활약 보너스를 더하고 최대 25%까지 오른다', () => {
  const [club] = createTeams();
  const p = club.hitters[0];
  assert.equal(demandFor(p, undefined), salaryFor(p));
  assert.ok(demandFor(p, { ab: 50, h: 20, hr: 5 }) > salaryFor(p));
  assert.ok(demandFor(p, { ab: 50, h: 40, hr: 30 }) <= Math.round(salaryFor(p) * 1.25 * 10) / 10 + 0.1);
});

test('협상 제안에 따라 만족·보통·불만이 정해지고 불만이 이어지면 이적을 요청한다', () => {
  const [club] = createTeams();
  startNegotiation(club, {});
  assert.equal(pendingContracts(club).length, 17);
  const [a, b, c] = club.hitters;
  for (const p of [a, b, c]) p.contract.demand = Math.round((p.contract.previous + 3) * 10) / 10;
  negotiate(a, 'accept', rng(1));
  assert.equal(a.morale, '만족');
  assert.equal(a.salary, a.contract.demand);
  negotiate(b, 'freeze', rng(1));
  assert.equal(b.morale, b.contract.offer / b.contract.demand >= 0.9 ? '보통' : '불만');
  c.morale = '불만';
  c.contract.demand = c.contract.previous * 2;
  negotiate(c, 'freeze', rng(1));
  assert.equal(c.morale, '불만');
  assert.equal(c.transferRequest, true);
  assert.equal(negotiate(c, 'accept', rng(1)), false);
  assert.equal(pendingContracts(club).length, 14);
  const offer = offersFor(club.hitters[4]);
  assert.ok(offer.compromise >= Math.min(offer.accept, offer.freeze) && offer.compromise <= Math.max(offer.accept, offer.freeze));
});

test('불만과 이적 요청은 경기력을 떨어뜨린다', () => {
  assert.equal(moraleShift({ morale: '만족' }), 2);
  assert.equal(moraleShift({ morale: '불만', transferRequest: true }), -8);
  const run = morale => {
    let hits = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const [home, away] = createTeams();
      for (const p of away.hitters) p.morale = morale;
      const game = createGame(home, away, { seed });
      for (let i = 0; i < 27; i++) {
        const e = stepGame(game, home, away);
        if (e?.offenseId === away.id && ['1B', '2B', '3B', 'HR', 'BB'].includes(e.outcome)) hits++;
      }
    }
    return hits;
  };
  assert.ok(run('만족') > run('불만'));
});

test('면담은 시즌마다 한 번이고 이적 허용은 이적료를 받고 선수를 맞바꾼다', () => {
  const teams = createTeams();
  const [mine] = teams;
  const p = mine.hitters[2];
  p.morale = '불만';
  p.transferRequest = true;
  const first = talk(p, rng(3));
  assert.equal(typeof first, 'boolean');
  assert.equal(talk(p, rng(3)), null);
  const funds = mine.finance.transfer;
  const market = { freeAgents: [], log: [] };
  const result = sellPlayer(market, teams, mine, p.id);
  assert.equal(result.ok, true);
  assert.ok(!mine.hitters.includes(p));
  assert.ok(mine.hitters.some(h => h.id === result.inId));
  assert.ok(mine.finance.transfer > funds);
  assert.equal(p.transferRequest, undefined);
  for (const club of teams.slice(1)) club.finance.transfer = 0;
  assert.equal(sellPlayer(market, teams, mine, mine.hitters[0].id).ok, false);
  assert.ok(teams.every(c => c.hitters.length === 13 && payroll(c) > 0));
});
