// 시즌 중 훈련과 성장.
// 능력치는 매 라운드 훈련 경험치가 쌓여 1씩 오른다. 경험치는 나이·잠재력·능력치별 적성과
// 팀 훈련·개인 훈련·강도로 정해진다. 시즌 말에는 노화에 따른 하락만 남는다(data.js developPlayers).
// 잠재력과 적성은 선수 ID로 정해지므로 저장하지 않는다.
import { RATING_KEYS } from './data.js';

export const RATING_NAMES = {
  hitters: { contact: '정교', power: '장타', eye: '선구안', clutch: '찬스', steal: '도루', speed: '주력', left: '좌투 상대', right: '우투 상대' },
  pitchers: { stuff: '구위', control: '제구', breaking: '변화구', composure: '위기관리', stamina: '체력', left: '좌타 상대', right: '우타 상대' }
};

// 잠재력 등급: 성장 속도 배수와 비율
export const POTENTIALS = [
  { grade: 'S', rate: 1.5, share: 8 },
  { grade: 'A', rate: 1.25, share: 20 },
  { grade: 'B', rate: 1.0, share: 35 },
  { grade: 'C', rate: 0.8, share: 25 },
  { grade: 'D', rate: 0.6, share: 12 }
];

export const TEAM_FOCUS = {
  balanced: { name: '균형', note: '모든 능력치를 고르게' },
  batting: { name: '타격', note: '타자의 정교·장타·선구안·찬스 ×1.4, 나머지 ×0.8', boost: { hitters: ['contact', 'power', 'eye', 'clutch'] } },
  running: { name: '주루', note: '타자의 주력·도루 ×1.4, 나머지 ×0.8', boost: { hitters: ['speed', 'steal'] } },
  pitching: { name: '투구', note: '투수의 구위·제구·변화구 ×1.4, 나머지 ×0.8', boost: { pitchers: ['stuff', 'control', 'breaking'] } },
  rest: { name: '휴식', note: '성장 ×0.3, 대신 사기가 오르고 투수 피로가 빨리 풀림' }
};

export const INTENSITY = {
  light: { name: '가볍게', rate: 0.75, note: '성장 ×0.75, 사기가 조금씩 오름', mood: 0.3 },
  normal: { name: '보통', rate: 1, note: '기본', mood: 0 },
  hard: { name: '강하게', rate: 1.35, note: '성장 ×1.35, 사기가 조금씩 떨어짐', mood: -0.4 }
};

// 개인 훈련: 고른 능력치 ×2.5, 나머지 ×0.75
export const FOCUS_RATE = 2.5;
export const OTHER_RATE = 0.75;

// 나이별 한 시즌 기본 성장(적성·잠재력 1배, 능력치 하나당)
export function ageGrowth(age) {
  if (age <= 23) return 2.8;
  if (age <= 26) return 1.7;
  if (age <= 29) return 0.35;
  if (age <= 32) return 0.15;
  return 0.05;
}

export const DEFAULT_TRAINING = { team: 'balanced', intensity: 'normal', focus: {}, progress: {}, gains: [] };

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function potentialOf(p) {
  let roll = hash(`potential:${p.id}`) % 100;
  for (const level of POTENTIALS) {
    if (roll < level.share) return level;
    roll -= level.share;
  }
  return POTENTIALS.at(-1);
}

// 능력치별 성장 적성 0.6~1.4
export function aptitudeOf(p, key) {
  return 0.6 + (hash(`aptitude:${p.id}:${key}`) % 81) / 100;
}

export function groupOf(p) {
  return p.position ? 'hitters' : 'pitchers';
}

// 적성이 가장 높은 능력치 두 개
export function fastKeys(p) {
  return [...RATING_KEYS[groupOf(p)]].sort((a, b) => aptitudeOf(p, b) - aptitudeOf(p, a)).slice(0, 2);
}

// 한 시즌 동안 받을 경험치(능력치 key 하나)
export function seasonXp(p, key, plan = DEFAULT_TRAINING) {
  const group = groupOf(p);
  const team = TEAM_FOCUS[plan.team] ?? TEAM_FOCUS.balanced;
  let rate = ageGrowth(p.age) * potentialOf(p).rate * aptitudeOf(p, key);
  if (plan.team === 'rest') rate *= 0.3;
  else if (team.boost) rate *= team.boost[group]?.includes(key) ? 1.4 : 0.8;
  rate *= (INTENSITY[plan.intensity] ?? INTENSITY.normal).rate;
  const focus = plan.focus?.[p.id];
  if (focus) rate *= focus === key ? FOCUS_RATE : OTHER_RATE;
  return rate;
}

// 한 라운드 훈련. 모든 구단이 훈련하고, CPU 구단은 기본 계획(균형·보통)을 쓴다.
// 오른 능력치 목록을 돌려준다.
export function trainRound(clubs, { teamId, plan, seasonGames, progress, random }) {
  const gains = [];
  for (const club of clubs) {
    const clubPlan = club.id === teamId ? plan : DEFAULT_TRAINING;
    for (const p of [...club.hitters, ...club.pitchers]) {
      const store = progress[p.id] ??= {};
      for (const key of RATING_KEYS[groupOf(p)]) {
        store[key] = (store[key] ?? 0) + seasonXp(p, key, clubPlan) / seasonGames;
        while (store[key] >= 1) {
          store[key] -= 1;
          if (p[key] >= 99) { store[key] = 0; break; }
          p[key]++;
          gains.push({ teamId: club.id, id: p.id, key });
        }
        store[key] = Math.round(store[key] * 1000) / 1000;
      }
      if (club.id === teamId) {
        const mood = (INTENSITY[clubPlan.intensity] ?? INTENSITY.normal).mood + (clubPlan.team === 'rest' ? 0.5 : 0);
        if (mood && random() < Math.abs(mood)) p.mood = Math.max(0, Math.min(100, (p.mood ?? 55) + Math.sign(mood)));
      }
    }
  }
  return gains;
}
