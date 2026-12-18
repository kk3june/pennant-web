// 선수단 인원 규칙: 그룹(타자·투수)별 최소·최대 인원과 전체 최대 인원. 범위 안에서는 인원이 자유롭게 바뀐다.
export const ROSTER = { hitters: { min: 10, max: 16 }, pitchers: { min: 4, max: 9 }, total: 24 };
export const GROUP_NAMES = { hitters: '타자', pitchers: '투수' };

// 선발 로테이션은 투수 명단 앞쪽 다섯 명이고, 나머지는 불펜이다.
export const ROTATION_SIZE = 5;
export const rotationOf = club => club.pitchers.slice(0, ROTATION_SIZE);
export const inBullpen = (club, p) => club.pitchers.indexOf(p) >= ROTATION_SIZE;

export const rosterSize = club => club.hitters.length + club.pitchers.length;

// 이 그룹에 한 명을 더 들일 자리가 있는지
export const hasRoom = (club, group) => club[group].length < ROSTER[group].max && rosterSize(club) < ROSTER.total;

// 이 그룹에서 한 명을 내보내도 최소 인원이 남는지
export const canLose = (club, group) => club[group].length > ROSTER[group].min;

// 인원 규칙을 어기면 그 이유, 아니면 빈 문자열
export function rosterProblem(club) {
  for (const group of ['hitters', 'pitchers']) {
    const { min, max } = ROSTER[group];
    if (club[group].length < min) return `${GROUP_NAMES[group]}가 최소 ${min}명보다 적습니다`;
    if (club[group].length > max) return `${GROUP_NAMES[group]}가 최대 ${max}명을 넘습니다`;
  }
  if (rosterSize(club) > ROSTER.total) return `선수단이 최대 ${ROSTER.total}명을 넘습니다`;
  return '';
}

// 등번호(실제 리그처럼 포지션과 상관없이 팀 안에서만 겹치지 않으면 된다). 선수 번호는 1~69번, 70번대 이상은 코치진 몫으로 비워 둔다.
export const PLAYER_NUMBERS = [1, 69];

// 번호가 없거나 같은 구단에서 겹치는 선수(새로 들어온 선수)에게 번호를 준다. 이미 있는 번호는 그대로 둔다.
// 겹쳐서 다시 받는 이적생은 원래 번호와 가장 가까운 빈 번호, 번호가 없던 선수(신인·FA)는 40번부터 남은 번호를 받는다.
export function assignNumbers(club) {
  const used = new Set();
  const waiting = [...club.hitters, ...club.pitchers].filter(p => {
    if (!p.number || used.has(p.number)) return true;
    used.add(p.number);
    return false;
  });
  const [low, high] = PLAYER_NUMBERS;
  const free = n => n >= low && n <= high && !used.has(n);
  for (const p of waiting) {
    let n = null;
    if (p.number) for (let d = 1; n === null && d <= high; d++) n = [p.number - d, p.number + d].find(free) ?? null;
    else for (let k = 40; n === null && k <= high; k++) if (free(k)) n = k;
    for (let k = low; n === null && k <= high; k++) if (free(k)) n = k;
    p.number = n ?? Math.max(high, ...used) + 1;
    used.add(p.number);
  }
}
