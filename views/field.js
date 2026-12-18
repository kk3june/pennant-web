// 경기 화면의 야구장: 수비 위치, 유니폼, 투구·타구·주루 연출, 볼카운트 판.
import { TEAM_INFO } from '../data.js';
import { labels } from '../format.js';
import { PITCH_TYPES, fielderFor } from '../sim.js';
import { state, team } from '../store.js';
import { playerArt } from './card.js';
import { FRAMES, heightAt, pitchActs, project, projectPath, routeDepth, routeTurns, sprite, spriteDefs, swingActs, throwActs } from './sprite.js';

export const basesOnField = [[200, 254], [309, 171], [200, 91], [91, 171]];

export const fielders = {
  LF: [69, 96], CF: [200, 51], RF: [331, 96],
  '3B': [64, 144], SS: [154, 124], '2B': [246, 124], '1B': [336, 144],
  P: [200, 161], C: [200, 270]
};

export function defensivePlay(event) {
  const targets = {};
  const play = { targets, receivers: [], flight: '', relay: '' };
  if (!event) return play;
  const { outcome } = event;
  // 실책은 원래 아웃이 될 타구처럼 날아가되, 공을 놓쳐 송구가 없다.
  if (outcome === 'E') return { ...defensivePlay({ ...event, outcome: event.errorOn ?? 'GO' }), relay: '', receivers: [] };
  if ((outcome === 'SB' || outcome === 'CS') && event.base === 2) {
    targets['3B'] = [99, 165];
    targets.C = [196, 259];
    play.relay = 'M196 247 L99 165';
    play.receivers = ['3B'];
    return play;
  }
  if (outcome === 'SB' || outcome === 'CS') {
    targets.SS = [190, 91];
    targets['2B'] = [218, 78];
    targets.C = [207, 259];
    play.relay = 'M207 247 L190 81';
    play.receivers = ['SS'];
    return play;
  }
  if (['SAC', 'BH', 'BF'].includes(outcome)) {
    targets.P = [200, 218];
    targets['1B'] = [312, 172];
    targets['3B'] = [150, 206];
    play.flight = 'M200 247 L200 222';
    play.relay = outcome === 'BF' ? `M200 222 L${event.beforeBases[1] ? '91 171' : '309 171'}` : 'M200 222 L309 168';
    const receiver = outcome === 'BF' && event.beforeBases[1] ? '3B' : '1B';
    targets[receiver] = receiver === '3B' ? [96, 176] : [312, 172];
    play.receivers = [receiver];
    return play;
  }
  if (!['GO', 'DP', 'FO', 'SF', '1B', '2B', '3B', 'HR'].includes(outcome)) return play;

  const x = event.hitX ?? 200;
  if (outcome === 'GO' || outcome === 'DP') {
    const pickupX = Math.max(107, Math.min(281, x));
    const pickupY = 133 + Math.round(Math.abs(pickupX - 200) * .32);
    const position = fielderFor('GO', x);
    targets[position] = [pickupX, pickupY + 5];
    targets['1B'] = [314, 169];
    targets.P = [232, 183];
    play.flight = `M200 247 L${pickupX} ${pickupY}`;
    play.relay = outcome === 'DP' ? `M${pickupX} ${pickupY} L200 91 L314 158` : `M${pickupX} ${pickupY} L314 158`;
    if (outcome === 'DP') targets[position === '2B' ? 'SS' : '2B'] = [200, 97];
    play.receivers = outcome === 'DP' ? [position === '2B' ? 'SS' : '2B', '1B'] : ['1B'];
    return play;
  }

  const wall = 16 + Math.round((x - 200) ** 2 / 364);
  const depth = outcome === '1B' ? 55 : outcome === 'FO' || outcome === 'SF' ? 20 + (event.hitY ?? 80) % 36 : 12;
  const y = Math.min(121, wall + depth);
  const outfielder = fielderFor('FO', x);
  targets[outfielder] = [x, y + 12];
  const backup = outfielder === 'CF' ? (x < 200 ? 'LF' : 'RF') : 'CF';
  const [startX, startY] = fielders[backup];
  targets[backup] = [Math.round((startX * 2 + x) / 3), startY - 6];
  if (outcome !== 'HR') targets[x < 200 ? 'SS' : '2B'] = [x < 200 ? 180 : 220, 106];
  const endY = outcome === 'HR' ? wall - 9 : y;
  play.flight = `M200 247 Q200 ${endY - 35} ${x} ${endY}`;
  if (outcome === 'SF' || event.note?.includes('홈에서 아웃')) { play.relay = `M${x} ${y} L200 247`; play.receivers = ['C']; }
  else if (event.note?.includes('3루에서 아웃')) { play.relay = `M${x} ${y} L91 171`; targets['3B'] = [96, 176]; play.receivers = ['3B']; }
  // 안타는 외야수가 공을 잡아 내야로 돌려 던지며 끝난다(단타는 2루, 장타는 3루 쪽).
  else if (['1B', '2B', '3B'].includes(outcome)) {
    play.relay = outcome === '1B' ? `M${x} ${y} L200 101` : `M${x} ${y} L99 165`;
    const receiver = outcome === '1B' ? (x < 200 ? '2B' : 'SS') : '3B';
    targets[receiver] = outcome === '1B' ? [200, 107] : [99, 171];
    play.receivers = [receiver];
  }
  return play;
}

// 결과 장면 시간표(초, 1배속): 투구 → 타격 → 타구 비행 → 수비·송구 → 주루.
// 주자는 베이스 하나에 base초가 걸려서, 단타·2루타·홈런과 주자 득점이 길이로 구분된다.
// 땅볼은 공을 잡아 던지는 시간(flight + throw)이 타자가 1루까지 뛰는 시간보다 조금 짧아 한 발 차이로 아웃된다.
// windup: 투수가 공을 놓기까지의 동작 시간.
export const PLAY_TIME = { base: 0.85, throw: 0.35, transfer: 0.12, hold: 1.1, homer: 0.6, windup: 0.45 };
const FLIGHT = { GO: 0.55, DP: 0.55, SAC: 0.4, BH: 0.4, BF: 0.4, FO: 1.3, SF: 1.3, '1B': 0.8, '2B': 1.1, '3B': 1.25, HR: 1.6 };
// 주자 시간표를 쓰는 결과(도루는 따로 짧은 연출을 쓴다)
const TIMED = new Set(['1B', '2B', '3B', 'HR', 'GO', 'DP', 'FO', 'SF', 'SAC', 'BH', 'BF', 'E', 'BB', 'IBB', 'HBP']);

const pitchSeconds = (event, index, slow = true) => {
  const [, speed] = event?.pitchTypes?.[index] ?? ['FF', 145];
  return (slow ? 0.55 : 0.24) * 145 / speed;
};

