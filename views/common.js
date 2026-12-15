import { dateLabel, gameDate } from '../calendar.js';
import { SEASON_LENGTHS } from '../data.js';
import { era, innings, labels, money } from '../format.js';
import { ratingsOf } from '../league.js';
import { payroll } from '../market.js';
import { isUnhappy, leaders, moodLabel, moodOf, moodTone, squadMood } from '../morale.js';
import { DEFAULT_TACTICS, PITCH_TYPES, fatigueLimit, repertoire } from '../sim.js';
import { schedule, state, team, teams } from '../store.js';
import { TRAITS, traitOf, traitShift } from '../traits.js';

export function financePanel() {
  const mine = team(state.teamId);
  const pay = payroll(mine);
  const f = mine.finance;
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">FINANCE</p><h2>구단 재정</h2></div></div>
    <div class="rating-row finance-row"><span>운영</span><div class="rating-bar"><i style="width:${Math.min(100, pay / f.operating * 100)}%"></i></div><strong>${money(f.operating)}</strong><small>연봉 총액 ${money(pay)} · 여유 ${money(Math.round((f.operating - pay) * 10) / 10)}</small></div>
    <div class="rating-row finance-row"><span>이적</span><div></div><strong>${money(f.transfer)}</strong><small>계약금·이적료 전용</small></div>
    <p class="card-note">운영재정은 연봉 예산으로, 연봉 총액이 넘을 수 없습니다. 이적재정은 영입 비용에만 쓰고 트레이드로 받은 이적료가 여기에 들어옵니다.</p></section>`;
}

export const MORALE_ICON = { happy: '▲', ok: '●', unhappy: '▼' };

export function moraleBadge(p) {
  const tone = moodTone(p);
  return `<span class="morale morale-${tone}" title="사기 ${moodLabel(p)} (${moodOf(p)})">${MORALE_ICON[tone]} ${moodLabel(p)}</span>${p.transferRequest ? '<span class="morale morale-unhappy">이적 요청</span>' : ''}`;
}

export function squadMorale(club) {
  const players = [...club.hitters, ...club.pitchers];
  const mood = squadMood(club);
  return { happy: players.filter(p => moodTone(p) === 'happy').length, ok: players.filter(p => moodTone(p) === 'ok').length,
    unhappy: players.filter(isUnhappy).length, requests: players.filter(p => p.transferRequest).length, mood,
    label: mood >= 60 ? '좋음' : mood < 40 ? '나쁨' : '보통' };
}

export function moraleSummary() {
  const mine = team(state.teamId);
  const m = squadMorale(mine);
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">DRESSING ROOM</p><h2>선수단 사기 · ${m.label}</h2></div><strong class="mood-score">${m.mood}</strong></div>
    <div class="morale-grid"><div><span class="morale morale-happy">▲ 좋음 이상</span><strong>${m.happy}</strong></div><div><span class="morale morale-ok">● 보통</span><strong>${m.ok}</strong></div><div><span class="morale morale-unhappy">▼ 나쁨 이하</span><strong>${m.unhappy}</strong></div><div><span class="morale morale-unhappy">이적 요청</span><strong>${m.requests}</strong></div></div>
    <h3>라커룸 리더</h3>${leaders(mine).map(p => `<div class="recent-row"><strong>${p.name} <span class="morale morale-ok">리더</span></strong>${moraleBadge(p)}</div>`).join('')}
    <p class="card-note">사기는 경기 결과, 개인 성적, 기대 역할 대비 출전 시간, 연봉 협상, 약속 이행에 따라 바뀝니다. 리더의 기분은 선수단 전체로 퍼집니다. 사기에 따라 경기력이 -6~+4 달라지고, 이적 요청 중이면 추가로 -3입니다.</p></section>`;
}

