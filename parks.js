const NEUTRAL_PARK = { name: '중립 구장', homeRuns: 100, extraBases: 100 };

// 구단 ID 순서. 100은 중립이며, 리그 전체 홈 일정에서 두 지수의 평균은 각각 100이다.
const PARKS = [
  { name: '한강 야구장', homeRuns: 116, extraBases: 92 },
  { name: '해오름 야구장', homeRuns: 82, extraBases: 112 },
  { name: '해안 야구장', homeRuns: 94, extraBases: 108 },
  { name: '한밭 숲 야구장', homeRuns: 110, extraBases: 102 },
  { name: '빛고을 야구장', homeRuns: 100, extraBases: 100 },
  { name: '달구벌 야구장', homeRuns: 120, extraBases: 94 },
  { name: '화성문 야구장', homeRuns: 92, extraBases: 96 },
  { name: '남해 야구장', homeRuns: 88, extraBases: 110 },
  { name: '북서울 야구장', homeRuns: 104, extraBases: 90 },
  { name: '태화강 야구장', homeRuns: 94, extraBases: 96 }
];

export const parkFor = clubId => PARKS[clubId] ?? NEUTRAL_PARK;
