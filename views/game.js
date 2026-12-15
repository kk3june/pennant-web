import { dateLabel } from '../calendar.js';
import { TEAM_INFO } from '../data.js';
import { innings, labels, rate } from '../format.js';
import { GAME_SHORTCUTS } from '../keys.js';
import { DEFAULT_TACTICS, PITCH_TYPES, fielderFor, benchPlayers, buntChance, expectedLine, fatigueLimit, hitAndRunAvailable, matchup, nextPitcher, resolvePlan, stealChance } from '../sim.js';
import { schedule, state, team } from '../store.js';
import { brandButton, dateOf, handLabel, moraleBadge, pitchNames, playerPlan, readiness, tacticOptions } from './dashboard.js';

export const SPEEDS = [0.5, 1, 2, 4];

// 자동 관전 간격(1배속): 투구 1.2초, 결과는 삼진·볼넷 1.7초·타구 2.4초, 득점이 나면 0.6초 더.
export const AUTO_MS = { pitch: 1800, quickResult: 1900, result: 2400, runs: 600 };

export const basesOnField = [[200, 254], [309, 171], [200, 91], [91, 171]];

export const fielders = {
  LF: [69, 96], CF: [200, 51], RF: [331, 96],
  '3B': [77, 156], SS: [154, 124], '2B': [246, 124], '1B': [323, 156],
  P: [200, 161], C: [200, 270]
};

