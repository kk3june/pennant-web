// 경기 화면의 벤치 지시와 관전 버튼.
import { countLine } from './commentary.js';
import { rate } from '../format.js';
import { GAME_SHORTCUTS } from '../keys.js';
import { DEFAULT_TACTICS, benchPlayers, buntChance, expectedLine, fatigueLimit, hitAndRunAvailable, matchup, nextPitcher, pullRate, resolvePlan, shiftOn, stealChance } from '../sim.js';
import { state, team } from '../store.js';
import { pitchLog, renderPlays } from './boxscore.js';
import { handLabel, moraleBadge, pitchNames, playerPlan, readiness, tacticGroup, tacticLabel, tacticOptions } from './common.js';
import { PITCH_LABELS, countAfter, pitchText } from './field.js';

// 대타·대주자 선택. 주자 수가 바뀌어도 레이아웃이 그대로이도록 늘 두 칸(대타, 대주자)을 그린다.
// 대주자는 '주자|후보' 짝을 한 목록에서 고른다.
export function renderSubstitutes(game, mine, batting, player) {
  if (!batting) return '';
  const bench = benchPlayers(game, mine);
  const option = (value, p, prefix = '') => `<option value="${value}">${prefix}${p.name} · ${p.bench ?? p.position} · 정교 ${p.contact} / 장타 ${p.power} / 주력 ${p.speed}</option>`;
  const runners = game.bases.map((id, i) => id && { base: i + 1, runner: mine.hitters.find(p => p.id === id) }).filter(Boolean);
  const pairs = runners.flatMap(({ base, runner }) => bench.map(p => option(`${runner.id}|${p.id}`, p, `${base}루 ${runner.name} → `))).join('');
  const why = !bench.length ? '남은 후보 없음' : !runners.length ? '주자 없음' : '';
  return `<div class="substitutes"><label>대타 · ${player.name} 대신<select data-sub-out="${player.id}" ${bench.length ? '' : 'disabled'}><option value="">${bench.length ? '선택' : '남은 후보 없음'}</option>${bench.map(p => option(p.id, p)).join('')}</select></label><label>대주자<select data-sub-pair ${why ? 'disabled' : ''}><option value="">${why || '주자와 후보 선택'}</option>${pairs}</select></label><p>교체된 선수는 이 경기에 다시 나올 수 없습니다.</p></div>`;
}

export function matchupLine(hitter, pitcher, batting, pitching, approach = 'balanced') {
  const { score, grade } = matchup(hitter, pitcher);
  const line = expectedLine(hitter, pitcher, batting, pitching, approach);
  return `<p class="matchup-line"><b class="grade-${score >= 8 ? 'hitter' : score <= -8 ? 'pitcher' : 'even'}">상성 · ${grade} (${score > 0 ? '+' : ''}${score})</b> · ${hitter.hand === pitcher.hand ? '같은 손' : '반대 손'} 대결 · 예상 출루율 ${rate(line.obp)} · 피안타율 ${rate(line.avg)} · 삼진율 ${Math.round(line.k * 100)}%</p>`;
}

// 지금 벤치가 마주한 상황: 공격인지, 지시할 선수와 상대, 적용될 지시.
function benchContext(game) {
  const mine = team(state.teamId);
  const plan = { ...DEFAULT_TACTICS, ...game.tactics[mine.id] };
  const current = game.pitcherIds[mine.id];
  const batting = (game.half === 'top' ? game.awayId : game.homeId) === mine.id;
  const player = batting
    ? mine.hitters.find(p => p.id === game.lineups[mine.id][game.cursor[mine.id] % 9])
    : mine.pitchers.find(p => p.id === current);
  const other = team(mine.id === game.homeId ? game.awayId : game.homeId);
  const rival = batting ? nextPitcher(game, other)
    : other.hitters.find(p => p.id === game.lineups[other.id][game.cursor[other.id] % 9]);
  const next = resolvePlan(game, mine.id, player, batting ? 'batting' : 'pitching', rival);
  const hitAndRun = batting && game.hitAndRun === mine.id;
  const instruction = hitAndRun ? '히트앤드런' : tacticLabel(batting ? 'batting' : 'pitching', next.value);
  return { mine, plan, current, batting, player, other, rival, next, hitAndRun, instruction };
}

// 타구 성향: 당겨치는 비율과, 수비 중이면 시프트 적용 여부.
function sprayLine(hitter, batting, plan, defending) {
  const pull = Math.round(pullRate(hitter, batting) * 100);
  const side = hitter.hand === 'left' ? '우측' : '좌측';
  const shift = defending ? ` · 시프트 ${shiftOn(plan.shift, hitter) ? '적용' : '미적용'}` : '';
  return `<p class="spray-line">${hitter.name} 타구 성향 · ${side}으로 당겨치기 ${pull}%${pull >= 62 ? ' (시프트 유리)' : pull <= 40 ? ' (시프트 불리)' : ''}${shift}</p>`;
}


