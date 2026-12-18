// 선수 카드: 그림 배정, 등급, 유형, 카드 HTML. 그림과 등급은 선수 정보로 정해지므로 저장하지 않는다.
import { playerOverall } from '../data.js';
import { moodLabel, moodTone } from '../morale.js';
import { ART } from './art.js';
import { state, teams } from '../store.js';
import { uniform } from './field.js';
import { recordsPanel } from './records.js';
import { GRADE_ORDER, gradeFromOverall } from '../grade.js';
import { projectedGrades } from '../projection.js';
import { INSIGHTS, INSIGHT_KEYS } from '../insights.js';

function hash(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 카드 등급(SS~E, grade.js)
export const gradeOf = p => gradeFromOverall(playerOverall(p));

// 전성기 예상 등급: 우리 팀 선수만(잠재력처럼 코치가 아는 범위), 더 자랄 여지가 있을 때만 보인다.
function projectionTag(p, club) {
  if (club.id !== state.teamId) return '';
  const now = GRADE_ORDER.indexOf(gradeOf(p));
  const { low, high } = projectedGrades(p, state.potentialSeen?.[p.id] ?? 0, state.insightsKnown?.[p.id]);
  if (GRADE_ORDER.indexOf(high) <= now) return '';
  const text = low === high ? high : `${GRADE_ORDER.indexOf(low) <= now ? gradeOf(p) : low}~${high}`;
  return `<span class="pcard-proj" title="전성기 예상 등급(코치 판단, 우리 팀에서 지낼수록 정확해진다)">→ ${text}</span>`;
}

const STATS = {
  hitter: [['contact', '정교', '교타자'], ['power', '장타', '거포'], ['eye', '선구', '선구안'], ['clutch', '찬스', '해결사'], ['speed', '주력', '준족']],
  pitcher: [['stuff', '구위', '파이어볼러'], ['control', '제구', '제구파'], ['breaking', '변화', '기교파'], ['composure', '위기', '강심장'], ['stamina', '체력', '이닝이터']]
};
const statsOf = p => STATS[p.position ? 'hitter' : 'pitcher'];

// 선수 유형: 주요 능력치 평균보다 가장 많이 튀는 능력으로 정한다.
export function styleOf(p) {
  const stats = statsOf(p);
  const average = stats.reduce((sum, [key]) => sum + p[key], 0) / stats.length;
  const top = stats.reduce((best, stat) => (p[stat[0]] > p[best[0]] ? stat : best));
  return p[top[0]] - average >= 5 ? top[2] : '균형형';
}

const ageGroup = p => (p.age <= 24 ? 'young' : p.age <= 30 ? 'prime' : 'vet');

// 선수에게 그림을 배정한다: 역할(투수·타자·포수)과 나이대가 맞는 그림 중에서 선수 ID로 고른다.
// 포수 그림이 없으면 타자 그림을, 나이대가 맞는 그림이 없으면 같은 역할의 아무 그림이나 쓴다.
export function artOf(p) {
  const role = !p.position ? 'pitcher' : p.position === 'C' ? 'catcher' : 'hitter';
  let pool = ART.filter(a => a.role === role);
  if (!pool.length) pool = ART.filter(a => a.role === 'hitter');
  const aged = pool.filter(a => a.age === ageGroup(p));
  const pick = aged.length ? aged : pool;
  return pick[hash(p.id) % pick.length];
}

// 선수 그림 한 장: 회색 명암 유니폼 위에 구단 색을 곱해 칠한다. 그림과 손이 다르면 좌우를 뒤집는다.
// small: 목록의 작은 카드용 축소본을 쓴다.
export function playerArt(p, kit, small = false) {
  const art = artOf(p);
  const flip = (p.hand === 'left') !== (art.hand === 'left');
  // 옆으로 넓은 그림은 카드 폭에 맞추고, 나머지는 높이에 맞춘다.
  const wide = art.w / art.h > .85;
  const file = small ? `${art.id}-sm` : art.id;
  return `<span class="art${flip ? ' flip' : ''}${wide ? ' wide' : ''}" style="--kit:${kit.jersey};--mask:url(assets/players/${file}-mask.webp);aspect-ratio:${art.w}/${art.h}"><img src="assets/players/${file}.webp" alt=""><i></i></span>`;
}

// 자유계약 선수는 소속이 없으므로 어느 구단과도 겹치지 않는 모래색 연습복을 입히고 등번호를 비운다.
export const FREE_AGENT = { id: null, short: 'FA', color: '#a88a5c', kit: { jersey: '#a88a5c', cap: '#4a3c28', trim: '#f4f4ef', pants: '#e8e2d4' }, hitters: [], pitchers: [] };
const kitOf = club => (club.id === null ? club.kit : uniform(club.id));

// 등번호는 선수에 저장된 값(roster.js assignNumbers). 자유계약 선수는 비운다.
export const numberOf = (club, p) => (club.id === null ? '' : p.number ?? '');

// 선수 ID로 선수와 소속(없으면 FREE_AGENT)을 찾는다.
export function findPlayer(id) {
  for (const club of teams) {
    const p = [...club.hitters, ...club.pitchers].find(player => player.id === id);
    if (p) return { p, club };
  }
  const agent = state.market?.freeAgents?.find(player => player.id === id);
  return agent ? { p: agent, club: FREE_AGENT } : null;
}
const moodClass = p => ({ happy: ' m-high', unhappy: ' m-low' }[moodTone(p)] ?? '');

// 목록에 넣는 작은 카드. 누르면 큰 카드가 열린다.
// kit: 입힐 유니폼(경기 중 원정 보조 유니폼 등). size: 'mini'(라커룸) | 'chip'(이적시장·경기 화면, 상반신만).
export function miniCard(p, club, { kit = kitOf(club), size = 'mini' } = {}) {
  const grade = gradeOf(p);
  return `<button type="button" class="pcard mini${size === 'chip' ? ' chip' : ''} g-${grade.toLowerCase()}${moodClass(p)}" style="--club:${club.color}" data-action="card-open" data-id="${p.id}" aria-label="${p.name} 선수 카드 보기">
    <span class="pcard-in"><span class="pcard-bg"></span><span class="pcard-art">${playerArt(p, kit, true)}</span><span class="pcard-ovr">${playerOverall(p)}</span><span class="pcard-rank">${grade}</span></span></button>`;
}

export function fullCard(p, club) {
  const grade = gradeOf(p);
  const stats = statsOf(p);
  const best = stats.reduce((top, stat) => (p[stat[0]] > p[top[0]] ? stat : top));
  const tone = moodTone(p);
  const hand = (p.hand === 'left' ? '좌' : '우') + (p.position ? '타' : '투');
  return `<article class="pcard g-${grade.toLowerCase()}${moodClass(p)}" style="--club:${club.color}"><div class="pcard-in">
    <span class="pcard-bg"></span><span class="pcard-num" aria-hidden="true">${numberOf(club, p)}</span>
    <span class="pcard-art">${playerArt(p, kitOf(club))}</span><span class="pcard-scrim"></span>
    <span class="pcard-ovr" title="종합 능력">${playerOverall(p)}</span><span class="pcard-rank" title="카드 등급"><i></i>${grade}</span>${projectionTag(p, club)}
    <span class="pcard-pos">${p.position ?? 'P'} · ${hand}</span>
    ${p.injury ? `<span class="pcard-state unhappy"><i></i>부상 · ${p.injury.kind} ${p.injury.days}일</span>` : tone === 'ok' ? '' : `<span class="pcard-state ${tone}"><i></i>사기 ${moodLabel(p)}</span>`}
    <div class="pcard-info"><h2 id="dialog-title" class="pcard-name">${p.name}</h2>
      <p id="dialog-desc" class="pcard-meta"><em>${styleOf(p)}</em><u></u>${club.short} · ${p.age}세 · ${hand}${numberOf(club, p) ? ` · #${numberOf(club, p)}` : ''}${p.rookie ? ' · 신인' : ''}</p>
      <div class="pcard-stats">${stats.map(stat => `<div><b class="${stat === best ? 'hi' : ''}">${p[stat[0]]}</b><span>${stat[1]}</span></div>`).join('')}</div></div>
  </div></article>`;
}

// 코치 판단(알아낸 성향). 하나도 모르면 보이지 않는다.
function insightPanel(p) {
  const known = state.insightsKnown?.[p.id] ?? {};
  const keys = INSIGHT_KEYS.filter(key => known[key]);
  if (!keys.length) return '';
  return `<section class="pcard-records pcard-insights"><h3>코치 판단 <small>${keys.length}/${INSIGHT_KEYS.length}</small></h3>${keys.map(key => `<p><b>${INSIGHTS[key].name}</b>${INSIGHTS[key].report(p)}</p>`).join('')}</section>`;
}

// 큰 카드 창. 어느 구단 선수든, 자유계약 선수든 연다.
export function cardDialog(playerId) {
  const found = findPlayer(playerId);
  if (!found) return '';
  const { p, club } = found;
  return `<div class="modal-backdrop pcard-backdrop" data-action="dialog-cancel" data-backdrop><div class="pcard-modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-desc">${fullCard(p, club)}${insightPanel(p)}${recordsPanel(p, club)}<button type="button" class="pcard-close" data-action="dialog-cancel">닫기</button></div></div>`;
}
