import { AFFINITY, affinityFor } from './affinity.js';
import { salaryFor } from './data.js';
import { changeMood, isUnhappy, moodOf } from './morale.js';
import { greedOf } from './insights.js';

const round1 = value => Math.round(value * 10) / 10;

// 요구 연봉: 능력 기준 연봉에 지난 시즌 활약 보너스(최대 25%)를 더한다.
// seasonGames: 정규시즌 경기 수. 기준값(20타수, 30타자, 홈런 1개당 2%)은 14경기 시즌 기준이다.
export function demandFor(p, line, seasonGames = 14) {
  const scale = seasonGames / 14;
  let bonus = 0;
  if (p.position && line?.ab >= 20 * scale) bonus = Math.max(0, (line.h / line.ab - 0.25) * 1.5) + (line.hr ?? 0) * 0.02 / scale;
  if (!p.position && line?.faced >= 30 * scale) bonus = Math.max(0, (line.k / line.faced - 0.18) * 1.5);
  return round1(Math.max(0.3, salaryFor(p) * (1 + Math.min(0.25, bonus))));
}

export function offersFor(p) {
  const { demand, previous } = p.contract;
  return { accept: demand, compromise: round1((demand + previous) / 2), freeze: previous };
}

export function startNegotiation(club, stats, seasonGames = 14) {
  for (const p of [...club.hitters, ...club.pitchers]) {
    p.talked = false;
    if (p.salary === undefined) { p.salary = salaryFor(p); delete p.contract; continue; }
    // 연봉 욕심(insights.js greedOf)만큼 요구액을 올리거나 내린다.
    // 좋아하는 구단(affinity.js)과는 덜 부른다.
    p.contract = { demand: Math.round(demandFor(p, stats[p.id], seasonGames) * greedOf(p).rate * (affinityFor(p, club.id) ? AFFINITY.salary : 1) * 10) / 10, previous: p.salary, status: 'pending' };
  }
}

export function pendingContracts(club) {
  return [...club.hitters, ...club.pitchers].filter(p => p.contract?.status === 'pending');
}

// 제안이 요구의 100% 이상이면 사기 +15, 90% 이상이면 그대로, 그보다 낮으면 -20.
// 그 결과 사기가 나쁨(40 미만)인데 이미 나빴거나 35% 확률에 걸리면 이적을 요청한다.
export function negotiate(p, kind, random) {
  if (p.contract?.status !== 'pending') return false;
  const offer = offersFor(p)[kind];
  if (offer === undefined) return false;
  const wasUnhappy = isUnhappy(p);
  const ratio = offer / p.contract.demand;
  p.salary = offer;
  changeMood(p, ratio >= 1 ? 15 : ratio >= 0.9 ? 0 : -20);
  if (isUnhappy(p) && (wasUnhappy || random() < 0.35)) p.transferRequest = true;
  if (ratio >= 1) p.transferRequest = false;
  p.contract = { ...p.contract, status: 'done', offer };
  return true;
}

// 면담(달래기)은 시즌마다 한 번. 이적 요청 중이면 설득이 더 어렵다.
export function talk(p, random) {
  if (p.talked || (!isUnhappy(p) && !p.transferRequest)) return null;
  p.talked = true;
  if (random() < (p.transferRequest ? 0.3 : 0.5)) {
    p.mood = Math.max(moodOf(p), 50);
    p.transferRequest = false;
    delete p.brokenPromise;
    return true;
  }
  return false;
}