// 하단 작전 바의 원터치 지시. 늘 두 칸이고 칸마다 크기가 같아 상황이 바뀌어도 바가 흔들리지 않는다.
// 공격: 도루(가능한 베이스) · 번트 또는 히트앤드런, 수비: 전진 수비 또는 병살 대형 · 고의사구
const dockButton = (attrs, title, note, enabled = true, pressed = null) =>
  `<button class="dock-play${pressed ? ' selected' : ''}" ${attrs}${pressed === null ? '' : ` aria-pressed="${pressed}"`}${enabled ? '' : ' disabled'}><b>${title}</b><small>${note}</small></button>`;

function quickPlays(game, ctx) {
  const { mine, plan, batting } = ctx;
  if (batting) {
    const base = [1, 2].find(b => stealChance(game, mine, b) !== null);
    const steal = base ? dockButton(`data-action="steal" data-base="${base}"`, `${base + 1}루 도루`, `${Math.round(stealChance(game, mine, base) * 100)}%`) : dockButton('data-action="steal" data-base="1"', '도루', '주자 없음', false);
    const bunt = buntChance(game, mine);
    const second = bunt !== null ? dockButton('data-action="bunt"', '번트', `${Math.round(bunt * 100)}%`)
      : hitAndRunAvailable(game, mine) || ctx.hitAndRun ? dockButton('data-action="hit-and-run"', '히트앤드런', ctx.hitAndRun ? '취소' : '지시', true, ctx.hitAndRun)
        : dockButton('data-action="bunt"', '번트', '주자 없음', false);
    return steal + second;
  }
  const third = game.bases[2];
  const [group, on, title] = third ? ['infield', 'in', '전진 수비'] : ['infield', 'dp', '병살 대형'];
  const active = plan[group] === on;
  return dockButton(`data-action="live-tactic" data-group="${group}" data-value="${active ? 'normal' : on}"`, title, active ? '켜짐' : '꺼짐', true, active)
    + dockButton('data-action="ibb"', '고의사구', '타자 거르기');
}

// 하단 작전 바에 띄울 경고: 후반 접전 득점권, 지친 투수.
function benchAlert(game, ctx) {
  if (game.pauseReason) return game.pauseReason;
  const close = Math.abs(game.score[game.homeId] - game.score[game.awayId]) <= 2;
  const pitcher = ctx.mine.pitchers.find(p => p.id === ctx.current);
  if (!ctx.batting && game.pitcherFaced[ctx.current] > fatigueLimit(pitcher, game.load)) return '투수 구위 저하 · 교체 검토';
  if (close && game.inning >= 7 && (game.bases[1] || game.bases[2])) return '후반 접전 득점권';
  return '';
}

// 경기 중 벤치: 모바일에서는 하단 작전 바 + 아래에서 올라오는 작전 시트, 넓은 화면에서는 옆 패널에 그대로 펼친다.
export function renderBench(game, partial = false, open = false) {
  if (game.finished) return '';
  const ctx = benchContext(game);
  const alert = benchAlert(game, ctx);
  const dock = `<div class="bench-dock${alert ? ' alert' : ''}"><div class="dock-info"><small>${ctx.batting ? '공격' : '수비'}${alert ? ` · ${alert}` : ` · ${ctx.player.name} vs ${ctx.rival.name}`}</small><strong>${ctx.batting ? '타격' : '투구'} ${ctx.instruction}</strong></div><div class="dock-actions">${quickPlays(game, ctx)}<button class="dock-open" data-action="sheet-open" aria-expanded="${open}" aria-controls="bench-sheet">작전 ▲</button></div></div>`;
  return `${dock}<div class="bench-sheet${open ? ' open' : ''}" id="bench-sheet">${renderLiveControls(game, partial, ctx)}</div>${open ? '<div class="sheet-backdrop" data-action="sheet-close" aria-hidden="true"></div>' : ''}`;
}

// 벤치 상태 한 줄: 승부처 알림, 타석 진행 중 안내, 다음 타석 안내 중 하나. 늘 같은 자리·같은 높이로 그린다.
function benchStatus(game, partial, ctx) {
  if (game.pauseReason && !partial) return `<p class="bench-status pause-hint" role="status">승부처 · ${game.pauseReason}</p>`;
  if (partial) return '<p class="bench-status" role="status">타석 진행 중입니다. 지시하면 이 타석 결과를 먼저 보여 주고 다음 타석부터 적용합니다.</p>';
  return `<p class="bench-status" role="status">다음 타석 · ${ctx.batting ? ctx.player.name : ctx.rival.name} 타석 · 지시는 이 타석부터 적용됩니다.</p>`;
}

