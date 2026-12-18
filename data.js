import { ensureFielding } from './fielding.js';
import { PLAYER_NUMBERS, arrangeStaff } from './roster.js';
import { curveAge, declinePerSeason, retireChance } from './aging.js';
// 연고지 구단의 컨셉 색을 참고한 가상 구단. kit는 기본 유니폼, alt는 상의 색이 비슷한 팀을 만났을 때 원정에서 입는 보조 유니폼.
export const TEAM_INFO = [
  { name: '서울 유니콘즈', short: '유니콘즈', city: '서울', color: '#9b6dff',
    kit: { jersey: '#4b2a7a', cap: '#1c1c1f', trim: '#d9c8ff', pants: '#f2f2ee' }, alt: { jersey: '#f2f2ee', cap: '#4b2a7a', trim: '#1c1c1f', pants: '#f2f2ee' } },
  { name: '부산 타이탄스', short: '타이탄스', city: '부산', color: '#7fd3ff',
    kit: { jersey: '#f2f3ef', cap: '#0d3b66', trim: '#7fd3ff', pants: '#f2f3ef' }, alt: { jersey: '#0d3b66', cap: '#0d3b66', trim: '#7fd3ff', pants: '#b8bec4' } },
  { name: '인천 드래곤즈', short: '드래곤즈', city: '인천', color: '#2fbf71',
    kit: { jersey: '#0f6b44', cap: '#151a17', trim: '#f2c14e', pants: '#f2f2ee' }, alt: { jersey: '#f2f2ee', cap: '#0f6b44', trim: '#f2c14e', pants: '#f2f2ee' } },
  { name: '대전 호크스', short: '호크스', city: '대전', color: '#f37321',
    kit: { jersey: '#f26a1b', cap: '#1d2a44', trim: '#f2f2ee', pants: '#f2f2ee' }, alt: { jersey: '#1d2a44', cap: '#f26a1b', trim: '#f26a1b', pants: '#b8bec4' } },
  { name: '광주 재규어스', short: '재규어스', city: '광주', color: '#ff4d4d',
    kit: { jersey: '#222225', cap: '#e4002b', trim: '#e4002b', pants: '#f2f2ee' }, alt: { jersey: '#e4002b', cap: '#222225', trim: '#222225', pants: '#f2f2ee' } },
  { name: '대구 버팔로스', short: '버팔로스', city: '대구', color: '#4466e0',
    kit: { jersey: '#1d3fae', cap: '#1d3fae', trim: '#f2f2ee', pants: '#f2f2ee' }, alt: { jersey: '#f2f2ee', cap: '#1d3fae', trim: '#1d3fae', pants: '#f2f2ee' } },
  { name: '수원 가디언스', short: '가디언스', city: '수원', color: '#c5ccd3',
    kit: { jersey: '#8b9096', cap: '#151515', trim: '#e2142d', pants: '#151515' }, alt: { jersey: '#151515', cap: '#e2142d', trim: '#e2142d', pants: '#8b9096' } },
  { name: '창원 랩터스', short: '랩터스', city: '창원', color: '#d9b25a',
    kit: { jersey: '#1f3366', cap: '#c9a24a', trim: '#c9a24a', pants: '#f2f2ee' }, alt: { jersey: '#f2f2ee', cap: '#1f3366', trim: '#c9a24a', pants: '#f2f2ee' } },
  // 10구단 확장(서울 두 번째 구단과 울산). 예전 8구단 리그는 다음 시즌부터 합류한다(save.js·league.js).
  { name: '서울 나이츠', short: '나이츠', city: '서울', color: '#c0396b',
    kit: { jersey: '#f2f2ee', cap: '#6e1a38', trim: '#6e1a38', pants: '#f2f2ee' }, alt: { jersey: '#6e1a38', cap: '#1c1c1f', trim: '#f2f2ee', pants: '#b8bec4' } },
  { name: '울산 울브스', short: '울브스', city: '울산', color: '#1fb0a6',
    kit: { jersey: '#16403d', cap: '#101615', trim: '#8fe0d8', pants: '#f2f2ee' }, alt: { jersey: '#f2f2ee', cap: '#16403d', trim: '#16403d', pants: '#f2f2ee' } }
];

