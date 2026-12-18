// 구단 우호도: 선수가 특별히 좋아하는 구단(숨은 값). 선수 넷 중 하나쯤에게 있다.
// 고향 구단(약 15%)·어릴 적 응원한 구단(약 10%)은 선수 ID로 정해 저장하지 않고,
// 친정팀은 처음 뛴 구단에서 두 시즌 넘게 뛰고 떠날 때 p.originClub에 남는다.
// 효과: 그 구단과의 연봉 협상에서 덜 부르고, 그 구단으로 오는 FA 계약금이 싸고, 그 구단에 오면 기분이 좋고,
// 그 구단을 떠나거나 그 구단에서 매물로 나오면 더 서운해한다. 우리 선수는 코치 판단으로, 다른 구단 선수는 이적시장의 소문으로 알게 된다.
import { TEAM_INFO } from './data.js';

export const AFFINITY = { salary: 0.9, signing: 0.7, joinMood: 12, leaveMood: -10, listed: -5, originSeasons: 2 };
export const AFFINITY_NAMES = { hometown: '고향 구단', fan: '어릴 적 응원한 구단', origin: '친정팀' };

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 이 선수가 좋아하는 구단들: [{ clubId, kind }]
export function affinities(p) {
  const list = [];
  const h = hash(`affinity:${p.id}`), roll = h % 100, clubId = (h >>> 8) % TEAM_INFO.length;
  if (roll < 15) list.push({ clubId, kind: 'hometown' });
  else if (roll < 25) list.push({ clubId, kind: 'fan' });
  if (p.originClub !== undefined && !list.some(a => a.clubId === p.originClub)) list.push({ clubId: p.originClub, kind: 'origin' });
  return list;
}

export const affinityFor = (p, clubId) => (clubId === null || clubId === undefined ? null : affinities(p).find(a => a.clubId === clubId)?.kind ?? null);

// 구단을 떠날 때: 처음 뛴 구단에서 오래 뛰었으면 그 구단이 친정팀이 된다.
export function markDeparture(p, clubId, season) {
  if (p.originClub !== undefined || clubId === null || clubId === undefined) return;
  if (p.joinedSeason === undefined || season - p.joinedSeason >= AFFINITY.originSeasons) p.originClub = clubId;
}

// 새 구단에 온 선수의 기분: 좋아하는 구단이면 들뜨고, 좋아하던 구단을 떠났으면 처진다.
export function arrivalMood(p, fromId, toId) {
  return 55 + (affinityFor(p, toId) ? AFFINITY.joinMood : 0) + (affinityFor(p, fromId) ? AFFINITY.leaveMood : 0);
}

export const clubName = id => TEAM_INFO[id]?.name ?? '';
