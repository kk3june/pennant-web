// 경기 화면의 벤치 지시와 관전 버튼.
import { rate } from '../format.js';
import { GAME_SHORTCUTS } from '../keys.js';
import { DEFAULT_TACTICS, benchPlayers, buntChance, expectedLine, fatigueLimit, hitAndRunAvailable, matchup, nextPitcher, pullRate, resolvePlan, shiftOn, stealChance } from '../sim.js';
import { state, team } from '../store.js';
import { pitchLog, renderPlays } from './boxscore.js';
import { handLabel, moraleBadge, pitchNames, playerPlan, readiness, tacticGroup, tacticOptions } from './common.js';
import { PITCH_LABELS, countAfter, pitchText } from './field.js';

export function renderSubstitutes(game, mine, batting, player) {
  const bench = benchPlayers(game, mine);
  if (!batting || !bench.length) return '';
  const option = p => `<option value="${p.id}">${p.name} · ${p.bench ?? p.position} · 정교 ${p.contact} / 장타 ${p.power} / 주력 ${p.speed}</option>`;
  const runners = game.bases.map((id, i) => id ? `<label>${i + 1}루 대주자 · ${mine.hitters.find(p => p.id === id).name}<select data-sub-out="${id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>` : '').join('');
  return `<div class="substitutes"><label>대타 · ${player.name} 대신<select data-sub-out="${player.id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>${runners}<p>교체된 선수는 이 경기에 다시 나올 수 없습니다.</p></div>`;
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
  const instruction = hitAndRun ? '히트앤드런' : tacticOptions[batting ? 0 : 1].choices.find(([value]) => value === next.value)[1];
  return { mine, plan, current, batting, player, other, rival, next, hitAndRun, instruction };
}

// 타구 성향: 당겨치는 비율과, 수비 중이면 시프트 적용 여부.
function sprayLine(hitter, batting, plan, defending) {
  const pull = Math.round(pullRate(hitter, batting) * 100);
  const side = hitter.hand === 'left' ? '우측' : '좌측';
  const shift = defending ? ` · 시프트 ${shiftOn(plan.shift, hitter) ? '적용' : '미적용'}` : '';
  return `<p class="spray-line">${hitter.name} 타구 성향 · ${side}으로 당겨치기 ${pull}%${pull >= 62 ? ' (시프트 유리)' : pull <= 40 ? ' (시프트 불리)' : ''}${shift}</p>`;
}

const toggle = (group, on, off, label, plan) => {
  const active = plan[group] === on;
  return `<button class="${active ? 'selected' : ''}" data-action="live-tactic" data-group="${group}" data-value="${active ? off : on}" aria-pressed="${active}">${label}</button>`;
};