export function defensivePlay(event) {
  const targets = {};
  const play = { targets, flight: '', relay: '' };
  if (!event) return play;
  const { outcome } = event;
  // 실책은 원래 아웃이 될 타구처럼 날아가되, 공을 놓쳐 송구가 없다.
  if (outcome === 'E') return { ...defensivePlay({ ...event, outcome: event.errorOn ?? 'GO' }), relay: '' };
  if ((outcome === 'SB' || outcome === 'CS') && event.base === 2) {
    targets['3B'] = [99, 165];
    targets.C = [196, 259];
    play.relay = 'M196 247 L99 165';
    return play;
  }
  if (outcome === 'SB' || outcome === 'CS') {
    targets.SS = [190, 91];
    targets['2B'] = [218, 78];
    targets.C = [207, 259];
    play.relay = 'M207 247 L190 81';
    return play;
  }
  if (['SAC', 'BH', 'BF'].includes(outcome)) {
    targets.P = [200, 218];
    targets['1B'] = [312, 172];
    targets['3B'] = [150, 206];
    play.flight = 'M200 247 L200 222';
    play.relay = outcome === 'BF' ? `M200 222 L${event.beforeBases[1] ? '91 171' : '309 171'}` : 'M200 222 L309 168';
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
  if (outcome === 'SF' || event.note?.includes('홈에서 아웃')) play.relay = `M${x} ${y} L200 247`;
  return play;
}

// 구단마다 고유 유니폼을 입는다. 두 팀 상의 색이 비슷하면 원정팀만 보조 유니폼으로 갈아입는다.
function colorDistance(a, b) {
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

// kit: 유니폼 색 묶음, 또는 구단 번호(그 구단의 기본 유니폼).
export function playerSprite(x, y, kit, role, path = '', action = '') {
  if (typeof kit === 'number') kit = uniform(kit);
  const position = path ? `class="sprite-route" style="offset-path:path('${path}')"` : `transform="translate(${x} ${y})"`;
  return `<g data-role="${role}" ${position} color="${kit.jersey}">
    <ellipse cy="2" rx="8" ry="3" fill="#102a21" opacity=".57"/>
    <g class="pixel-player ${action}">
      <path d="M-5 0v-4h2v-4h-3v-6h-2v-5h3v-6h3v-2h7v2h3v5h-2v5h3v5h-4v6h3v4h-7v-5h-3v5z" fill="#163039"/>
      <path d="M-5-19h10v5H-5z" fill="#efb989"/>
      <path d="M-5-24h10v5H-5zm10 4h4v2H5z" fill="${kit.cap}"/>
      <path d="M-5-14H5v8H-5zm-2 1h2v5h-2zm12 0h3v5H5z" fill="${kit.jersey}"/>
      <path d="M-5-12h10v1H-5zm-2 3h2v1h-2zm12 0h3v1H5z" fill="${kit.trim}"/>
      <path d="M-4-6h9v2H3v3H0v-3h-1v3h-3z" fill="${kit.pants}"/>
      ${role === 'batter' ? '<path d="M8-13h2v-4h2v-4h2v-4h2v6h-2v4h-2v4h-4z" fill="#e8bf82"/>' : ''}
    </g></g>`;
}

export function runnerPath(from, to) {
  const points = basesOnField.concat([basesOnField[0]]).slice(from, to + 1);
  return points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
}

function fieldGround(bases) {
  return `<defs><pattern id="mowing" width="40" height="24" patternUnits="userSpaceOnUse"><rect width="40" height="24" fill="#2d6448"/><path d="M0 0h40v12H0z" fill="#376e4e"/></pattern></defs>
      <rect width="400" height="302" fill="#18342e"/>
      <path d="M200 270 L8 117 Q200 -86 392 117 Z" fill="url(#mowing)" stroke="#c7a879" stroke-width="4"/>
      <path d="M200 264 L72 165 Q200 42 328 165 Z" fill="#a77951"/>
      <path d="M200 240 L112 171 L200 104 L288 171 Z" fill="#32664a"/>
      <path d="M11 117 L200 254 L389 117" fill="none" stroke="#e4d5ac" stroke-width="1.5"/>
      <ellipse cx="200" cy="159" rx="16" ry="8" fill="#a77951"/>
      ${basesOnField.map(([x, y], i) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" transform="rotate(45 ${x} ${y})" fill="${i && bases[i - 1] ? '#ffd387' : '#f6e9c6'}"/>`).join('')}`;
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

export function countBoard(balls, strikes, outs) {
  const lamps = (n, max) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  return `<div class="count-board" role="img" aria-label="${Math.min(balls, 4)}볼 ${Math.min(strikes, 3)}스트라이크 ${outs}아웃"><span class="count-b"><b>B</b>${lamps(Math.min(balls, 3), 3)}</span><span class="count-s"><b>S</b>${lamps(Math.min(strikes, 2), 2)}</span><span class="count-o"><b>O</b>${lamps(Math.min(outs, 2), 2)}</span></div>`;
}

// 구종별 공 궤적(마운드→홈). 좌투수는 좌우가 반대로 휜다.
const PITCH_PATHS = {
  FF: [[200, 150], [200, 198], [200, 247]],
  FC: [[200, 150], [201, 215], [206, 247]],
  SL: [[200, 150], [196, 205], [214, 247]],
  CU: [[200, 144], [188, 166], [202, 247]],
  CH: [[200, 150], [199, 200], [198, 247]],
  FS: [[200, 150], [200, 232], [200, 250]]
};

export function pitchPath(type = 'FF', lefty = false) {
  const flip = ([x, y]) => [lefty ? 400 - x : x, y];
  const [a, b, c] = (PITCH_PATHS[type] ?? PITCH_PATHS.FF).map(flip);
  return `M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`;
}

// 공이 날아가는 시간: 145km 기준 0.42초, 느린 공일수록 길다.
function pitchBall(event, index, slow = true) {
  const [type, speed] = event?.pitchTypes?.[index] ?? ['FF', 145];
  const lefty = team(event.defenseId)?.pitchers.find(p => p.id === event.pitcherId)?.hand === 'left';
  const duration = ((slow ? 0.55 : 0.24) * 145 / speed).toFixed(2);
  return `<circle class="field-ball ball-pitch" r="3.5" style="offset-path:path('${pitchPath(type, lefty)}');animation-duration:${duration}s"/>`;
}

// 던지는 순간 띄우는 구종·구속 표시. 다음 공까지 남아 있어 읽을 시간이 충분하다.
function pitchTag(event, index, animate) {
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
  const runners = bases.map((id, i) => id ? playerSprite(...basesOnField[i + 1], attack, 'runner') : '').join('');
  const defenders = Object.entries(fielders).map(([position, [x, y]]) => playerSprite(x, y, defense, position === 'P' ? 'pitcher' : 'fielder', '', animate && position === 'P' ? 'pitch-motion' : '')).join('');
  const swung = code === 'S' || code === 'F';
  const foul = code === 'F' ? (shown % 2 ? 'M200 247 Q130 215 40 196' : 'M200 247 Q270 215 360 196') : '';
  const { balls, strikes } = countAfter(event.pitches, shown);
  const caption = `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.beforeOuts}아웃`;
  return `<div class="field" data-view="pitch" data-play="pitch-${code}" data-replay="${game.events.length}-${shown}">
    <svg viewBox="0 0 400 302" role="img" aria-label="${caption}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}">
      ${fieldGround(bases)}
      ${defenders}
      ${playerSprite(184, 253, attack, 'batter', '', animate && swung ? 'swing-motion' : '')}
      ${runners}
      ${animate ? pitchBall(event, shown - 1) : ''}
      ${animate && foul ? `<path class="ball-trail foul-trail" d="${foul}"/><circle class="field-ball ball-foul" r="3.5" style="offset-path:path('${foul}')"/>` : ''}
    </svg>
    ${countBoard(balls, strikes, event.beforeOuts)}
    <div class="field-caption">${caption}</div>
    ${pitchTag(event, shown - 1, animate)}
    <strong aria-hidden="true" class="field-result ${animate ? 'field-result-pop' : ''}" data-outcome="pitch-${code}">${shown}구 ${PITCH_LABELS[code]}</strong>
  </div>`;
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
  const swing = hit || groundOut ? 'swing-motion batter-exit' : 'swing-motion';
  const before = event?.beforeBases ?? [];
  const runners = bases.map((id, i) => {
    if (!id) return '';
    const previous = before.indexOf(id) + 1;
    const base = i + 1;
    return playerSprite(...basesOnField[base], attack, 'runner', moving && previous < base ? runnerPath(previous, base) : '');
  }).join('');
  const scoring = moving && event.runs ? before.map((id, i) => id && !bases.includes(id)
    ? playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(i + 1, 4), 'runner-exit') : '').join('') : '';
  const extraRunner = moving && event.outcome === 'HR'
    ? playerSprite(...basesOnField[0], attack, 'scoring-runner', runnerPath(0, 4), 'runner-exit')
    : moving && event.outcome === 'CS'
      ? playerSprite(...basesOnField[event.base + 1], attack, 'caught-runner', runnerPath(event.base, event.base + 1), 'runner-exit') : '';
  const { targets, flight, relay } = defensivePlay(moving ? event : null);
  const defenders = Object.entries(fielders).map(([position, [x, y]]) => {
    const target = targets[position];
    const route = target ? `M${x} ${y} L${target[0]} ${target[1]}` : '';
    const pitching = moving && !isSteal && position === 'P';
    return playerSprite(x, y, defense, position === 'P' ? 'pitcher' : 'fielder', route, pitching ? 'pitch-motion' : '');
  }).join('');
  const contact = flight ? `<path class="ball-trail" d="${flight}"/>
    <circle class="field-ball ball-hit" r="3.5" style="offset-path:path('${flight}')"/>` : '';
  const throwBall = relay ? `<circle class="field-ball ball-throw" r="3.5" style="offset-path:path('${relay}')"/>` : '';
  const caption = event ? `${event.inning}회 ${event.half === 'top' ? '초' : '말'} · ${event.outs ?? event.beforeOuts}아웃` : '경기 시작 전';
  const finalCount = countAfter(event?.pitches);
  return `<div class="field" data-play="${event?.outcome ?? ''}" data-replay="${game.events.length}-end">
    <svg viewBox="0 0 400 302" role="img" aria-label="${caption}, ${bases.map((id, i) => id ? `${i + 1}루 주자 있음` : '').filter(Boolean).join(', ') || '주자 없음'}">
      ${fieldGround(bases)}
      ${defenders}
      ${playerSprite(184, 253, attack, 'batter', '', moving && inPlay ? swing : '')}
      ${runners}${scoring}${extraRunner}
      ${groundOut ? playerSprite(309, 171, attack, 'out-runner', runnerPath(0, 1), 'runner-exit') : ''}
      ${moving ? `${event.pitchTypes ? pitchBall(event, event.pitchTypes.length - 1, false) : `<circle class="field-ball ball-pitch" r="3.5" style="offset-path:path('M200 150 L200 247')"/>`}${contact}${throwBall}` : ''}
    </svg>
    ${countBoard(finalCount.balls, finalCount.strikes, event?.outs ?? game.outs)}
    <div class="field-caption">${caption}</div>
    ${event?.pitchTypes ? pitchTag(event, event.pitchTypes.length - 1, moving) : ''}
    ${moving ? scoringEffect(event, attackColor) : ''}
    ${event ? `<strong aria-hidden="true" class="field-result ${moving ? 'field-result-pop' : ''}" data-outcome="${event.outcome}">${labels[event.outcome]}${event.runs ? ` · +${event.runs}점` : ''}</strong>` : ''}
  </div>`;
}

export function renderLineScore(game, current, animate = false) {
  const shownScore = current?.score ?? { [game.homeId]: 0, [game.awayId]: 0 };
  const bump = id => (animate && current?.runs && current.offenseId === id ? ` class="score-bump" style="--fx:${team(id).color}"` : '');
  return `<div class="line-score" data-replay="${game.events.length}"><div class="score-team"><span>${team(game.awayId).short}</span><strong${bump(game.awayId)}>${shownScore[game.awayId]}</strong></div><span class="score-colon">:</span><div class="score-team"><span>${team(game.homeId).short}</span><strong${bump(game.homeId)}>${shownScore[game.homeId]}</strong></div></div>`;
}

// 득점·홈런 연출. 홈런은 외야 위로 불꽃과 큰 문구, 그 밖의 득점은 '+N점' 문구가 떠오른다.
export function scoringEffect(event, color) {
  if (!event?.runs) return '';
  if (event.outcome === 'HR') {
    const sparks = Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg;--d:${48 + (i % 3) * 18}px;--c:${i % 2 ? color : '#ffd387'}"></i>`).join('');
    return `<div class="fx-homer" aria-hidden="true" style="--fx:${color}"><span class="fx-flash"></span><span class="fx-sparks">${sparks}</span><strong class="fx-title">${event.runs === 4 ? 'GRAND SLAM!' : 'HOME RUN!'}</strong><em class="fx-runs">+${event.runs}점</em></div>`;
  }
  return `<div class="fx-run" aria-hidden="true" style="--fx:${color}"><strong>+${event.runs}</strong><span>득점</span></div>`;
}

