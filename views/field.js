// 경기 화면의 야구장: 수비 위치, 유니폼, 투구·타구·주루 연출, 볼카운트 판.
import { TEAM_INFO } from '../data.js';
import { labels } from '../format.js';
import { PITCH_TYPES, fielderFor, shiftOn } from '../sim.js';
import { state, team } from '../store.js';
import { scoringTurn } from './commentary.js';
import { playerArt } from './card.js';
import { FRAMES, heightAt, pitchActs, project, projectPath, routeDepth, routeTurns, sprite, spriteDefs, swingActs, throwActs } from './sprite.js';

export const basesOnField = [[200, 254], [309, 171], [200, 91], [91, 171]];

// 스윙 원화의 배트 중심을 투구 종점과 타구 시작점에 함께 사용한다.
const contactPoint = [200, 230];
const contactStart = `M${contactPoint.join(' ')}`;

export const fielders = {
  LF: [69, 96], CF: [200, 51], RF: [331, 96],
  '3B': [64, 144], SS: [154, 124], '2B': [246, 124], '1B': [336, 144],
  P: [200, 161], C: [200, 270]
};

// 벤치 미리보기와 투구·타구 장면이 같은 평면 좌표를 사용한다.
export function defensiveAlignment(plan, hitter) {
  const spots = { ...fielders };
  const direction = hitter && shiftOn(plan?.shift, hitter) ? (hitter.hand === 'left' ? 1 : -1) : 0;
  for (const pos of ['3B', 'SS', '2B', '1B']) {
    const [x, y] = fielders[pos];
    const middle = pos === 'SS' || pos === '2B';
    const inward = x < 200 ? 1 : -1;
    let dx = 0, dy = 0;
    if (plan?.infield === 'in') {
      dx = middle ? 0 : 24;
      dy = middle ? 24 : 17;
    } else if (plan?.infield === 'dp' && middle) {
      dx = 16;
      dy = -6;
    }
    spots[pos] = [x + inward * dx + direction * (middle ? 22 : 10), y + (middle ? 0 : direction * inward * 8) + dy];
  }
  return spots;
}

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
    play.fielder = 'P';
    targets.P = [200, 218];
    targets['1B'] = [312, 172];
    targets['3B'] = [150, 206];
    play.flight = `${contactStart} L200 222`;
    play.relay = outcome === 'BF' ? `M200 222 L${event.beforeBases[1] ? '91 171' : '309 171'}` : 'M200 222 L309 168';
    const receiver = outcome === 'BF' && event.beforeBases[1] ? '3B' : '1B';
    targets[receiver] = receiver === '3B' ? [96, 176] : [312, 172];
    play.receivers = [receiver];
    return play;
  }
  if (!['GO', 'FC', 'DP', 'FO', 'SF', '1B', '2B', '3B', 'HR'].includes(outcome)) return play;

  const x = event.hitX ?? 200;
  if (outcome === 'GO' || outcome === 'FC' || outcome === 'DP') {
    const pickupX = Math.max(107, Math.min(281, x));
    const pickupY = 133 + Math.round(Math.abs(pickupX - 200) * .32);
    const position = fielderFor('GO', x);
    play.fielder = position;
    targets[position] = [pickupX, pickupY + 5];
    targets.P = [232, 183];
    play.flight = `${contactStart} L${pickupX} ${pickupY}`;
    if (outcome === 'FC') {
      const base = event.forceBase;
      const receiver = base === 4 ? 'C' : base === 3 ? '3B' : position === '2B' ? 'SS' : '2B';
      const [baseX, baseY] = basesOnField[base % 4];
      targets[receiver] = [baseX + (base === 3 ? 5 : 0), baseY + 6];
      play.relay = `M${pickupX} ${pickupY} L${baseX} ${baseY}`;
      play.receivers = [receiver];
      return play;
    }
    targets['1B'] = [314, 169];
    play.relay = outcome === 'DP' ? `M${pickupX} ${pickupY} L200 91 L314 158` : `M${pickupX} ${pickupY} L314 158`;
    if (outcome === 'DP') targets[position === '2B' ? 'SS' : '2B'] = [200, 97];
    play.receivers = outcome === 'DP' ? [position === '2B' ? 'SS' : '2B', '1B'] : ['1B'];
    return play;
  }

  const wall = 16 + Math.round((x - 200) ** 2 / 364);
  const depth = outcome === '1B' ? 55 : outcome === 'FO' || outcome === 'SF' ? 20 + (event.hitY ?? 80) % 36 : 12;
  const y = Math.min(121, wall + depth);
  const outfielder = fielderFor('FO', x);
  play.fielder = outfielder;
  targets[outfielder] = [x, y + 12];
  const backup = outfielder === 'CF' ? (x < 200 ? 'LF' : 'RF') : 'CF';
  const [startX, startY] = fielders[backup];
  targets[backup] = [Math.round((startX * 2 + x) / 3), startY - 6];
  if (outcome !== 'HR') targets[x < 200 ? 'SS' : '2B'] = [x < 200 ? 180 : 220, 106];
  const endY = outcome === 'HR' ? wall - 9 : y;
  play.flight = `${contactStart} Q200 ${endY - 35} ${x} ${endY}`;
  const caught = thrownOut(event);
  const extraFrom = outcome === '1B' ? 2 : outcome === '2B' ? 1 : null;
  const extraHome = extraFrom && scoringBases(event).includes(extraFrom);
  const first = event.beforeBases?.[0];
  const extraThird = outcome === '1B' && first && event.bases?.[2] === first;
  if (caught?.to === 4 || (!caught && (outcome === 'SF' || extraHome))) {
    play.relay = `M${x} ${y} L200 247`;
    targets.C = [200, 260];
    play.receivers = ['C'];
    if (!caught) play.safe = { from: outcome === 'SF' ? 3 : extraFrom, to: 4 };
  } else if (caught?.to === 3 || extraThird) {
    play.relay = `M${x} ${y} L91 171`;
    targets['3B'] = [96, 176];
    play.receivers = ['3B'];
    if (!caught) play.safe = { from: 1, to: 3 };
  }
  // 타자 주자를 견제하는 외야 송구. 단타 뒤에는 2루를 막는다.
  else if (['1B', '2B', '3B'].includes(outcome)) {
    const toThird = outcome === '3B';
    const receiver = toThird ? '3B' : x < 200 ? '2B' : 'SS';
    play.relay = `M${x} ${y} L${toThird ? '99 165' : outcome === '2B' ? basesOnField[2].join(' ') : '200 101'}`;
    targets[receiver] = toThird ? [99, 171] : outcome === '2B' ? [200, 97] : [200, 107];
    play.receivers = [receiver];
    if (outcome !== '1B') play.safe = { from: 0, to: toThird ? 3 : 2 };
  }
  // 깊은 장타의 긴 송구는 타구 쪽 키스톤이 중계한다.
  if (outcome === '3B' || (outcome === '2B' && play.receivers[0] === 'C')) {
    const cut = x < 200 ? 'SS' : '2B';
    const [bx, by] = play.receivers[0] === 'C' ? [200, 247] : [99, 165];
    const cx = Math.round((x + bx) / 2), cy = Math.round((y + by) / 2);
    targets[cut] = [cx, cy + 7];
    play.receivers.unshift(cut);
    play.relay = `M${x} ${y} L${cx} ${cy} L${bx} ${by}`;
  }
  return play;
}

