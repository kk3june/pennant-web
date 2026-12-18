// 경기 화면의 선수 그림: 동작 프레임을 이어 붙인 한 장(assets/match/sprites.webp, scripts/match-art.py)에서 칸을 골라 보여 준다.
// 상의와 모자 자리에는 구단 유니폼 색을 곱해 칠한다. 야구장은 홈 뒤에서 비스듬히 내려다본 그림이라,
// 평면 좌표(views/field.js의 수비 위치·경로)를 project로 그림 위 자리로 옮기고 멀수록 작게 그린다.
export const CELL = { w: 200, h: 208, ground: 200, stand: 150, count: 37 };
// 칸 번호. 투수 0~5(세트·다리 들기·팔 젖히기·릴리스·팔로스루·수비 자세), 타자 6~11(준비·다리 들기·스트라이드·임팩트·팔로스루·방망이 내림),
// 포수 12~14(미트 대기·포구·일어서 송구), 주자 15~21(서기·리드·달리기 넷·슬라이딩), 수비수 22~28(서기·달리기 넷·땅볼 잡기·뜬공 잡기), 송구 29~32(서기·젖히기·놓기·마무리),
// 송구 받기 33~36(1루 스트레치·가슴 높이 포구·태그·공 들어 보이기)
export const FRAMES = {
  pitch: 0, ready: 5, stance: 6, catcher: 12, catch: 13, catcherUp: 14,
  stand: 15, lead: 16, run: [17, 18, 19, 20], slide: 21,
  fielder: 22, chase: [23, 24, 25, 26], grounder: 27, fly: 28, throw: [30, 31, 32],
  stretch: 33, receive: 34, tag: 35, show: 36
};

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