export function ratingsPanel() {
  const mine = team(state.teamId);
  const all = teams.map(club => ({ id: club.id, ...ratingsOf(club) }));
  const labels = [['overall', '종합'], ['batting', '타격'], ['pitching', '투수'], ['running', '주루']];
  const rows = labels.map(([key, name]) => {
    const value = all[mine.id][key];
    const rank = all.filter(r => r[key] > value).length + 1;
    const avg = Math.round(all.reduce((sum, r) => sum + r[key], 0) / all.length);
    return `<div class="rating-row"><span>${name}</span><div class="rating-bar"><i style="width:${value}%"></i></div><strong>${value}</strong><small>리그 ${rank}위 · 평균 ${avg}</small></div>`;
  }).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM RATING</p><h2>팀 능력치</h2></div></div>${rows}<p class="card-note">타격은 정교·장타·선구안, 투수는 구위·제구·변화구·위기관리, 주루는 주력·도루로 계산합니다. 오늘의 타순 기준입니다.</p></section>`;
}

export function nextOpponent() {
  const pair = schedule[state.round]?.find(pair => pair.includes(state.teamId));
  return pair ? { opponent: team(pair[0] === state.teamId ? pair[1] : pair[0]), home: pair[0] === state.teamId } : null;
}

export function brandButton() {
  return `<button class="brand" data-action="nav" data-to="${state.teamId === null ? 'intro' : 'home'}" aria-label="${state.teamId === null ? '처음 화면' : '홈'}"><span class="brand-mark">P</span><span>PENNANT</span></button>`;
}

export function backButton() {
  return `<button class="back-button" data-action="back" aria-label="뒤로가기">← 뒤로</button>`;
}

// 파일 선택 버튼. 실제 입력은 화면에서 숨기되 키보드로 고를 수 있게 남긴다.
export function importControl(label) {
  return `<label class="file-button"><input class="sr-only" type="file" accept=".json,application/json" data-import>${label}</label>`;
}

// 시즌 길이. 시즌 첫 경기 전이면 바로 바꾸고, 시즌 중이면 다음 시즌부터 적용한다.
export function seasonLengthPanel() {
  const now = state.teamId === null || (state.round === 0 && !state.currentGame && !state.postseason);
  const chosen = state.nextSeasonLength ?? state.seasonLength;
  const note = now ? '시즌 첫 경기 전이라 바로 적용됩니다. 경기 수가 많을수록 선수 성장에 필요한 출전 기준도 늘어납니다.'
    : state.nextSeasonLength ? `이번 시즌은 ${state.seasonLength}경기, 다음 시즌부터 ${state.nextSeasonLength}경기입니다.`
      : `이번 시즌은 ${state.seasonLength}경기입니다. 바꾸면 다음 시즌부터 적용됩니다.`;
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">SEASON LENGTH</p><h2>시즌 길이</h2></div></div>
    <div class="season-length" role="group" aria-label="정규시즌 경기 수">${SEASON_LENGTHS.map(n => `<button data-action="season-length" data-value="${n}" class="${chosen === n ? 'selected' : ''}" aria-pressed="${chosen === n}">${n}경기</button>`).join('')}</div>
    <p class="card-note">${note}</p></section>`;
}

export function pitchNames(pitcher) {
  return repertoire(pitcher).map(type => PITCH_TYPES[type].name).join('·');
}

export function playerPlan(player, plan, open = false) {
  const batting = player.position !== undefined;
  const choices = tacticOptions[batting ? 0 : 1].choices;
  const ratings = batting
    ? { 정교: player.contact, 장타: player.power, 선구안: player.eye, 찬스: player.clutch, 주력: player.speed, 도루: player.steal }
    : { 구위: player.stuff, 제구: player.control, 변화구: player.breaking, 위기관리: player.composure, 체력: player.stamina };
  const left = batting ? '좌투 상대' : '좌타 상대';
  const right = batting ? '우투 상대' : '우타 상대';
  ratings[left] = player.left;
  ratings[right] = player.right;
  const order = plan.orders?.[player.id] ?? {};
  const controls = [['normal', '평소'], ['scoring', '득점권'], ['left', left], ['right', right]].map(([key, title]) => `
    <label>${title}<select aria-label="${player.name} ${title}" data-player="${player.id}" data-order="${key}">
      <option value="">${key === 'normal' ? '팀 방침' : '기존 지시'}</option>
      ${choices.map(([value, name]) => `<option value="${value}" ${order[key] === value ? 'selected' : ''}>${name}</option>`).join('')}
    </select></label>`).join('');
  return `<div class="player-plan">
    <div class="skills">${Object.entries(ratings).map(([name, score]) => `<span style="--score:${score}%">${name} <b class="${score >= 75 ? 'elite' : ''}">${score}</b></span>`).join('')}</div>
    <details class="orders-toggle" data-key="${player.id}" ${open ? 'open' : ''}><summary>개인 지시${Object.values(order).filter(Boolean).length ? ` · ${Object.values(order).filter(Boolean).length}개 설정` : ''}</summary><div class="orders">${controls}</div></details>
  </div>`;
}

export function handLabel(p) {
  return (p.hand === 'left' ? '좌' : '우') + (p.position ? '타' : '투');
}

export function seasonLine(p) {
  const line = state.stats[p.id];
  if (p.position) {
    const average = line?.ab ? (line.h / line.ab).toFixed(3) : '—';
    return `타율 ${average} · ${line?.hr ?? 0}홈런 · ${line?.rbi ?? 0}타점${line?.e ? ` · 실책 ${line.e}` : ''}`;
  }
  return `${line?.games ?? 0}경기 · ${innings(line?.outs)}이닝 · 평균자책 ${era(line)} · ${line?.k ?? 0}탈삼진`;
}

export function readiness(p, load) {
  const limit = fatigueLimit(p, load);
  if (limit < 0) return '피로 누적 · 등판 즉시 구위 저하';
  return `${load?.[p.id] ? '회복 중' : '정상'} · ${limit}타자 초과 시 구위 저하`;
}

