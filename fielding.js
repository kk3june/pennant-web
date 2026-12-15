// 수비 숙련도와 수비 위치.
// 타자마다 포지션별 숙련도(p.field)가 있다. 처음 값은 선수 ID와 주 포지션으로 정하고, 이후 훈련으로 오른다.
export const FIELD_POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const LINEUP_POSITIONS = [...FIELD_POSITIONS, 'DH'];
export const POSITION_NAMES = { C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자' };

const INFIELD = ['2B', '3B', 'SS'];
const OUTFIELD = ['LF', 'CF', 'RF'];

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 주 포지션에서 다른 포지션으로 옮겼을 때 깎이는 정도
function penalty(from, to) {
  if (from === to) return 0;
  if (to === 'C') return 45;
  if (from === 'C') return to === '1B' ? 12 : 25;
  if (from === 'DH') return to === '1B' ? 12 : OUTFIELD.includes(to) && to !== 'CF' ? 18 : 28;
  if (to === '1B') return INFIELD.includes(from) ? 5 : 10;
  if (from === '1B') return INFIELD.includes(to) ? 18 : 15;
  if (INFIELD.includes(from) && INFIELD.includes(to)) return from === 'SS' ? 4 : to === 'SS' ? 12 : 8;
  if (OUTFIELD.includes(from) && OUTFIELD.includes(to)) return from === 'CF' ? 3 : to === 'CF' ? 10 : 5;
  return INFIELD.includes(from) ? 15 : 22;
}

export function fieldingFor(p) {
  const h = hash(`field:${p.id}`);
  const base = 50 + (h % 36) + Math.round(((p.speed ?? 60) - 60) * 0.15);
  const primary = p.position ?? 'DH';
  const offset = primary === 'DH' ? -12 : 0;
  return Object.fromEntries(FIELD_POSITIONS.map(pos => [pos, Math.max(15, Math.min(95, base + offset - penalty(primary, pos)))]));
}

export function ensureFielding(p) {
  if (p.position === undefined) return p;
  if (!p.field || typeof p.field !== 'object') p.field = fieldingFor(p);
  for (const pos of FIELD_POSITIONS) if (typeof p.field[pos] !== 'number') p.field[pos] = fieldingFor(p)[pos];
  return p;
}

export function fieldValue(p, pos) {
  if (!p || pos === 'DH') return null;
  return p.field?.[pos] ?? 50;
}

// 타순 9명의 수비 위치를 정한다. prefs[id]가 있으면 먼저 그 자리에, 없으면 주 포지션에 둔다.
// 겹치거나 비는 자리는 남은 선수 중 숙련도가 높은 선수로 채우고, 마지막 남은 선수가 지명타자다.
export function alignDefense(players, prefs = {}) {
  const out = {};
  const left = [];
  for (const p of players) {
    const want = prefs[p.id] ?? p.position;
    if (LINEUP_POSITIONS.includes(want) && !out[want]) out[want] = p.id;
    else left.push(p);
  }
  for (const pos of FIELD_POSITIONS.filter(pos => !out[pos])) {
    if (!left.length) break;
    left.sort((a, b) => fieldValue(b, pos) - fieldValue(a, pos));
    out[pos] = left.shift().id;
  }
  if (!out.DH && left.length) out.DH = left.shift().id;
  return out;
}

export function positionOf(alignment, id) {
  return Object.entries(alignment ?? {}).find(([, pid]) => pid === id)?.[0] ?? null;
}