// 경로의 각 꼭짓점에서 필요한 키. 이동 거리 비율로 보간해 베이스를 돌아도 크기가 튀지 않는다.
export function routeDepth(route) {
  const points = [...route.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const distances = [0];
  points.slice(1).forEach((p, i) => distances.push(distances[i] + Math.hypot(p[0] - points[i][0], p[1] - points[i][1])));
  const total = distances.at(-1) || 1;
  return points.map((p, i) => ({ offset: distances[i] / total, height: heightAt(p[1]) }));
}

const sec = value => `${Math.max(0, value).toFixed(2)}s`;
const SHEET = CELL.w * CELL.count;

// 한 번만 넣는 정의: 칸을 자르는 틀과, 칸마다 상의·모자 자리를 가리는 틀.
const mask = (part, frame) => `<mask id="spr-${part}-${frame}" maskUnits="userSpaceOnUse" x="0" y="0" width="${CELL.w}" height="${CELL.h}" style="mask-type:luminance"><image href="assets/match/sprites-${part}.webp" x="${-frame * CELL.w}" width="${SHEET}" height="${CELL.h}"/></mask>`;
export const spriteDefs = `<clipPath id="spr-cell"><rect width="${CELL.w}" height="${CELL.h}"/></clipPath>${Array.from({ length: CELL.count }, (_, i) => mask('jersey', i) + mask('cap', i)).join('')}`;

// 칸 하나: 그림과 구단 색 칠.
function cell(frame, kit, style = '', hidden = false) {
  const paint = (part, color) => `<rect width="${CELL.w}" height="${CELL.h}" fill="${color}" mask="url(#spr-${part}-${frame})" style="mix-blend-mode:multiply"/>`;
  return `<g class="spr-frame${hidden ? ' spr-hidden' : ''}" clip-path="url(#spr-cell)"${style ? ` style="${style}"` : ''}><image href="assets/match/sprites.webp" x="${-frame * CELL.w}" width="${SHEET}" height="${CELL.h}"/>${paint('jersey', kit.jersey)}${paint('cap', kit.cap)}</g>`;
}

// 달리기 한 바퀴(네 칸)에 걸리는 시간(초). 배속과 상관없이 이 박자로 다리를 움직인다.
export const STRIDE = 0.36;

// 선수 한 명. at: 발이 닿는 그림 좌표, rest: 가만히 있을 때의 칸, flip: 좌우 뒤집기(왼손잡이, 왼쪽으로 달릴 때).
// acts: 움직임 목록(시간순). { frame, at }는 그 칸을 at초부터 다음 움직임까지(마지막이면 끝까지) 보여 주고,
// { cycle: [칸 넷], at, until }은 그 사이에 네 칸을 돌려 보여 준다. 움직임이 없으면 rest 칸만 그린다.
// flips: 그때마다 좌우를 뒤집는다(달리다 방향이 바뀔 때, 반대쪽으로 던질 때).
export function sprite(at, kit, rest, { flip = false, acts = [], flips = [], scale = null } = {}) {
  const k = (scale ?? heightAt(at[1])) / CELL.stand;
  let frames = cell(rest, kit);
  if (acts.length) {
    frames = cell(rest, kit, `animation:spr-off 1ms ${sec(acts[0].at)} forwards`) + acts.map((act, i) => {
      const next = acts[i + 1];
      if (act.cycle) {
        const count = Math.max(1, Math.ceil((act.until - act.at) / STRIDE));
        const cells = act.cycle.map((frame, n) => cell(frame, kit, `animation:spr-quarter ${STRIDE}s ${sec(act.at + n * STRIDE / 4)} step-end ${count}`, true)).join('');
        return `<g style="animation:spr-gone 1ms ${sec(act.until)} forwards">${cells}</g>`;
      }
      return cell(act.frame, kit, next ? `animation:spr-on ${sec(next.at - act.at)} ${sec(act.at)} step-end` : `animation:spr-on 1ms ${sec(act.at)} forwards`, true);
    }).join('');
  }
  frames = flips.reduce((inner, time) => `<g class="spr-flip" style="animation:spr-flip 1ms ${sec(time)} forwards">${inner}</g>`, frames);
  return `<g class="spr" transform="scale(${(flip ? -k : k).toFixed(3)} ${k.toFixed(3)}) translate(${-CELL.w / 2} ${-CELL.ground})">${frames}</g>`;
}

// 투구 동작: release초에 공을 놓는다. brief(4배속): 너무 빨라 깜빡이기만 하는 중간 칸을 빼고 핵심 자세만 보여 준다.
export const pitchActs = (release, brief = false) => [[1, release * 0.1], [2, release * 0.6], [3, release], [4, release + 0.14], [5, release + 0.4]]
  .filter(([frame]) => !brief || [1, 3, 5].includes(frame)).map(([frame, at]) => ({ frame, at }));
// 스윙: arrive초에 공이 닿는다.
export const swingActs = (arrive, brief = false) => [[7, arrive - 0.32], [8, arrive - 0.14], [9, arrive - 0.04], [10, arrive + 0.08]]
  .filter(([frame]) => !brief || [7, 9, 10].includes(frame)).map(([frame, at]) => ({ frame, at }));
// 송구: at초에 던지고 선 자세로 돌아온다.
export const throwActs = at => [{ frame: FRAMES.throw[0], at: at - 0.12 }, { frame: FRAMES.throw[1], at }, { frame: FRAMES.throw[2], at: at + 0.12 }, { frame: FRAMES.fielder, at: at + 0.5 }];

// 경로(그림 좌표 문자열)를 [시작, 걸리는 시간] 동안 달릴 때: 처음 방향과, 꺾이는 곳에서 방향이 바뀌는 때.
export function routeTurns(route, [start, duration]) {
  const points = [...route.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  const left = points.slice(1).map((p, i) => p[0] < points[i][0]);
  const flips = [];
  let run = 0;
  for (let i = 1; i < left.length; i++) {
    run += lengths[i - 1];
    if (left[i] !== left[i - 1]) flips.push(start + duration * run / total);
  }
  return { left: Boolean(left[0]), flips, endsLeft: Boolean(left.at(-1)) };
}
