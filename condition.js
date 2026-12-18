// 컨디션(몸 상태)과 부상. 사기(마음, 사건으로 오래 변함)와 따로, 컨디션은 일정·훈련으로 매일 오르내린다.
// 컨디션 0~100(기본 70): 매일 회복하고 출전하면 깎인다. 경기력에 conditionShift만큼 반영된다.
// 부상: 출전할 때마다 생길 수 있다. 컨디션이 나쁠수록·숨은 부상 체질일수록·나이가 많을수록·포수와 선발 투수일수록 잦다.
// 숨은 회복력은 노화 속도와 묶은 "몸 관리"다(노화가 느린 선수가 회복도 빠르다).
import { agingOf } from './aging.js';

export const BASE_CONDITION = 70;
// 하루 회복과 출전 비용, 기본 컨디션으로 돌아가는 힘(pull). 쉬는 선수는 90 안팎에서 멈추고, 매일 나가는 타자는 70 안팎,
// 포수는 60 안팎으로 지치고, 선발은 등판 뒤 며칠에 걸쳐 회복한다.
export const BODY = { recover: 3, hitter: 3, catcher: 4.5, starter: 15, reliever: 4, pull: 0.15, noise: 2 };
// 출전 한 번의 부상 확률(선발 투수는 starterRisk배)과 결장 일수. 구단당 한 시즌 5건 안팎, 평균 3주쯤 빠진다.
export const INJURY = { chance: 0.0018, starterRisk: 2.5, minDays: 5, extraDays: 45 };
export const INJURY_KINDS = ['햄스트링 통증', '손목 염좌', '어깨 염증', '옆구리 근육 손상', '발목 염좌', '허리 통증', '팔꿈치 통증', '손가락 골절'];

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export const conditionOf = p => p.condition ?? BASE_CONDITION;

// 경기력 보정: 컨디션 70이 0, 100이면 +3, 30이면 -4쯤
export const conditionShift = p => Math.max(-4, Math.min(3, Math.round((conditionOf(p) - BASE_CONDITION) / 8)));

// 화면 표시: 다섯 단계 화살표
const LEVELS = [[85, '최상', '↑'], [72, '좋음', '↗'], [58, '보통', '→'], [42, '나쁨', '↘'], [0, '최악', '↓']];
export function conditionLevel(p) {
  const [, label, arrow] = LEVELS.find(([min]) => conditionOf(p) >= min);
  return { label, arrow };
}

// 숨은 부상 체질(선수 ID로 정함): 잘 다침 ×1.8 · 보통 · 튼튼함 ×0.6
export function durabilityOf(p) {
  const roll = hash(`durability:${p.id}`) % 100;
  return roll < 20 ? { id: 'fragile', rate: 1.8 } : roll < 80 ? { id: 'normal', rate: 1 } : { id: 'sturdy', rate: 0.6 };
}

// 회복력: 노화가 느린 선수 1.25, 빠른 선수 0.8
export const recoveryOf = p => ({ slow: 1.25, normal: 1, fast: 0.8 })[agingOf(p).pace.id];

export function injuryChance(p, role) {
  const c = conditionOf(p);
  const shape = c < 40 ? 2.5 : c < 55 ? 1.6 : c > 85 ? 0.8 : 1;
  const age = p.age >= 33 ? 1.3 : 1;
  const position = role === 'starter' ? INJURY.starterRisk : p.position === 'C' ? 1.2 : 1;
  return INJURY.chance * shape * durabilityOf(p).rate * age * position;
}

// 한 경기일을 보낸 구단의 몸 상태를 바꾼다. roles: { 선수 ID: 'hitter'|'catcher'|'starter'|'reliever' }(출전한 선수만).
// training: 그 구단의 훈련 강도 보정(하루 컨디션 변화). 새로 다친 선수와 다 나은 선수를 돌려준다.
export function passDay(club, roles, random, training = 0) {
  const injured = [], healed = [];
  for (const p of [...club.hitters, ...club.pitchers]) {
    if (p.injury) {
      p.injury.days--;
      if (p.injury.days <= 0) { healed.push({ id: p.id, name: p.name, kind: p.injury.kind }); delete p.injury; }
    }
    const role = roles[p.id];
    let c = conditionOf(p) + BODY.recover * recoveryOf(p) + training + (BASE_CONDITION - conditionOf(p)) * BODY.pull + (random() * 2 - 1) * BODY.noise;
    if (role) c -= BODY[role];
    p.condition = Math.round(Math.max(0, Math.min(100, c)) * 10) / 10;
    if (role && !p.injury && random() < injuryChance(p, role)) {
      const days = INJURY.minDays + Math.floor(random() ** 2 * INJURY.extraDays);
      p.injury = { days, kind: INJURY_KINDS[Math.floor(random() * INJURY_KINDS.length)] };
      injured.push({ id: p.id, name: p.name, days, kind: p.injury.kind });
    }
  }
  return { injured, healed };
}

// 경기에서 각 선수가 맡은 몫(출전한 선수만)
export function rolesInGame(game, club) {
  const roles = {};
  for (const id of [...(game.lineups[club.id] ?? []), ...(game.removedHitters?.[club.id] ?? [])]) {
    const p = club.hitters.find(h => h.id === id);
    if (p) roles[id] = p.position === 'C' ? 'catcher' : 'hitter';
  }
  const starter = game.startingPitchers?.[club.id];
  for (const p of club.pitchers) if (game.pitcherFaced[p.id]) roles[p.id] = p.id === starter ? 'starter' : 'reliever';
  return roles;
}

export const available = p => !p.injury;