// side: offense(공격 때 쓰는 지시), defense(수비 때), both(경기 운영). 앞 두 개(batting, pitching)는 선수 개인 지시와 같은 목록이다.
export const tacticOptions = [
  { group: 'batting', side: 'offense', title: '타격 방침', choices: [
    ['balanced', '균형', '기본 타격 확률'],
    ['contact', '정교', '안타↑ · 홈런↓ · 삼진↓'],
    ['power', '장타', '장타↑ · 안타↓ · 삼진↑']
  ] },
  { group: 'pitching', side: 'defense', title: '투구 방침', choices: [
    ['balanced', '균형', '기본 투구 확률'],
    ['attack', '공격', '삼진↑ · 볼넷·홈런↑'],
    ['control', '제구', '볼넷↓ · 피안타↑ · 삼진↓']
  ] },
  { group: 'late', side: 'both', title: '7회 이후 운영', choices: [
    ['balanced', '기본', '기존 방침 유지'],
    ['chase', '역전 우선', '뒤질 때 장타·공격 투구'],
    ['protect', '리드 수비', '앞설 때 정교·제구 중심']
  ] },
  { group: 'approach', side: 'offense', title: '타석 적극성', choices: [
    ['balanced', '보통', '기본 스윙'],
    ['aggressive', '적극 공략', '빠른 카운트 승부 · 제구형 투수에 강함 · 볼넷↓'],
    ['patient', '기다리기', '볼넷↑ · 제구 나쁜 투수에 강함 · 제구형에 루킹 삼진']
  ] },
  { group: 'running', side: 'offense', title: '주루', choices: [
    ['balanced', '보통', '주력대로 진루'],
    ['aggressive', '적극 주루', '한 베이스 더 · 외야 송구가 좋으면 아웃 위험'],
    ['conservative', '안전 주루', '추가 진루 시도↓ · 주루사↓']
  ] },
  { group: 'infield', side: 'defense', title: '내야 수비 위치', choices: [
    ['normal', '정상', '기본 위치'],
    ['in', '전진 수비', '3루 주자 땅볼 득점 차단 · 내야 안타↑'],
    ['dp', '병살 대형', '1루 주자 때 병살↑ · 사이로 빠지는 안타↑']
  ] },
  { group: 'shift', side: 'defense', title: '수비 시프트', choices: [
    ['none', '정상', '시프트 없음'],
    ['power', '거포 시프트', '장타 70 이상 타자만 당겨치는 쪽으로'],
    ['all', '전면 시프트', '모든 타자 · 밀어치는 교타자에게 약함']
  ] }
];

export const TACTIC_SIDES = [['offense', '공격'], ['defense', '수비'], ['both', '경기 운영']];

// 전술 선택 버튼 묶음. action: tactic(경기 전) 또는 live-tactic(경기 중), plan: 지금 값, compact: 설명 생략
export function tacticGroup(group, plan, action, compact = false) {
  const current = plan[group.group] ?? DEFAULT_TACTICS[group.group];
  return `<div class="tactic-group"><h3>${group.title}</h3><div class="tactic-choices">${group.choices.map(([value, label, note]) => `<button class="tactic-choice ${current === value ? 'selected' : ''}" data-action="${action}" data-group="${group.group}" data-value="${value}" aria-pressed="${current === value}"><strong>${label}</strong>${compact ? '' : `<small>${note}</small>`}</button>`).join('')}</div></div>`;
}

export const dateOf = number => gameDate(state.season, number, schedule.length);

// 지금 경기가 열리는 달(포스트시즌은 10). 시즌이 끝났으면 null.
export function currentMonth() {
  if (state.postseason) return 10;
  return state.round < schedule.length ? dateOf(state.round + 1).month : null;
}

// 알아낸 계절 특성 표시. 지금 달에 작용하면 오르내림을 붙인다.
export function traitBadge(p) {
  if (!state.traitsKnown?.[p.id]) return '';
  const trait = traitOf(p);
  if (!trait) return '';
  const shift = traitShift(p, currentMonth());
  const now = shift > 0 ? ' · 지금 상승세' : shift < 0 ? ' · 지금 하락세' : '';
  return `<small class="trait ${shift > 0 ? 'trait-up' : shift < 0 ? 'trait-down' : ''}" title="${TRAITS[trait].hint}">${TRAITS[trait].name}${now}</small>`;
}

export function calendarMeta() {
  if (state.postseason) return '10월 · 포스트시즌';
  if (state.round >= schedule.length) return '정규시즌 종료';
  return `다음 경기 ${dateLabel(dateOf(state.round + 1))}`;
}

export const hitterLine = l => `타율 ${l.ab ? (l.h / l.ab).toFixed(3).replace(/^0/, '') : '—'} · ${l.hr}홈런 · ${l.rbi}타점`;

export const pitcherLine = l => `평균자책 ${era(l)} · ${innings(l.outs)}이닝 · ${l.k}탈삼진`;

// 구단 메뉴: [화면 이름, 메뉴 글자]
export const VIEWS = [
  ['home', '홈'], ['squad', '라커룸'], ['tactics', '전술'], ['contracts', '연봉 협상'],
  ['training', '훈련'], ['market', '이적시장'], ['league', '리그'], ['club', '구단']
];
