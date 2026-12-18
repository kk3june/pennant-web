import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { INSIGHTS, INSIGHT_KEYS, greedOf, knownNotes, mentalOf } from './insights.js';
import { startNegotiation } from './contract.js';
import { applyGameMorale, moodOf } from './morale.js';
import { createGame, finishGame } from './sim.js';
import { projectedGrades } from './projection.js';

const players = createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);

test('코치 판단 항목: 전성기·노화·몸·연봉·애정·멘탈, 모두 카드용 짧은 말과 코치 보고 문장이 있다', () => {
  assert.deepEqual(INSIGHT_KEYS, ['peak', 'pace', 'durability', 'greed', 'affinity', 'mental']);
  for (const p of players.slice(0, 30)) for (const key of INSIGHT_KEYS) {
    assert.ok(INSIGHTS[key].note(p) && !/undefined/.test(INSIGHTS[key].note(p)), `${key} note`);
    assert.ok(INSIGHTS[key].report(p) && !/undefined/.test(INSIGHTS[key].report(p)), `${key} report`);
  }
  assert.deepEqual(knownNotes(players[0], {}), []);
  assert.equal(knownNotes(players[0], { peak: true, mental: true }).length, 2);
  for (const pick of [greedOf, mentalOf]) assert.equal(new Set(players.map(p => pick(p).id)).size, 3);
});

test('연봉 욕심은 협상 요구액을, 멘탈은 사기가 깎이는 폭을 바꾼다', () => {
  const [club] = createTeams();
  startNegotiation(club, {});
  const greedy = [...club.hitters, ...club.pitchers].find(p => greedOf(p).id === 'greedy');
  const modest = [...club.hitters, ...club.pitchers].find(p => greedOf(p).id === 'modest');
  assert.ok(greedy.contract.demand > greedy.salary, '욕심 큰 선수는 더 부른다');
  assert.ok(modest.contract.demand < modest.salary, '소박한 선수는 덜 부른다');
  // 같은 패배·무출전에서 여린 선수가 강한 선수보다 더 깎인다(둘 다 그 경기에 나오지 않은 선수, 그런 둘이 있는 구단을 찾는다).
  const clubs = createTeams();
  let checked = false;
  for (let i = 0; i < clubs.length && !checked; i++) {
    const [home, away] = [clubs[i], clubs[(i + 1) % clubs.length]];
    const game = finishGame(createGame(home, away, { seed: 2 }), home, away);
    game.winnerId = away.id;
    const played = new Set([...game.lineups[home.id], ...game.removedHitters[home.id]]);
    const idle = [...home.pitchers.filter(p => !game.pitcherFaced[p.id]), ...home.hitters.filter(p => !played.has(p.id))];
    const strong = idle.find(p => mentalOf(p).id === 'strong'), fragile = idle.find(p => mentalOf(p).id === 'fragile');
    if (!strong || !fragile) continue;
    for (const p of [strong, fragile]) p.mood = 55;
    applyGameMorale(home, game, -4);
    assert.ok(55 - moodOf(fragile) > 55 - moodOf(strong), `여림 ${moodOf(fragile)} / 강함 ${moodOf(strong)}`);
    checked = true;
  }
  assert.ok(checked, '비교할 두 선수가 있는 구단');
});

test('전성기를 코치 보고로 알아내면 예상 등급의 전성기 범위가 바로 정확해진다', () => {
  for (const p of players.filter(x => x.age <= 24).slice(0, 10)) {
    assert.deepEqual(projectedGrades(p, 1, { peak: true }), projectedGrades(p, 2));
  }
});