export function renderBoxScore(game) {
  const rows = [game.awayId, game.homeId];
  const max = Math.max(...rows.map(id => game.innings[id].length));
  const inningHeads = Array.from({ length: max }, (_, i) => `<th>${i + 1}</th>`).join('');
  const scoreRows = rows.map(id => `<tr><th>${team(id).short}</th>${Array.from({ length: max }, (_, i) => `<td>${game.innings[id][i] ?? (game.innings[id][i] === null ? '–' : '')}</td>`).join('')}<td class="total">${game.score[id]}</td><td>${game.hits[id]}</td><td>${game.errors?.[id] ?? 0}</td></tr>`).join('');
  const hitters = rows.map(id => `<div class="batting-group"><h3>${team(id).name}</h3><table class="batting-table"><thead><tr><th>타자</th><th>타수</th><th>안타</th><th>타점</th><th>홈런</th></tr></thead><tbody>${team(id).hitters.filter(p => game.lineups[id].includes(p.id) || game.removedHitters?.[id]?.includes(p.id)).map(p => { const s = game.batting[p.id]; return `<tr><td>${p.name}</td><td>${s.ab}</td><td>${s.h}</td><td>${s.rbi}</td><td>${s.hr}</td></tr>`; }).join('')}</tbody></table></div>`).join('');
  // 등판 순서: 내려간 투수들, 그다음 마운드의 투수
  const used = id => [...game.removedPitchers[id], game.pitcherIds[id]].map(pid => team(id).pitchers.find(p => p.id === pid)).filter(Boolean);
  const pitchers = game.pitching ? rows.map(id => `<div class="batting-group"><h3>${team(id).short} 투수</h3><table class="batting-table"><thead><tr><th>투수</th><th>이닝</th><th>피안타</th><th>실점</th><th>자책</th><th>볼넷</th><th>삼진</th><th>투구</th></tr></thead><tbody>${used(id).map(p => { const s = game.pitching[p.id] ?? { outs: 0, h: 0, r: 0, er: 0, bb: 0, k: 0 }; return `<tr><td>${p.name}</td><td>${innings(s.outs)}</td><td>${s.h}</td><td>${s.r}</td><td>${s.er}</td><td>${s.bb}</td><td>${s.k}</td><td>${game.pitchCount?.[p.id] ?? 0}</td></tr>`; }).join('')}</tbody></table></div>`).join('') : '';
  return `<section class="panel box-panel"><div class="panel-heading"><div><p class="eyebrow">BOX SCORE</p><h2>경기 기록</h2></div></div><div class="table-wrap"><table class="inning-table"><thead><tr><th>팀</th>${inningHeads}<th>R</th><th>H</th><th>E</th></tr></thead><tbody>${scoreRows}</tbody></table></div><div class="batting-grid">${hitters}${pitchers}</div></section>`;
}

