// 경기 기록: 점수판, 박스스코어, 주요 장면, 투구 기록, 경기 후 사기 변화.
import { innings } from '../format.js';
import { DEFAULT_TACTICS, PITCH_TYPES, buntChance, hitAndRunAvailable, stealChance } from '../sim.js';
import { state, team } from '../store.js';
import { tacticOptions } from './common.js';
import { PITCH_LABELS, countAfter, pitchText } from './field.js';

export function renderLineScore(game, current, animate = false) {
  const shownScore = current?.score ?? { [game.homeId]: 0, [game.awayId]: 0 };
  const bump = id => (animate && current?.runs && current.offenseId === id ? ` class="score-bump" style="--fx:${team(id).color}"` : '');
  return `<div class="line-score" data-replay="${game.events.length}"><div class="score-team"><span>${team(game.awayId).short}</span><strong${bump(game.awayId)}>${shownScore[game.awayId]}</strong></div><span class="score-colon">:</span><div class="score-team"><span>${team(game.homeId).short}</span><strong${bump(game.homeId)}>${shownScore[game.homeId]}</strong></div></div>`;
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
  const plate = game.events.filter(e => e.offenseId === teamId && e.pitches && e.approach && e.approach !== 'balanced');
  if (plate.length) {
    const pitches = plate.reduce((sum, e) => sum + e.pitches.length, 0);
    const label = { aggressive: '적극 공략', patient: '기다리기' };
    const byKind = Object.keys(label).map(kind => {
      const list = plate.filter(e => e.approach === kind);
      return list.length ? `${label[kind]} ${list.length}타석 · 볼넷 ${list.filter(e => e.outcome === 'BB').length} · 삼진 ${list.filter(e => e.outcome === 'K').length}` : '';
    }).filter(Boolean);
    lines.push(`${byKind.join(' / ')} · 타석당 ${(pitches / plate.length).toFixed(1)}구`);
  }
  return lines;
}

export function renderTacticReview(game) {
  const plan = { ...DEFAULT_TACTICS, ...game.tactics[state.teamId] };
  const label = (group, value) => tacticOptions.find(item => item.group === group).choices.find(([id]) => id === value)?.[1] ?? '균형';
  const sources = game.events.map(e => e.offenseId === state.teamId ? e.battingSource : e.pitchingSource).filter(Boolean);
  const summary = ['팀', '개인', '상성', '후반', '득점권'].map(name => `${name} ${sources.filter(source => source === name).length}타석`).join(' · ');
  const decisions = game.decisions?.filter(item => item.teamId === state.teamId).length ?? 0;
  const effects = tacticEffects(game, state.teamId);
  return `<section class="panel tactics-review"><div><p class="eyebrow">GAME PLAN REVIEW</p><h2>적용된 전술</h2></div><div class="review-tags">${tacticOptions.map(group => `<span>${group.title} · ${label(group.group, plan[group.group])}</span>`).join('')}<span>경기 중 변경 · ${decisions}회</span></div><p>${sources.length ? summary : '' }</p>${effects.length ? `<h3>전술 효과</h3><ul class="tactic-effects">${effects.map(line => `<li>${line}</li>`).join('')}</ul>` : ''}</section>`;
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