// 이 장면에서 뛰는 주자: [시작 베이스, 도착 베이스](0 홈, 4 득점). 땅볼 아웃의 타자 주자는 1루까지 뛰다 아웃된다.
function scoringBases(event) {
  // 기록 계산과 같이 앞선 주자부터 실제 득점 수만큼만 선택한다.
  return [3, 2, 1].filter(base => {
    const id = event.beforeBases?.[base - 1];
    return id && !event.bases?.includes(id);
  }).slice(0, event.runs ?? 0);
}

export function runnerLegs(event) {
  const before = event.beforeBases ?? [];
  const bases = event.bases ?? [];
  const legs = [];
  bases.forEach((id, i) => {
    if (!id) return;
    const from = before.indexOf(id) + 1;
    if (from < i + 1) legs.push([from, i + 1]);
  });
  for (const base of scoringBases(event)) legs.push([base, 4]);
  if (event.outcome === 'HR') legs.push([0, 4]);
  if (['GO', 'DP', 'SAC'].includes(event.outcome)) legs.push([0, 1]);
  return legs;
}

// 송구에 잡힌 주자: { from, to }(베이스 번호, 4는 홈). 단타에 2루 주자가 홈에서, 1루 주자가 3루에서,
// 2루타에 1루 주자가 홈에서, 희생플라이 때 3루 주자가 홈에서 잡힌다.
export function thrownOut(event) {
  const note = event?.note ?? '';
  if (note.includes('3루에서 아웃')) return { from: 1, to: 3 };
  if (!note.includes('홈에서 아웃')) return null;
  return { from: event.outcome === '2B' ? 1 : event.outcome === 'SF' ? 3 : 2, to: 4 };
}

export function playTimeline(event) {
  if (!event || !TIMED.has(event.outcome)) return null;
  const kind = event.outcome === 'E' ? (event.errorOn ?? 'GO') : event.outcome;
  const contact = PLAY_TIME.windup + (event.pitchTypes ? pitchSeconds(event, event.pitchTypes.length - 1) : 0.55);
  const flight = FLIGHT[kind] ?? 0;
  const landed = contact + flight;
  // 희생플라이는 공을 잡은 뒤 태그업, 나머지는 타격 직후 출발
  const runStart = kind === 'SF' ? landed : contact + 0.1;
  const legs = runnerLegs(event);
  const caught = thrownOut(event);
  const runEnd = Math.max(0, ...[...legs, ...(caught ? [[caught.from, caught.to]] : [])].map(([from, to]) => runStart + (to - from) * PLAY_TIME.base));
  const scoreAt = Math.min(Infinity, ...legs.filter(([, to]) => to === 4).map(([from]) => runStart + (4 - from) * PLAY_TIME.base));
  const { relay } = defensivePlay(event);
  const throwTime = kind === 'DP' ? PLAY_TIME.throw * 2 + PLAY_TIME.transfer : PLAY_TIME.throw;
  const throwEnd = relay ? landed + throwTime : 0;
  const end = Math.max(landed, runEnd, throwEnd);
  return { contact, flight, landed, runStart, throwTime, end, scoreAt: Number.isFinite(scoreAt) ? scoreAt : null };
}

// 결과 장면이 끝나고 다음 장면으로 넘어가기까지(밀리초, 1배속). 시간표가 없는 결과는 null.
export function playHoldMs(event) {
  const t = playTimeline(event);
  if (!t) return null;
  return Math.round((t.end + PLAY_TIME.hold + (event.outcome === 'HR' ? PLAY_TIME.homer : 0)) * 1000);
}

const sec = value => `${value.toFixed(2)}s`;