export function renderTacticReview(game) {
  const plan = game.tactics[state.teamId] ?? DEFAULT_TACTICS;
  const label = (group, value) => tacticOptions.find(item => item.group === group).choices.find(([id]) => id === value)?.[1] ?? '균형';
  const sources = game.events.map(e => e.offenseId === state.teamId ? e.battingSource : e.pitchingSource).filter(Boolean);
  const summary = ['팀', '개인', '상성', '후반', '득점권'].map(name => `${name} ${sources.filter(source => source === name).length}타석`).join(' · ');
  const decisions = game.decisions?.filter(item => item.teamId === state.teamId).length ?? 0;
  return `<section class="panel tactics-review"><div><p class="eyebrow">GAME PLAN REVIEW</p><h2>적용된 전술</h2></div><div class="review-tags"><span>타격 · ${label('batting', plan.batting)}</span><span>투구 · ${label('pitching', plan.pitching)}</span><span>후반 · ${label('late', plan.late)}</span><span>경기 중 변경 · ${decisions}회</span></div><p>${sources.length ? summary : '' }</p></section>`;
}

export function renderPlays(game, batting) {
  const mine = team(state.teamId);
  if (!batting) return `<div class="steal-call"><span>다음 타자를 거르고 1루를 채웁니다.</span><button data-action="ibb">고의사구</button></div>`;
  const steals = [1, 2].map(base => {
    const chance = stealChance(game, mine, base);
    if (chance === null) return '';
    const runner = mine.hitters.find(player => player.id === game.bases[base - 1]);
    return `<div class="steal-call"><span>${runner.name} · 주력 ${runner.speed} · 도루 ${runner.steal} · 성공 확률 ${Math.round(chance * 100)}%</span><button data-action="steal" data-base="${base}">${base + 1}루 도루 지시</button></div>`;
  }).join('');
  const buntRate = buntChance(game, mine);
  const sacrifice = buntRate === null ? '' : `<div class="steal-call"><span>희생번트 · 성공 확률 ${Math.round(buntRate * 100)}% · 실패하면 선두 주자 아웃</span><button data-action="bunt">번트 지시</button></div>`;
  const ordered = game.hitAndRun === mine.id;
  const hitAndRun = hitAndRunAvailable(game, mine) ? `<div class="steal-call"><span>히트앤드런 · 다음 타석 정교 타격 · 땅볼이면 주자 진루, 삼진이면 주자 위험</span><button data-action="hit-and-run" aria-pressed="${ordered}" class="${ordered ? 'selected' : ''}">${ordered ? '지시 취소' : '히트앤드런'}</button></div>` : '';
  return steals + sacrifice + hitAndRun;
}

