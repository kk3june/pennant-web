// 경기 화면의 선수 그림: 동작 프레임을 이어 붙인 한 장(assets/match/sprites.webp, scripts/match-art.py)에서 칸을 골라 보여 준다.
// 상의와 모자 자리에는 구단 유니폼 색을 곱해 칠한다. 야구장은 홈 뒤에서 비스듬히 내려다본 그림이라,
// 평면 좌표(views/field.js의 수비 위치·경로)를 project로 그림 위 자리로 옮기고 멀수록 작게 그린다.
export const CELL = { w: 200, h: 184, ground: 176, stand: 150, count: 15 };
// 칸 번호. 투수 6(세트·다리 들기·팔 젖히기·릴리스·팔로스루·수비 자세), 타자 6(준비·다리 들기·스트라이드·임팩트·팔로스루·방망이 내림), 포수 3(미트 대기·포구·일어서 송구)
export const FRAMES = { pitch: 0, ready: 5, stance: 6, swing: 7, catcher: 12, catch: 13 };

// 평면 야구장(400×302, 홈 [200,254])의 좌표를 그림(400×300, 홈 [200,257]) 위 자리로 옮긴다.
// 평면도는 외야가 실제보다 얕게 그려져 있어 투영 변환이 맞지 않는다. 그래서 홈에서의 거리(r)와 가운데 선에서 벌어진 정도(u, 파울선이 ±1)로 옮긴다.
// 거리마다 그림에서 가운데 선의 y(CENTER), 파울선의 y(LINE_Y)와 x 벌어짐(LINE_X)을 표로 두고 그 사이를 잇는다.
const HOME = [200, 254], FOUL = Math.atan2(109, 83);
const CENTER = [[0, 257], [93, 176], [163, 142], [203, 120], [238, 104]]; // 홈, 마운드, 2루, 중견수 자리, 담장
const LINE_Y = [[0, 257], [137, 174], [233, 112]]; // 홈, 1·3루, 폴대
const LINE_X = [[0, 0], [137, 129], [233, 194]];

function along(table, r) {
  let i = table.findIndex(([at]) => at > r);
  if (i < 0) i = table.length - 1;
  i = Math.max(1, i);
  const [r0, v0] = table[i - 1], [r1, v1] = table[i];
  return v0 + (v1 - v0) * (r - r0) / (r1 - r0);
}

export function project([x, y]) {
  const dx = x - HOME[0], dy = HOME[1] - y;
  // 홈 뒤쪽과 타석 둘레는 그대로 넓혀 옮긴다.
  if (dy < 12) return [200 + dx * 1.3, 257 - dy * 1.6];
  const r = Math.hypot(dx, dy), u = Math.atan2(dx, dy) / FOUL;
  const center = along(CENTER, r);
  return [200 + u * along(LINE_X, r), Math.max(92, center + Math.min(1.3, u * u) * (along(LINE_Y, r) - center))];
}

// 경로 문자열(M·L·Q와 좌표 쌍)의 좌표를 모두 옮긴다.
export const projectPath = d => d.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (_, x, y) => project([Number(x), Number(y)]).map(v => v.toFixed(1)).join(' '));

// 그림 좌표 y에서 선 사람의 키(그림 단위). 홈(257)에서 44, 마운드(176)에서 30, 담장 앞에서 17쯤.
export const heightAt = y => Math.max(14, 44 - (257 - y) * 0.175);

// 한 번만 넣는 정의: 칸을 자르는 틀.
export const spriteDefs = `<clipPath id="spr-cell"><rect width="${CELL.w}" height="${CELL.h}"/></clipPath>`;

const sec = value => `${Math.max(0, value).toFixed(2)}s`;

// 칸 하나: 그림과 구단 색 칠.
function cell(frame, kit, style = '', hidden = false) {
  const x = -frame * CELL.w, width = CELL.w * CELL.count;
  const mask = part => `<mask id="spr-${part}-${frame}" maskUnits="userSpaceOnUse" x="0" y="0" width="${CELL.w}" height="${CELL.h}" style="mask-type:luminance"><image href="assets/match/sprites-${part}.webp" x="${x}" width="${width}" height="${CELL.h}"/></mask>`;
  const paint = (part, color) => `<rect width="${CELL.w}" height="${CELL.h}" fill="${color}" mask="url(#spr-${part}-${frame})" style="mix-blend-mode:multiply"/>`;
  return `<g class="spr-frame${hidden ? ' spr-hidden' : ''}" clip-path="url(#spr-cell)"${style ? ` style="${style}"` : ''}>${mask('jersey')}${mask('cap')}<image href="assets/match/sprites.webp" x="${x}" width="${width}" height="${CELL.h}"/>${paint('jersey', kit.jersey)}${paint('cap', kit.cap)}</g>`;
}

// 선수 한 명. at: 발이 닿는 그림 좌표, rest: 가만히 있을 때의 칸, flip: 좌우 뒤집기(왼손잡이).
// steps: 움직일 때의 [[칸, 시작(초)], …]. 마지막 칸은 그대로 남는다. 움직이지 않으면 rest 칸만 그린다.
export function sprite(at, kit, rest, { flip = false, steps = null, scale = null } = {}) {
  const k = (scale ?? heightAt(at[1])) / CELL.stand;
  let frames = cell(rest, kit);
  if (steps?.length) {
    frames = cell(rest, kit, `animation:spr-off 1ms ${sec(steps[0][1])} forwards`) + steps.map(([frame, start], i) => {
      const next = steps[i + 1];
      return cell(frame, kit, next ? `animation:spr-on ${sec(next[1] - start)} ${sec(start)} step-end` : `animation:spr-on 1ms ${sec(start)} forwards`, true);
    }).join('');
  }
  return `<g class="spr" transform="scale(${(flip ? -k : k).toFixed(3)} ${k.toFixed(3)}) translate(${-CELL.w / 2} ${-CELL.ground})">${frames}</g>`;
}

// 투구 동작: release초에 공을 놓는다.
export const pitchSteps = release => [[1, release * 0.1], [2, release * 0.6], [3, release], [4, release + 0.14], [5, release + 0.4]];
// 스윙: arrive초에 공이 닿는다.
export const swingSteps = arrive => [[7, arrive - 0.32], [8, arrive - 0.14], [9, arrive - 0.04], [10, arrive + 0.08]];
