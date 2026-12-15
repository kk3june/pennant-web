// 경기 화면의 벤치 지시와 관전 버튼.
import { rate } from '../format.js';
import { GAME_SHORTCUTS } from '../keys.js';
import { DEFAULT_TACTICS, benchPlayers, expectedLine, fatigueLimit, matchup, nextPitcher, resolvePlan } from '../sim.js';
import { state, team } from '../store.js';
import { pitchLog, renderPlays } from './boxscore.js';
import { handLabel, moraleBadge, pitchNames, playerPlan, readiness, tacticOptions } from './common.js';
import { PITCH_LABELS, countAfter, pitchText } from './field.js';

export function renderSubstitutes(game, mine, batting, player) {
  const bench = benchPlayers(game, mine);
  if (!batting || !bench.length) return '';
  const option = p => `<option value="${p.id}">${p.name} · ${p.bench ?? p.position} · 정교 ${p.contact} / 장타 ${p.power} / 주력 ${p.speed}</option>`;
  const runners = game.bases.map((id, i) => id ? `<label>${i + 1}루 대주자 · ${mine.hitters.find(p => p.id === id).name}<select data-sub-out="${id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>` : '').join('');
  return `<div class="substitutes"><label>대타 · ${player.name} 대신<select data-sub-out="${player.id}"><option value="">선택</option>${bench.map(option).join('')}</select></label>${runners}<p>교체된 선수는 이 경기에 다시 나올 수 없습니다.</p></div>`;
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
