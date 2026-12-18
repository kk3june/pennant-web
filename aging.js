// 선수별 숨은 노화 특성. 잠재력처럼 선수 ID로 정해지므로 저장하지 않는다.
// peak: 전성기 나이(27~32세, 29세가 가장 흔하다). 성장·하락 곡선을 이만큼 앞뒤로 옮긴다(29세가 기준 곡선).
// pace: 30대 하락 속도 배수(느림 0.6·보통 1·빠름 1.5).
// 능력치마다 꺾이는 때도 다르다: 주력·도루·구위·체력은 2년 일찍 꺾이고 빨리 떨어지고,
// 선구안·제구·위기관리·찬스는 2년 늦게 꺾이고 천천히 떨어진다.

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export const BASE_PEAK = 29;
const PEAKS = [[10, 27], [25, 28], [55, 29], [75, 30], [90, 31], [100, 32]];
export const PACES = [{ id: 'slow', name: '느림', rate: 0.6, share: 25 }, { id: 'normal', name: '보통', rate: 1, share: 55 }, { id: 'fast', name: '빠름', rate: 1.5, share: 20 }];
const EARLY = new Set(['speed', 'steal', 'stuff', 'stamina']);
const LATE = new Set(['eye', 'control', 'composure', 'clutch']);

export function agingOf(p) {
  const roll = hash(`peak:${p.id}`) % 100;
  const peak = PEAKS.find(([limit]) => roll < limit)[1];
  let pick = hash(`pace:${p.id}`) % 100;
  const pace = PACES.find(level => (pick -= level.share) < 0) ?? PACES[1];
  return { peak, pace };
}

export const statTiming = key => (EARLY.has(key) ? 'early' : LATE.has(key) ? 'late' : 'normal');
const timingShift = { early: -2, normal: 0, late: 2 };
const timingRate = { early: 1.3, normal: 1, late: 0.7 };

// 전성기가 peak인 선수의 이 능력치가 기준 곡선(전성기 29세)에서 몇 살에 해당하는지
export const curveAgeFor = (peak, key, age) => age - (peak - BASE_PEAK) - timingShift[statTiming(key)];
export const curveAge = (p, key, age = p.age) => curveAgeFor(agingOf(p).peak, key, age);

// 그 나이가 된 시즌 끝에 능력치 하나가 떨어지는 양(30대부터)
export function declineFor(peak, paceRate, key, age) {
  const a = curveAgeFor(peak, key, age);
  const base = a <= 29 ? 0 : a <= 32 ? 1.2 : 2.8;
  return base * paceRate * timingRate[statTiming(key)];
}
export const declinePerSeason = (p, key, age = p.age) => declineFor(agingOf(p).peak, agingOf(p).pace.rate, key, age);

// 은퇴 확률: 전성기 기준 나이로 35세부터 오르고, 기량이 많이 떨어진 노장은 조금 더 일찍 떠난다.
export function retireChance(p, overall, age = p.age) {
  const a = age - (agingOf(p).peak - BASE_PEAK);
  const base = a >= 35 ? (a - 34) * 0.3 : 0;
  const fading = a >= 33 && overall < 50 ? 0.15 : 0;
  return Math.min(1, base + fading);
}