// 구단마다 고유 유니폼을 입는다. 두 팀 상의 색이 비슷하면 원정팀만 보조 유니폼으로 갈아입는다.
export function colorDistance(a, b) {
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export function uniform(teamId, game) {
  const club = team(teamId);
  const kit = club.kit ?? TEAM_INFO[teamId].kit;
  if (!game || teamId === game.homeId) return kit;
  const home = team(game.homeId).kit ?? TEAM_INFO[game.homeId].kit;
  return colorDistance(kit.jersey, home.jersey) < 110 ? (club.alt ?? TEAM_INFO[teamId].alt) : kit;
}

// 타자·포수·투수는 그림에 그려진 타석·포수석·마운드에 맞춰 세운다(그림 좌표).
const SPOT = { batter: [178, 263], batterLeft: [222, 263], catcher: [200, 284], pitcher: [200, 178] };

const RUNNERS = ['runner', 'scoring-runner', 'caught-runner', 'out-runner'];
// 경로를 달리는 시간을 정하지 않았을 때(도루 등)의 [시작, 걸리는 시간]: 주자, 베이스를 덮으러 가는 수비수.
const ROUTE_TIME = [0.21, 0.63], COVER_TIME = [0.05, 0.47];
const SLIDE = 0.28;
// 4배속에서는 동작의 중간 칸을 뺀다.
const brief = () => state.speed >= 4;
const NAMED = ['pitcher', 'batter', 'runner'];

// 선수 한 명을 야구장에 그린다. x, y와 path는 평면 좌표이고, 그림 위 자리로 옮겨 멀수록 작게 그린다.
// kit: 유니폼 색 묶음, 또는 구단 번호(그 구단의 기본 유니폼). role: pitcher·catcher·batter·fielder와 주자(RUNNERS).
// timing: 경로를 달리는 [시작, 걸리는 시간](초). player: 그 자리 선수(투수·타자가 왼손잡이면 좌우를 뒤집는다).
// motion: { pitch: 공을 놓는 때 } | { swing: 공이 닿는 때, exit: 타석을 떠나는 때 } | { catch: 공을 받는 때 } | { rise: 포수가 일어나 던지는 때 }
//   | { slide: 주자가 슬라이딩으로 들어감 } | { field: 'grounder'|'fly', throwAt, throwLeft }(달려가 공을 잡고 던짐)
//   | { after: [{ frame, at }], turnAt: [초] }(송구를 받는 동작 등 그 뒤의 동작과 좌우를 돌리는 때). 없으면 서 있거나 달리기만 한다.
export function playerSprite(x, y, kit, role, path = '', timing = null, player = null, motion = null) {
  if (typeof kit === 'number') kit = uniform(kit);
  const lefty = player?.hand === 'left';
  const route = path && role !== 'catcher' ? projectPath(path) : '';
  const end = route ? route.split(/[A-Z]/).at(-1).trim().split(' ').map(Number) : null;
  const at = end ?? SPOT[role === 'batter' && lefty ? 'batterLeft' : role] ?? project([x, y]);
  const [start, duration] = timing ?? (RUNNERS.includes(role) ? ROUTE_TIME : COVER_TIME);
  // 잡힌 주자는 달리기(run-bases)와 퇴장(caught-exit) 두 애니메이션의 시간을 따로 준다: 판정 0.6초 뒤에 사라진다.
  const timingCss = motion?.caught ? `animation-delay:${sec(start)},${sec((motion.caughtAt ?? start + duration) + 0.6)};animation-duration:${sec(duration)},.4s` : `animation-delay:${sec(start)};animation-duration:${sec(duration)}`;
  const position = route ? `class="sprite-route" style="offset-path:path('${route}');${timingCss}"` : `transform="translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})"`;
  let rest = FRAMES.ready, acts = [], flips = [], flip = false;
  if (role === 'pitcher') { rest = FRAMES.pitch; flip = lefty; if (motion?.pitch != null) acts = pitchActs(motion.pitch, brief()); }
  if (role === 'batter') { rest = FRAMES.stance; flip = lefty; if (motion?.swing != null) acts = swingActs(motion.swing, brief()); }
  if (role === 'catcher') { rest = FRAMES.catcher; if (motion?.catch != null) acts = [{ frame: FRAMES.catch, at: motion.catch }]; if (motion?.rise != null) acts = [{ frame: FRAMES.catcherUp, at: motion.rise }]; }
  if (RUNNERS.includes(role)) rest = FRAMES.lead;
  if (route) {
    const turns = routeTurns(route, [start, duration]);
    const arrive = start + duration;
    flips = turns.flips;
    if (role === 'pitcher') flips = [start, ...flips].slice(turns.left === lefty ? 1 : 0);
    else flip = turns.left;
    if (RUNNERS.includes(role)) {
      acts = motion?.slide
        ? [{ cycle: FRAMES.run, at: start, until: arrive - SLIDE }, { frame: FRAMES.slide, at: arrive - SLIDE }, { frame: FRAMES.stand, at: arrive + 0.35 }]
        : [{ cycle: FRAMES.run, at: start, until: arrive }, { frame: FRAMES.stand, at: arrive }];
    } else {
      acts = [...acts, { cycle: FRAMES.chase, at: start, until: arrive }, { frame: FRAMES[motion?.field] ?? FRAMES.fielder, at: arrive }];
      if (motion?.throwAt != null) {
        const time = Math.max(arrive + PLAY_TIME.transfer, motion.throwAt);
        acts.push(...throwActs(time));
        if (motion.throwLeft !== turns.endsLeft) flips = [...flips, time - 0.12];
      }
    }
  }
  if (motion?.after?.length) acts = [...acts, ...motion.after].sort((a, b) => a.at - b.at);
  if (motion?.turnAt?.length) flips = [...flips, ...motion.turnAt].sort((a, b) => a - b);
  const h = heightAt(at[1]);
  const depth = route ? routeDepth(route) : [];
  const depthName = `spr-depth-${route.replace(/[^\d]/g, '-')}`;
  const depthStyle = route ? `<style>@keyframes ${depthName}{${depth.map(p => `${(p.offset * 100).toFixed(3)}%{scale:${(p.height / h).toFixed(4)}}`).join('')}}</style>` : '';
  const leaving = motion?.caught ? ' caught-exit' : RUNNERS.slice(1).includes(role) ? ' runner-exit' : '';
  const gone = motion?.exit != null ? ` style="animation:spr-gone 1ms ${sec(motion.exit)} forwards"` : '';
  // 홈에서 출발하는 타자 주자는 달리기 시작할 때 나타난다(그 전에는 타석의 타자가 보인다).
  const enter = motion?.enter ? ` style="animation:spr-enter 1ms ${sec(start)} both"` : '';
  const name = player && NAMED.includes(role) ? `<text class="spr-name" y="${(-h - 2.5).toFixed(1)}" text-anchor="middle">${player.name}</text>` : '';
  return `<g data-role="${role}" data-y="${at[1].toFixed(1)}" ${position}${gone}>
    ${depthStyle}<g class="spr-depth"${route ? ` style="transform-origin:0 0;animation:${depthName} ${sec(duration)} ${sec(start)} linear both"` : ''}>
    <ellipse rx="${(h * .3).toFixed(1)}" ry="${(h * .09).toFixed(1)}" fill="#0b1a14" opacity=".45"${enter}/>
    <g class="spr-body${leaving}"${enter}>${sprite(at, kit, rest, { flip, acts, flips })}${name}</g></g></g>`;
}

// 선수들을 먼 쪽부터 그려 가까운 선수가 앞에 오게 한다.
const byDepth = list => list.filter(Boolean).sort((a, b) => Number(a.match(/data-y="([\d.]+)"/)[1]) - Number(b.match(/data-y="([\d.]+)"/)[1])).join('');

// 그 구단에서 선수 ID로 선수를 찾는다(없으면 null → 도트 그림).
function who(teamId, id) {
  if (!id) return null;
  const club = team(teamId);
  return club ? [...club.hitters, ...club.pitchers].find(p => p.id === id) ?? null : null;
}

const nextBatterId = (game, teamId) => game.lineups?.[teamId]?.[(game.cursor?.[teamId] ?? 0) % 9];

export function runnerPath(from, to) {
  const points = basesOnField.concat([basesOnField[0]]).slice(from, to + 1);
  return points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
}

// 홈팀 색 담장 판(그림의 회색 판 자리)과 전광판의 점수.
const BOARD = { x: 167.5, y: 50, w: 65, h: 28 }, PANELS = [[73.5, 88.7, 36.5, 11.3], [290, 88.7, 36.5, 11.3]];
export function fieldGround(game = null, score = null, inning = '') {
  const home = game && team(game.homeId), away = game && team(game.awayId);
  const panels = home ? PANELS.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".6" fill="${home.color}"/>`).join('') : '';
  const row = (club, y) => `<text class="board-team" x="${BOARD.x + 5}" y="${y}">${club.short}</text><text class="board-score" x="${BOARD.x + BOARD.w - 5}" y="${y}" text-anchor="end">${score?.[club.id] ?? 0}</text>`;
  const board = home ? `<rect x="${BOARD.x}" y="${BOARD.y}" width="${BOARD.w}" height="${BOARD.h}" fill="#08121a"/><text class="board-inning" x="${BOARD.x + BOARD.w / 2}" y="${BOARD.y + 7}" text-anchor="middle">${inning}</text>${row(away, BOARD.y + 16.5)}${row(home, BOARD.y + 25)}` : '';
  return `<defs>${spriteDefs}</defs><image href="assets/match/field.webp" width="400" height="300" preserveAspectRatio="none"/>${panels}${board}`;
}

// 카메라: 투구 때는 홈플레이트 쪽으로 다가가고(zoom), 타구가 나오면 공이 떨어지는 곳과 주자가 뛰는 곳이 함께 들어오게 움직인다(cam-out).
// 2배속부터는 움직이지 않는 넓은 구도(wide: 내야가 크게, 외야수까지 들어오게)로 둔다.
const cameraOn = () => !(state.speed >= 2);
const CAMERA = { max: 1.9, margin: 60 };

// 그림 좌표의 점들이 모두 들어오는 구도: .cam에 넣을 CSS 변수(--s 배율, --tx·--ty 이동).
export function cameraFrame(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) - CAMERA.margin, Math.max(...xs) + CAMERA.margin, Math.min(...ys) - CAMERA.margin, Math.max(...ys) + CAMERA.margin * .6];
  const s = Math.max(1, Math.min(CAMERA.max, 400 / (x1 - x0), 300 / (y1 - y0)));
  const shift = (center, size) => Math.max(1 - s, Math.min(0, .5 - center / size * s)) * 100;
  return `--s:${s.toFixed(2)};--tx:${shift((x0 + x1) / 2, 400).toFixed(1)}%;--ty:${shift((y0 + y1) / 2, 300).toFixed(1)}%`;
}

// 볼카운트: n번째 공까지 던진 뒤의 볼·스트라이크. 2스트라이크 이후 파울은 세지 않는다.
export function countAfter(pitches, n = pitches?.length ?? 0) {
  let balls = 0, strikes = 0;
  for (const code of [...(pitches ?? '')].slice(0, n)) {
    if (code === 'B') balls++;
    if (code === 'C' || code === 'S' || (code === 'F' && strikes < 2)) strikes++;
  }
  return { balls, strikes };
}

// 볼카운트 판과 출루 상태. runners: [{ base: 1~3, player }] — 주자가 있는 베이스를 다이아몬드에 밝히고,
// 넓은 화면에서는 아래에 주자 이름과 주력을 보여 준다(확대 구도에서는 베이스가 화면 밖에 있을 수 있다).
export function countBoard(balls, strikes, outs, runners = []) {
  const lamps = (n, max) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const on = base => runners.some(r => r.base === base);
  const bag = (base, x, y) => `<rect class="${on(base) ? 'on' : ''}" x="${x - 5}" y="${y - 5}" width="10" height="10" rx="1.5" transform="rotate(45 ${x} ${y})"/>`;
  const where = runners.length ? runners.map(r => `${r.base}루 ${r.player?.name ?? '주자'}`).join(', ') : '주자 없음';
  return `<div class="count-board" role="img" aria-label="${Math.min(balls, 4)}볼 ${Math.min(strikes, 3)}스트라이크 ${outs}아웃, ${where}">
    <div class="count-row"><div class="count-lamps"><span class="count-b"><b>B</b>${lamps(Math.min(balls, 3), 3)}</span><span class="count-s"><b>S</b>${lamps(Math.min(strikes, 2), 2)}</span><span class="count-o"><b>O</b>${lamps(Math.min(outs, 2), 2)}</span></div>
    <svg class="base-diamond" viewBox="0 0 40 34" aria-hidden="true">${bag(2, 20, 8)}${bag(3, 8, 20)}${bag(1, 32, 20)}</svg></div>
    ${runners.length ? `<ol class="base-runners">${runners.map(r => `<li><b>${r.base}루</b><span>${r.player?.name ?? '주자'}</span>${r.player?.speed ? `<small>주력 ${r.player.speed}</small>` : ''}</li>`).join('')}</ol>` : ''}
  </div>`;
}

// 출루 상태: bases(1·2·3루 선수 ID)를 countBoard에 넘길 주자 목록으로. 3루부터 위에 둔다.
function runnersOn(teamId, bases) {
  return (bases ?? []).map((id, i) => (id ? { base: i + 1, player: who(teamId, id) } : null)).filter(Boolean).reverse();
}

// 구종별 공 궤적(그림 좌표): 투수의 손(마운드 위)에서 포수 미트까지. [놓는 곳, 조절점, 미트].
// 타자는 홈플레이트 옆(우타자 왼쪽, 좌타자 오른쪽)에 서므로, 공은 홈플레이트 위를 지나도록 옆으로는 조금만 휘고 주로 아래로 떨어진다.
// 슬라이더·커터는 투수 글러브 쪽(우투수면 오른쪽)으로, 체인지업은 팔 쪽으로 살짝, 커브·포크는 크게 떨어진다. 좌투수는 좌우가 반대다.
export const PITCH_PATHS = {
  FF: [[204, 160], [202, 205], [201, 262]],
  FC: [[204, 160], [202, 214], [206, 262]],
  SL: [[204, 160], [201, 212], [209, 264]],
  CU: [[204, 156], [201, 186], [201, 268]],
  CH: [[204, 160], [202, 214], [198, 265]],
  FS: [[204, 160], [202, 228], [201, 268]]
};

export function pitchPath(type = 'FF', lefty = false) {
  const flip = ([x, y]) => [(lefty ? 400 - x : x).toFixed(1), y];
  const [a, b, c] = (PITCH_PATHS[type] ?? PITCH_PATHS.FF).map(flip);
  return `M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`;
}

// 야구공: 흰 공에 붉은 실밥 두 줄. 날아가는 동안 실밥이 돈다.
export function ballShape(kind, style, r = 2.4) {
  const k = r / 2.4;
  return `<g class="field-ball ${kind}" style="${style}"><g class="ball-size"><g transform="scale(${k.toFixed(2)})"><g class="ball-spin"><circle r="2.4" class="ball-body"/><path d="M-1.5-1.8Q-.5 0-1.5 1.8M1.5-1.8Q.5 0 1.5 1.8" class="ball-seam"/></g></g></g></g>`;
}

// 공이 날아가는 시간: 145km 기준 0.42초, 느린 공일수록 길다. 카메라 쪽으로 다가올수록 커진다.
export function pitchBall(event, index, slow = true) {
  const [type, speed] = event?.pitchTypes?.[index] ?? ['FF', 145];
  const lefty = team(event.defenseId)?.pitchers.find(p => p.id === event.pitcherId)?.hand === 'left';
  const duration = ((slow ? 0.55 : 0.24) * 145 / speed).toFixed(2);
  return ballShape('ball-pitch', `offset-path:path('${pitchPath(type, lefty)}');animation-duration:${duration}s;animation-delay:${PLAY_TIME.windup}s`, 2);
}

// 던지는 순간 띄우는 구종·구속 표시. 다음 공까지 남아 있어 읽을 시간이 충분하다.
export function pitchTag(event, index, animate) {
  const [type, speed] = event?.pitchTypes?.[index] ?? [];
  if (!type) return '';
  return `<span aria-hidden="true" class="pitch-tag ${animate ? 'pitch-tag-pop' : ''}" data-type="${type}"><b>${PITCH_TYPES[type].name}</b> ${speed}km</span>`;
}

export function pitchText(event, index) {
  const [type, speed] = event?.pitchTypes?.[index] ?? [];
  return type ? `${PITCH_TYPES[type].name} ${speed}km` : '';
}

// 타석 도중 한 구를 보여 주는 장면. 결과가 나오기 전이므로 주자·아웃은 타석 시작 때 그대로다.
export function renderPitchField(game, event, shown, animate) {
  const code = event.pitches[shown - 1];
  const attack = uniform(event.offenseId, game);
  const defense = uniform(event.defenseId, game);
  const bases = event.beforeBases;
  const [, speed] = event.pitchTypes?.[shown - 1] ?? ['FF', 145];
  const arrive = PLAY_TIME.windup + 0.55 * 145 / speed;
  const swung = code === 'S' || code === 'F';
  const runners = bases.map((id, i) => id ? playerSprite(...basesOnField[i + 1], attack, 'runner', '', null, who(event.offenseId, id)) : '');
  const defenders = Object.entries(fielders).map(([position, [x, y]]) => playerSprite(x, y, defense, position === 'P' ? 'pitcher' : position === 'C' ? 'catcher' : 'fielder', '', null,
    who(event.defenseId, position === 'P' ? event.pitcherId : game.defense?.[event.defenseId]?.[position]),
    !animate ? null : position === 'P' ? { pitch: PLAY_TIME.windup } : position === 'C' && code !== 'F' ? { catch: arrive } : null));
  const batter = playerSprite(172, 250, attack, 'batter', '', null, who(event.offenseId, event.batterId), animate && swung ? { swing: arrive } : null);
  const foul = code === 'F' ? projectPath(shown % 2 ? 'M200 247 Q130 215 40 196' : 'M200 247 Q270 215 360 196') : '';
  const { balls, strikes } = countAfter(event.pitches, shown);
  const caption = `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.beforeOuts}아웃`;
  const camera = cameraOn() ? ` zoom${animate && shown === 1 ? ' cam-in' : ''}` : ' wide';
  const cues = animate ? `${swung && code === 'F' ? 'crack' : 'mitt'}@${arrive.toFixed(2)}` : '';
  return `<div class="field" data-view="pitch" data-play="pitch-${code}" data-replay="${game.events.length}-${shown}"${cues ? ` data-sfx="${cues}"` : ''}>
    <div class="cam${camera}"><svg viewBox="0 0 400 300" role="img" aria-label="${caption}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}">
      ${fieldGround(game, event.beforeScore, `${event.inning}회${event.half === 'top' ? '초' : '말'}`)}
      ${byDepth([...defenders, batter, ...runners])}
      ${animate ? pitchBall(event, shown - 1) : ''}
      ${animate && foul ? `<path class="ball-trail foul-trail" d="${foul}" style="animation-delay:${sec(arrive)}"/>${ballShape('ball-foul', `offset-path:path('${foul}');animation-delay:${sec(arrive)}`)}` : ''}
    </svg></div>
    ${countBoard(balls, strikes, event.beforeOuts, runnersOn(event.offenseId, event.beforeBases))}
    <div class="field-caption">${caption}</div>
    ${pitchTag(event, shown - 1, animate)}
    <strong aria-hidden="true" class="field-result ${animate ? 'field-result-pop' : ''}" data-outcome="pitch-${code}"${animate ? ` style="animation-delay:${sec(arrive + 0.07)}"` : ''}>${shown}구 ${PITCH_LABELS[code]}</strong>
  </div>`;
}

// 타구 궤적(그림 좌표). 땅볼은 땅을 따라 곧게, 뜬 타구는 공이 포물선을 그리고 그림자가 땅을 따라간다. 높이는 결과마다 다르다.
const LOFT = { FO: 70, SF: 70, HR: 95, '3B': 50, '2B': 45, '1B': 16 };
function ballFlight(kind, flat) {
  const height = LOFT[kind];
  if (!height) return { arc: projectPath(flat), ground: '' };
  const points = [...flat.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const [from, to] = [project(points[0]), project(points.at(-1))];
  const control = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - height * 2];
  const pt = p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  return { arc: `M${pt(from)} Q${pt(control)} ${pt(to)}`, ground: `M${pt(from)} L${pt(to)}` };
}

// 송구 구간마다 출발·도착(평면 좌표), 릴리스·도착 시각. 병살은 포구 후 바꿔 쥐는 시간을 둔다.
export function relayThrows(event, flat, start, duration) {
  if (!flat) return [];
  const points = [...flat.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const screen = points.map(project);
  const lengths = screen.slice(1).map((p, i) => Math.hypot(p[0] - screen[i][0], p[1] - screen[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  const transfer = event?.outcome === 'DP' ? PLAY_TIME.transfer : 0;
  const flightTime = duration - transfer * (lengths.length - 1);
  let run = 0;
  return points.slice(1).map((to, i) => {
    const release = start + flightTime * run / total + i * transfer;
    run += lengths[i];
    return { from: points[i], to, start: release, at: start + flightTime * run / total + i * transfer };
  });
}

// 판정이 갈리는 곳: { point(평면 좌표), at(초), safe, tag(태그 플레이), close(슬로모션) }.
// 땅볼·병살은 1루(병살은 2루도)에서 아웃, 도루는 베이스에서 세이프·아웃, 홈 송구 아웃.
export function closeCalls(event, throws, t) {
  if (!event) return [];
  const { outcome } = event;
  if (outcome === 'SB' || outcome === 'CS') {
    const at = ROUTE_TIME[0] + ROUTE_TIME[1];
    return [{ point: basesOnField[event.base + 1], at, safe: outcome === 'SB', tag: true, close: true }];
  }
  if (!t) return [];
  const caught = thrownOut(event);
  if (caught && throws.length) {
    // 공이 먼저 와 기다리던 수비수가 주자가 닿을 때 태그한다.
    const reach = t.runStart + (caught.to - caught.from) * PLAY_TIME.base;
    return [{ point: basesOnField[caught.to % 4], at: Math.max(throws.at(-1).at, reach - 0.05), safe: false, tag: true, close: true }];
  }
  if (outcome === 'DP' && throws.length === 2) return throws.map(leg => ({ point: leg.to, at: leg.at, safe: false }));
  if (['GO', 'SAC'].includes(outcome) && throws.length) return [{ point: throws.at(-1).to, at: throws.at(-1).at, safe: false }];
  return [];
}

// 슬로모션 구간 [시작, 끝](1배속 초): 아슬아슬한 판정 직전부터 판정 직후까지. 없으면 null.
export const SLOW = { rate: 0.3, before: 0.45, after: 0.15 };
export function slowWindow(event, calls = closeCalls(event, relayThrows(event, defensivePlay(event).relay, 0.32, 0.39), playTimeline(event))) {
  const call = calls.find(c => c.close);
  return call ? [Math.max(0, call.at - SLOW.before), call.at + SLOW.after] : null;
}
// 슬로모션이 늘리는 시간(밀리초, 1배속). 2배속부터는 슬로모션을 하지 않는다.
export function slowExtraMs(event) {
  if (!cameraOn()) return 0;
  const t = playTimeline(event);
  const { relay } = defensivePlay(event);
  const throws = relayThrows(event, relay, (event.outcome === 'SB' || event.outcome === 'CS') ? 0.32 : t?.landed ?? 0, (event.outcome === 'SB' || event.outcome === 'CS') ? 0.39 : t?.throwTime ?? 0);
  const window = slowWindow(event, closeCalls(event, throws, t));
  return window ? Math.round((window[1] - window[0]) * (1 / SLOW.rate - 1) * 1000) : 0;
}

// 판정 도장: 베이스 위에 SAFE·OUT이 찍힌다.
function stamp(call) {
  const [x, y] = project(call.point);
  return `<g class="call-stamp ${call.safe ? 'safe' : 'out'}" transform="translate(${x.toFixed(1)} ${(y - heightAt(y) - 10).toFixed(1)})" style="--at:${sec(call.at)}"><g class="call-pop"><rect x="-17" y="-7" width="34" height="13" rx="2"/><text y="3.5" text-anchor="middle">${call.safe ? 'SAFE' : 'OUT'}</text></g></g>`;
}

export function renderField(game, event, animate) {
  const bases = event?.bases ?? game.bases;
  const offenseId = event?.offenseId ?? (game.half === 'top' ? game.awayId : game.homeId);
  const defenseId = offenseId === game.homeId ? game.awayId : game.homeId;
  const attackColor = team(offenseId).color;
  const attack = uniform(offenseId, game);
  const defense = uniform(defenseId, game);
  const isSteal = event?.outcome === 'SB' || event?.outcome === 'CS';
  const inPlay = ['1B', '2B', '3B', 'HR', 'GO', 'DP', 'FO', 'SF', 'SAC', 'BH', 'BF', 'E'].includes(event?.outcome);
  const hit = ['1B', '2B', '3B', 'HR', 'BH', 'BF', 'E'].includes(event?.outcome);
  const moving = animate && event;
  const groundOut = moving && ['GO', 'DP', 'SAC'].includes(event.outcome);
  const before = event?.beforeBases ?? [];
  const t = moving ? playTimeline(event) : null;
  const run = (from, to) => (t ? [t.runStart, (to - from) * PLAY_TIME.base] : null);
  // 공이 홈에 닿는 때(시간표가 없는 삼진·볼넷도 투구는 보여 준다)
  const arrive = t ? t.contact : PLAY_TIME.windup + pitchSeconds(event, (event?.pitchTypes?.length ?? 1) - 1, false);
  const runners = bases.map((id, i) => {
    if (!id) return '';
    const previous = before.indexOf(id) + 1;
    const base = i + 1;
    const runs = moving && previous < base;
    return playerSprite(...basesOnField[base], attack, 'runner', runs ? runnerPath(previous, base) : '', runs ? run(previous, base) : null, who(offenseId, id), runs ? { slide: base > 1, enter: previous === 0 } : null);
  });
  const scoring = moving ? scoringBases(event).map(base =>
    playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(base, 4), run(base, 4), who(offenseId, before[base - 1]), { slide: true })) : [];
  const extraRunner = moving && event.outcome === 'HR'
    ? playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(0, 4), run(0, 4), who(offenseId, event.batterId), { enter: true })
    : moving && event.outcome === 'CS'
      ? playerSprite(...basesOnField[event.base + 1], attack, 'caught-runner', runnerPath(event.base, event.base + 1), null, team(offenseId).hitters.find(p => p.name === event.runnerName) ?? null, { slide: true, caught: true, caughtAt: ROUTE_TIME[0] + ROUTE_TIME[1] }) : '';
  const { targets, receivers, flight: flatFlight, relay: flatRelay } = defensivePlay(moving ? event : null);
  // 송구에 잡히는 주자: 베이스로 달려 슬라이딩하고, 태그되어 OUT 도장이 찍힌 뒤 물러난다.
  const caught = moving && t ? thrownOut(event) : null;
  const caughtId = caught ? before[caught.from - 1] : null;
  const kind = event?.outcome === 'E' ? event.errorOn ?? 'GO' : event?.outcome;
  // 공이 떨어지는 자리: 경로의 마지막 좌표(곡선은 조절점 다음)
  const landing = flatFlight ? flatFlight.match(/(-?[\d.]+)[ ,]+(-?[\d.]+)\s*$/).slice(1).map(Number) : null;
  const flight = flatFlight ? ballFlight(kind, flatFlight) : null;
  const relay = flatRelay && projectPath(flatRelay);
  const pitching = moving && !isSteal;
  // 수비수가 이 장면에서 서는 자리(움직이면 도착하는 곳, 평면 좌표)
  const spotOf = position => targets[position] ?? fielders[position];
  const nearest = (point, skip = []) => Object.keys(fielders).filter(p => !skip.includes(p))
    .sort((a, b) => Math.hypot(spotOf(a)[0] - point[0], spotOf(a)[1] - point[1]) - Math.hypot(spotOf(b)[0] - point[0], spotOf(b)[1] - point[1]))[0];
  // 타구를 잡는 수비수: 공이 떨어지는 자리로 가장 가까이 달려가는 선수. 땅볼·안타는 주워서, 뜬공은 글러브를 들어 잡고, 송구가 있으면 던진다.
  const ballFielder = landing && event.outcome !== 'HR' ? nearest(landing, ['P', 'C'].filter(p => !targets[p])) : null;
  const throws = relayThrows(event, flatRelay, isSteal ? 0.32 : t?.landed ?? 0, isSteal ? 0.39 : t?.throwTime ?? 0);
  const firstLeft = throws[0] ? throws[0].to[0] < throws[0].from[0] : false;
  const fielding = { field: kind === 'FO' || kind === 'SF' ? 'fly' : 'grounder', throwAt: relay && t ? t.landed : null, throwLeft: firstLeft };
  // 송구를 받는 수비수: 공이 가는 자리에 가장 가까운 선수. 1루에서는 스트레치, 주자를 잡는 곳에서는 태그, 병살의 중계는 받아서 다시 던진다.
  const calls = closeCalls(event, throws, t);
  const receiving = {};
  throws.forEach((leg, i) => {
    const thrower = i ? receiving.last : isSteal ? 'C' : ballFielder;
    const position = receivers[i] ?? nearest(leg.to, [thrower].filter(Boolean));
    receiving.last = position;
    const call = calls.find(c => Math.hypot(c.point[0] - leg.to[0], c.point[1] - leg.to[1]) < 20);
    const next = throws[i + 1];
    const pose = position === 'C' ? null : position === '1B' && Math.hypot(leg.to[0] - basesOnField[1][0], leg.to[1] - basesOnField[1][1]) < 20 ? FRAMES.stretch : FRAMES.receive;
    const after = position === 'C' ? [] : [{ frame: pose, at: leg.at - 0.12 }];
    if (position !== 'C' && call?.tag) after.push({ frame: FRAMES.tag, at: call.at - 0.12 });
    const turnAt = [];
    if (next) {
      after.push(...throwActs(next.start));
      // 던지는 그림은 오른쪽을 본다. 받은 선수가 달려온 방향과 던질 방향이 다르면 돌아선다.
      const route = targets[position] ? projectPath(`M${fielders[position][0]} ${fielders[position][1]} L${targets[position][0]} ${targets[position][1]}`) : '';
      const facingLeft = route ? routeTurns(route, [0, 1]).endsLeft : false;
      if ((next.to[0] < next.from[0]) !== facingLeft) turnAt.push(leg.at - 0.02);
    } else if (call && !call.safe) after.push({ frame: FRAMES.show, at: call.at + 0.35 });
    else after.push({ frame: FRAMES.fielder, at: (call?.at ?? leg.at) + 0.5 });
    receiving[position] = position === 'C' ? { catch: leg.at } : { after, turnAt };
  });
  const defenders = Object.entries(fielders).map(([position, [x, y]]) => {
    const target = targets[position];
    const route = target ? `M${x} ${y} L${target[0]} ${target[1]}` : '';
    const role = position === 'P' ? 'pitcher' : position === 'C' ? 'catcher' : 'fielder';
    const motion = !moving ? null : position === 'C' ? (isSteal ? { rise: 0.25 } : receiving.C ?? (pitching && !inPlay ? { catch: arrive } : null))
      : { ...(position === 'P' && pitching ? { pitch: PLAY_TIME.windup } : {}), ...(position === ballFielder ? fielding : {}), ...(receiving[position] ?? {}) };
    // 수비수는 타구가 떨어질 때 그 자리에 닿는다.
    return playerSprite(x, y, defense, role, route, route && t ? [t.contact, Math.max(0.2, t.flight - PLAY_TIME.transfer)] : null,
      who(defenseId, position === 'P' ? event?.pitcherId ?? game.pitcherIds?.[defenseId] : game.defense?.[defenseId]?.[position]), motion);
  });
  const ballTime = (delay, duration) => (t ? `;animation-delay:${sec(delay)};animation-duration:${sec(duration)}` : '');
  const flightTime = ballTime(t?.contact ?? 0, t?.flight ?? 0);
  const contact = flight ? `<path class="ball-trail" d="${flight.arc}" style="${flightTime.slice(1)}"/>
    ${flight.ground ? `<ellipse class="ball-shadow" rx="2.6" ry="1" style="offset-path:path('${flight.ground}')${flightTime}"/>` : ''}
    ${ballShape('ball-hit', `offset-path:path('${flight.arc}')${flightTime}`)}` : '';
  const throwBall = throws.map(leg => ballShape('ball-throw', `offset-path:path('${projectPath(`M${leg.from.join(' ')} L${leg.to.join(' ')}`)}');animation-delay:${sec(leg.start)};animation-duration:${sec(leg.at - leg.start)}`)).join('');
  const stamps = moving ? calls.map(call => stamp(call)).join('') : '';
  const caughtRunner = caughtId ? playerSprite(...basesOnField[caught.to % 4], attack, 'caught-runner', runnerPath(caught.from, caught.to), run(caught.from, caught.to), who(offenseId, caughtId), { slide: true, caught: true, caughtAt: calls[0]?.at }) : '';
  const slow = moving && cameraOn() ? slowWindow(event, calls) : null;
  // 소리: 공이 미트에 꽂히거나 방망이에 맞는 소리, 홈팀에 좋은 장면은 함성, 원정팀에 좋은 장면은 아쉬움.
  const homeAttack = offenseId === game.homeId;
  const crowd = (homeGood, at, level = 1) => (homeGood ? `cheer:${level}@${at.toFixed(2)}` : `groan@${at.toFixed(2)}`);
  const cues = !moving ? [] : [
    pitching && !inPlay ? `mitt@${arrive.toFixed(2)}` : '',
    inPlay ? `crack@${arrive.toFixed(2)}` : '',
    event.outcome === 'K' ? crowd(!homeAttack, arrive + 0.1, before[1] || before[2] ? 2 : 1) : '',
    event.outcome === 'HR' && t ? crowd(homeAttack, t.landed, 3) : '',
    event.runs && event.outcome !== 'HR' ? crowd(homeAttack, t?.scoreAt ?? t?.end ?? arrive + 0.3, Math.min(3, event.runs + 1)) : '',
    hit && !event.runs && t ? crowd(homeAttack, t.landed) : '',
    ...calls.map(call => crowd(call.safe === homeAttack, call.at))
  ].filter(Boolean);
  // 타자는 공이 올 때 스윙하고, 뛰어 나가면 타자 자리의 모습은 사라진다(달리는 주자가 대신 보인다).
  const batter = playerSprite(172, 250, attack, 'batter', '', null, who(offenseId, event?.batterId ?? nextBatterId(game, offenseId)),
    moving && inPlay ? { swing: arrive, exit: hit || groundOut ? t?.runStart : null } : null);
  const outRunner = groundOut ? playerSprite(309, 171, attack, 'out-runner', runnerPath(0, 1), run(0, 1), who(offenseId, event.batterId), { enter: true }) : '';
  const caption = event ? `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.outs ?? event.beforeOuts}아웃` : '경기 시작 전';
  const finalCount = countAfter(event?.pitches);
  // 타구가 나오면 공이 맞는 순간 전체 구도로 빠지고, 삼진·볼넷은 홈플레이트 구도에 머문다.
  // 구도에 넣을 곳: 공이 떨어지는 자리, 송구가 가는 자리, 주자가 뛰는 베이스(주자가 뛰면 홈도).
  const legs = moving && inPlay ? runnerLegs(event) : [];
  const spots = [landing, ...throws.flatMap(leg => [leg.from, leg.to]), ...[...legs, ...(caught ? [[caught.from, caught.to]] : [])].flatMap(([from, to]) => [basesOnField[from % 4], basesOnField[to % 4]]), ...(legs.length ? [basesOnField[0]] : [])].filter(Boolean).map(project);
  const stealBases = isSteal ? [basesOnField[event.base], basesOnField[event.base + 1]].map(project) : [];
  const camera = !cameraOn() ? ' wide' : !event ? '' : isSteal ? (moving ? ` cam-out" style="${cameraFrame(stealBases)};animation-delay:.1s` : ` cam-hold" style="${cameraFrame(stealBases)}`)
    : !inPlay ? ' zoom' : moving && spots.length ? ` cam-out" style="${cameraFrame(spots)};animation-delay:${sec(arrive)}` : '';
  return `<div class="field" data-play="${event?.outcome ?? ''}" data-replay="${game.events.length}-end"${slow ? ` data-slow="${slow.map(v => v.toFixed(2)).join(',')}"` : ''}${cues.length ? ` data-sfx="${cues.join(',')}"` : ''}>
    <div class="cam${camera}"><svg viewBox="0 0 400 300" role="img" aria-label="${caption}, ${bases.map((id, i) => id ? `${i + 1}루 주자 있음` : '').filter(Boolean).join(', ') || '주자 없음'}">
      ${fieldGround(game, event?.score ?? game.score, event ? `${event.inning}회${event.half === 'top' ? '초' : '말'}` : '')}
      ${byDepth([...defenders, batter, ...runners, ...scoring, extraRunner, outRunner, caughtRunner])}
      ${pitching ? `${event.pitchTypes ? pitchBall(event, event.pitchTypes.length - 1, Boolean(t)) : ballShape('ball-pitch', `offset-path:path('${pitchPath()}');animation-delay:${PLAY_TIME.windup}s`, 2)}` : ''}${moving ? `${contact}${throwBall}${stamps}` : ''}
    </svg></div>
    ${countBoard(finalCount.balls, finalCount.strikes, event?.outs ?? game.outs, (event?.outs ?? game.outs) >= 3 ? [] : runnersOn(offenseId, bases))}
    <div class="field-caption">${caption}</div>
    ${event?.pitchTypes ? pitchTag(event, event.pitchTypes.length - 1, moving) : ''}
    ${moving ? momentEffect(game, event, t, attack, defense) : ''}
    ${event ? `<strong aria-hidden="true" class="field-result ${moving ? 'field-result-pop' : ''}" data-outcome="${event.outcome}"${moving ? ` style="animation-delay:${sec(t ? t.end : arrive + 0.07)}"` : ''}>${labels[event.outcome]}${event.runs ? ` · +${event.runs}점` : ''}</strong>` : ''}
  </div>`;
}

// 홈런 컷인에 쓸 타자 그림(이번 경기 유니폼).
function heroArt(game, event, kit) {
  const batter = team(event.offenseId).hitters.find(p => p.id === event.batterId);
  return batter ? playerArt(batter, kit) : '';
}

// 승부처 연출. 홈런과 끝내기는 타자가, 득점권 위기를 삼진으로 막으면 투수가 사선 칸으로 끼어든다.
// 삼진은 경기마다 여러 번 나오므로 득점권에 주자가 있을 때만 컷인을 띄운다.
export function momentEffect(game, event, t, attackKit, defenseKit) {
  const walkOff = game.finished && event === game.events.at(-1) && event.half === 'bottom' && event.runs > 0 && game.winnerId === event.offenseId;
  const attackColor = team(event.offenseId).color;
  if (event.outcome === 'HR') return scoringEffect(event, attackColor, t, heroArt(game, event, attackKit), walkOff ? 'WALK-OFF HOMER!' : '');
  if (walkOff) {
    const at = t ? t.scoreAt ?? t.end : .55;
    return cutIn(heroArt(game, event, attackKit), attackColor, 'WALK-OFF!', `+${event.runs}점 끝내기`, at);
  }
  if (event.outcome === 'K' && (event.beforeBases?.[1] || event.beforeBases?.[2])) {
    const pitcher = team(event.defenseId).pitchers.find(p => p.id === event.pitcherId);
    if (pitcher) return cutIn(playerArt(pitcher, defenseKit), team(event.defenseId).color, 'STRIKE OUT!', '위기 탈출', .5);
  }
  return scoringEffect(event, attackColor, t);
}

// 사선 칸 컷인: hero(선수 그림)가 왼쪽에서 밀려 들어오고 오른쪽에 큰 문구가 뜬다. at: 시작(초, 1배속).
export function cutIn(hero, color, title, sub, at) {
  return `<div class="fx-homer cut fx-moment" aria-hidden="true" style="--fx:${color};--fx-at:${sec(at)}"><span class="fx-cut"><span class="fx-cut-art">${hero}</span></span><strong class="fx-title">${title}</strong>${sub ? `<em class="fx-runs">${sub}</em>` : ''}</div>`;
}

// 득점·홈런 연출. 홈런은 외야 위로 불꽃과 큰 문구, 그 밖의 득점은 '+N점' 문구가 떠오른다.
// t: 결과 장면 시간표. 홈런은 공이 담장을 넘을 때, 그 밖의 득점은 첫 주자가 홈을 밟을 때 연출이 시작된다.
// hero: 홈런 타자 그림(playerArt). 있으면 사선 칸으로 끼어든다.
// title: 홈런 문구를 바꿀 때(끝내기 홈런).
export function scoringEffect(event, color, t = null, hero = '', title = '') {
  if (!event?.runs) return '';
  const at = t ? (event.outcome === 'HR' ? t.landed : t.scoreAt ?? t.end) : null;
  const timing = at === null ? '' : `;--fx-at:${sec(at)}`;
  if (event.outcome === 'HR') {
    const sparks = Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg;--d:${48 + (i % 3) * 18}px;--c:${i % 2 ? color : '#ffd387'}"></i>`).join('');
    return `<div class="fx-homer${hero ? ' cut' : ''}" aria-hidden="true" style="--fx:${color}${timing}">${hero ? `<span class="fx-cut"><span class="fx-cut-art">${hero}</span></span>` : ''}<span class="fx-flash"></span><span class="fx-sparks">${sparks}</span><strong class="fx-title">${title || (event.runs === 4 ? 'GRAND SLAM!' : 'HOME RUN!')}</strong><em class="fx-runs">+${event.runs}점</em></div>`;
  }
  return `<div class="fx-run" aria-hidden="true" style="--fx:${color}${timing}"><strong>+${event.runs}</strong><span>득점</span></div>`;
}

export const PITCH_LABELS = { B: '볼', C: '루킹 스트라이크', S: '헛스윙', F: '파울', X: '인플레이' };