export function renderLiveControls(game, partial = false, ctx = benchContext(game)) {
  if (game.finished) return '';
  const { mine, plan, current, batting, player, other, rival, next, hitAndRun, instruction } = ctx;
  const side = batting ? 'offense' : 'defense';
  // skip: 작전 버튼 칸에 이미 있는 지시(수비의 내야 위치·시프트)는 빼고 그린다.
  const groups = (wanted, compact, skip = []) => tacticOptions.filter(group => wanted.includes(group.side) && !skip.includes(group.group)).map(group => tacticGroup(group, plan, 'live-tactic', compact)).join('');
  const otherPlan = { ...DEFAULT_TACTICS, ...game.tactics[other.id] };
  return `<div class="live-controls"><div class="sheet-head"><h3>벤치 지시 · ${batting ? '공격' : '수비'}</h3><button class="sheet-close" data-action="sheet-close">닫기 ▼</button></div>${benchStatus(game, partial, ctx)}
    <div class="next-order"><strong>${player.name} ${moraleBadge(player)} · ${batting ? '타격' : '투구'} ${instruction}</strong> (${hitAndRun ? '작전' : next.source})
    <p>상대 ${rival.name} · ${handLabel(rival)} · 상성 능력치 ${player[rival.hand]} 대 ${rival[player.hand]}</p>
    ${batting ? matchupLine(player, rival, next.value, otherPlan.pitching, plan.approach) : matchupLine(rival, player, otherPlan.batting, next.value)}
    ${batting ? sprayLine(player, next.value, plan, false) : sprayLine(rival, otherPlan.batting, plan, true)}</div>
    ${renderPlays(game, batting, rival)}
    <div class="sheet-tactics">${batting ? groups([side, 'both'], true) : groups(['defense', 'both'], true, ['infield', 'shift'])}</div>
    ${renderSubstitutes(game, mine, batting, player)}<p class="repertoire">마운드 구종 · ${pitchNames(mine.pitchers.find(p => p.id === current))}</p><label for="live-pitcher">마운드 · ${game.pitchCount?.[current] ?? 0}구 · ${game.pitcherFaced[current]}타자 상대 / 피로 기준 ${Math.max(0, fatigueLimit(mine.pitchers.find(p => p.id === current), game.load))}타자</label><select id="live-pitcher">${mine.pitchers.map(p => `<option value="${p.id}" ${p.id === current ? 'selected' : ''} ${game.removedPitchers[mine.id].includes(p.id) ? 'disabled' : ''}>${p.name} · 구위 ${p.stuff} / 제구 ${p.control}${game.removedPitchers[mine.id].includes(p.id) ? ' · 교체됨' : ' · ' + readiness(p, game.load)}</option>`).join('')}</select>
    <details class="orders-toggle" data-key="other-side"><summary>${batting ? '수비' : '공격'} 전술 미리 정하기</summary><div class="sheet-tactics">${groups([batting ? 'defense' : 'offense'], true)}</div></details>
    ${playerPlan(player, plan, false)}<p>변경한 지시는 다음 타석부터 적용됩니다.</p></div>`;
}

// 타석 도중의 중계 문구. 결과는 마지막 공에서 공개한다.
export function pitchCall(game, event, shown) {
  const code = event.pitches[shown - 1];
  const { balls, strikes } = countAfter(event.pitches, shown);
  const half = `${event.inning}회 ${event.half === 'top' ? '초' : '말'}`;
  return `<div class="play-call" aria-live="polite" aria-atomic="true"><span class="sr-only">${half}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}, ${balls}볼 ${strikes}스트라이크 ${event.beforeOuts}아웃.</span><span>${event.batterName} · ${event.pitcherName} 상대</span><strong>${shown}구 ${PITCH_LABELS[code]}</strong>${countLine(event, balls, strikes) ? `<em class="call-line">${countLine(event, balls, strikes)}</em>` : ''}${event.pitchTypes ? `<span>${pitchText(event, shown - 1)}</span>` : ''}${event.hitAndRun ? '<span>히트앤드런 작전 중</span>' : ''}${pitchLog(event, shown)}</div>`;
}

export function shortcutKeys(action) {
  const keys = GAME_SHORTCUTS.find(s => s.action === action).keys.map(k => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k));
  return [...new Set(keys)].join(' ');
}

export function shortcutHint() {
  return `<p class="shortcut-hint">단축키 ${GAME_SHORTCUTS.map(s => `<kbd>${s.label}</kbd> ${s.title}`).join(' · ')}</p>`;
}
