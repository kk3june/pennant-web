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