// 상황에 맞는 원터치 지시. 하단 작전 바에 최대 두 개까지 보여 준다.
function quickPlays(game, ctx) {
  const { mine, plan, batting, rival } = ctx;
  const list = [];
  if (batting) {
    for (const base of [1, 2]) {
      const chance = stealChance(game, mine, base);
      if (chance !== null) list.push(`<button data-action="steal" data-base="${base}">${base + 1}루 도루 ${Math.round(chance * 100)}%</button>`);
    }
    const bunt = buntChance(game, mine);
    if (bunt !== null) list.push(`<button data-action="bunt">번트 ${Math.round(bunt * 100)}%</button>`);
    if (hitAndRunAvailable(game, mine)) list.push(`<button data-action="hit-and-run" aria-pressed="${ctx.hitAndRun}" class="${ctx.hitAndRun ? 'selected' : ''}">히트앤드런</button>`);
  } else {
    const [first, , third] = game.bases;
    if (third && game.outs < 2) list.push(toggle('infield', 'in', 'normal', '전진 수비', plan));
    else if (first && game.outs < 2) list.push(toggle('infield', 'dp', 'normal', '병살 대형', plan));
    if (pullRate(rival) >= 0.62 || shiftOn(plan.shift, rival)) list.push(toggle('shift', 'all', 'none', '시프트', plan));
    list.push('<button data-action="ibb">고의사구</button>');
  }
  return list.slice(0, 2).join('');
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

export function renderLiveControls(game, partial = false, ctx = benchContext(game)) {
  if (game.finished) return '';
  const { mine, plan, current, batting, player, other, rival, next, hitAndRun, instruction } = ctx;
  const side = batting ? 'offense' : 'defense';
  const groups = (wanted, compact) => tacticOptions.filter(group => wanted.includes(group.side)).map(group => tacticGroup(group, plan, 'live-tactic', compact)).join('');
  const otherPlan = { ...DEFAULT_TACTICS, ...game.tactics[other.id] };
  return `<div class="live-controls"><div class="sheet-head"><h3>벤치 지시 · ${batting ? '공격' : '수비'}</h3><button class="sheet-close" data-action="sheet-close">닫기 ▼</button></div>${game.pauseReason && !partial ? `<div class="pause-hint">${game.pauseReason}</div>` : ''}${partial ? '<p class="pitch-hint">타석 진행 중입니다. 지시하면 이 타석 결과를 먼저 보여 주고 다음 타석부터 적용합니다.</p>' : ''}
    <div class="next-order"><strong>${player.name} ${moraleBadge(player)} · ${batting ? '타격' : '투구'} ${instruction}</strong> (${hitAndRun ? '작전' : next.source})
    <p>상대 ${rival.name} · ${handLabel(rival)} · 상성 능력치 ${player[rival.hand]} 대 ${rival[player.hand]}</p>
    ${batting ? matchupLine(player, rival, next.value, otherPlan.pitching, plan.approach) : matchupLine(rival, player, otherPlan.batting, next.value)}
    ${batting ? sprayLine(player, next.value, plan, false) : sprayLine(rival, otherPlan.batting, plan, true)}</div>
    ${renderPlays(game, batting)}
    <div class="sheet-tactics">${groups([side, 'both'], true)}</div>
    ${renderSubstitutes(game, mine, batting, player)}<p class="repertoire">마운드 구종 · ${pitchNames(mine.pitchers.find(p => p.id === current))}</p><label for="live-pitcher">마운드 · ${game.pitchCount?.[current] ?? 0}구 · ${game.pitcherFaced[current]}타자 상대 / 피로 기준 ${Math.max(0, fatigueLimit(mine.pitchers.find(p => p.id === current), game.load))}타자</label><select id="live-pitcher">${mine.pitchers.map(p => `<option value="${p.id}" ${p.id === current ? 'selected' : ''} ${game.removedPitchers[mine.id].includes(p.id) ? 'disabled' : ''}>${p.name} · 구위 ${p.stuff} / 제구 ${p.control}${game.removedPitchers[mine.id].includes(p.id) ? ' · 교체됨' : ' · ' + readiness(p, game.load)}</option>`).join('')}</select>
    <details class="orders-toggle" data-key="other-side"><summary>${batting ? '수비' : '공격'} 전술 미리 정하기</summary><div class="sheet-tactics">${groups([batting ? 'defense' : 'offense'], true)}</div></details>
    ${playerPlan(player, plan, false)}<p>변경한 지시는 다음 타석부터 적용됩니다.</p></div>`;
}

// 타석 도중의 중계 문구. 결과는 마지막 공에서 공개한다.
export function pitchCall(game, event, shown) {
  const code = event.pitches[shown - 1];
  const { balls, strikes } = countAfter(event.pitches, shown);
  const half = `${event.inning}회 ${event.half === 'top' ? '초' : '말'}`;
  return `<div class="play-call" aria-live="polite" aria-atomic="true"><span class="sr-only">${half}, ${shown}구 ${pitchText(event, shown - 1)} ${PITCH_LABELS[code]}, ${balls}볼 ${strikes}스트라이크 ${event.beforeOuts}아웃.</span><span>${event.batterName} · ${event.pitcherName} 상대</span><strong>${shown}구 ${PITCH_LABELS[code]}</strong>${event.pitchTypes ? `<span>${pitchText(event, shown - 1)}</span>` : ''}${event.hitAndRun ? '<span>히트앤드런 작전 중</span>' : ''}${pitchLog(event, shown)}</div>`;
}

export function shortcutKeys(action) {
  const keys = GAME_SHORTCUTS.find(s => s.action === action).keys.map(k => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k));
  return [...new Set(keys)].join(' ');
}

export function shortcutHint() {
  return `<p class="shortcut-hint">단축키 ${GAME_SHORTCUTS.map(s => `<kbd>${s.label}</kbd> ${s.title}`).join(' · ')}</p>`;
}
