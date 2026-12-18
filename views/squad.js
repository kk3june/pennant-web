import { ROTATION_SIZE, bullpenRoles, inBullpen, reliefRole, rotationOf } from '../roster.js';
import { playerOverall } from '../data.js';
import { FIELD_POSITIONS, LINEUP_POSITIONS, POSITION_NAMES, alignDefense, fieldValue, positionOf } from '../fielding.js';
import { money } from '../format.js';
import { concerns, expectedRole, isUnhappy, leaders, playShare } from '../morale.js';
import { transferWindowOpen } from '../league.js';
import { state, team } from '../store.js';
import { TACTIC_SIDES, bodyBadge, handLabel, insightChips, moraleBadge, pitchNames, playerPlan, readiness, seasonLine, tacticGroup, tacticOptions, traitBadge } from './common.js';
import { miniCard, numberOf } from './card.js';
import { MENTOR, canHaveMentor, feudOf, menteeOf, mentorCandidates, mentorOf, mentorQuality } from '../relations.js';

export function moralePanel() {
  const mine = team(state.teamId);
  const troubled = [...mine.hitters, ...mine.pitchers].filter(p => isUnhappy(p) || p.transferRequest || concerns(mine, p).length);
  if ((!troubled.length && !state.moraleMessage) || state.currentGame) return '';
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">SQUAD MORALE</p><h2>선수 면담</h2></div></div>
    ${state.moraleMessage ? `<p class="pause-hint">${state.moraleMessage}</p>` : ''}
    ${troubled.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${expectedRole(mine, p)} 기대 · 최근 출전 ${playShare(p) === null ? '—' : Math.round(playShare(p) * 100) + '%'} · ${concerns(mine, p).join(' · ') || '우려 없음'}</small></div>
      <span class="offer-buttons">${isUnhappy(p) || p.transferRequest ? `<button data-action="talk" data-id="${p.id}" ${p.talked ? 'disabled' : ''}>${p.talked ? '면담 완료' : '달래기'}</button>` : ''}<button data-action="promise" data-id="${p.id}" ${p.promise ? 'disabled' : ''}>${p.promise ? '약속 진행 중' : '출전 보장 약속'}</button>${p.listed ? `<button data-action="unlist" data-id="${p.id}">매물 내리기</button>` : `<button data-action="list" data-id="${p.id}" ${transferWindowOpen() ? '' : 'disabled title="이적 마감"'}>매물 등록</button>`}</span></div>`).join('')}
    <p class="card-note">달래기는 시즌마다 한 번 할 수 있습니다. 출전 보장을 약속하면 사기가 바로 오르지만, 다음 5경기 중 4경기 이상 내보내지 못하면 크게 실망하고 이적을 요청합니다. 매물로 내놓으면 이적시장에서 다른 구단의 제안을 받습니다(이적을 원하는 선수는 반기고, 원치 않는 선수는 서운해합니다).</p></section>`;
}

// 관계 줄: 멘토·멘티·불화. 불화에는 화해 면담 버튼이 붙는다.
const MENTOR_TONE = q => (q > 0.5 ? '성장 도움' : q > 0 ? '성장 조금 도움' : '사기가 낮아 오히려 방해');
export function relationLine(club, p) {
  const parts = [];
  const mentor = mentorOf(club, p), mentee = menteeOf(club, p), rival = feudOf(club, p);
  if (mentor) parts.push(`<i class="rel-mentor">멘토 ${mentor.name} · ${MENTOR_TONE(mentorQuality(mentor))}</i>`);
  if (mentee) parts.push(`<i class="rel-mentor">멘티 ${mentee.name}</i>`);
  if (rival) parts.push(`<i class="rel-feud">불화 ${rival.name} · ${p.feud.reason ?? '갈등'}</i>${p.feud.talked ? '' : `<button data-action="reconcile" data-id="${p.id}">화해 면담</button>`}`);
  return parts.length ? `<span class="relations">${parts.join('')}</span>` : '';
}

// 유망주(24세 이하)에게 멘토를 붙이는 선택 상자
export function mentorControl(club, p) {
  if (!canHaveMentor(p)) return '';
  const current = mentorOf(club, p);
  const options = mentorCandidates(club, p);
  return `<label class="mentor-select">멘토<select aria-label="${p.name} 멘토" data-mentor="${p.id}">
    <option value="">없음</option>
    ${options.map(m => `<option value="${m.id}" ${current === m ? 'selected' : ''}>${m.name} · ${m.age}세 · 사기 ${m.mood ?? 55}</option>`).join('')}
  </select></label><small class="card-note">${MENTOR.minAge}세 이상 같은 쪽 선수가 멘토를 맡습니다. 멘토 사기가 좋으면 성장이 빨라지고, 나쁘면 느려집니다.</small>`;
}

export function lineupAlignment(mine = team(state.teamId)) {
  return alignDefense(state.lineup.map(id => mine.hitters.find(p => p.id === id)).filter(Boolean), state.positions ?? {});
}

// 수비가 좋은 포지션 두 곳
export function bestPositions(p) {
  return [...FIELD_POSITIONS].sort((a, b) => fieldValue(p, b) - fieldValue(p, a)).slice(0, 2).map(pos => `${pos} ${fieldValue(p, pos)}`).join(' · ');
}

export function positionControl(p, current) {
  return `<label class="position-select">수비<select aria-label="${p.name} 수비 위치" data-position-player="${p.id}">
    ${LINEUP_POSITIONS.map(pos => `<option value="${pos}" ${current === pos ? 'selected' : ''}>${POSITION_NAMES[pos]}${pos === 'DH' ? '' : ` · 숙련 ${fieldValue(p, pos)}`}</option>`).join('')}
  </select></label>`;
}

export function benchControl(p, mine) {
  return `<label class="bench-select">선발 기용<select aria-label="${p.name} 선발 기용" data-bench="${p.id}">
    <option value="">교체할 타자</option>
    ${state.lineup.map((id, i) => `<option value="${i}">${i + 1}번 ${mine.hitters.find(h => h.id === id).name}</option>`).join('')}
  </select></label>`;
}

export function playerCard(p, index, mine, bench = false) {
  const starter = p.id === state.pitcherId;
  const align = p.position && !bench ? lineupAlignment(mine) : null;
  const pos = align ? positionOf(align, p.id) : null;
  const staffRole = !p.position && (inBullpen(mine, p) ? `불펜 · ${reliefRole(mine, p)}` : `로테이션 ${index + 1}`);
  const role = bench ? `후보 · ${p.bench ?? p.position}` : p.position ? `${index + 1}번 · ${pos ?? p.position}` : starter ? `오늘 선발 · ${staffRole}` : staffRole;
  return `<article class="player-card ${starter ? 'starter' : ''}" style="--club:${mine.color}">
    <header>
      ${miniCard(p, mine)}
      <div><small>${role} · ${handLabel(p)} · ${p.age}세${p.rookie ? ' · 신인' : ''}</small><strong class="nb">${p.name} <small>#${numberOf(mine, p)}</small></strong>${moraleBadge(p)}${bodyBadge(p)}</div>
      ${bench ? benchControl(p, mine) : p.position ? `<div class="lineup-controls">
        <button title="위로" data-action="move" data-from="${index}" data-to="${index - 1}" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button title="아래로" data-action="move" data-from="${index}" data-to="${index + 1}" ${index === 8 ? 'disabled' : ''}>↓</button>
      </div>` : `<div class="lineup-controls">
        <button title="로테이션 앞으로" aria-label="${p.name} 앞으로" data-action="pitcher-up" data-id="${p.id}" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button title="뒤로" aria-label="${p.name} 뒤로" data-action="pitcher-down" data-id="${p.id}" ${index === mine.pitchers.length - 1 ? 'disabled' : ''}>↓</button>
        <label><input type="radio" name="starter" value="${p.id}" ${starter ? 'checked' : ''}>선발</label>
      </div>`}
    </header>
    <small>${seasonLine(p)} · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}</small>
    ${traitBadge(p)}
    <small class="role-line">${expectedRole(mine, p)} 기대${leaders(mine).includes(p) ? ' · 리더' : ''}${concerns(mine, p).length ? ` · ${concerns(mine, p).join(' · ')}` : ''}</small>
    ${insightChips(p)}
    ${relationLine(mine, p)}
    <details class="card-more" data-key="more-${p.id}"><summary>${p.position ? '능력치 · 수비 · 개인 지시' : '능력치 · 컨디션 · 개인 지시'}</summary>
    ${p.position ? `<small class="field-line">${pos ? `수비 ${POSITION_NAMES[pos]}${pos === 'DH' ? '' : ` ${fieldValue(p, pos)}`} · ` : ''}잘하는 자리 ${bestPositions(p)}</small>` : ''}
    ${pos ? positionControl(p, pos) : ''}
    ${p.position ? '' : `<div class="condition">${readiness(p, state.load)}</div><small class="repertoire">구종 · ${pitchNames(p)}</small>`}
    ${mentorControl(mine, p)}
    ${playerPlan(p, state.tactics)}
    </details>
  </article>`;
}

// 라인업 판: 야구장 그림 위 수비 위치마다 선발 타자, 아래에 선발 로테이션과 불펜. 카드를 누르면 큰 카드가 열린다.
// 자리는 경기 화면과 같은 그림 좌표(sprite.js project)로 놓는다.
const BOARD_SPOTS = { C: [200, 280], '1B': [334, 200], '2B': [266, 150], SS: [134, 150], '3B': [66, 200], LF: [70, 98], CF: [200, 82], RF: [330, 98] };
export function lineupBoard() {
  const mine = team(state.teamId);
  const align = lineupAlignment(mine);
  const order = id => state.lineup.indexOf(id) + 1;
  const chip = (p, pos, [x, y]) => `<div class="board-spot" style="left:${(x / 4).toFixed(1)}%;top:${(y / 3).toFixed(1)}%">${miniCard(p, mine, { size: 'chip' })}<span class="spot-label"><b>${order(p.id)}</b>${p.name}</span><small>${POSITION_NAMES[pos] ?? pos}${p.injury ? ' · 부상' : ''}</small></div>`;
  const spots = Object.entries(BOARD_SPOTS).map(([pos, at]) => { const id = align[pos]; const p = mine.hitters.find(h => h.id === id); return p ? chip(p, pos, at) : ''; }).join('');
  const dhId = align.DH, dh = mine.hitters.find(h => h.id === dhId);
  const rotation = rotationOf(mine);
  const next = mine.pitchers.find(p => p.id === state.pitcherId);
  const { closer, setup } = bullpenRoles(mine);
  return `<section class="panel lineup-board"><div class="panel-heading"><h2>선발 라인업</h2><span class="subtle">카드를 누르면 선수 정보</span></div>
    <div class="board-field"><img src="assets/match/field.webp" alt="" aria-hidden="true">${spots}
      ${dh ? `<div class="board-spot dh">${miniCard(dh, mine, { size: 'chip' })}<span class="spot-label"><b>${order(dh.id)}</b>${dh.name}</span><small>지명타자</small></div>` : ''}</div>
    <h3 class="board-title">선발 로테이션</h3>
    <div class="rotation-strip">${rotation.map((p, i) => `<div class="rot${p === next ? ' next' : ''}">${miniCard(p, mine, { size: 'chip' })}<span>${i + 1}선발${p === next ? ' · 다음' : ''}</span><strong>${p.name}</strong></div>`).join('')}</div>
    <p class="bullpen-line">불펜 · 마무리 <b>${closer?.name ?? '—'}</b> · 필승조 ${setup.map(p => `<b>${p.name}</b>`).join(' ') || '—'}</p>
  </section>`;
}

export function renderLineup() {
  const mine = team(state.teamId);
  const ordered = state.lineup.map(id => mine.hitters.find(p => p.id === id));
  return `<section class="panel lineup-panel">
    <div class="panel-heading"><h2>타순과 선수</h2><span class="subtle">↑ ↓ 타순 변경</span></div>
    <div class="card-grid">${ordered.map((p, i) => playerCard(p, i, mine)).join('')}</div>
    <h2>후보 선수</h2>
    <div class="card-grid">${mine.hitters.filter(p => !state.lineup.includes(p.id)).map((p, i) => playerCard(p, i, mine, true)).join('')}</div>
    <div class="panel-heading"><h2>투수진</h2><span class="subtle">앞 ${ROTATION_SIZE}명 선발 로테이션 · 나머지 불펜 (↑ ↓ 순서 변경)</span></div>
    <div class="card-grid">${mine.pitchers.map((p, i) => playerCard(p, i, mine)).join('')}</div>
  </section>`;
}

export function renderTactics() {
  return `<section class="panel tactics-panel"><div class="panel-heading"><h2>전술 보드</h2><span class="subtle">경기 중에도 작전 창에서 바꿀 수 있습니다</span></div>${TACTIC_SIDES.map(([side, title]) => `<h3 class="tactic-side">${title}</h3><div class="tactic-cards">${tacticOptions.filter(group => group.side === side).map(group => tacticGroup(group, state.tactics, 'tactic')).join('')}</div>`).join('')}<details class="help"><summary>전술 도움말</summary><p class="tactic-note">지시 우선순위 · 득점권 개인 지시 → 후반 운영 → 좌우 상성 → 평소 개인 지시 → 팀 방침</p>
    <p class="tactic-note">좌우 상대 능력치는 상대 투수의 투구 손과 타자의 타석 방향에 따라 단타 확률에 반영됩니다. 선구안은 볼넷과 삼진, 변화구는 탈삼진에 영향을 줍니다. 2·3루에 주자가 있으면 타자의 찬스와 투수의 위기관리가 안타 확률을 바꿉니다. 도루 성공률은 주력과 도루 기술로 결정됩니다. 타자는 장타력이 정교함보다 높을수록 당겨 치고, 시프트는 당겨 친 땅볼을 잡아내지만 반대쪽 땅볼은 빈자리로 빠집니다. 적극 주루는 공을 잡은 외야수의 수비 숙련도가 높을수록 아웃 위험이 커집니다.</p></details></section>`;
}
