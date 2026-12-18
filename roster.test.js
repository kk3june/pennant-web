import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, makeFreeAgents, playerOverall } from './data.js';
import { PRICE, cpuSignings, buyPlayer, buyPrice, lockedThisWindow, releasePlayer, severance } from './market.js';
import { ROSTER, ROTATION_SIZE, assignNumbers, bullpenRoles, canLose, hasRoom, inBullpen, reliefRole, rosterProblem, rotationOf } from './roster.js';
import { migrate } from './save.js';
import { changePitcher, createGame, nextPitcher } from './sim.js';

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
  assert.equal(mine.pitchers.length, 13);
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
  const short = teams[2];
  short.pitchers.splice(ROSTER.pitchers.min);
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

  // 이번 시장에 사 온 선수는 되팔 수 없다(FA를 싸게 사서 비싸게 파는 것을 막는다).
  const agent = market.freeAgents.filter(p => p.position).sort((a, b) => playerOverall(b) - playerOverall(a))[0];
  assert.equal(buyPlayer(market, teams, mine, agent.id).ok, true);
  assert.equal(lockedThisWindow(market, agent), true);
  market.season = 2;
  assert.equal(lockedThisWindow(market, agent), false);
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
  assert.ok(inBullpen(home, reliever), '불펜 투수가 올라온다');
});

test('CPU 구단은 약한 투수를 더 나은 FA와 맞바꾸고, 투수가 모자라면 그룹 평균 이상인 FA를 한 명 더한다', () => {
  const teams = createTeams();
  rich(teams);
  const market = { season: 1, freeAgents: [], log: [] };
  const base = teams[1].pitchers[0];
  const ace = n => ({ ...base, id: `fa-ace${n}`, stuff: 90, control: 90, breaking: 90, composure: 90 });
  const scrub = { ...base, id: 'fa-scrub', stuff: 30, control: 30, breaking: 30, composure: 30 };
  market.freeAgents.push(ace(1), ace(2), scrub);
  for (const club of teams) club.pitchers.splice(11);
  cpuSignings(market, teams, 0);
  const signed = teams.find(c => c.pitchers.some(p => p.id === 'fa-ace1'));
  assert.ok(signed, '좋은 FA 투수는 데려간다');
  assert.ok(signed.pitchers.some(p => p.id === 'fa-ace2'), '맞바꾼 뒤에도 투수가 모자라면 한 명 더 영입한다');
  assert.equal(signed.pitchers.length, 12);
  assert.ok(teams.every(c => !c.pitchers.some(p => p.id === 'fa-scrub')), '약한 투수로 머릿수를 채우지 않는다');
});

test('등번호는 구단 안에서 겹치지 않는 1~69번이고, 명단이 바뀌어도 그대로다', () => {
  const clubs = createTeams();
  for (const club of clubs) {
    const numbers = [...club.hitters, ...club.pitchers].map(p => p.number);
    assert.equal(new Set(numbers).size, numbers.length, club.name);
    assert.ok(numbers.every(n => n >= 1 && n <= 69));
  }
  // 포지션으로 정해지지 않는다: 투수 번호가 한 구간에 몰려 있지 않다.
  assert.ok(clubs.flatMap(c => c.pitchers.map(p => p.number)).some(n => n <= 20));
  const club = clubs[0];
  const before = [...club.hitters, ...club.pitchers].map(p => [p.id, p.number]);
  club.hitters.reverse();
  club.pitchers.reverse();
  assignNumbers(club);
  for (const [id, number] of before) assert.equal([...club.hitters, ...club.pitchers].find(p => p.id === id).number, number);
});

