import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams, playerOverall } from './data.js';
import { GRADE_ORDER, gradeFromOverall } from './grade.js';
import { peakRange, projectedGrades } from './projection.js';
import { agingOf } from './aging.js';

const players = createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);
const rank = g => GRADE_ORDER.indexOf(g);

test('전성기 예상 등급: 처음엔 넓은 범위가 실제를 품고, 우리 팀에서 두 시즌 지내면 하나로 좁혀진다', () => {
  for (const p of players) {
    const wide = projectedGrades(p, 0), known = projectedGrades(p, 2);
    assert.equal(known.low, known.high, `${p.name} 두 시즌 뒤 확정`);
    assert.ok(rank(wide.low) <= rank(known.high) && rank(known.high) <= rank(wide.high), `${p.name} 넓은 범위가 실제를 품는다`);
    assert.ok(rank(known.high) >= rank(gradeFromOverall(playerOverall(p))), '지금보다 낮게 예상하지 않는다(가장 높았던 때)');
  }
  const p = players[0];
  assert.deepEqual(peakRange(p, 0), [27, 32]);
  assert.equal(peakRange(p, 1)[1] - peakRange(p, 1)[0] <= 2, true);
  assert.deepEqual(peakRange(p, 2), [agingOf(p).peak, agingOf(p).peak]);
});

test('어리고 잠재력이 높을수록 더 높게, 전성기가 지난 노장은 지금 등급 그대로 예상한다', () => {
  const young = players.filter(p => p.age <= 23).map(p => rank(projectedGrades(p, 2).high) - rank(gradeFromOverall(playerOverall(p))));
  const old = players.filter(p => p.age >= 33).map(p => rank(projectedGrades(p, 2).high) - rank(gradeFromOverall(playerOverall(p))));
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(mean(young) >= 1, `젊은 선수 평균 ${mean(young).toFixed(2)}등급 상승 예상`);
  assert.equal(Math.max(...old), 0, '노장은 더 오르지 않는다');
});