const surnames = ['강', '권', '김', '남', '문', '박', '백', '서', '송', '신', '안', '오', '유', '윤', '이', '임', '장', '정', '조', '최', '하', '한'];
const given = ['건우', '경민', '규민', '도겸', '도윤', '동혁', '민재', '상현', '서준', '성빈', '승재', '시온', '영준', '우람', '우진', '재율', '정원', '준서', '지환', '찬혁', '태경', '현민'];

export function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTeams() {
  const random = rng(20261215);
  const matchup = rng(5109);
  const splits = () => ({ hand: matchup() < .35 ? "left" : "right", left: 40 + Math.floor(matchup() * 46), right: 40 + Math.floor(matchup() * 46) });
  const traits = rng(3107);
  const rating = () => 40 + Math.floor(traits() * 46);
  const clubs = TEAM_INFO.map((info, teamId) => {
    const hitters = Array.from({ length: 9 }, (_, index) => ({
      id: `t${teamId}h${index}`,
      ...splits(),
      name: surnames[Math.floor(random() * surnames.length)] + given[Math.floor(random() * given.length)],
      contact: 42 + Math.floor(random() * 42),
      power: 35 + Math.floor(random() * 48),
      eye: rating(), clutch: rating(), steal: rating(),
      speed: 38 + Math.floor(random() * 48),
      position: ['CF', '2B', '1B', 'LF', '3B', 'RF', 'SS', 'C', 'DH'][index]
    }));
    const pitchers = Array.from({ length: 4 }, (_, index) => ({
      id: `t${teamId}p${index}`,
      ...splits(),
      name: surnames[Math.floor(random() * surnames.length)] + given[Math.floor(random() * given.length)],
      stamina: rating(), breaking: rating(), composure: rating(),
      stuff: 48 + Math.floor(random() * 38),
      control: 44 + Math.floor(random() * 42)
    }));
    return { id: teamId, ...info, hitters, pitchers };
  });
  const ages = rng(7717);
  for (const club of clubs) for (const p of [...club.hitters, ...club.pitchers]) p.age = 21 + Math.floor(ages() * 14);
  const bench = rng(9091);
  const between = (low, high) => low + Math.floor(bench() * (high - low + 1));
  for (const club of clubs) club.hitters.push(...BENCH_ROLES.map((role, i) => ({
    id: `t${club.id}h${9 + i}`,
    hand: bench() < .35 ? 'left' : 'right', left: between(40, 80), right: between(40, 80),
    name: surnames[Math.floor(bench() * surnames.length)] + given[Math.floor(bench() * given.length)],
    contact: between(40, 62), power: between(35, 58), eye: between(40, 65), clutch: between(40, 65),
    steal: between(40, 65), speed: between(40, 65), age: between(22, 33),
    position: role.position, bench: role.label,
    ...Object.fromEntries(Object.entries(role.ratings).map(([key, [low, high]]) => [key, between(low, high)]))
  })));
  // 투수진: 선발 4명에 선발 1명과 불펜 7명을 더해 12명(선발 5명·불펜 7명). 불펜은 체력이 낮고 구위·제구의 폭이 넓다.
  const staff = rng(7331);
  const pick = (low, high) => low + Math.floor(staff() * (high - low + 1));
  const pitcherName = () => surnames[Math.floor(staff() * surnames.length)] + given[Math.floor(staff() * given.length)];
  for (const club of clubs) {
    const base = club.pitchers.length;
    club.pitchers.push(...Array.from({ length: 8 }, (_, i) => {
      const starter = i === 0;
      return {
        id: `t${club.id}p${base + i}`, name: pitcherName(), hand: staff() < .3 ? 'left' : 'right', left: pick(40, 80), right: pick(40, 80),
        stuff: starter ? pick(48, 80) : pick(50, 84), control: starter ? pick(46, 82) : pick(42, 78),
        breaking: pick(40, 82), composure: pick(40, 82), stamina: starter ? pick(55, 85) : pick(30, 52), age: pick(21, 35)
      };
    }));
    // 선발감(체력과 기량)이 좋은 다섯 명이 로테이션, 나머지는 불펜
    arrangeStaff(club);
  }
  const money = rng(4421);
  for (const club of clubs) {
    for (const p of [...club.hitters, ...club.pitchers]) p.salary = salaryFor(p);
    club.finance = createFinance(club.city, money);
    fitPayroll(club, money);
  }
  for (const club of clubs) club.hitters.forEach(ensureFielding);
  // 등번호: 구단마다 1~69번을 섞어 선수에게 하나씩 준다(포지션과 상관없음).
  const numbers = rng(6911);
  for (const club of clubs) {
    const pool = Array.from({ length: PLAYER_NUMBERS[1] - PLAYER_NUMBERS[0] + 1 }, (_, i) => PLAYER_NUMBERS[0] + i);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(numbers() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    [...club.hitters, ...club.pitchers].forEach((p, i) => { p.number = pool[i]; });
  }
  return clubs;
}

const BENCH_ROLES = [
  { position: '1B', label: '대타 장타형', ratings: { power: [68, 85], clutch: [60, 80] } },
  { position: 'SS', label: '대타 정교형', ratings: { contact: [66, 80], eye: [60, 76] } },
  { position: 'CF', label: '대주자', ratings: { speed: [78, 92], steal: [74, 90] } },
  { position: 'C', label: '백업 포수', ratings: {} }
];

export const RATING_KEYS = {
  hitters: ['contact', 'power', 'eye', 'clutch', 'steal', 'speed', 'left', 'right'],
  pitchers: ['stuff', 'control', 'breaking', 'composure', 'stamina', 'left', 'right']
};

// 훈련 없이 시즌 말에 한꺼번에 성장시키던 예전 방식(테스트용)의 성장 곡선. 하락은 aging.js가 맡는다.
function ageCurve(age) {
  if (age <= 23) return 2.5;
  if (age <= 26) return 1.2;
  if (age <= 29) return 0.2;
  if (age <= 32) return -1.2;
  return -2.8;
}

function makeRookie(random, club, group, index, season) {
  const base = group === 'hitters'
    ? { position: club.hitters[index].position, contact: 38, power: 32, eye: 36, clutch: 36, steal: 36, speed: 40 }
    : { stuff: 44, control: 40, breaking: 36, composure: 36, stamina: 40 };
  const rookie = {
    id: `t${club.id}${group[0]}${index}s${season}`,
    hand: random() < .35 ? 'left' : 'right', left: 38 + Math.floor(random() * 34), right: 38 + Math.floor(random() * 34),
    name: surnames[Math.floor(random() * surnames.length)] + given[Math.floor(random() * given.length)],
    age: 20 + Math.floor(random() * 3), rookie: true
  };
  for (const [key, value] of Object.entries(base)) rookie[key] = typeof value === 'number' ? value + Math.floor(random() * 34) : value;
  return ensureFielding(rookie);
}

// 시즌이 끝난 뒤 나이와 출전 기록에 따라 능력치를 바꾸고, 은퇴한 선수 자리에 신인을 넣는다.
export function developPlayers(clubs, stats, season, seed, options = {}) {
  const random = rng(seed);
  const changes = [];
  for (const club of clubs) for (const group of ['hitters', 'pitchers']) club[group].forEach((p, index) => {
    p.age++;
    delete p.rookie;
    // 은퇴는 나이 그 자체보다 선수의 전성기 기준 나이와 기량으로 정한다(aging.js).
    if (random() < retireChance(p, playerOverall(p))) {
      const rookie = makeRookie(random, club, group, index, season);
      club[group][index] = rookie;
      changes.push({ teamId: club.id, kind: 'retire', id: p.id, name: p.name, age: p.age, replacedBy: rookie.id, rookieName: rookie.name });
      return;
    }
    const line = stats[p.id];
    // 출전으로 인정하는 기준은 14경기 시즌 기준값을 시즌 길이에 비례해 늘린다.
    const scale = (options.seasonGames ?? 14) / 14;
    const played = group === 'hitters' ? (line?.ab ?? 0) >= 30 * scale : (line?.faced ?? 0) >= 40 * scale;
    const boost = club.id === options.boostTeamId && p.age <= 27 ? 1 : 0;
    const bonus = (played && p.age <= 27 ? 0.8 : 0) + boost;
    let total = 0;
    for (const key of RATING_KEYS[group]) {
      // trained: 성장은 시즌 중 훈련으로 이미 받았으므로 시즌 말에는 노화 하락과 작은 변동만 남긴다.
      // 하락은 선수의 전성기 나이·노화 속도와 능력치마다 꺾이는 때를 따른다(aging.js).
      const delta = options.trained
        ? Math.round(-declinePerSeason(p, key) + boost + random() * 2 - 1)
        : Math.round(Math.max(0, ageCurve(curveAge(p, key))) - declinePerSeason(p, key) + bonus + random() * 4 - 2);
      const next = Math.max(25, Math.min(99, p[key] + delta));
      total += next - p[key];
      p[key] = next;
    }
    const fieldAge = curveAge(p, 'field');
    if (options.trained && p.field && fieldAge >= 31) for (const pos of Object.keys(p.field)) p.field[pos] = Math.max(15, p.field[pos] - (fieldAge >= 34 ? 2 : 1));
    changes.push({ teamId: club.id, kind: 'develop', id: p.id, name: p.name, age: p.age, delta: Math.round(total / RATING_KEYS[group].length * 10) / 10 });
  });
  return changes;
}

// 정규시즌 경기 수: 10구단이 상대마다 16경기(홈·원정 8번씩, 현실과 같은 144경기) 또는 8경기.
// 일정은 모든 상대와 홈·원정 한 번씩(구단 수가 n이면 2(n-1)경기)을 반복한다.
export const SEASON_LENGTHS = [72, 144];
export const DEFAULT_SEASON_LENGTH = 144;
export const cycleGames = teamCount => 2 * (teamCount - 1);
export const scheduleFor = (teamCount, games) => makeSchedule(teamCount, games / cycleGames(teamCount));

// cycles: 모든 상대와 홈·원정 한 번씩인 일정을 몇 번 반복할지.
export function makeSchedule(teamCount = TEAM_INFO.length, cycles = 1) {
  const once = baseSchedule(teamCount);
  return Array.from({ length: cycles }, () => once.map(round => round.map(pair => [...pair]))).flat();
}

function baseSchedule(teamCount) {
  const ring = Array.from({ length: teamCount }, (_, i) => i);
  const firstHalf = [];
  for (let round = 0; round < teamCount - 1; round++) {
    const pairs = [];
    for (let i = 0; i < teamCount / 2; i++) {
      const a = ring[i];
      const b = ring[teamCount - 1 - i];
      pairs.push(round % 2 === 0 ? [a, b] : [b, a]);
    }
    firstHalf.push(pairs);
    ring.splice(1, 0, ring.pop());
  }
  return [...firstHalf, ...firstHalf.map(round => round.map(([home, away]) => [away, home]))];
}

const average = list => list.reduce((sum, value) => sum + value, 0) / list.length;

// 선수 능력치로 팀 능력치를 계산한다. lineup을 주면 그 9명을 타선으로 본다.
export function teamRatings(club, lineup = club.hitters.slice(0, 9).map(p => p.id)) {
  const hitters = lineup.map(id => club.hitters.find(p => p.id === id)).filter(Boolean);
  const batting = average(hitters.map(p => p.contact * 0.4 + p.power * 0.35 + p.eye * 0.25));
  const pitching = average(club.pitchers.map(p => p.stuff * 0.4 + p.control * 0.3 + p.breaking * 0.2 + p.composure * 0.1));
  const running = average(hitters.map(p => p.speed * 0.6 + p.steal * 0.4));
  const overall = batting * 0.45 + pitching * 0.4 + running * 0.15;
  return { batting: Math.round(batting), pitching: Math.round(pitching), running: Math.round(running), overall: Math.round(overall) };
}

export const CITY_FINANCE = {
  서울: { revenue: [507.8, 967.6], profit: [-24.9, 87.1] },
  부산: { revenue: [810.8, 810.8], profit: [165.6, 165.6] },
  인천: { revenue: [722.0, 722.0], profit: [49.3, 49.3] },
  대전: { revenue: [746.4, 746.4], profit: [-1.6, -1.6] },
  광주: { revenue: [768.4, 768.4], profit: [-5.3, -5.3] },
  대구: { revenue: [948.3, 948.3], profit: [-1.9, -1.9] },
  수원: { revenue: [800.0, 982.4], profit: [-5.6, -5.6] },
  창원: { revenue: [546.8, 546.8], profit: [4.7, 4.7] },
  // 울산은 프로야구 구단이 없어 창원과 비슷한 소도시 규모로 잡는다.
  울산: { revenue: [520.0, 620.0], profit: [-10.0, 15.0] }
};

export const PAYROLL_SHARE = 0.14;

// 운영재정(operating)은 연봉 예산, 이적재정(transfer)은 계약금·이적료 전용 자금이다.
export function createFinance(city, random) {
  const ref = CITY_FINANCE[city];
  const revenue = Math.round(ref.revenue[0] * 0.92 + random() * (ref.revenue[1] * 1.05 - ref.revenue[0] * 0.92));
  const profit = ref.profit[0] + random() * (ref.profit[1] - ref.profit[0]) + (random() * 40 - 20);
  return {
    revenue,
    operating: Math.round(revenue * PAYROLL_SHARE),
    transfer: Math.round(25 + Math.max(-20, Math.min(170, profit)) * 0.4 + random() * 10)
  };
}

export function payroll(club) {
  return Math.round([...club.hitters, ...club.pitchers].reduce((sum, p) => sum + p.salary, 0) * 10) / 10;
}

// 게임을 처음 만들 때만 쓴다: 연봉 총액이 운영재정을 넘으면 운영재정을 연봉 총액보다 1~20% 높게 올린다.
export function fitPayroll(club, random) {
  const total = payroll(club);
  if (total > club.finance.operating) club.finance.operating = Math.ceil(total * (1.01 + random() * 0.19));
}

export function playerOverall(p) {
  return Math.round(p.position
    ? p.contact * 0.3 + p.power * 0.3 + p.eye * 0.15 + p.clutch * 0.15 + p.speed * 0.1
    : p.stuff * 0.35 + p.control * 0.3 + p.breaking * 0.2 + p.composure * 0.1 + p.stamina * 0.05);
}

// 연봉(억원): 종합 능력이 높을수록 가파르게 오르고, 신인은 최저 수준에서 시작한다.
export function salaryFor(p) {
  const value = Math.max(0.3, ((playerOverall(p) - 40) / 40) ** 2.2 * 20);
  return Math.round((p.rookie ? Math.min(value, 1) : value) * 10) / 10;
}

export function makeFreeAgents(season, count = { hitters: 6, pitchers: 3 }) {
  const random = rng(31000 + season * 17);
  const between = (low, high) => low + Math.floor(random() * (high - low + 1));
  const name = () => surnames[Math.floor(random() * surnames.length)] + given[Math.floor(random() * given.length)];
  const positions = ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'C', 'DH'];
  const agents = [];
  for (let i = 0; i < count.hitters; i++) agents.push({
    id: `fa${season}h${i}`, name: name(), hand: random() < .35 ? 'left' : 'right', left: between(40, 82), right: between(40, 82),
    contact: between(45, 82), power: between(40, 84), eye: between(42, 80), clutch: between(42, 80), steal: between(40, 80), speed: between(40, 82),
    age: between(24, 34), position: positions[between(0, positions.length - 1)]
  });
  for (let i = 0; i < count.pitchers; i++) agents.push({
    id: `fa${season}p${i}`, name: name(), hand: random() < .35 ? 'left' : 'right', left: between(40, 82), right: between(40, 82),
    stuff: between(50, 84), control: between(46, 82), breaking: between(42, 80), composure: between(42, 80), stamina: between(42, 80),
    age: between(24, 34)
  });
  for (const p of agents) { p.salary = salaryFor(p); ensureFielding(p); }
  return agents;
}