test('새로 온 선수: 번호가 비어 있으면 그대로, 겹치면 가장 가까운 빈 번호, 번호가 없던 신인·FA는 40번부터 남은 번호', () => {
  const [club, other] = createTeams();
  const keep = other.hitters.find(p => ![...club.hitters, ...club.pitchers].some(q => q.number === p.number));
  club.hitters.push(keep);
  const taken = club.hitters[0].number;
  const clash = { ...other.hitters[1], id: 'clash', number: taken };
  club.hitters.push(clash);
  const rookie = { id: 'rookie', position: 'SS' };
  const pitcher = { id: 'fa-p' };
  club.hitters.push(rookie);
  club.pitchers.push(pitcher);
  const kept = keep.number;
  assignNumbers(club);
  assert.equal(keep.number, kept);
  const used = [...club.hitters, ...club.pitchers].map(p => p.number);
  assert.equal(new Set(used).size, used.length);
  // 겹친 선수는 원래 번호에서 가장 가까운 빈 번호: 그보다 가까운 번호는 모두 다른 선수가 쓰고 있다.
  const others = new Set([...club.hitters, ...club.pitchers].filter(p => p !== clash).map(p => p.number));
  const distance = Math.abs(clash.number - taken);
  assert.ok(distance >= 1 && !others.has(clash.number));
  for (let d = 1; d < distance; d++) for (const n of [taken - d, taken + d]) if (n >= 1 && n <= 69) assert.ok(others.has(n), `${n}번이 비어 있는데 ${clash.number}번을 받음`);
  assert.ok(rookie.number >= 40 && pitcher.number >= 40);
});

test('등번호가 없던 세이브는 지금 보이던 번호(명단 순서)를 그대로 저장한다', () => {
  const old = migrate(null);
  for (const club of old.teams) for (const p of [...club.hitters, ...club.pitchers]) delete p.number;
  const club = migrate(old).teams[0];
  assert.deepEqual(club.hitters.map(p => p.number), club.hitters.map((_, i) => i + 1));
  assert.deepEqual(club.pitchers.map(p => p.number), club.pitchers.map((_, i) => 21 + i));
});

test('불펜: 가장 좋은 구원이 마무리, 다음 둘이 필승조. 9회 1~3점 리드는 마무리, 7~8회 접전은 필승조, 연투로 지친 투수는 쉬게 한다', () => {
  const [home, away] = createTeams();
  const { closer, setup, others } = bullpenRoles(home);
  assert.equal(1 + setup.length + others.length, home.pitchers.length - ROTATION_SIZE);
  assert.equal(reliefRole(home, closer), '마무리');
  assert.equal(reliefRole(home, home.pitchers[0]), null);
  const tiredStarter = (inning, homeScore, awayScore, load = {}) => {
    const game = createGame(home, away, { seed: 5, managedTeamId: away.id, load });
    game.inning = inning; game.half = 'top';
    game.score[home.id] = homeScore; game.score[away.id] = awayScore;
    game.pitcherFaced[game.pitcherIds[home.id]] = 200;
    return nextPitcher(game, home);
  };
  assert.equal(tiredStarter(9, 4, 2), closer, '9회 2점 리드');
  assert.ok(setup.includes(tiredStarter(8, 3, 3)), '8회 동점');
  assert.ok(others.includes(tiredStarter(4, 1, 7)), '초반 큰 점수 차');
  assert.notEqual(tiredStarter(9, 4, 2, { [closer.id]: 12 }), closer, '연투로 지친 마무리는 쉰다');
});

test('사용자 구단도 직접 교체하지 않은 경기에서는 자동으로 투수를 바꾸고, 직접 바꾸면 그 경기는 맡긴다', () => {
  const [home, away] = createTeams();
  const game = createGame(home, away, { seed: 7, managedTeamId: home.id });
  game.inning = 6;
  game.pitcherFaced[game.pitcherIds[home.id]] = 200;
  assert.ok(inBullpen(home, nextPitcher(game, home)), '지친 선발을 자동으로 내린다');
  const pick = home.pitchers[ROTATION_SIZE + 3];
  changePitcher(game, home, pick.id, true);
  game.pitcherFaced[pick.id] = 200;
  assert.equal(nextPitcher(game, home), pick, '직접 바꾼 경기는 사용자에게 맡긴다');
});
