import { playerOverall } from './data.js';
import { rotationOf } from './roster.js';
import { mentalOf } from './insights.js';

// 사기는 0~100 점수로 관리하고 7단계로 보여 준다.
export const MOOD_LEVELS = [[15, '최악'], [28, '매우 나쁨'], [40, '나쁨'], [60, '보통'], [72, '좋음'], [85, '매우 좋음'], [101, '최고']];
export const DEFAULT_MOOD = 55;
const clamp = value => Math.max(0, Math.min(100, Math.round(value)));

export function moodOf(p) {
  return p.mood ?? DEFAULT_MOOD;
}

export function moodLabel(p) {
  return MOOD_LEVELS.find(([limit]) => moodOf(p) < limit)[1];
}

export function moodTone(p) {
  const mood = moodOf(p);
  return mood >= 60 ? 'happy' : mood < 40 ? 'unhappy' : 'ok';
}

export function isUnhappy(p) {
  return moodOf(p) < 40;
}

export function changeMood(p, delta) {
  p.mood = clamp(moodOf(p) + delta);
}

// 기대 역할(최근 5경기 중 나가기를 바라는 비율).
// 타자: 후보로 뽑힌 선수(대타·대주자·백업 포수)는 백업, 나머지는 그들 안의 종합 능력 순위로 정한다. 23세 이하 비주전은 유망주.
// 투수: 로테이션에 든 선수는 선발로, 차례가 올 때(로테이션 인원에 한 번)만 나가면 된다. 나머지는 불펜.
const EXPECTED_SHARE = {
  hitters: { 주전: 0.8, 로테이션: 0.5, 백업: 0.2, 유망주: 0.3 },
  pitchers: { 불펜: 0.2, 유망주: 0.2 }
};

export function expectedRole(club, p) {
  if (!p.position) return rotationOf(club).includes(p) ? '선발' : p.age <= 23 ? '유망주' : '불펜';
  if (p.bench) return '백업';
  const rank = club.hitters.filter(h => !h.bench).sort((a, b) => playerOverall(b) - playerOverall(a)).indexOf(p);
  if (rank < 9) return '주전';
  if (p.age <= 23) return '유망주';
  return rank < 11 ? '로테이션' : '백업';
}

export function expectedShare(club, p) {
  const role = expectedRole(club, p);
  return role === '선발' ? 1 / rotationOf(club).length : EXPECTED_SHARE[p.position ? 'hitters' : 'pitchers'][role];
}

export function playShare(p) {
  const apps = p.apps ?? [];
  return apps.length ? apps.filter(Boolean).length / apps.length : null;
}

// 리더: 나이·능력·연봉으로 정한 영향력 상위 3명.
export function leaders(club) {
  const influence = p => p.age + playerOverall(p) / 2 + p.salary;
  return [...club.hitters, ...club.pitchers].sort((a, b) => influence(b) - influence(a)).slice(0, 3);
}

export function concerns(club, p) {
  const list = [];
  const share = playShare(p);
  if ((p.apps?.length ?? 0) >= 3 && expectedShare(club, p) - share >= 0.15) list.push('출전 시간 부족');
  if (p.contract?.status === 'done' && p.contract.offer < p.contract.demand * 0.9) list.push('연봉 불만');
  if (p.promise) list.push(`출전 약속 · ${p.promise.games - p.promise.elapsed}경기 남음`);
  if (p.brokenPromise) list.push('약속 위반');
  if (p.listed) list.push(p.transferRequest ? '이적 매물 · 이적 희망' : '이적 매물');
  return list;
}

// 면담에서 출전 보장을 약속한다. 다음 5경기 중 4경기 이상 내보내야 한다.
export function makePromise(p) {
  if (p.promise) return false;
  p.promise = { games: 5, needed: 4, elapsed: 0, played: 0 };
  changeMood(p, 12);
  p.transferRequest = false;
  return true;
}

function teamResultDelta(won, lost, streak) {
  if (won) return 2 + (streak >= 3 ? 1 : 0);
  if (lost) return -2 - (streak <= -3 ? 1 : 0);
  return 0;
}

