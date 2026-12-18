// 선수의 시즌별 기록표(큰 선수 카드 아래). 지난 시즌은 보관함(store.archived), 이번 시즌은 진행 중 기록(state.stats).
import { seasonYear } from '../calendar.js';
import { era, innings } from '../format.js';
import { archived, state, teams } from '../store.js';

const rate = (n, d, digits = 3) => (d ? (n / d).toFixed(digits).replace(/^0/, '') : '—');
const shortOf = id => (id === null || id === undefined ? 'FA' : teams[id]?.short ?? '—');

export const HITTER_KEYS = ['g', 'ab', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'so', 'sb'];
export const PITCHER_KEYS = ['games', 'outs', 'er', 'r', 'h', 'bb', 'hr', 'k'];

export function sumLines(lines, keys) {
  const total = Object.fromEntries(keys.map(k => [k, 0]));
  for (const line of lines) for (const k of keys) total[k] += line?.[k] ?? 0;
  return total;
}

// 타자: 타율·출루율·장타율·OPS
export function hitterRates(s) {
  const tb = s.h + s.d + 2 * s.t + 3 * s.hr;
  const obp = s.ab + s.bb ? (s.h + s.bb) / (s.ab + s.bb) : null;
  const slg = s.ab ? tb / s.ab : null;
  return { avg: rate(s.h, s.ab), ops: obp === null || slg === null ? '—' : (obp + slg).toFixed(3).replace(/^0/, '') };
}

export const whip = s => (s.outs ? ((s.h + s.bb) * 3 / s.outs).toFixed(2) : '—');

// 이 선수의 시즌 줄: [{ label, age, club, stats, current }]
export function seasonLines(p, club) {
  const rows = archived.filter(r => r.players?.[p.id]?.stats).map(r => {
    const line = r.players[p.id];
    return { label: String(seasonYear(r.season)), age: line.age, club: shortOf(line.teamId), stats: line.stats, made: r.made };
  });
  const now = state.stats?.[p.id];
  if (now && (now.ab || now.bb || now.outs || now.games)) rows.push({ label: `${seasonYear(state.season)}*`, age: p.age, club: club.id === null ? 'FA' : club.short, stats: now, current: true });
  return rows.reverse();
}

export function recordsPanel(p, club) {
  const rows = seasonLines(p, club);
  if (!rows.length) return '<section class="pcard-records"><h3>시즌 기록</h3><p class="empty">아직 기록이 없습니다.</p></section>';
  const hitter = Boolean(p.position);
  const head = hitter ? ['시즌', '나이', '구단', '경기', '타수', '타율', '홈런', '타점', '도루', 'OPS'] : ['시즌', '나이', '구단', '경기', '이닝', '평균자책', '탈삼진', 'WHIP'];
  const cells = s => {
    const line = sumLines([s], hitter ? HITTER_KEYS : PITCHER_KEYS);
    if (hitter) { const r = hitterRates(line); return [line.g, line.ab, r.avg, line.hr, line.rbi, line.sb, r.ops]; }
    return [line.games, innings(line.outs), era(line), line.k, whip(line)];
  };
  const total = sumLines(rows.map(r => r.stats), hitter ? HITTER_KEYS : PITCHER_KEYS);
  const body = rows.map(r => `<tr class="${r.current ? 'current' : ''}"><td>${r.label}</td><td>${r.age}</td><td>${r.club}</td>${cells(r.stats).map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
  const foot = `<tr><td colspan="3">통산</td>${cells(total).map(v => `<td>${v}</td>`).join('')}</tr>`;
  return `<section class="pcard-records"><h3>시즌 기록</h3><div class="table-wrap"><table class="records"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>
    ${rows.some(r => r.current) ? '<p class="card-note">* 진행 중인 시즌</p>' : ''}</section>`;
}
