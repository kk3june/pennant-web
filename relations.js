// 선수 사이의 관계: 멘토와 불화. 사기(morale.js)와 성장(training.js)에 영향을 준다.
// 멘토: 감독이 24세 이하 유망주에게 29세 이상 같은 쪽(타자·투수) 베테랑을 붙인다(멘토 한 명에 유망주 한 명).
//   멘토의 사기가 좋으면 성장이 빨라지고, 나쁘면 오히려 느려진다. 유망주의 사기는 멘토 쪽으로 조금씩 끌려간다.
//   저장: 유망주의 p.mentorId. CPU 구단은 시즌마다 자동으로 붙인다.
// 불화: 사이가 틀어진 두 선수. p.feud = { with: 상대 ID, games: 남은 경기, talked: 화해 면담을 했는지 }(두 선수 모두에게).
//   생기고 풀리는 규칙은 morale.js feudRound.
export const MENTOR = { minAge: 29, maxAge: 24, growth: 0.25, pull: 0.08 };
export const FEUD = { chance: 0.012, mood: 1.5, games: 40, max: 2, reconcile: 0.45, leaderHelp: 0.25 };

const playersOf = club => [...club.hitters, ...club.pitchers];
const side = p => (p.position ? 'hitter' : 'pitcher');
const mood = p => p.mood ?? 55;

export const canHaveMentor = p => p.age <= MENTOR.maxAge;

// 멘토가 될 수 있는 선수: 나이가 차고 같은 쪽이며 다른 유망주를 맡고 있지 않은 선수
export function mentorCandidates(club, mentee) {
  if (!canHaveMentor(mentee)) return [];
  const busy = new Set(playersOf(club).filter(p => p !== mentee && p.mentorId).map(p => p.mentorId));
  return playersOf(club).filter(p => p.age >= MENTOR.minAge && side(p) === side(mentee) && !busy.has(p.id));
}

export function mentorOf(club, p) {
  if (!p.mentorId) return null;
  const mentor = playersOf(club).find(m => m.id === p.mentorId);
  return mentor && mentor.age >= MENTOR.minAge && side(mentor) === side(p) && canHaveMentor(p) ? mentor : null;
}

export const menteeOf = (club, mentor) => playersOf(club).find(p => p.mentorId === mentor.id && mentorOf(club, p) === mentor) ?? null;

// 멘토를 붙이거나(mentorId) 뗀다(빈 값). 붙일 수 없는 선수면 false.
export function setMentor(club, mentee, mentorId) {
  if (!mentorId) { delete mentee.mentorId; return true; }
  if (!mentorCandidates(club, mentee).some(p => p.id === mentorId)) return false;
  mentee.mentorId = mentorId;
  return true;
}

// 멘토가 주는 성장 배수: 멘토 사기가 좋음(60 이상) 1.25, 보통 1.125, 나쁨(40 미만) 0.875.
export function mentorQuality(mentor) {
  const m = mood(mentor);
  return m >= 60 ? 1 : m >= 40 ? 0.5 : -0.5;
}
export function growthBoost(club, p) {
  const mentor = mentorOf(club, p);
  return mentor ? 1 + MENTOR.growth * mentorQuality(mentor) : 1;
}

// CPU 구단: 가장 어린 유망주부터, 사기가 좋은 베테랑을 붙인다.
export function autoMentors(club) {
  for (const p of playersOf(club)) if (p.mentorId && !mentorOf(club, p)) delete p.mentorId;
  const prospects = playersOf(club).filter(p => canHaveMentor(p) && !mentorOf(club, p)).sort((a, b) => a.age - b.age);
  for (const p of prospects) {
    const best = mentorCandidates(club, p).sort((a, b) => mood(b) - mood(a))[0];
    if (best) p.mentorId = best.id;
  }
}

export function feudOf(club, p) {
  if (!p.feud) return null;
  const other = playersOf(club).find(q => q.id === p.feud.with);
  return other?.feud?.with === p.id ? other : null;
}

export function startFeud(a, b, reason) {
  a.feud = { with: b.id, games: FEUD.games, reason };
  b.feud = { with: a.id, games: FEUD.games, reason };
}

export function endFeud(a, b) {
  delete a.feud;
  if (b) delete b.feud;
}

// 다른 구단으로 떠난 상대와의 관계는 정리한다.
export function cleanRelations(club) {
  for (const p of playersOf(club)) {
    if (p.mentorId && !mentorOf(club, p)) delete p.mentorId;
    if (p.feud && !feudOf(club, p)) delete p.feud;
  }
}