// 한 경기가 끝난 뒤 내 구단 선수들의 사기를 바꾼다. streak은 이번 경기를 포함한 연승(+)·연패(-) 수.
export function applyGameMorale(club, game, streak) {
  const players = [...club.hitters, ...club.pitchers];
  const won = game.winnerId === club.id;
  const lost = game.winnerId !== null && !won;
  const appeared = new Set([...(game.lineups[club.id] ?? []), ...(game.removedHitters?.[club.id] ?? [])]);
  for (const [id, faced] of Object.entries(game.pitcherFaced)) if (faced) appeared.add(id);
  const changes = [];
  for (const p of players) {
    const before = moodOf(p);
    const reasons = [];
    let delta = teamResultDelta(won, lost, streak);
    if (delta) reasons.push(won ? '승리' : '패배');
    const played = appeared.has(p.id);
    if (p.position && played) {
      const line = game.batting[p.id];
      if (line && (line.h >= 2 || line.hr)) { delta += 4; reasons.push('맹타'); }
      else if (line && line.ab >= 4 && line.h === 0) { delta -= 3; reasons.push('무안타'); }
    }
    if (!p.position && played) {
      const mine = game.events.filter(e => e.pitcherId === p.id);
      const runs = mine.reduce((sum, e) => sum + e.runs, 0);
      const strikeouts = mine.filter(e => e.outcome === 'K').length;
      if (runs >= 5) { delta -= 4; reasons.push('대량 실점'); }
      else if (mine.length >= 12 && runs <= 1) { delta += 4; reasons.push('호투'); }
      else if (strikeouts >= 5) { delta += 2; reasons.push('탈삼진'); }
    }
    p.apps = [...(p.apps ?? []), played].slice(-5);
    const gap = expectedShare(club, p) - playShare(p);
    if (p.apps.length >= 3 && gap >= 0.15) { delta -= Math.round(gap * 6); reasons.push('출전 시간 부족'); }
    if (p.promise) {
      p.promise.elapsed++;
      if (played) p.promise.played++;
      if (p.promise.played >= p.promise.needed) { delta += 5; reasons.push('약속 이행'); delete p.promise; }
      else if (p.promise.played + (p.promise.games - p.promise.elapsed) < p.promise.needed) {
        delta -= 25; reasons.push('약속 위반'); p.transferRequest = true; p.brokenPromise = true; delete p.promise;
      }
    }
    // 원치 않는데 매물로 나와 있으면 경기마다 조금씩 처진다.
    if (p.listed && !p.transferRequest) { delta -= 1; reasons.push('이적 매물'); }
    // 멘탈(insights.js mentalOf): 사기가 깎일 때 강하면 덜, 여리면 더 깎인다.
    if (delta < 0) delta *= mentalOf(p).rate;
    delta += (DEFAULT_MOOD - before) * 0.08;
    changeMood(p, delta);
    changes.push({ p, before, reasons });
  }
  // 리더의 기분이 선수단에 퍼진다.
  const heads = leaders(club);
  const leaderMood = heads.reduce((sum, p) => sum + moodOf(p), 0) / heads.length;
  for (const p of players) {
    if (!heads.includes(p)) changeMood(p, (leaderMood - moodOf(p)) * 0.1);
    if (leaderMood < 28) changeMood(p, -1);
  }
  for (const p of players) if (moodOf(p) < 20 && !p.transferRequest) p.transferRequest = true;
  return changes.map(({ p, before, reasons }) => ({ id: p.id, name: p.name, delta: moodOf(p) - before, reasons })).filter(c => c.delta !== 0);
}

export function squadMood(club) {
  const players = [...club.hitters, ...club.pitchers];
  const heads = leaders(club);
  const weighted = players.reduce((sum, p) => sum + moodOf(p) * (heads.includes(p) ? 3 : 1), 0) / (players.length + heads.length * 2);
  return Math.round(weighted);
}
