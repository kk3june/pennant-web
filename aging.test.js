import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeams } from './data.js';
import { agingOf, curveAge, declinePerSeason, retireChance } from './aging.js';
import { seasonXp } from './training.js';

const players = createTeams().flatMap(c => [...c.hitters, ...c.pitchers]);
const withAging = (peak, pace) => players.find(p => agingOf(p).peak === peak && (!pace || agingOf(p).pace.id === pace));

test('전성기 나이(27~32세, 29세가 가장 흔함)와 노화 속도(느림·보통·빠름)는 선수 ID로 정해진다', () => {
  const peaks = {}, paces = {};
  for (const p of players) {
    const { peak, pace } = agingOf(p);
    peaks[peak] = (peaks[peak] ?? 0) + 1;
    paces[pace.id] = (paces[pace.id] ?? 0) + 1;
    assert.deepEqual(agingOf(structuredClone(p)), agingOf(p));
  }
  assert.deepEqual(Object.keys(peaks).map(Number).sort(), [27, 28, 29, 30, 31, 32]);
  assert.equal(Number(Object.entries(peaks).sort((a, b) => b[1] - a[1])[0][0]), 29);
  assert.deepEqual(Object.keys(paces).sort(), ['fast', 'normal', 'slow']);
});

test('노화: 늦게 피는 선수는 더 오래 자라고 늦게 꺾이며, 빨리 늙는 선수는 더 크게 떨어진다', () => {
  const early = withAging(27), late = withAging(32);
  // 같은 27세: 전성기가 늦은 선수가 더 많이 자란다.
  assert.ok(seasonXp({ ...late, age: 27 }, 'contact') > seasonXp({ ...early, age: 27 }, 'contact') * 1.5);
  // 같은 31세: 전성기가 이른 선수는 떨어지고, 늦은 선수는 아직 떨어지지 않는다.
  assert.ok(declinePerSeason({ ...early, age: 31 }, 'contact') > 0);
  assert.equal(declinePerSeason({ ...late, age: 31 }, 'contact'), 0);
  // 같은 곡선 나이에서 빠름 > 보통 > 느림
  const at = (pace) => { const p = players.find(q => agingOf(q).pace.id === pace); return declinePerSeason(p, 'contact', 34 + (agingOf(p).peak - 29)); };
  assert.ok(at('fast') > at('normal') && at('normal') > at('slow'));
  assert.equal(curveAge(late, 'contact', 32), 29);
});

test('능력치마다 꺾이는 때가 다르다: 주력·구위는 일찍 빨리, 선구안·제구는 늦게 천천히 떨어진다', () => {
  const p = withAging(29, 'normal');
  const at32 = key => declinePerSeason({ ...p, age: 32 }, key);
  assert.ok(at32('speed') > at32('contact'), '주력이 먼저 떨어진다');
  assert.ok(at32('contact') > at32('eye'), '선구안은 늦게 떨어진다');
  assert.equal(declinePerSeason({ ...p, age: 30 }, 'eye'), 0, '30세 선구안은 아직 그대로');
  assert.ok(declinePerSeason({ ...p, age: 30 }, 'stuff') > 0, '30세 구위는 이미 떨어진다');
});

test('은퇴는 전성기 기준 나이로 정하고, 기량이 많이 떨어진 노장은 조금 더 일찍 떠난다', () => {
  const early = withAging(27), late = withAging(32);
  assert.ok(retireChance({ ...early, age: 35 }, 70) > retireChance({ ...late, age: 35 }, 70));
  assert.equal(retireChance({ ...late, age: 35 }, 70), 0, '전성기가 늦은 35세는 아직 뛴다');
  assert.ok(retireChance({ ...withAging(29), age: 33 }, 45) > retireChance({ ...withAging(29), age: 33 }, 70));
  assert.equal(retireChance({ ...withAging(29), age: 28 }, 40), 0, '젊은 선수는 기량이 낮아도 은퇴하지 않는다');
});
