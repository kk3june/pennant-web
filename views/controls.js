// 경기 화면의 벤치 지시와 관전 버튼.
import { countLine } from './commentary.js';
import { rate } from '../format.js';
import { GAME_SHORTCUTS } from '../keys.js';
import { DEFAULT_TACTICS, benchPlayers, buntChance, expectedLine, fatigueLimit, hitAndRunAvailable, matchup, nextPitcher, pullRate, resolvePlan, shiftOn, stealChance } from '../sim.js';
import { state, team } from '../store.js';
import { pitchLog, renderPlays } from './boxscore.js';
import { handLabel, moraleBadge, pitchNames, playerPlan, readiness, tacticGroup, tacticLabel, tacticOptions } from './common.js';
import { PITCH_LABELS, defensiveAlignment, fielders, countAfter, pitchText } from './field.js';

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

export function matchupLine(hitter, pitcher, batting, pitching, approach = 'balanced', park) {
  const { score, grade } = matchup(hitter, pitcher);
  const line = expectedLine(hitter, pitcher, batting, pitching, approach, park);
  return `<p class="matchup-line"><b class="grade-${score >= 8 ? 'hitter' : score <= -8 ? 'pitcher' : 'even'}">상성 · ${grade} (${score > 0 ? '+' : ''}${score})</b> · ${hitter.hand === pitcher.hand ? '같은 손' : '반대 손'} 대결 · 예상 출루율 ${rate(line.obp)} · 타율 ${rate(line.avg)} · 삼진율 ${Math.round(line.k * 100)}%</p>`;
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
  return `<p class="spray-line">타구 성향 · ${side}으로 당겨치기 ${pull}%${pull >= 62 ? ' (시프트 유리)' : pull <= 40 ? ' (시프트 불리)' : ''}${shift}</p>`;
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
export function renderBench(game, partial = false, open = false, shown = 0) {
  if (partial) {
    const event = game.events.at(-1);
    const { balls, strikes } = countAfter(event.pitches, shown);
    return `<section class="bench-pending panel"><h2>타석 진행 중</h2>
      <p>${balls}볼 ${strikes}스트라이크 · ${event.beforeOuts}아웃</p>
      ${pitchLog(event, shown, true)}
      <small>타석이 끝나면 다음 작전을 지시할 수 있습니다.</small></section>`;
  }
  if (game.finished) return '';
  const ctx = benchContext(game);
  const alert = benchAlert(game, ctx);
  const dock = `<div class="bench-dock${alert ? ' alert' : ''}"><div class="dock-info"><small>${ctx.batting ? '공격' : '수비'}${alert ? ` · ${alert}` : ` · ${ctx.player.name} vs ${ctx.rival.name}`}</small><strong>${ctx.batting ? '타격' : '투구'} ${ctx.instruction}</strong></div><div class="dock-actions">${quickPlays(game, ctx)}<button class="dock-open" data-action="sheet-open" aria-expanded="${open}" aria-controls="bench-sheet">작전 ▲</button></div></div>`;
  return `${dock}<div class="bench-sheet${open ? ' open' : ''} panel" id="bench-sheet">${renderLiveControls(game, ctx)}</div>${open ? '<div class="sheet-backdrop" data-action="sheet-close" aria-hidden="true"></div>' : ''}`;
}

function alignmentPreview(game, plan, hitter) {
  const spots = defensiveAlignment(plan, hitter);
  const shift = shiftOn(plan.shift, hitter);
  const depth = plan.infield === 'in' ? '전진 수비' : plan.infield === 'dp' ? '병살 대형' : '기본 수비';
  const side = hitter.hand === 'left' ? '우측' : '좌측';
  const hint = plan.infield === 'in'
    ? game.outs < 2 && game.bases[2] ? '홈 승부에 유리하지만 내야를 빠져나갈 위험이 커집니다.' : '2아웃 전 3루 주자의 득점을 막을 때 유리합니다.'
    : plan.infield === 'dp'
      ? game.outs < 2 && game.bases[0] ? '2루 커버가 빨라지고 1·3루 쪽 수비 범위가 좁아집니다.' : '2아웃 전 1루에 주자가 있을 때 유리합니다.'
      : shift ? '당겨친 땅볼에 강하고 반대쪽이 비게 됩니다.' : '내야 전반을 고르게 지킵니다.';
  const dots = ['3B', 'SS', '2B', '1B'].map(pos => {
    const [x, y] = spots[pos], [ox, oy] = fielders[pos];
    return `<path d="M${ox} ${oy} L${x} ${y}" stroke="currentColor" stroke-width="5" opacity=".45"/><circle cx="${x}" cy="${y}" r="12" fill="currentColor"/>`;
  }).join('');
  return `<div class="alignment-preview"><svg viewBox="30 65 340 210" aria-hidden="true">
    <path d="M91 171L200 91L309 171L200 254Z" fill="#29584d" stroke="#97b9ab" stroke-width="5"/>
    ${dots}</svg><div role="status"><strong>${depth}${shift ? ` · ${side} 시프트` : ''}</strong><small>${hint}</small></div></div>`;
}

export function renderLiveControls(game, ctx = benchContext(game)) {
  if (game.finished) return '';
  const { mine, plan, current, batting, player, other, rival, next, hitAndRun, instruction } = ctx;
  const side = batting ? 'offense' : 'defense';
  // skip: 작전 버튼 칸에 이미 있는 지시(수비의 내야 위치·시프트)는 빼고 그린다.
  const groups = (wanted, compact, skip = []) => tacticOptions.filter(group => wanted.includes(group.side) && !skip.includes(group.group)).map(group => tacticGroup(group, plan, 'live-tactic', compact)).join('');
  const otherPlan = { ...DEFAULT_TACTICS, ...game.tactics[other.id] };
  const pitcher = mine.pitchers.find(p => p.id === current);
  const batter = batting ? player : rival;
  const opposingPitcher = batting ? rival : player;
  return `<div class="live-controls"><div class="sheet-head"><h2>벤치 · ${batting ? '공격' : '수비'}</h2><button class="sheet-close" data-action="sheet-close">닫기</button></div>
    ${game.pauseReason ? `<p class="bench-status pause-hint" role="status">승부처 · ${game.pauseReason}</p>` : ''}
    <div class="next-order"><p class="bench-label">다음 타석 · ${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃</p>
      <p><strong>${batter.name}</strong> <span>vs</span> <strong>${opposingPitcher.name}</strong> ${moraleBadge(player)}</p>
      <p><strong>${batting ? '타격' : '투구'} ${instruction}</strong> (${hitAndRun ? '작전' : next.source})</p>
      <details class="orders-toggle" data-key="next-matchup"><summary>타자·투수 상성</summary>
      <p>상대 ${handLabel(rival)} · 상성 능력치 ${player[rival.hand]} 대 ${rival[player.hand]}</p>
      ${batting ? matchupLine(player, rival, next.value, otherPlan.pitching, plan.approach, game.park) : matchupLine(rival, player, otherPlan.batting, next.value, otherPlan.approach, game.park)}
      ${batting ? sprayLine(player, next.value, plan, false) : sprayLine(rival, otherPlan.batting, plan, true)}</details></div>
    <section class="bench-section"><h3>즉시 작전</h3>${renderPlays(game, batting, rival)}${batting ? '' : alignmentPreview(game, plan, rival)}</section>
    <details class="bench-section bench-fold" data-key="team-orders"><summary>팀 전술</summary>
      <div class="sheet-tactics">${groups([side], true, batting ? [] : ['infield', 'shift'])}${groups(['both'], true)}</div>
      <details class="orders-toggle" data-key="other-side"><summary>${batting ? '수비' : '공격'} 전술 미리 정하기</summary><div class="sheet-tactics">${groups([batting ? 'defense' : 'offense'], true)}</div></details></details>
    <details class="bench-section bench-fold" data-key="substitutions"><summary>선수 교체</summary>
      ${renderSubstitutes(game, mine, batting, player)}
      <label for="live-pitcher">투수 교체</label><select id="live-pitcher">${mine.pitchers.map(p => `<option value="${p.id}" ${p.id === current ? 'selected' : ''} ${game.removedPitchers[mine.id].includes(p.id) ? 'disabled' : ''}>${p.name} · 구위 ${p.stuff} / 제구 ${p.control}${game.removedPitchers[mine.id].includes(p.id) ? ' · 교체됨' : ' · ' + readiness(p, game.load)}</option>`).join('')}</select>
      <p class="repertoire">${pitchNames(pitcher)} · ${game.pitcherFaced[current]}타자 상대 / 피로 기준 ${Math.max(0, fatigueLimit(pitcher, game.load))}타자</p></details>
    <section class="bench-section">${playerPlan(player, plan, false)}</section></div>`;
}

// 타석 도중의 중계 문구. 결과는 마지막 공에서 공개한다.
export function pitchCall(game, event, shown) {
  const code = event.pitches[shown - 1];
  const { balls, strikes } = countAfter(event.pitches, shown);
  const half = `${event.inning}회 ${event.half === 'top' ? '초' : '말'}`;
  const line = countLine(event, balls, strikes);
  return `<div class="play-call" aria-live="polite" aria-atomic="true"><span class="sr-only">${half}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}, ${balls}볼 ${strikes}스트라이크 ${event.beforeOuts}아웃.</span>${line ? `<em class="call-line">${line}</em>` : ''}${event.hitAndRun ? '<span>히트앤드런 작전 중</span>' : ''}</div>`;
}

export function shortcutKeys(action) {
  const keys = GAME_SHORTCUTS.find(s => s.action === action).keys.map(k => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k));
  return [...new Set(keys)].join(' ');
}

export function shortcutLabel(action) {
  return GAME_SHORTCUTS.find(s => s.action === action).label;
}
