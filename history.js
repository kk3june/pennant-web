// 새 리그 선수의 지난 시즌 기록 만들기. 새 리그는 모든 선수가 빈 기록으로 시작하므로, 나이와 능력치로
// 최근 3시즌(프로 입단 20세 이후만)을 거꾸로 짐작해 시즌 보관함(archive.js)과 같은 모양으로 돌려준다.
// 능력치는 나이별 성장·하락을 되돌려 그 시즌의 값을 짐작하고, 기록은 그 능력치로 실제 출전량만큼
// 타석을 시뮬레이션해 낸다(운의 흔들림이 자연스럽게 들어간다).
import { RATING_KEYS, rng } from './data.js';
import { ageGrowth, potentialOf } from './training.js';
import { curveAge, declinePerSeason } from './aging.js';
import { simulateAtBat } from './sim.js';

export const PAST_SEASONS = 3;
const FIRST_PRO_AGE = 20;
// 출전량과 상대 투수는 지금 경기 엔진이 만드는 시즌에 맞춘다: 주전은 모든 경기에 나가 경기당 약 4.4타석,
// 후보는 시즌 약 60타석, 투수는 팀의 타자 수(경기당 약 39명)를 선발 5명이 대부분, 불펜이 나머지를 나눠 상대한다
// (선발 한 경기 약 25명, 구원 한 경기 약 4.5명). 실제 경기의 투수는 조금 지친 채로도 던지므로 구위·제구를 FATIGUE만큼 낮춘다.
const PLATE = { starter: 4.4, bench: 0.42 };
const TEAM_FACED = 39;
const FATIGUE = 3;
const PER_GAME = { rotation: 25, bullpen: 4.5 };

// 그 나이에서 한 살 더 먹을 때 능력치 하나가 얼마나 바뀌었는지: 그해 훈련 성장(잠재력만큼)에서 그 시즌 끝 하락을 뺀다.
// 나이는 선수의 전성기·능력치별로 옮긴 곡선 나이를 쓴다(aging.js).
function yearChange(p, key, age) {
  return ageGrowth(curveAge(p, key, age)) * potentialOf(p).rate - declinePerSeason(p, key, age + 1);
}

// years년 전의 선수: 능력치를 그만큼 되돌린다.
function younger(p, years) {
  const past = { ...p, age: p.age - years };
  for (const key of RATING_KEYS[p.position ? 'hitters' : 'pitchers']) {
    let value = p[key];
    for (let age = p.age - 1; age >= past.age; age--) value -= yearChange(p, key, age);
    past[key] = Math.max(25, Math.min(99, Math.round(value)));
  }
  return past;
}

// 리그 평균 상대: 능력치를 리그 평균으로 둔 가상의 투수·타자
function average(players, id) {
  const out = { id, name: '평균', hand: 'right' };
  for (const key of Object.keys(players[0])) {
    const values = players.map(p => p[key]).filter(v => typeof v === 'number');
    if (values.length === players.length) out[key] = values.reduce((a, b) => a + b, 0) / values.length;
  }
  return out;
}

// 출루·진루로 점수를 어림하는 방식(BaseRuns)
function baseRuns({ h, bb, hr, d, t, outs }) {
  const tb = h + d + 2 * t + 3 * hr;
  const a = h + bb - hr, b = (1.4 * tb - 0.6 * h - 3 * hr + 0.1 * bb) * 1.02;
  return b + outs > 0 ? a * b / (b + outs) + hr : 0;
}

function plate(hitter, pitcher, count, random, line) {
  for (let i = 0; i < count; i++) {
    const { outcome } = simulateAtBat(hitter, pitcher, 0, 0, random, random() < 0.25);
    if (outcome === 'BB' || outcome === 'IBB') { line.bb++; continue; }
    line.ab++;
    if (outcome === 'K') line.so++;
    if (['1B', '2B', '3B', 'HR'].includes(outcome)) line.h++;
    if (outcome === '2B') line.d++;
    if (outcome === '3B') line.t++;
    if (outcome === 'HR') line.hr++;
  }
}

function hitterSeason(p, pitcher, random, games) {
  const share = games / 144;
  const pa = Math.round((p.bench ? PLATE.bench : PLATE.starter) * games * (0.85 + random() * 0.2));
  const line = { g: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, bb: 0, so: 0, sb: 0 };
  plate(p, pitcher, pa, random, line);
  line.g = Math.min(games, Math.round(p.bench ? pa / 1.3 : pa / PLATE.starter));
  line.rbi = Math.round(line.hr * 1.5 + (line.h - line.hr) * 0.32 + random() * 6);
  line.sb = Math.round(Math.max(0, (p.speed + p.steal) / 2 - 55) * 0.6 * share * (0.6 + random() * 0.8));
  return line;
}

function pitcherSeason(p, hitter, random, rotation, games, staff) {
  const weight = rotation ? 1 : 0.35;
  const faced = Math.round(TEAM_FACED * games * weight / staff * (0.85 + random() * 0.2));
  const against = { ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, so: 0 };
  plate(hitter, p, faced, random, against);
  const outs = against.ab - against.h;
  const runs = baseRuns({ ...against, outs });
  return {
    games: Math.min(games, Math.round(faced / (rotation ? PER_GAME.rotation : PER_GAME.bullpen))),
    faced, outs, h: against.h, bb: against.bb, hr: against.hr, k: against.so,
    r: Math.round(runs), er: Math.round(runs * 0.92)
  };
}

// teams: 새 리그의 구단(시즌 1 시작 상태). 돌려주는 기록은 시즌 1-PAST_SEASONS ~ 0이다.
export function makePastSeasons(teams, firstSeason = 1, games = 144) {
  const random = rng(4242);
  const hitters = teams.flatMap(c => c.hitters), pitchers = teams.flatMap(c => c.pitchers);
  const avgPitcher = average(pitchers, 'avg-p'), avgHitter = average(hitters.filter(p => !p.bench), 'avg-h');
  avgPitcher.stuff -= FATIGUE; avgPitcher.control -= FATIGUE;
  const records = [];
  for (let back = PAST_SEASONS; back >= 1; back--) {
    const players = {};
    for (const club of teams) {
      club.hitters.forEach(p => {
        if (p.age - back < FIRST_PRO_AGE) return;
        const past = younger(p, back);
        players[p.id] = { name: p.name, teamId: club.id, age: past.age, position: p.position, number: p.number ?? null,
          stats: hitterSeason(past, avgPitcher, random, games), ratings: Object.fromEntries(RATING_KEYS.hitters.map(k => [k, past[k]])) };
      });
      const rotation = Math.min(5, club.pitchers.length);
      const staff = rotation + (club.pitchers.length - rotation) * 0.35;
      club.pitchers.forEach((p, i) => {
        if (p.age - back < FIRST_PRO_AGE) return;
        const past = younger(p, back);
        // 실제 경기처럼 지친 상태로 던진 몫을 반영해 이 투수의 구위·제구도 낮춰 상대한다.
        const tired = { ...past, stuff: past.stuff - FATIGUE, control: past.control - FATIGUE };
        players[p.id] = { name: p.name, teamId: club.id, age: past.age, position: null, number: p.number ?? null,
          stats: pitcherSeason(tired, avgHitter, random, i < rotation, games, staff), ratings: Object.fromEntries(RATING_KEYS.pitchers.map(k => [k, past[k]])) };
      });
    }
    records.push({ season: firstSeason - back, games, teamId: null, made: true, players });
  }
  return records;
}