export function renderSubstitutes(game, mine, batting, player) {
  const bench = benchPlayers(game, mine);
  if (!batting || !bench.length) return '';
  const option = p => `<option value="${p.id}">${p.name} · ${p.bench ?? p.position} · 정교 ${p.contact} / 장타 ${p.power} / 주력 ${p.speed}</option>`;
  const runners = game.bases.map((id, i) => id ? `<label>${i + 1}루 대주자 · ${mine.hitters.find(p => p.id === id).name}<select data-sub-out="${id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>` : '').join('');
  return `<div class="substitutes"><label>대타 · ${player.name} 대신<select data-sub-out="${player.id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>${runners}<p>교체된 선수는 이 경기에 다시 나올 수 없습니다.</p></div>`;
}

export const PITCH_LABELS = { B: '볼', C: '루킹 스트라이크', S: '헛스윙', F: '파울', X: '인플레이' };

export function pitchLog(event, shown = event?.pitches?.length) {
  if (!event?.pitches) return '';
  const partial = shown < event.pitches.length;
  const chips = [...event.pitches].slice(0, shown).map((code, i) => {
    const kind = event.pitchTypes?.[i] ? `${PITCH_TYPES[event.pitchTypes[i][0]].name} ` : '';
    return `<span class="pitch pitch-${code}" title="${i + 1}구 ${pitchText(event, i)} ${PITCH_LABELS[code]}">${i + 1}구 ${kind}${PITCH_LABELS[code]}</span>`;
  }).join('');
  const { balls, strikes } = countAfter(event.pitches, shown);
  return `<div class="pitch-log" aria-label="투구 기록">${chips}<small>${partial ? `${shown}구 · ${balls}볼 ${strikes}스트라이크` : `${event.pitches.length}구 · 최종 ${Math.min(balls, 4)}볼 ${Math.min(strikes, 3)}스트라이크`}</small></div>`;
}