// 결과 장면 시간표(초, 1배속): 타격 뒤 주루·타구 비행·수비를 같은 시간축에서 진행한다.
// 주자는 베이스 하나에 base초가 걸려서, 단타·2루타·홈런과 주자 득점이 길이로 구분된다.
// 땅볼은 공을 잡아 던지는 시간(flight + throw)이 타자가 1루까지 뛰는 시간보다 조금 짧아 한 발 차이로 아웃된다.
// windup: 투수가 공을 놓기까지의 동작 시간.
export const PLAY_TIME = { base: 0.85, throw: 0.35, transfer: 0.12, hold: 1.1, homer: 0.6, windup: 0.45 };
const FLIGHT = { GO: 0.44, DP: 0.32, SAC: 0.4, BH: 0.4, BF: 0.4, FO: 1.3, SF: 1.3, '1B': 0.8, '2B': 1.1, '3B': 1.25, HR: 1.6 };
// 주자 시간표를 쓰는 결과(도루는 따로 짧은 연출을 쓴다)
const TIMED = new Set(['1B', '2B', '3B', 'HR', 'GO', 'FC', 'DP', 'FO', 'SF', 'SAC', 'BH', 'BF', 'E', 'BB', 'IBB', 'HBP']);

const battedKind = event => event?.outcome === 'E' ? event.errorOn ?? 'GO' : event?.outcome === 'FC' ? 'GO' : event?.outcome;

const pitchSeconds = (event, index, slow = true) => {
  const [, speed] = event?.pitchTypes?.[index] ?? ['FF', 145];
  return (slow ? 0.55 : 0.24) * 145 / speed;
};

