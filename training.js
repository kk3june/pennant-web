// 시즌 중 훈련과 성장.
// 능력치는 매 라운드 훈련 경험치가 쌓여 1씩 오른다. 경험치는 나이·잠재력·능력치별 적성과
// 팀 훈련·개인 훈련·강도로 정해진다. 시즌 말에는 노화에 따른 하락만 남는다(data.js developPlayers).
// 잠재력과 적성은 선수 ID로 정해지므로 저장하지 않는다.
import { RATING_KEYS } from './data.js';
import { curveAge } from './aging.js';
import { growthBoost } from './relations.js';
import { FIELD_POSITIONS, POSITION_NAMES } from './fielding.js';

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
  fielding: { name: '수비', note: '경기에 나가는 포지션과 수비 훈련 ×1.6, 나머지 ×0.8' },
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

// 나이별 한 시즌 기본 성장(적성·잠재력 1배, 능력치 하나당). 나이는 선수의 전성기에 맞춘 곡선 나이(aging.js curveAge).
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

// 코치가 보는 잠재력 범위. 처음엔 실제 등급 위아래로 1~2단계씩 넓고(선수 ID로 정해짐),
// 우리 팀에서 1/4시즌을 지낼 때마다 한 단계씩 좁아져 늦어도 한 시즌이면 확정된다.
// seen: 우리 팀에서 지낸 시즌 수(state.potentialSeen). 돌려주는 값: { high, low } 등급(S가 high 쪽).
export function potentialRange(p, seen = 0) {
  const index = POTENTIALS.indexOf(potentialOf(p));
  const h = hash(`potential-range:${p.id}`);
  let up = Math.min(index, 1 + (h % 2));
  let down = Math.min(POTENTIALS.length - 1 - index, 1 + ((h >>> 4) % 2));
  for (let step = Math.floor(seen * 4); step > 0 && up + down > 0; step--) {
    if (up >= down) up--; else down--;
  }
  return { high: POTENTIALS[index - up].grade, low: POTENTIALS[index + down].grade };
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

// 수비 훈련 key는 'field:SS'처럼 쓴다.
export const fieldKey = pos => `field:${pos}`;
export const isFieldKey = key => typeof key === 'string' && key.startsWith('field:') && FIELD_POSITIONS.includes(key.slice(6));

export function keyName(p, key) {
  return isFieldKey(key) ? `${POSITION_NAMES[key.slice(6)]} 수비` : RATING_NAMES[groupOf(p)][key] ?? key;
}

// 수비 경험치: 지금 맡은 포지션은 늘 조금씩, 수비 훈련으로 고른 포지션은 빠르게 는다.
export function fieldXp(p, pos, plan = DEFAULT_TRAINING, current = p.position) {
  const key = fieldKey(pos);
  const focus = plan.focus?.[p.id];
  if (pos !== current && focus !== key) return 0;
  let rate = ageGrowth(curveAge(p, 'field')) * potentialOf(p).rate * aptitudeOf(p, 'field');
  if (plan.team === 'rest') rate *= 0.3;
  else if (plan.team === 'fielding') rate *= 1.6;
  else if (TEAM_FOCUS[plan.team]?.boost) rate *= 0.8;
  rate *= (INTENSITY[plan.intensity] ?? INTENSITY.normal).rate;
  if (focus) rate *= focus === key ? FOCUS_RATE : OTHER_RATE;
  return rate;
}

// 한 시즌 동안 받을 경험치(능력치 key 하나)
export function seasonXp(p, key, plan = DEFAULT_TRAINING) {
  const group = groupOf(p);
  const team = TEAM_FOCUS[plan.team] ?? TEAM_FOCUS.balanced;
  let rate = ageGrowth(curveAge(p, key)) * potentialOf(p).rate * aptitudeOf(p, key);
  if (plan.team === 'rest') rate *= 0.3;
  else if (team.boost) rate *= team.boost[group]?.includes(key) ? 1.4 : 0.8;
  else if (plan.team === 'fielding') rate *= 0.8;
  rate *= (INTENSITY[plan.intensity] ?? INTENSITY.normal).rate;
  const focus = plan.focus?.[p.id];
  if (focus) rate *= focus === key ? FOCUS_RATE : OTHER_RATE;
  return rate;
}

// 한 라운드 훈련. 모든 구단이 훈련하고, CPU 구단은 기본 계획(균형·보통)을 쓴다.
// 오른 능력치 목록을 돌려준다.
export function trainRound(clubs, { teamId, plan, seasonGames, progress, random, positionOf = p => p.position }) {
  const gains = [];
  for (const club of clubs) {
    const clubPlan = club.id === teamId ? plan : DEFAULT_TRAINING;
    for (const p of [...club.hitters, ...club.pitchers]) {
      const store = progress[p.id] ??= {};
      // 멘토(relations.js): 사기가 좋은 멘토는 능력치 성장을 빠르게 한다.
      const boost = growthBoost(club, p);
      for (const key of RATING_KEYS[groupOf(p)]) {
        store[key] = (store[key] ?? 0) + seasonXp(p, key, clubPlan) * boost / seasonGames;
        while (store[key] >= 1) {
          store[key] -= 1;
          if (p[key] >= 99) { store[key] = 0; break; }
          p[key]++;
          gains.push({ teamId: club.id, id: p.id, key });
        }
        store[key] = Math.round(store[key] * 1000) / 1000;
      }
      if (p.field) for (const pos of FIELD_POSITIONS) {
        const xp = fieldXp(p, pos, clubPlan, positionOf(p, club));
        if (!xp) continue;
        const key = fieldKey(pos);
        store[key] = (store[key] ?? 0) + xp / seasonGames;
        while (store[key] >= 1) {
          store[key] -= 1;
          if (p.field[pos] >= 95) { store[key] = 0; break; }
          p.field[pos]++;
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
