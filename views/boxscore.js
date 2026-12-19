// 경기 기록: 점수판, 박스스코어, 주요 장면, 투구 기록, 경기 후 사기 변화.
import { innings } from '../format.js';
import { DEFAULT_TACTICS, PITCH_TYPES, buntChance, hitAndRunAvailable, pullRate, stealChance, tacticLevel } from '../sim.js';
import { state, team } from '../store.js';
import { tacticLabel, tacticOptions } from './common.js';
import { PITCH_LABELS, pitchText, playTimeline, runnerLegs, PLAY_TIME } from './field.js';
import { clubMark } from './logo.js';

export function renderLineScore(game, current, animate = false) {
  const shownScore = current?.score ?? { [game.homeId]: 0, [game.awayId]: 0 };
  const t = animate && current?.runs ? playTimeline(current) : null;
  const arrivals = t ? runnerLegs(current).filter(([,to]) => to === 4)
    .map(([from]) => t.runStart + (4 - from) * PLAY_TIME.base).sort((a,b) => a-b) : [];
  const points = id => {
    if (!t || current.offenseId !== id) return `<strong>${shownScore[id]}</strong>`;
    const start = current.beforeScore?.[id] ?? shownScore[id] - current.runs;
    const scores = Array.from({ length: current.runs }, (_,i) =>
      `<strong class="score-bump" style="--fx:${team(id).color};--arrival:${(arrivals[i] ?? t.end).toFixed(2)}s">${start+i+1}</strong>`).join('');
    return `<div class="score-roll"><strong>${start}</strong>${scores}</div>`;
  };
  const side = (id, venue) => `<div class="score-team"><span class="score-name" title="${venue}"><span class="sr-only">${venue} </span><span aria-hidden="true">${clubMark(team(id), 22)}</span>${team(id).short}</span>${points(id)}</div>`;
  return `<div class="line-score" data-replay="${game.events.length}-${shownScore[game.awayId]}-${shownScore[game.homeId]}">${side(game.awayId, '원정')}<span class="score-colon" aria-hidden="true">:</span>${side(game.homeId, '홈')}</div>`;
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

// 경기 후 전술 효과: 시프트·내야 수비·주루가 바꾼 장면 수와 타석 적극성에 따른 타석 내용.
const TACTIC_FX = [
  ['shift', '시프트', 'shift-save', '잡아낸 타구', 'shift-leak', '빠진 안타', 'defenseId'],
  ['in', '전진 수비', 'in-hold', '묶은 3루 주자', 'in-leak', '빠진 안타', 'defenseId'],
  ['dp', '병살 대형', 'dp-turn', '추가 병살', 'dp-leak', '빠진 안타', 'defenseId'],
  ['run', '적극 주루', 'extra-base', '추가 진루', 'run-out', '주루사', 'offenseId']
];

export function tacticEffects(game, teamId) {
  const lines = [];
  for (const [, name, good, goodLabel, bad, badLabel, side] of TACTIC_FX) {
    const mine = game.events.filter(e => e[side] === teamId && e.fx);
    const plus = mine.filter(e => e.fx.includes(good)).length;
    const minus = mine.filter(e => e.fx.includes(bad)).length;
    if (plus || minus) lines.push(`${name} · ${goodLabel} ${plus} / ${badLabel} ${minus}`);
  }
  const plate = game.events.filter(e => e.offenseId === teamId && e.pitches && e.approach !== undefined && tacticLevel(e.approach) !== 0);
  if (plate.length) {
    const pitches = plate.reduce((sum, e) => sum + e.pitches.length, 0);
    const byKind = [['적극 공략', 1], ['기다리기', -1]].map(([name, sign]) => {
      const list = plate.filter(e => Math.sign(tacticLevel(e.approach)) === sign);
      return list.length ? `${name} ${list.length}타석 · 볼넷 ${list.filter(e => e.outcome === 'BB').length} · 삼진 ${list.filter(e => e.outcome === 'K').length}` : '';
    }).filter(Boolean);
    lines.push(`${byKind.join(' / ')} · 타석당 ${(pitches / plate.length).toFixed(1)}구`);
  }
  return lines;
}

export function renderTacticReview(game) {
  if (!game.tactics?.[state.teamId]) return '<section class="panel tactics-review"><div><p class="eyebrow">GAME PLAN REVIEW</p><h2>적용된 전술</h2></div><p>이 경기에는 저장된 전술 정보가 없습니다.</p></section>';
  const plan = { ...DEFAULT_TACTICS, ...game.tactics[state.teamId] };
  const sources = game.events.map(e => e.offenseId === state.teamId ? e.battingSource : e.pitchingSource).filter(Boolean);
  const summary = ['팀', '개인', '상성', '후반', '득점권'].map(name => `${name} ${sources.filter(source => source === name).length}타석`).join(' · ');
  const decisions = game.decisions?.filter(item => item.teamId === state.teamId).length ?? 0;
  const effects = tacticEffects(game, state.teamId);
  return `<section class="panel tactics-review"><div><p class="eyebrow">GAME PLAN REVIEW</p><h2>적용된 전술</h2></div><div class="review-tags">${tacticOptions.map(group => `<span>${group.title} · ${tacticLabel(group.group, plan[group.group])}</span>`).join('')}<span>경기 중 변경 · ${decisions}회</span></div><p>${sources.length ? summary : '' }</p>${effects.length ? `<h3>전술 효과</h3><ul class="tactic-effects">${effects.map(line => `<li>${line}</li>`).join('')}</ul>` : ''}</section>`;
}

// 벤치 작전 버튼. 상황이 바뀌어도 레이아웃이 흔들리지 않도록 늘 네 칸을 그리고,
// 지금 쓸 수 없는 작전은 끄고 이유를 보여 준다. 공격: 2루 도루·3루 도루·번트·히트앤드런, 수비: 고의사구·전진 수비·병살 대형·시프트
const playButton = (attrs, title, note, enabled, pressed = null) =>
  `<button class="play-btn${pressed ? ' selected' : ''}" ${attrs}${pressed === null ? '' : ` aria-pressed="${pressed}"`}${enabled ? '' : ' disabled'}><strong>${title}</strong><small>${note}</small></button>`;

export function renderPlays(game, batting, rival = null) {
  const mine = team(state.teamId);
  if (!batting) {
    const plan = { ...DEFAULT_TACTICS, ...game.tactics[mine.id] };
    const [first, , third] = game.bases;
    const pull = rival ? Math.round(pullRate(rival) * 100) : null;
    // 켜고 끄는 수비 지시. 다시 누르면 기본값(정상)으로 돌아간다.
    const toggle = (group, on, title, note) => playButton(`data-action="live-tactic" data-group="${group}" data-value="${plan[group] === on ? DEFAULT_TACTICS[group] : on}"`, title, note, true, plan[group] === on);
    return `<div class="play-grid">${playButton('data-action="ibb"', '고의사구', '타자를 거르고 1루를 채웁니다', true)}${toggle('infield', 'in', '전진 수비', third && game.outs < 2 ? '3루 주자 땅볼 득점 차단' : '3루 주자 있을 때 효과')}${toggle('infield', 'dp', '병살 대형', first && game.outs < 2 ? '병살↑ · 사이로 빠지는 안타↑' : '1루 주자 있을 때 효과')}${toggle('shift', 'all', '시프트', pull === null ? '당겨치는 타자에게 유리' : `타자 당겨치기 ${pull}%`)}</div>`;
  }
  const steal = base => {
    const chance = stealChance(game, mine, base);
    const runner = mine.hitters.find(player => player.id === game.bases[base - 1]);
    const note = chance === null ? (runner ? `${base + 1}루가 비어야 합니다` : `${base}루 주자 없음`) : `${runner.name} · 주력 ${runner.speed} · 도루 ${runner.steal} · 성공 ${Math.round(chance * 100)}%`;
    return playButton(`data-action="steal" data-base="${base}"`, `${base + 1}루 도루`, note, chance !== null);
  };
  const buntRate = buntChance(game, mine);
  const ordered = game.hitAndRun === mine.id;
  const hitAndRun = hitAndRunAvailable(game, mine);
  return `<div class="play-grid">${steal(1)}${steal(2)}${playButton('data-action="bunt"', '희생번트', buntRate === null ? '주자가 있고 2아웃 전에만' : `성공 ${Math.round(buntRate * 100)}% · 실패 시 선두 주자 아웃`, buntRate !== null)}${playButton('data-action="hit-and-run"', ordered ? '히트앤드런 취소' : '히트앤드런', hitAndRun || ordered ? '다음 타석 정교 타격 · 땅볼이면 주자 진루' : '1루 주자만 있을 때', hitAndRun || ordered, ordered)}</div>`;
}

export function pitchLog(event, shown = event?.pitches?.length, expanded = false) {
  if (!event?.pitches) return '';
  const chips = [...event.pitches].slice(0, shown).map((code, i) => {
    const kind = event.pitchTypes?.[i] ? `${PITCH_TYPES[event.pitchTypes[i][0]].name} ` : '';
    return `<span class="pitch pitch-${code}" title="${i + 1}구 ${pitchText(event, i)} ${PITCH_LABELS[code]}">${i + 1}구 ${kind}${PITCH_LABELS[code]}</span>`;
  }).join('');
  return `<details class="orders-toggle" data-key="pitch-log"${expanded ? ' open' : ''}><summary>투구 기록 · ${shown}구</summary><div class="pitch-log">${chips}</div></details>`;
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