// 이 장면에서 뛰는 주자: [시작 베이스, 도착 베이스](0 홈, 4 득점). 땅볼 아웃의 타자 주자는 1루까지 뛰다 아웃된다.
function scoringBases(event) {
  const caught = thrownOut(event);
  // 기록 계산과 같이 앞선 주자부터 실제 득점 수만큼만 선택한다.
  return [3, 2, 1].filter(base => {
    const id = event.beforeBases?.[base - 1];
    return id && base !== caught?.from && !event.bases?.includes(id);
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
  if (event?.outcome === 'DP') return { from: 1, to: 2 };
  if (event?.outcome === 'FC') return { from: event.forceBase - 1, to: event.forceBase };
  const note = event?.note ?? '';
  if (note.includes('홈에서 아웃')) return { from: event.outcome === '2B' ? 1 : event.outcome === 'SF' ? 3 : 2, to: 4 };
  if (note.includes('3루에서 아웃')) return { from: 1, to: 3 };
  return null;
}

export function playTimeline(event) {
  if (!event || !TIMED.has(event.outcome)) return null;
  const kind = battedKind(event);
  const contact = PLAY_TIME.windup + (event.pitchTypes ? pitchSeconds(event, event.pitchTypes.length - 1) : 0.55);
  const flight = FLIGHT[kind] ?? 0;
  const landed = contact + flight;
  // 희생플라이는 공을 잡은 뒤 태그업, 나머지는 타격 직후 출발
  const runStart = kind === 'SF' ? landed : contact + 0.1;
  const legs = runnerLegs(event);
  const caught = thrownOut(event);
  const runEnd = Math.max(0, ...[...legs, ...(caught ? [[caught.from, caught.to]] : [])].map(([from, to]) => runStart + (to - from) * PLAY_TIME.base));
  const scoreAt = Math.min(Infinity, ...legs.filter(([, to]) => to === 4).map(([from]) => runStart + (4 - from) * PLAY_TIME.base));
  const { relay, safe, receivers } = defensivePlay(event);
  const throwStart = landed + (relay ? PLAY_TIME.transfer : 0);
  // 세이프로 기록된 주루에서는 주자가 먼저 베이스에 닿고 송구가 뒤따른다.
  const safeAt = safe ? runStart + (safe.to - safe.from) * PLAY_TIME.base : null;
  // 빠른 병살은 두 송구와 중계 동작이 타자 주자의 1루 도착 전에 끝난다.
  const normal = kind === 'DP' ? 0.34 + PLAY_TIME.transfer
    : receivers.length > 1 ? PLAY_TIME.throw * 2 + PLAY_TIME.transfer : PLAY_TIME.throw;
  const throwTime = safe ? Math.max(normal, safeAt + PLAY_TIME.transfer - throwStart) : normal;
  const throwEnd = relay ? throwStart + throwTime : 0;
  const end = Math.max(landed, runEnd, throwEnd);
  return { contact, flight, landed, runStart, throwStart, throwTime, safe, safeAt, end, scoreAt: Number.isFinite(scoreAt) ? scoreAt : null };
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

const RUNNERS = ['runner', 'scoring-runner', 'caught-runner'];
// 경로를 달리는 시간을 정하지 않았을 때(도루 등)의 [시작, 걸리는 시간]: 주자, 베이스를 덮으러 가는 수비수.
const ROUTE_TIME = [0.21, 0.63], COVER_TIME = [0.05, 0.47];
const SLIDE = 0.28;
// 4배속에서는 동작의 중간 칸을 뺀다.
const brief = () => state.speed >= 4;

// 선수 한 명을 야구장에 그린다. x, y와 path는 평면 좌표이고, 그림 위 자리로 옮겨 멀수록 작게 그린다.
// kit: 유니폼 색 묶음, 또는 구단 번호(그 구단의 기본 유니폼). role: pitcher·catcher·batter·fielder와 주자(RUNNERS).
// timing: 경로를 달리는 [시작, 걸리는 시간](초). player: 그 자리 선수(투수·타자가 왼손잡이면 좌우를 뒤집는다).
// motion: { pitch: 공을 놓는 때 } | { swing: 공이 닿는 때, leave: 주루 뒤 퇴장 } | { catch: 공을 받는 때 } | { rise: 포수가 일어나 던지는 때 }
//   | { slide: 주자가 슬라이딩으로 들어감 } | { field: 'grounder'|'fly', throwAt, throwLeft }(달려가 공을 잡고 던짐)
//   | { after: [{ frame, at }], turnAt: [초] }(송구를 받는 동작 등 그 뒤의 동작과 좌우를 돌리는 때). 없으면 서 있거나 달리기만 한다.
export function playerSprite(x, y, kit, role, path = '', timing = null, player = null, motion = null) {
  if (typeof kit === 'number') kit = uniform(kit);
  const lefty = player?.hand === 'left';
  const batterSpot = SPOT[lefty ? 'batterLeft' : 'batter'];
  let route = path && (role !== 'catcher' || motion?.catch != null) ? projectPath(path) : '';
  const batterRunning = role === 'batter' && Boolean(route);
  if (batterRunning) route = route.replace(/^M[^A-Z]+/, `M${batterSpot.join(' ')} `);
  if (role === 'catcher' && route) route = route.replace(/^M[^A-Z]+/, `M${SPOT.catcher.join(' ')} `);
  const end = route ? route.split(/[A-Z]/).at(-1).trim().split(' ').map(Number) : null;
  const at = end ?? (role === 'batter' ? batterSpot : SPOT[role]) ?? project([x, y]);
  const [start, duration] = timing ?? (RUNNERS.includes(role) ? ROUTE_TIME : COVER_TIME);
  // 잡힌 주자는 달리기(run-bases)와 퇴장(caught-exit) 두 애니메이션의 시간을 따로 준다: 판정 0.6초 뒤에 사라진다.
  const fadeAt = motion?.caught ? motion.caughtAt ?? start + duration : motion?.leave ? start + duration : null;
  const timingCss = fadeAt !== null ? `animation-delay:${sec(start)},${sec(fadeAt + 0.6)};animation-duration:${sec(duration)},.4s` : `animation-delay:${sec(start)};animation-duration:${sec(duration)}`;
  const position = route ? `class="sprite-route" style="offset-path:path('${route}');${timingCss}"` : `transform="translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})"`;
  let rest = FRAMES.ready, acts = [], flips = [], flip = false;
  if (role === 'pitcher') { rest = FRAMES.pitch; flip = lefty; if (motion?.pitch != null) acts = pitchActs(motion.pitch, brief()); }
  if (role === 'batter') { rest = FRAMES.stance; flip = lefty; if (motion?.swing != null) acts = swingActs(motion.swing, brief()); }
  if (role === 'catcher') { rest = FRAMES.catcher; if (motion?.catch != null) acts = [{ frame: FRAMES.catch, at: motion.catch }]; if (motion?.rise != null) acts = [{ frame: FRAMES.catcherUp, at: motion.rise }]; }
  if (RUNNERS.includes(role)) rest = FRAMES.lead;
  if (route && role !== 'catcher') {
    const turns = routeTurns(route, [start, duration]);
    const arrive = start + duration;
    flips = turns.flips;
    if (role === 'pitcher' || batterRunning) flips = [start, ...flips].slice(turns.left === lefty ? 1 : 0);
    else flip = turns.left;
    if (RUNNERS.includes(role) || batterRunning) {
      const steps = motion?.slide
        ? [{ cycle: FRAMES.run, at: start, until: arrive - SLIDE }, { frame: FRAMES.slide, at: arrive - SLIDE }, { frame: FRAMES.stand, at: arrive + 0.35 }]
        : [{ cycle: FRAMES.run, at: start, until: arrive }, { frame: FRAMES.stand, at: arrive }];
      acts = [...acts, ...steps];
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
  const leaving = fadeAt !== null ? ' caught-exit' : role === 'scoring-runner' ? ' runner-exit' : '';

  return `<g data-role="${role}" data-y="${at[1].toFixed(1)}" ${position}>
    ${depthStyle}<g class="spr-depth"${route ? ` style="transform-origin:0 0;animation:${depthName} ${sec(duration)} ${sec(start)} linear both"` : ''}>
    <ellipse cx="${(h*.12).toFixed(1)}" cy="0" rx="${(h*.38).toFixed(1)}" ry="${(h*.105).toFixed(1)}" transform="rotate(7)" fill="#051923" opacity=".28"/>
    <ellipse rx="${(h * .25).toFixed(1)}" ry="${(h * .055).toFixed(1)}" fill="#0b1a14" opacity=".35"/>
    <g class="spr-body${leaving}">${sprite(at, kit, rest, { flip, acts, flips, finalFrameOnReduce: batterRunning })}</g></g></g>`;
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

const BOARD = { x: 167.5, y: 27, w: 65, h: 28 };
export function fieldGround(game = null, score = null, inning = '') {
  const home = game && team(game.homeId), away = game && team(game.awayId);
  const row = (club, y) => `<text class="board-team" x="${BOARD.x + 5}" y="${y}">${club.short}</text><text class="board-score" x="${BOARD.x + BOARD.w - 5}" y="${y}" text-anchor="end">${score?.[club.id] ?? 0}</text>`;
  const board = home && !score ? '<rect x="167.5" y="27" width="65" height="28" fill="#08121a"/><text x="200" y="44" text-anchor="middle" font-size="8" font-weight="900" fill="#efbe79">PENNANT</text>'
    : home ? `<rect x="${BOARD.x}" y="${BOARD.y}" width="${BOARD.w}" height="${BOARD.h}" fill="#08121a"/><text class="board-inning" x="${BOARD.x + BOARD.w / 2}" y="${BOARD.y + 7}" text-anchor="middle">${inning}</text>${row(away, BOARD.y + 16.5)}${row(home, BOARD.y + 25)}` : '';
  return `<defs>${spriteDefs}</defs><image href="assets/match/night.svg" width="400" height="300" preserveAspectRatio="none"/>${board}`;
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

export function pitchPath(type = 'FF', lefty = false, contact = false) {
  const flip = ([x, y]) => [(lefty ? 400 - x : x).toFixed(1), y];
  const [a, b, c] = (PITCH_PATHS[type] ?? PITCH_PATHS.FF).map(flip);
  const end = contact ? project(contactPoint) : c;
  return `M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${end.join(' ')}`;
}

// 야구공: 흰 공에 붉은 실밥 두 줄. 날아가는 동안 실밥이 돈다.
export function ballShape(kind, style) {
  // 모든 장면에서 같은 공을 사용한다. 카메라 확대율은 CSS에서 상쇄한다.
  return `<g class="field-ball ${kind}" style="${style}"><g class="ball-size"><g class="ball-spin"><circle r="1.35" class="ball-body"/><path d="M-.85-1Q-.35 0-.85 1M.85-1Q.35 0 .85 1" class="ball-seam"/></g></g></g>`;
}

export function pitchBall(event, index, slow = true, contact = false) {
  const [type, speed] = event?.pitchTypes?.[index] ?? ['FF', 145];
  const lefty = team(event.defenseId)?.pitchers.find(p => p.id === event.pitcherId)?.hand === 'left';
  const duration = ((slow ? 0.55 : 0.24) * 145 / speed).toFixed(2);
  return ballShape('ball-pitch', `offset-path:path('${pitchPath(type, lefty, contact)}');animation-duration:${duration}s;animation-delay:${PLAY_TIME.windup}s`);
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
  const spots = defensiveAlignment(event, who(event.offenseId, event.batterId));
  const defenders = Object.entries(spots).map(([position, [x, y]]) => playerSprite(x, y, defense, position === 'P' ? 'pitcher' : position === 'C' ? 'catcher' : 'fielder', '', null,
    who(event.defenseId, position === 'P' ? event.pitcherId : game.defense?.[event.defenseId]?.[position]),
    !animate ? null : position === 'P' ? { pitch: PLAY_TIME.windup } : position === 'C' && code !== 'F' ? { catch: arrive } : null));
  const batter = playerSprite(172, 250, attack, 'batter', '', null, who(event.offenseId, event.batterId), animate && swung ? { swing: arrive } : null);
  const foul = code === 'F' ? projectPath(contactStart + (shown % 2 ? ' Q130 215 40 196' : ' Q270 215 360 196')) : '';
  const { balls, strikes } = countAfter(event.pitches, shown);
  const caption = `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.beforeOuts}아웃`;
  const camera = cameraOn() ? ` zoom${animate && shown === 1 ? ' cam-in' : ''}` : ' wide';
  const cues = animate ? `${swung && code === 'F' ? 'crack' : 'mitt'}@${arrive.toFixed(2)}` : '';
  return `<div class="field" data-view="pitch" data-play="pitch-${code}" data-replay="${game.events.length}-${shown}"${cues ? ` data-sfx="${cues}"` : ''}>
    <div class="cam${camera}"><svg viewBox="0 0 400 300" role="img" aria-label="${caption}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}">
      ${fieldGround(game, event.beforeScore, `${event.inning}회${event.half === 'top' ? '초' : '말'}`)}
      ${byDepth([...defenders, batter, ...runners])}
      ${animate ? pitchBall(event, shown - 1, true, code === 'F') : ''}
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
function ballFlight(kind, flat, height = LOFT[kind]) {
  if (!height) return { arc: projectPath(flat), ground: '' };
  const points = [...flat.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const [from, to] = [project(points[0]), project(points.at(-1))];
  // 안타는 첫 바운드 뒤 낮게 튀며 잔디 위에서 구른다.
  if (['1B', '2B', '3B'].includes(kind)) {
    const point = (f, lift = 0) => [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f - lift]
      .map(n => n.toFixed(1)).join(' ');
    const first = kind === '1B' ? .42 : .64;
    return {
      arc: `M${point(0)} Q${point(first/2, height * 1.25)} ${point(first)} Q${point((first+.86)/2, 9)} ${point(.86)} Q${point(.93, 2)} ${point(1)}`,
      ground: `M${point(0)} L${point(1)}`
    };
  }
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
  const transfer = PLAY_TIME.transfer;
  const flightTime = duration - transfer * (lengths.length - 1);
  let run = 0;
  return points.slice(1).map((to, i) => {
    const release = start + flightTime * run / total + i * transfer;
    run += lengths[i];
    return { from: points[i], to, start: release, at: start + flightTime * run / total + i * transfer };
  });
}

function playThrows(event, relay, timeline) {
  const steal = event?.outcome === 'SB' || event?.outcome === 'CS';
  return relayThrows(event, relay, steal ? 0.32 : timeline?.throwStart ?? 0, steal ? 0.39 : timeline?.throwTime ?? 0);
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
  if (outcome === 'DP' && throws.length === 2) return throws.map(leg => ({ point: leg.to, at: leg.at, safe: false }));
  if (caught && throws.length) {
    // 공이 먼저 와 기다리던 수비수가 주자가 닿을 때 태그한다.
    const reach = t.runStart + (caught.to - caught.from) * PLAY_TIME.base;
    if (outcome === 'FC') return [{ point: basesOnField[caught.to % 4], at: throws.at(-1).at, safe: false, close: reach - throws.at(-1).at < 0.2 }];
    return [{ point: basesOnField[caught.to % 4], at: Math.max(throws.at(-1).at, reach - 0.05), safe: false, tag: true, close: true }];
  }
  if (['GO', 'SAC'].includes(outcome) && throws.length) return [{ point: throws.at(-1).to, at: throws.at(-1).at, safe: false }];
  if (t.safe && throws.length) return [{ point: basesOnField[t.safe.to % 4], at: t.safeAt, safe: true }];
  return [];
}

// 슬로모션 구간 [시작, 끝](1배속 초): 아슬아슬한 판정 직전부터 판정 직후까지. 없으면 null.
export const SLOW = { rate: 0.3, before: 0.45, after: 0.15 };
export function slowWindow(event, calls) {
  if (!calls) {
    const t = playTimeline(event);
    calls = closeCalls(event, playThrows(event, defensivePlay(event).relay, t), t);
  }
  const call = calls.find(c => c.close);
  return call ? [Math.max(0, call.at - SLOW.before), call.at + SLOW.after] : null;
}
// 슬로모션이 늘리는 시간(밀리초, 1배속). 2배속부터는 슬로모션을 하지 않는다.
export function slowExtraMs(event) {
  if (!cameraOn()) return 0;
  const window = slowWindow(event);
  return window ? Math.round((window[1] - window[0]) * (1 / SLOW.rate - 1) * 1000) : 0;
}

// 판정 도장: 베이스 위에 SAFE·OUT이 찍힌다.
function stamp(call) {
  const [x, y] = project(call.point);
  return `<g class="call-stamp ${call.safe ? 'safe' : 'out'}" transform="translate(${x.toFixed(1)} ${(y - heightAt(y) - 10).toFixed(1)})" style="--at:${sec(call.at)}"><g class="call-pop"><rect x="-17" y="-7" width="34" height="13" rx="2"/><text y="3.5" text-anchor="middle">${call.safe ? 'SAFE' : 'OUT'}</text></g></g>`;
}

// 타격 직후에는 수비 범위를, 송구 후반에는 최종 승부 지점을 잡는다.
// 카메라와 공의 역배율이 같은 키프레임으로 움직여 줌 도중에도 공 크기가 유지된다.
function broadcastCamera(t, spots, throws, calls, kind) {
  const wide = cameraFrame(spots);
  const last = throws.at(-1);
  const target = calls.at(-1)?.point ?? last?.to;
  const focus = kind === 'DP' ? cameraFrame(calls.map(call => project(call.point)))
    : target ? cameraFrame([project(target)]) : wide;
  const open = kind === 'DP' ? wide : '--s:1.9;--tx:-45%;--ty:-79.2%';
  const reveal = Math.min(t.flight * .78, .46);
  const follow = last ? Math.max(t.contact + reveal, last.start) : t.landed;
  const finish = Math.max(follow + .42, last?.at ?? t.end, calls.at(-1)?.at ?? 0);
  const frame = (at, view) => {
    const [scale, x, y] = view.split(';').map(v => v.split(':')[1]);
    return `${(100 * at / finish).toFixed(3)}%{--lens:${scale};transform:translate(${x},${y}) scale(${scale})}`;
  };
  const frames = frame(0, open) + frame(t.contact, open) + frame(t.contact + reveal, wide)
    + frame(follow, wide) + frame(finish, focus);
  return `<style>@keyframes pennant-track{${frames}}</style><div class="cam tracking" style="${wide};animation:pennant-track ${sec(finish)} ease-in-out both">`;
}

function playBoard(event, t, calls, finalBoard, caption) {
  const final = `${finalBoard}<div class="field-caption">${caption}</div>`;
  if (!t || !event?.beforeBases) return final;
  const outs = event.beforeOuts ?? 0;
  const { balls, strikes } = countAfter(event.pitches?.slice(0, -1));
  const board = (bases, n) => `${countBoard(balls, strikes, n, runnersOn(event.offenseId, bases))}
    <div class="field-caption">${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${n}아웃</div>`;
  const dp = event.outcome === 'DP' && calls.length === 2;
  const at = calls.at(-1)?.at ?? t.end;
  const until = dp ? calls[0].at : at;
  const middle = dp ? `<div class="play-interim" style="animation-delay:${sec(until)};animation-duration:${sec(at-until)}">${board([null,null,null],outs+1)}</div>` : '';
  return `<div class="play-before" style="animation-delay:${sec(until)}">${board(event.beforeBases,outs)}</div>${middle}<div class="play-after" style="animation-delay:${sec(at)}">${final}</div>`;
}

export function coverageTiming(from, to, timeline, fielding, receiveAt) {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const start = timeline.contact + (fielding ? 0.05 : 0.09);
  const deadline = receiveAt == null ? timeline.end : receiveAt - 0.13;
  const duration = fielding ? timeline.landed - start : Math.min(deadline - start, 0.1 + distance / 155);
  return [start, Math.max(0.06, duration)];
}

// 마지막 판정과 득점권 삼진 컷인이 끝난 뒤 교대를 알린다. 단위는 1배속 초.
export function changeoverAt(event, timeline = playTimeline(event)) {
  if (event.outcome === 'K') return event.beforeBases?.[1] || event.beforeBases?.[2] ? 2.7 : 1.95;
  return (timeline?.end ?? 1) + 0.55;
}

function changeover(game, event, moving, timeline) {
  if (game.finished || event?.outs !== 3 || (game.half === event.half && game.inning === event.inning)) return '';
  const top = game.half === 'top';
  const attack = team(top ? game.awayId : game.homeId);
  const defense = team(top ? game.homeId : game.awayId);
  const batting = state.teamId === attack.id;
  const delay = moving ? changeoverAt(event, timeline) : 0;
  return `<div class="changeover" role="status" style="--change-at:${sec(delay)}">
    <div><span>${event.inning}회${event.half === 'top' ? '초' : '말'} 종료</span><strong>공수 교대</strong></div>
    <div><b>${game.inning}회${top ? '초' : '말'} · 우리 팀 ${batting ? '공격' : '수비'}</b>
    <span>${attack.short} 공격 · ${defense.short} 수비</span></div>
  </div>`;
}

export function renderField(game, event, animate) {
  const bases = event?.bases ?? game.bases;
  const offenseId = event?.offenseId ?? (game.half === 'top' ? game.awayId : game.homeId);
  const defenseId = offenseId === game.homeId ? game.awayId : game.homeId;
  const hitter = who(offenseId, event?.batterId ?? nextBatterId(game, offenseId));
  const alignment = defensiveAlignment(event ?? game.tactics?.[defenseId], hitter);
  const attackColor = team(offenseId).color;
  const attack = uniform(offenseId, game);
  const defense = uniform(defenseId, game);
  const isSteal = event?.outcome === 'SB' || event?.outcome === 'CS';
  const inPlay = ['1B', '2B', '3B', 'HR', 'GO', 'FC', 'DP', 'FO', 'SF', 'SAC', 'BH', 'BF', 'E'].includes(event?.outcome);
  const hit = ['1B', '2B', '3B', 'HR', 'BH', 'BF', 'E'].includes(event?.outcome);
  const moving = animate && event;
  const groundOut = moving && ['GO', 'DP', 'SAC'].includes(event.outcome);
  const before = event?.beforeBases ?? [];
  const t = moving ? playTimeline(event) : null;
  const run = (from, to) => (t ? [t.runStart, (to - from) * PLAY_TIME.base] : null);
  const batterBase = event?.batterId ? bases.indexOf(event.batterId) + 1 : 0;
  const batterTo = !t ? 0 : event.outcome === 'HR' ? 4 : groundOut ? 1 : batterBase;
  // 공이 홈에 닿는 때(시간표가 없는 삼진·볼넷도 투구는 보여 준다)
  const arrive = t ? t.contact : PLAY_TIME.windup + pitchSeconds(event, (event?.pitchTypes?.length ?? 1) - 1, false);
  const runners = bases.map((id, i) => {
    if (!id || (batterTo && id === event.batterId)) return '';
    const previous = before.indexOf(id) + 1;
    const base = i + 1;
    const runs = moving && previous < base;
    return playerSprite(...basesOnField[base], attack, 'runner', runs ? runnerPath(previous, base) : '', runs ? run(previous, base) : null, who(offenseId, id), runs ? { slide: base > 1 } : null);
  });
  const scoring = moving ? scoringBases(event).map(base =>
    playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(base, 4), run(base, 4), who(offenseId, before[base - 1]), { slide: true })) : [];
  const stealRunner = moving && event.outcome === 'CS'
      ? playerSprite(...basesOnField[event.base + 1], attack, 'caught-runner', runnerPath(event.base, event.base + 1), null, team(offenseId).hitters.find(p => p.name === event.runnerName) ?? null, { slide: true, caught: true, caughtAt: ROUTE_TIME[0] + ROUTE_TIME[1] }) : '';
  const { targets, receivers, fielder: ballFielder, flight: flatFlight, relay: flatRelay } = defensivePlay(moving ? event : null);
  // 송구에 잡히는 주자: 베이스로 달려 슬라이딩하고, 태그되어 OUT 도장이 찍힌 뒤 물러난다.
  const caught = moving && t ? thrownOut(event) : null;
  const caughtId = caught ? before[caught.from - 1] : null;
  const kind = battedKind(event);
  // 공이 떨어지는 자리: 경로의 마지막 좌표(곡선은 조절점 다음)
  const landing = flatFlight ? flatFlight.match(/(-?[\d.]+)[ ,]+(-?[\d.]+)\s*$/).slice(1).map(Number) : null;
  const flight = flatFlight ? ballFlight(kind, flatFlight) : null;
  const pitching = moving && !isSteal;
  // 수비수가 이 장면에서 서는 자리(움직이면 도착하는 곳, 평면 좌표)
  const spotOf = position => targets[position] ?? alignment[position];
  const nearest = (point, skip = []) => Object.keys(fielders).filter(p => !skip.includes(p))
    .sort((a, b) => Math.hypot(spotOf(a)[0] - point[0], spotOf(a)[1] - point[1]) - Math.hypot(spotOf(b)[0] - point[0], spotOf(b)[1] - point[1]))[0];
  const throws = playThrows(event, flatRelay, t);
  const firstLeft = throws[0] ? throws[0].to[0] < throws[0].from[0] : false;
  const fielding = { field: kind === 'FO' || kind === 'SF' ? 'fly' : 'grounder', throwAt: throws[0]?.start, throwLeft: firstLeft };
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
      const route = targets[position] ? projectPath(`M${alignment[position][0]} ${alignment[position][1]} L${targets[position][0]} ${targets[position][1]}`) : '';
      const facingLeft = route ? routeTurns(route, [0, 1]).endsLeft : false;
      if ((next.to[0] < next.from[0]) !== facingLeft) turnAt.push(leg.at - 0.02);
    } else if (call && !call.safe) after.push({ frame: FRAMES.show, at: call.at + 0.35 });
    else after.push({ frame: FRAMES.fielder, at: (call?.at ?? leg.at) + 0.5 });
    receiving[position] = position === 'C' ? { catch: leg.at } : { after, turnAt };
  });
  const defenders = Object.entries(alignment).map(([position, [x, y]]) => {
    const target = targets[position];
    const route = target ? `M${x} ${y} L${target[0]} ${target[1]}` : '';
    const role = position === 'P' ? 'pitcher' : position === 'C' ? 'catcher' : 'fielder';
    const motion = !moving ? null : position === 'C' ? (isSteal ? { rise: 0.25 } : receiving.C ?? (pitching && !inPlay ? { catch: arrive } : null))
      : { ...(position === 'P' && pitching ? { pitch: PLAY_TIME.windup } : {}), ...(position === ballFielder ? fielding : {}), ...(receiving[position] ?? {}) };
    // 포구자는 낙구 시점에, 커버·백업은 이동 거리에 따라 각자 도착한다.
    const timing = route && t ? coverageTiming([x, y], target, t, position === ballFielder,
      throws[receivers.indexOf(position)]?.at) : null;
    return playerSprite(x, y, defense, role, route, timing,
      who(defenseId, position === 'P' ? event?.pitcherId ?? game.pitcherIds?.[defenseId] : game.defense?.[defenseId]?.[position]), motion);
  });
  const ballTime = (delay, duration) => (t ? `;animation-delay:${sec(delay)};animation-duration:${sec(duration)}` : '');
  const flightTime = ballTime(t?.contact ?? 0, t?.flight ?? 0);
  const contact = flight ? `<path class="ball-trail" d="${flight.arc}" style="${flightTime.slice(1)}"/>
    ${flight.ground ? `<ellipse class="ball-shadow" rx="2.6" ry="1" style="offset-path:path('${flight.ground}')${flightTime}"/>` : ''}
    ${ballShape('ball-hit', `offset-path:path('${flight.arc}')${flightTime}`)}` : '';
  const throwBall = throws.map(leg => {
    const distance = Math.hypot(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]);
    const path = ballFlight('throw', `M${leg.from.join(' ')} L${leg.to.join(' ')}`, distance * 0.055);
    const time = ballTime(leg.start, leg.at - leg.start);
    return `<ellipse class="ball-shadow" rx="1.25" ry=".5" style="offset-path:path('${path.ground}')${time}"/>`
      + ballShape('ball-throw', `offset-path:path('${path.arc}')${time}`);
  }).join('');
  const stamps = moving ? calls.map(call => stamp(call)).join('') : '';
  const caughtRunner = caughtId ? playerSprite(...basesOnField[caught.to % 4], attack, 'caught-runner', runnerPath(caught.from, caught.to), run(caught.from, caught.to), who(offenseId, caughtId), { slide: true, caught: true, caughtAt: Math.max(calls[0]?.at ?? 0, t.runStart + (caught.to - caught.from) * PLAY_TIME.base) }) : '';
  const slow = moving && cameraOn() ? slowWindow(event, calls) : null;
  // 소리: 공이 미트에 꽂히거나 방망이에 맞는 소리, 홈팀에 좋은 장면은 함성, 원정팀에 좋은 장면은 아쉬움.
  const homeAttack = offenseId === game.homeId;
  const crowd = (homeGood, at, level = 1) => (homeGood ? `cheer:${level}@${at.toFixed(2)}` : `groan@${at.toFixed(2)}`);
  const cues = !moving ? [] : [
    pitching && !inPlay ? `mitt@${arrive.toFixed(2)}` : '',
    ...throws.map(leg => `mitt@${leg.at.toFixed(2)}`),
    inPlay ? `crack@${arrive.toFixed(2)}` : '',
    event.outcome === 'K' ? crowd(!homeAttack, arrive + 0.1, before[1] || before[2] ? 2 : 1) : '',
    event.outcome === 'HR' && t ? crowd(homeAttack, t.landed, 3) : '',
    event.runs && event.outcome !== 'HR' ? crowd(homeAttack, t?.scoreAt ?? t?.end ?? arrive + 0.3, Math.min(3, event.runs + 1)) : '',
    hit && !event.runs && t ? crowd(homeAttack, t.landed) : '',
    ...calls.map(call => crowd(call.safe === homeAttack, call.at))
  ].filter(Boolean);
  // 타석의 선수 한 명이 스윙부터 주루까지 이어서 움직인다. 정지 화면에는 도착한 베이스에만 그린다.
  const batter = moving || !event || isSteal ? playerSprite(172, 250, attack, 'batter',
    batterTo ? runnerPath(0, batterTo) : '', batterTo ? run(0, batterTo) : null,
    hitter,
    { swing: moving && inPlay ? arrive : null, slide: batterTo === 2 || batterTo === 3, leave: groundOut || batterTo === 4 }) : '';
  const caption = event ? `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.outs ?? event.beforeOuts}아웃` : '경기 시작 전';
  const finalCount = countAfter(event?.pitches);
  // 타구가 나오면 공이 맞는 순간 전체 구도로 빠지고, 삼진·볼넷은 홈플레이트 구도에 머문다.
  // 구도에 넣을 곳: 공이 떨어지는 자리, 송구가 가는 자리, 주자가 뛰는 베이스(주자가 뛰면 홈도).
  const legs = moving && inPlay ? runnerLegs(event) : [];
  const spots = [landing, ...throws.flatMap(leg => [leg.from, leg.to]), ...[...legs, ...(caught ? [[caught.from, caught.to]] : [])].flatMap(([from, to]) => [basesOnField[from % 4], basesOnField[to % 4]]), ...(legs.length ? [basesOnField[0]] : [])].filter(Boolean).map(project);
  const stealBases = isSteal ? [basesOnField[event.base], basesOnField[event.base + 1]].map(project) : [];
  const tracking = moving && inPlay && cameraOn() && spots.length;
  const camera = !cameraOn() ? ' wide' : !event ? '' : isSteal ? (moving ? ` cam-out" style="${cameraFrame(stealBases)};animation-delay:.1s` : ` cam-hold" style="${cameraFrame(stealBases)}`)
    : !inPlay ? ' zoom' : moving && spots.length ? ` cam-out" style="${cameraFrame(spots)};animation-delay:${sec(arrive)}` : '';
  return `<div class="field" data-play="${event?.outcome ?? ''}" data-replay="${game.events.length}-end"${slow ? ` data-slow="${slow.map(v => v.toFixed(2)).join(',')}"` : ''}${cues.length ? ` data-sfx="${cues.join(',')}"` : ''}>
    ${tracking ? broadcastCamera(t, spots, throws, calls, kind) : `<div class="cam${camera}">`}<svg viewBox="0 0 400 300" role="img" aria-label="${caption}, ${bases.map((id, i) => id ? `${i + 1}루 주자 있음` : '').filter(Boolean).join(', ') || '주자 없음'}">
      ${fieldGround(game, moving && event.runs ? null : event?.score ?? game.score, event ? `${event.inning}회${event.half === 'top' ? '초' : '말'}` : '')}
      ${byDepth([...defenders, batter, ...runners, ...scoring, stealRunner, caughtRunner])}
      ${pitching ? `${event.pitchTypes ? pitchBall(event, event.pitchTypes.length - 1, Boolean(t), inPlay) : ballShape('ball-pitch', `offset-path:path('${pitchPath('FF', false, inPlay)}');animation-duration:${sec(arrive - PLAY_TIME.windup)};animation-delay:${PLAY_TIME.windup}s`)}` : ''}${moving ? `${contact}${throwBall}${stamps}` : ''}
    </svg></div>
    ${playBoard(event, moving && kind === 'K' ? { end: arrive } : t, calls, countBoard(finalCount.balls, finalCount.strikes, event?.outs ?? game.outs, (event?.outs ?? game.outs) >= 3 ? [] : runnersOn(offenseId, bases)), caption)}
    ${event?.pitchTypes ? pitchTag(event, event.pitchTypes.length - 1, moving) : ''}
    ${moving ? momentEffect(game, event, t, attack, defense) : ''}
    ${changeover(game, event, moving, t)}
    ${event ? `<strong aria-hidden="true" class="field-result ${moving ? 'field-result-pop' : ''}" data-outcome="${event.outcome}"${moving ? ` style="animation-delay:${sec(t ? t.end : arrive + 0.07)}"` : ''}>${labels[event.outcome]}${event.runs ? ` · +${event.runs}점` : ''}</strong>` : ''}
  </div>`;
}

// 홈런 컷인에 쓸 타자 그림(이번 경기 유니폼).
function heroArt(game, event, kit) {
  const batter = team(event.offenseId).hitters.find(p => p.id === event.batterId);
  return batter ? playerArt(batter, kit) : '';
}

// 일반 삼진은 짧게, 득점권 삼진과 홈런·끝내기는 선수 원화와 함께 보여 준다.
export function momentEffect(game, event, t, attackKit, defenseKit) {
  if (event.outcome === 'K') {
    const pitcher = who(event.defenseId, event.pitcherId);
    const danger = event.beforeBases?.[1] || event.beforeBases?.[2];
    const strike = event.pitches?.at(-1) === 'C' ? '루킹 삼진' : '헛스윙 삼진';
    const at = PLAY_TIME.windup + pitchSeconds(event, (event.pitchTypes?.length ?? 1)-1, false) + .08;
    const name = event.pitcherName ?? pitcher?.name ?? '';
    if (danger && pitcher) return cutIn(playerArt(pitcher, defenseKit), team(event.defenseId).color,
      'STRIKE OUT!', [name, strike, event.outs === 3 ? '위기 탈출' : ''].filter(Boolean).join(' · '), at);
    return `<div class="fx-strike" aria-hidden="true" style="--fx-at:${sec(at)}"><strong>K</strong><span>${strike}</span></div>`;
  }
  if (!event.runs) return '';
  const turn = scoringTurn(game, event);
  const color = team(event.offenseId).color;
  if (turn === '끝내기' && event.outcome !== 'HR') {
    return cutIn(heroArt(game, event, attackKit), color, 'WALK-OFF!',
      [event.batterName, '끝내기', `+${event.runs}점`].filter(Boolean).join(' · '), t?.end ?? .8);
  }
  return scoringEffect(event, color, t, event.outcome === 'HR' ? heroArt(game,event,attackKit) : '', turn);
}

function cutIn(hero, color, title, sub, at) {
  return `<div class="fx-homer${hero ? ' cut' : ''}" aria-hidden="true" style="--fx:${color};--fx-at:${sec(at)}">
    ${hero ? '<span class="fx-cut"><span class="fx-cut-art">'+hero+'</span></span>' : ''}
    <div class="fx-copy"><strong>${title}</strong><span>${sub}</span></div>
  </div>`;
}

export function scoringEffect(event, color, t = null, hero = '', turn = '') {
  if (!event?.runs) return '';
  if (event.outcome === 'HR') {
    const title = turn === '끝내기' ? 'WALK-OFF HR!' : event.runs === 4 ? 'GRAND SLAM!' : 'HOME RUN!';
    const kind = ['', '솔로 홈런', '투런 홈런', '스리런 홈런', '만루 홈런'][event.runs];
    return cutIn(hero, color, title, [event.batterName, turn, kind].filter(Boolean).join(' · '), t?.landed ?? .7);
  }
  // 마지막 득점 주자까지 홈을 밟은 뒤 점수 변화를 표시한다.
  const at = t?.end ?? .8;
  return `<div class="fx-run" aria-hidden="true" style="--fx:${color};--fx-at:${sec(at)}">
    <strong>+${event.runs}</strong><span>${turn || '득점'}</span>
  </div>`;
}

export const PITCH_LABELS = { B: '볼', C: '루킹 스트라이크', S: '헛스윙', F: '파울', X: '인플레이' };