export function matchupLine(hitter, pitcher, batting, pitching) {
  const { score, grade } = matchup(hitter, pitcher);
  const line = expectedLine(hitter, pitcher, batting, pitching);
  return `<p class="matchup-line"><b class="grade-${score >= 8 ? 'hitter' : score <= -8 ? 'pitcher' : 'even'}">상성 · ${grade} (${score > 0 ? '+' : ''}${score})</b> · ${hitter.hand === pitcher.hand ? '같은 손' : '반대 손'} 대결 · 예상 출루율 ${rate(line.obp)} · 피안타율 ${rate(line.avg)} · 삼진율 ${Math.round(line.k * 100)}%</p>`;
}

export function renderLiveControls(game, partial = false) {
  if (game.finished) return '';
  const mine = team(state.teamId);
  const plan = game.tactics[mine.id] ?? DEFAULT_TACTICS;
  const current = game.pitcherIds[mine.id];
  const batting = (game.half === 'top' ? game.awayId : game.homeId) === mine.id;
  const player = batting
    ? mine.hitters.find(p => p.id === game.lineups[mine.id][game.cursor[mine.id] % 9])
    : mine.pitchers.find(p => p.id === current);
  const other = team(mine.id === game.homeId ? game.awayId : game.homeId);
  const rival = batting ? nextPitcher(game, other)
    : other.hitters.find(p => p.id === game.lineups[other.id][game.cursor[other.id] % 9]);
  const next = resolvePlan(game, mine.id, player, batting ? 'batting' : 'pitching', rival);
  const instruction = tacticOptions[batting ? 0 : 1].choices.find(([value]) => value === next.value)[1];
  return `<div class="live-controls"><h3>벤치 지시</h3>${game.pauseReason && !partial ? `<div class="pause-hint">${game.pauseReason}</div>` : ''}${partial ? '<p class="pitch-hint">타석 진행 중입니다. 지시하면 이 타석 결과를 먼저 보여 주고 다음 타석부터 적용합니다.</p>' : ''}${renderPlays(game, batting)}${renderSubstitutes(game, mine, batting, player)}
    <div class="next-order"><strong>${player.name} ${moraleBadge(player)} · ${batting ? '타격' : '투구'} ${batting && game.hitAndRun === mine.id ? '히트앤드런' : instruction}</strong> (${batting && game.hitAndRun === mine.id ? '작전' : next.source})
    <p>상대 ${rival.name} · ${handLabel(rival)} · 상성 능력치 ${player[rival.hand]} 대 ${rival[player.hand]}</p>
    ${batting ? matchupLine(player, rival, next.value, (game.tactics[other.id] ?? DEFAULT_TACTICS).pitching) : matchupLine(rival, player, (game.tactics[other.id] ?? DEFAULT_TACTICS).batting, next.value)}
    ${playerPlan(player, plan, true)}</div><p class="repertoire">마운드 구종 · ${pitchNames(mine.pitchers.find(p => p.id === current))}</p><label for="live-pitcher">마운드 · ${game.pitchCount?.[current] ?? 0}구 · ${game.pitcherFaced[current]}타자 상대 / 피로 기준 ${Math.max(0, fatigueLimit(mine.pitchers.find(p => p.id === current), game.load))}타자</label><select id="live-pitcher">${mine.pitchers.map(p => `<option value="${p.id}" ${p.id === current ? 'selected' : ''} ${game.removedPitchers[mine.id].includes(p.id) ? 'disabled' : ''}>${p.name} · 구위 ${p.stuff} / 제구 ${p.control}${game.removedPitchers[mine.id].includes(p.id) ? ' · 교체됨' : ' · ' + readiness(p, game.load)}</option>`).join('')}</select>${tacticOptions.map(group => `<div class="live-tactic"><span>${group.title}</span><div>${group.choices.map(([value, label]) => `<button data-action="live-tactic" data-group="${group.group}" data-value="${value}" class="${plan[group.group] === value ? 'selected' : ''}" aria-pressed="${plan[group.group] === value}">${label}</button>`).join('')}</div></div>`).join('')}<p>변경한 지시는 다음 타석부터 적용됩니다.</p></div>`;
}

