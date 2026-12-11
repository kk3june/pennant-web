import { salaryFor } from './data.js';

const round1 = value => Math.round(value * 10) / 10;

// 요구 연봉: 능력 기준 연봉에 지난 시즌 활약 보너스(최대 25%)를 더한다.
export function demandFor(p, line) {
  let bonus = 0;
  if (p.position && line?.ab >= 20) bonus = Math.max(0, (line.h / line.ab - 0.25) * 1.5) + (line.hr ?? 0) * 0.02;
  if (!p.position && line?.faced >= 30) bonus = Math.max(0, (line.k / line.faced - 0.18) * 1.5);
  return round1(Math.max(0.3, salaryFor(p) * (1 + Math.min(0.25, bonus))));
}

export function offersFor(p) {
  const { demand, previous } = p.contract;
  return { accept: demand, compromise: round1((demand + previous) / 2), freeze: previous };
}

export function startNegotiation(club, stats) {
  for (const p of [...club.hitters, ...club.pitchers]) {
    p.talked = false;
    if (p.salary === undefined) { p.salary = salaryFor(p); delete p.contract; continue; }
    p.contract = { demand: demandFor(p, stats[p.id]), previous: p.salary, status: 'pending' };
  }
}

export function pendingContracts(club) {
  return [...club.hitters, ...club.pitchers].filter(p => p.contract?.status === 'pending');
}

// 제안이 요구의 100% 이상이면 만족, 90% 이상이면 보통, 그보다 낮으면 불만.
// 불만인데 이미 불만이었거나 35% 확률에 걸리면 이적을 요청한다.
export function negotiate(p, kind, random) {
  if (p.contract?.status !== 'pending') return false;
  const offer = offersFor(p)[kind];
  if (offer === undefined) return false;
  const before = p.morale ?? '보통';
  const ratio = offer / p.contract.demand;
  p.salary = offer;
  p.morale = ratio >= 1 ? '만족' : ratio >= 0.9 ? '보통' : '불만';
  if (p.morale === '불만' && (before === '불만' || random() < 0.35)) p.transferRequest = true;
  if (p.morale === '만족') p.transferRequest = false;
  p.contract = { ...p.contract, status: 'done', offer };
  return true;
}

// 면담은 시즌마다 한 번. 이적 요청 중이면 설득이 더 어렵다.
export function talk(p, random) {
  if (p.talked || (p.morale !== '불만' && !p.transferRequest)) return null;
  p.talked = true;
  if (random() < (p.transferRequest ? 0.3 : 0.5)) {
    p.morale = '보통';
    p.transferRequest = false;
    return true;
  }
  return false;
}
