// 숨은 계절 특성. 선수 약 3명 중 1명에게 있고, 선수 ID로 정해지므로 저장하지 않는다.
// 해당 시기에 타자는 정교·장타·선구안, 투수는 구위·제구가 shift만큼 오르내린다.
// 월 10은 포스트시즌이다.
export const TRAITS = {
  spring: { name: '봄에 강함', hint: '날이 풀리는 봄에 유독 컨디션이 좋습니다', shift: { 4: 6, 5: 6 } },
  summer: { name: '여름에 강함', hint: '더울수록 방망이와 공에 힘이 붙습니다', shift: { 7: 6, 8: 6 } },
  autumn: { name: '가을 사나이', hint: '시즌 막판과 큰 경기에서 집중력이 살아납니다', shift: { 9: 6, 10: 7 } },
  slowStarter: { name: '슬로 스타터', hint: '시즌 초반에는 몸이 덜 풀리지만 후반에 살아납니다', shift: { 4: -5, 5: -3, 8: 4, 9: 4 } },
  heatWeak: { name: '더위에 약함', hint: '한여름에 체력이 떨어집니다', shift: { 7: -6, 8: -6 } }
};
const ORDER = ['spring', 'summer', 'autumn', 'slowStarter', 'heatWeak'];

function hash(id) {
  let h = 2166136261;
  for (const ch of `trait:${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function traitOf(player) {
  if (!player) return null;
  const h = hash(player.id);
  if (h % 100 >= 35) return null;
  return ORDER[(h >>> 8) % ORDER.length];
}

export function traitShift(player, month) {
  const trait = traitOf(player);
  return trait && month ? TRAITS[trait].shift[month] ?? 0 : 0;
}