export function moraleChangesPanel(game) {
  const all = game.moraleChanges ?? [];
  if (!all.length) return '';
  const players = team(state.teamId).hitters.length + team(state.teamId).pitchers.length;
  const average = Math.round(all.reduce((sum, c) => sum + c.delta, 0) / players * 10) / 10;
  const personal = all.filter(c => c.reasons.some(r => r !== '승리' && r !== '패배'))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 8);
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">DRESSING ROOM</p><h2>사기 변화</h2></div><span class="subtle">선수단 평균 ${average > 0 ? '+' : ''}${average}</span></div>
    ${personal.map(c => `<div class="recent-row"><strong>${c.name}</strong><em class="${c.delta > 0 ? 'win' : ''}">${c.delta > 0 ? '+' : ''}${c.delta} · ${c.reasons.filter(r => r !== '승리' && r !== '패배').join(', ')}</em></div>`).join('') || '<p class="empty">개인 사유로 사기가 크게 바뀐 선수는 없습니다.</p>'}</section>`;
}

// 타석 도중의 중계 문구. 결과는 마지막 공에서 공개한다.
function pitchCall(game, event, shown) {
  const code = event.pitches[shown - 1];
  const { balls, strikes } = countAfter(event.pitches, shown);
  const half = `${event.inning}회 ${event.half === 'top' ? '초' : '말'}`;
  return `<div class="play-call" aria-live="polite" aria-atomic="true"><span class="sr-only">${half}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}, ${balls}볼 ${strikes}스트라이크 ${event.beforeOuts}아웃.</span><span>${event.batterName} · ${event.pitcherName} 상대</span><strong>${shown}구 ${PITCH_LABELS[code]}</strong>${event.pitchTypes ? `<span>${pitchText(event, shown - 1)}</span>` : ''}${event.hitAndRun ? '<span>히트앤드런 작전 중</span>' : ''}${pitchLog(event, shown)}</div>`;
}

function shortcutKeys(action) {
  const keys = GAME_SHORTCUTS.find(s => s.action === action).keys.map(k => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k));
  return [...new Set(keys)].join(' ');
}

function shortcutHint() {
  return `<p class="shortcut-hint">단축키 ${GAME_SHORTCUTS.map(s => `<kbd>${s.label}</kbd> ${s.title}`).join(' · ')}</p>`;
}

// shown: 마지막 타석에서 지금까지 보여 준 공 수. 비어 있으면 타석 결과까지 모두 보여 준다.
export function renderGame(animate, autoPlaying = false, shown = null) {
  const game = state.currentGame;
  const event = game.events.at(-1) ?? null;
  const partial = Boolean(event?.pitches && shown !== null && shown < event.pitches.length);
  const ended = game.finished && !partial;
  const offense = team(game.half === 'top' ? game.awayId : game.homeId);
  const nextBatterId = game.lineups?.[offense.id]?.[(game.cursor?.[offense.id] ?? 0) % 9];
  const nextBatter = offense.hitters.find(player => player.id === nextBatterId);
  const nextSituation = !game.finished && !partial && nextBatter ? `다음 · ${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃 · ${nextBatter.name} 타석` : '';
  const mine = team(state.teamId);
  const progress = ended ? 100 : Math.min(98, Math.round(((game.inning - 1 + (game.half === 'bottom' ? 0.5 : 0)) / 9) * 100));
  return `<div class="shell"><header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="home">← 구단 화면</button></div><span class="top-meta">SEASON ${String(state.season).padStart(2, '0')} <span class="divider">/</span> ${game.postseason ? `POSTSEASON ${game.postseason === 'semi' ? 'SEMIFINAL' : 'FINAL'}` : `GAME ${state.round} <span class="divider">/</span> ${dateLabel(dateOf(state.round))}`}</span></header>
    <main><div class="game-top"><div><p class="eyebrow">LIVE MATCH CENTER</p><h1>${team(game.awayId).short} <span>vs</span> ${team(game.homeId).short}</h1></div><span class="game-status">${ended ? 'FINAL' : 'IN PROGRESS'}</span></div>
    <div class="game-grid"><section class="panel watch-panel">${partial ? renderLineScore(game, { score: event.beforeScore }) : renderLineScore(game, event, animate)}${partial ? renderPitchField(game, event, shown, animate) : renderField(game, event, animate)}${partial ? pitchCall(game, event, shown) : `<div class="play-call" aria-live="polite" aria-atomic="true">${event ? `<span class="sr-only">${event.inning}회 ${event.half === 'top' ? '초' : '말'}, ${team(game.awayId).short} ${event.score?.[game.awayId] ?? 0} 대 ${team(game.homeId).short} ${event.score?.[game.homeId] ?? 0}.</span>` : ''}<span>${event ? event.runnerName ?? `${event.batterName} · ${event.pitcherName} 상대` : '플레이 버튼을 눌러 경기를 관전하세요.'}</span><strong>${event ? `${labels[event.outcome]}${event.runs ? ` · ${event.runs}득점` : ''}` : 'PLAY BALL'}</strong>${event?.note ? `<span>${event.hitAndRun ? '히트앤드런 · ' : ''}${event.note}</span>` : ''}${pitchLog(event)}${nextSituation ? `<span>${nextSituation}</span>` : ''}</div>`}<div class="watch-controls"><button data-action="pitch" aria-keyshortcuts="${shortcutKeys('pitch')}" ${ended ? 'disabled' : ''}>다음 공 ›</button><button data-action="step" aria-keyshortcuts="${shortcutKeys('step')}" ${ended ? 'disabled' : ''}>다음 타석 ›</button><button data-action="auto" aria-keyshortcuts="${shortcutKeys('auto')}" ${ended ? 'disabled' : ''}>${autoPlaying ? '일시정지' : '자동 관전 ▶'}</button><button data-action="decision" aria-keyshortcuts="${shortcutKeys('decision')}" ${ended ? 'disabled' : ''}>승부처로 ›</button><button data-action="skip" ${ended ? 'disabled' : ''}>결과 바로 보기 »</button></div><div class="speed-controls" role="group" aria-label="자동 관전 속도"><span>자동 관전 속도</span>${SPEEDS.map(v => `<button data-action="speed" data-value="${v}" class="${state.speed === v ? 'selected' : ''}" aria-pressed="${state.speed === v}">${v}x</button>`).join('')}</div>${ended ? '' : shortcutHint()}<div class="progress"><div style="width:${progress}%"></div></div></section>
    <aside class="panel game-side">${renderLiveControls(game, partial)}${ended ? `<div class="result-callout"><span>${game.winnerId === null ? '무승부' : game.winnerId === mine.id ? '승리' : '패배'}</span><strong>${team(game.awayId).short} ${game.score[game.awayId]} : ${game.score[game.homeId]} ${team(game.homeId).short}</strong></div><button class="primary" data-action="continue">${game.postseason ? '포스트시즌으로 →' : state.round === schedule.length ? '시즌 결과 보기 →' : '다음 경기 준비 →'}</button>` : ''}<p class="eyebrow">MATCH FEED</p><h2>주요 장면</h2><div class="feed">${(partial ? game.events.slice(0, -1) : game.events).filter(e => e.runs || e.runnerName).slice(-7).reverse().map(e => `<div class="feed-item"><small>${e.inning}회 ${e.half === 'top' ? '초' : '말'}</small><strong>${e.runnerName ?? e.batterName} ${labels[e.outcome]}</strong><span>${e.runs ? `${e.runs}득점` : ''}</span></div>`).join('') || '<p class="empty">경기가 시작되면 주요 장면이 여기에 표시됩니다.</p>'}</div></aside></div>${ended ? `${moraleChangesPanel(game)}${renderTacticReview(game)}${renderBoxScore(game)}` : ''}</main><footer class="foot">경기 장면과 기록표는 동일한 시뮬레이션 결과를 사용합니다.</footer></div>`;
}
