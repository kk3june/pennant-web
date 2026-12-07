export const TEAM_INFO = [
  { name: '서울 스톰', short: '스톰', city: '서울', color: '#e56a47' },
  { name: '부산 웨이브', short: '웨이브', city: '부산', color: '#5caac9' },
  { name: '인천 파이럿', short: '파이럿', city: '인천', color: '#e3ad50' },
  { name: '대전 코멧', short: '코멧', city: '대전', color: '#9a86d6' },
  { name: '광주 파이어', short: '파이어', city: '광주', color: '#df7276' },
  { name: '대구 크라운', short: '크라운', city: '대구', color: '#b3bb65' },
  { name: '수원 블레이드', short: '블레이드', city: '수원', color: '#889acc' },
  { name: '창원 오로라', short: '오로라', city: '창원', color: '#7bc4a5' }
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
  return TEAM_INFO.map((info, teamId) => {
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
}

export function makeSchedule(teamCount = 8) {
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
