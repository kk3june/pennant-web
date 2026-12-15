import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { simulateGame } from './sim.js';
import { TRAITS, traitOf, traitShift } from './traits.js';

test('계절 특성은 선수 ID로 정해지고 약 3분의 1에게만 있다', () => {
  const players = createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);
  const withTrait = players.filter(p => traitOf(p));
  assert.ok(withTrait.length > players.length * 0.2 && withTrait.length < players.length * 0.5, `${withTrait.length}/${players.length}`);
  for (const p of players) assert.equal(traitOf(structuredClone(p)), traitOf(p), '저장했다 불러와도 같은 특성');
  assert.equal(new Set(withTrait.map(traitOf)).size, Object.keys(TRAITS).length, '다섯 특성이 모두 나온다');
});

test('특성은 해당 달에만 작용하고, 경기 결과에 반영된다', () => {
  const players = createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);
  const summer = players.find(p => traitOf(p) === 'summer');
  assert.ok(traitShift(summer, 7) > 0 && traitShift(summer, 8) > 0);
  assert.equal(traitShift(summer, 4), 0);
  assert.equal(traitShift(summer, null), 0, '달을 모르는 경기에서는 작용하지 않는다');
  const slow = players.find(p => traitOf(p) === 'slowStarter');
  assert.ok(traitShift(slow, 4) < 0 && traitShift(slow, 9) > 0);

  // 여름 특성 타자들은 7월 경기에서 4월 경기보다 잘 친다(같은 시드).
  const teams = createTeams();
  const ids = new Set(teams.flatMap(c => c.hitters).filter(p => traitOf(p) === 'summer').map(p => p.id));
  const avg = month => {
    let ab = 0, h = 0;
    for (let i = 0; i < 1500; i++) {
      const g = simulateGame(teams[i % 8], teams[(i + 3) % 8], { seed: 40 + i, month });
      for (const [id, line] of Object.entries(g.batting)) if (ids.has(id)) { ab += line.ab; h += line.h; }
    }
    return h / ab;
  };
  const july = avg(7), april = avg(4);
  assert.ok(july > april + 0.006, `${july.toFixed(3)} vs ${april.toFixed(3)}`);
});
