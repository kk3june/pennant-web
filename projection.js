// 전성기 예상 등급(코치 판단). 지금 나이·능력치에서 해마다 기본 훈련으로 자라는 양(잠재력 × 능력치 적성 × 나이 곡선)과
// 시즌 끝 하락을 차례로 더해 가장 높았던 종합 능력을 등급으로 바꾼다. 잠재력·전성기 나이는 숨은 값이라
// 코치가 아는 범위 안의 모든 경우를 계산해 가장 낮은·높은 등급을 돌려준다. 우리 팀에서 지낼수록 범위가 좁아진다.
import { RATING_KEYS, playerOverall } from './data.js';
import { POTENTIALS, ageGrowth, aptitudeOf, potentialRange } from './training.js';
import { agingOf, curveAgeFor, declineFor } from './aging.js';
import { gradeFromOverall } from './grade.js';

const LAST_AGE = 40;

// 코치가 아는 전성기 나이 범위: 처음엔 27~32세 전부, 우리 팀에서 한 시즌 지내면 ±1세, 두 시즌이거나 코치 보고로 알아내면 정확히
export function peakRange(p, seen = 0, known = {}) {
  const { peak } = agingOf(p);
  if (seen >= 2 || known.peak) return [peak, peak];
  if (seen >= 1) return [Math.max(27, peak - 1), Math.min(32, peak + 1)];
  return [27, 32];
}

function bestOverall(p, rate, peak) {
  const keys = RATING_KEYS[p.position ? 'hitters' : 'pitchers'];
  const r = { ...p };
  let best = playerOverall(r);
  for (let age = p.age; age < LAST_AGE; age++) {
    for (const key of keys) {
      const grow = ageGrowth(curveAgeFor(peak, key, age)) * rate * aptitudeOf(p, key);
      r[key] = Math.max(25, Math.min(99, r[key] + grow - declineFor(peak, 1, key, age + 1)));
    }
    best = Math.max(best, playerOverall(r));
  }
  return best;
}

export function projectedGrades(p, seen = 0, known = {}) {
  const { high, low } = potentialRange(p, seen);
  const grades = POTENTIALS.slice(POTENTIALS.findIndex(x => x.grade === high), POTENTIALS.findIndex(x => x.grade === low) + 1);
  const [first, last] = peakRange(p, seen, known);
  const results = [];
  for (const level of grades) for (let peak = first; peak <= last; peak++) results.push(bestOverall(p, level.rate, peak));
  const lowOverall = Math.min(...results), highOverall = Math.max(...results);
  return { low: gradeFromOverall(lowOverall), high: gradeFromOverall(highOverall), lowOverall, highOverall };
}
