import { SEASON_MONTHS, dateLabel, gameDate, shortDate } from '../calendar.js';
import { TRAITS, traitOf, traitShift } from '../traits.js';
import { FOCUS_RATE, INTENSITY, RATING_NAMES, TEAM_FOCUS, fastKeys, fieldKey, fieldXp, groupOf, isFieldKey, keyName, potentialOf, seasonXp } from '../training.js';
import { FIELD_POSITIONS, LINEUP_POSITIONS, POSITION_NAMES, alignDefense, fieldValue, positionOf } from '../fielding.js';
import { offersFor, pendingContracts } from '../contract.js';
import { SEASON_LENGTHS, playerOverall, teamRatings } from '../data.js';
import { era, innings, josa, labels, money, ordinal } from '../format.js';
import { GOALS, postseasonFinish, postseasonPairs, rankRows, ratingsOf, seasonBlocker, starterFor } from '../league.js';
import { acquisitionCost, payroll } from '../market.js';
import { concerns, expectedRole, isUnhappy, leaders, moodLabel, moodOf, moodTone, playShare, squadMood } from '../morale.js';
import { PITCH_TYPES, fatigueLimit, repertoire } from '../sim.js';
import { schedule, state, team, teams } from '../store.js';
import { playerSprite } from './game.js';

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

export function negotiationPanel() {
  const mine = team(state.teamId);
  const players = [...mine.hitters, ...mine.pitchers].filter(p => p.contract);
  if (state.round !== 0 || !players.length) return '';
  const pending = pendingContracts(mine);
  const projected = Math.round(players.reduce((sum, p) => sum + (p.contract.status === 'pending' ? p.contract.previous : p.salary), 0) * 10) / 10
    + Math.round([...mine.hitters, ...mine.pitchers].filter(p => !p.contract).reduce((sum, p) => sum + p.salary, 0) * 10) / 10;
  const row = p => {
    const offer = offersFor(p);
    const done = p.contract.status === 'done';
    return `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)} · 기존 ${money(p.contract.previous)} → 요구 ${money(p.contract.demand)}</small></div>
      ${done ? `<span>계약 ${money(p.contract.offer)}</span>` : `<span class="offer-buttons">${[['accept', '수용'], ['compromise', '절충'], ['freeze', '동결']].map(([kind, label]) => `<button data-action="offer" data-id="${p.id}" data-kind="${kind}">${label} ${money(offer[kind])}</button>`).join('')}</span>`}</div>`;
  };
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">CONTRACTS</p><h2>연봉 협상</h2></div><span class="subtle">남은 선수 ${pending.length}명</span></div>
    <p class="condition">예상 연봉 총액 ${money(Math.round(projected * 10) / 10)} / 운영재정 ${money(mine.finance.operating)} (미협상 선수는 기존 연봉 기준)</p>
    ${pending.length ? `<div class="offer-buttons bulk">${[['accept', '모두 수용'], ['compromise', '모두 절충'], ['freeze', '모두 동결']].map(([kind, label]) => `<button data-action="offer-all" data-kind="${kind}">${label}</button>`).join('')}</div>` : ''}
    ${[...pending, ...players.filter(p => p.contract.status === 'done')].map(row).join('')}
    <p class="card-note">요구 연봉은 능력과 지난 시즌 활약으로 정해집니다. 요구의 100% 이상이면 사기 +15, 90% 이상이면 그대로, 그보다 낮으면 -20입니다. 사기가 나쁨 아래로 떨어지면 이적을 요청할 수 있습니다. 협상을 마치고 연봉 총액이 운영재정 안이어야 시즌을 시작할 수 있습니다.</p></section>`;
}

export function moralePanel() {
  const mine = team(state.teamId);
  const troubled = [...mine.hitters, ...mine.pitchers].filter(p => isUnhappy(p) || p.transferRequest || concerns(mine, p).length);
  if (!troubled.length || state.currentGame) return '';
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">SQUAD MORALE</p><h2>선수 면담</h2></div></div>
    ${state.moraleMessage ? `<p class="pause-hint">${state.moraleMessage}</p>` : ''}
    ${troubled.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${expectedRole(mine, p)} 기대 · 최근 출전 ${playShare(p) === null ? '—' : Math.round(playShare(p) * 100) + '%'} · ${concerns(mine, p).join(' · ') || '우려 없음'}</small></div>
      <span class="offer-buttons">${isUnhappy(p) || p.transferRequest ? `<button data-action="talk" data-id="${p.id}" ${p.talked ? 'disabled' : ''}>${p.talked ? '면담 완료' : '달래기'}</button>` : ''}<button data-action="promise" data-id="${p.id}" ${p.promise ? 'disabled' : ''}>${p.promise ? '약속 진행 중' : '출전 보장 약속'}</button><button data-action="sell" data-id="${p.id}">이적 허용</button></span></div>`).join('')}
    <p class="card-note">달래기는 시즌마다 한 번 할 수 있습니다. 출전 보장을 약속하면 사기가 바로 오르지만, 다음 5경기 중 4경기 이상 내보내지 못하면 크게 실망하고 이적을 요청합니다. 이적을 허용하면 이적료를 받고 상대 구단 선수 한 명이 합류합니다.</p></section>`;
}

export function marketRow(p, seller) {
  const cost = acquisitionCost(p, seller);
  return `<div class="market-row"><div><strong>${p.name}</strong><small>${seller ? seller.short : 'FA'} · ${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>연봉 ${money(p.salary)}<small>${seller ? '이적료' : '계약금'} ${money(cost)}</small></span><button data-action="acquire" data-id="${p.id}">영입</button></div>`;
}

export function marketPanel() {
  if (state.round !== 0 || state.currentGame) return '';
  const mine = team(state.teamId);
  const releaseSelect = group => {
    const list = mine[group];
    const chosen = state.marketRelease[group] ?? list.reduce((a, b) => (playerOverall(a) <= playerOverall(b) ? a : b)).id;
    return `<label>내보낼 ${group === 'hitters' ? '타자' : '투수'}<select data-release-group="${group}">${list.map(p => `<option value="${p.id}" ${p.id === chosen ? 'selected' : ''}>${p.name} · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}</option>`).join('')}</select></label>`;
  };
  const agents = [...state.market.freeAgents].sort((a, b) => playerOverall(b) - playerOverall(a));
  const targets = teams.filter(c => c.id !== mine.id).flatMap(c => [...c.hitters, ...c.pitchers].map(p => ({ p, c })))
    .sort((a, b) => playerOverall(b.p) - playerOverall(a.p)).slice(0, 10);
  const log = state.market.log.slice(0, 5).map(l => `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${team(l.sellerId).short}`}</div>`).join('');
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장</h2></div><span class="subtle">시즌 첫 경기 전까지</span></div>
    <div class="orders">${releaseSelect('hitters')}${releaseSelect('pitchers')}</div>
    ${state.marketMessage ? `<p class="pause-hint">${state.marketMessage}</p>` : ''}
    <h3>자유계약 선수</h3>${agents.map(p => marketRow(p, null)).join('')}
    <h3>다른 구단 선수 (트레이드)</h3>${targets.map(({ p, c }) => marketRow(p, c)).join('')}
    ${log ? `<h3>최근 이적</h3>${log}` : ''}
    <p class="card-note">같은 그룹(타자·투수)의 선수 한 명을 내보내야 영입할 수 있습니다. 트레이드는 내보낸 선수가 상대 구단으로 가고, 상대는 종합 능력 차이가 10 이내일 때만 받아들입니다. 영입 후 총 연봉이 예산 안이어야 합니다.</p></section>`;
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

export function clubPreview(club) {
  const ratings = teams.map(t => ({ id: t.id, ...teamRatings(t) }));
  const mine = ratings[club.id];
  const rankOf = key => ratings.filter(r => r[key] > mine[key]).length + 1;
  const overallRank = rankOf('overall');
  const difficulty = overallRank <= 2 ? ['쉬움', '리그 최상위 전력입니다. 우승을 노려볼 만합니다.'] : overallRank <= 5 ? ['보통', '중위권 전력입니다. 운영에 따라 포스트시즌이 갈립니다.'] : ['어려움', '하위권 전력입니다. 선수 기용과 이적시장 활용이 중요합니다.'];
  const pay = payroll(club);
  const f = club.finance;
  const top = (list, n) => [...list].sort((a, b) => playerOverall(b) - playerOverall(a)).slice(0, n);
  const playerRow = p => `<div class="market-row"><div><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${handLabel(p)} · ${p.age}세${p.bench ? ` · ${p.bench}` : ''}</small></div><span>종합 ${playerOverall(p)}<small>연봉 ${money(p.salary)}</small></span></div>`;
  const ratingRow = (key, label) => `<div class="rating-row"><span>${label}</span><div class="rating-bar"><i style="width:${mine[key]}%"></i></div><strong>${mine[key]}</strong><small>리그 ${rankOf(key)}위</small></div>`;
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="clubs">← 다른 구단 보기</button></div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="club-strip club-preview-head" style="--club:${club.color}"><span class="match-icon">${club.short.slice(0, 1)}</span><div><h1>${club.name}</h1><p>${club.city} 연고 · 전력 <b>${overallRank}위</b> / 8 · 난이도 <b>${difficulty[0]}</b></p></div></section>
  <div class="content-grid club-preview">
    <div>
      <section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM RATING</p><h2>팀 능력치</h2></div></div>
        ${ratingRow('overall', '종합')}${ratingRow('batting', '타격')}${ratingRow('pitching', '투수')}${ratingRow('running', '주루')}
        <p class="card-note">${difficulty[1]}</p></section>
      ${seasonLengthPanel()}
      <section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">KEY PLAYERS</p><h2>주요 선수</h2></div></div>
        <h3>타자</h3>${top(club.hitters, 3).map(playerRow).join('')}
        <h3>투수</h3>${top(club.pitchers, 2).map(playerRow).join('')}</section>
      <section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">ROSTER</p><h2>선수단</h2></div><span class="subtle">타자 ${club.hitters.length} · 투수 ${club.pitchers.length}</span></div>
        <details class="orders-toggle"><summary>전체 선수 보기</summary>${[...club.hitters, ...club.pitchers].map(playerRow).join('')}</details></section>
    </div>
    <div class="league-side">
      <section class="panel"><div class="panel-heading"><div><p class="eyebrow">FINANCE</p><h2>구단 재정</h2></div></div>
        <div class="rating-row finance-row"><span>운영</span><div class="rating-bar"><i style="width:${Math.min(100, pay / f.operating * 100)}%"></i></div><strong>${money(f.operating)}</strong><small>연봉 총액 ${money(pay)} · 여유 ${money(Math.round((f.operating - pay) * 10) / 10)}</small></div>
        <div class="rating-row finance-row"><span>이적</span><div></div><strong>${money(f.transfer)}</strong><small>계약금·이적료 전용</small></div>
        <p class="card-note">운영재정은 연봉 예산, 이적재정은 FA 계약금과 트레이드 이적료에 씁니다.</p></section>
      <section class="panel next-card"><p class="eyebrow">START</p><h2>${club.short}${josa(club.short, '과', '와')} 함께 시즌 1을 시작할까요?</h2>
        <button class="primary" data-action="select" data-id="${club.id}">이 구단으로 시작 →</button>
        <p class="card-note">목표는 포스트시즌 진출(4위 이내)입니다. 시작한 뒤에는 처음 화면의 "새 구단으로 시작"으로만 구단을 바꿀 수 있습니다.</p></section>
    </div>
  </div>
  <div class="mobile-cta"><button class="primary" data-action="select" data-id="${club.id}">${club.short}${josa(club.short, '으로', '로')} 시작 →</button></div>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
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

export function renderPicker() {
  if (state.pickStep === 'club' && teams[state.pickClubId]) return clubPreview(teams[state.pickClubId]);
  if (state.pickStep === 'clubs') {
    return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero pick-step"><button class="back-button" data-action="nav" data-to="intro">← 처음으로</button><p class="eyebrow">STEP 1 · CHOOSE YOUR CLUB</p><h1>운영할 구단을 고르세요</h1><p>8개 가상 구단 중 하나를 맡아 ${schedule.length}경기 정규시즌과 포스트시즌에 도전합니다. 팀 능력치는 선수 능력치로 계산한 값입니다.</p></section>
  <section class="pick-grid">${teams.map(t => `<button class="club-card" data-action="preview" data-id="${t.id}" style="--club:${t.color}"><span class="club-icon">${t.short.slice(0, 1)}</span><span class="club-city">${t.city}</span><strong>${t.short}</strong><span class="club-rating">종합 ${teamRatings(t).overall} · 타격 ${teamRatings(t).batting} · 투수 ${teamRatings(t).pitching}</span><span class="club-arrow">구단 정보 보기 ↗</span></button>`).join('')}</section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
  }
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero"><p class="eyebrow">YOUR CLUB. YOUR CALL.</p><h1>야구의 다음 장면을<br><em>직접 결정하세요.</em></h1><p>컴퓨터가 운영하는 7개 구단과 홈·원정 ${schedule.length}경기를 치러 리그 우승에 도전하세요.</p><button class="primary guest-start" data-action="guest-start">게스트로 바로 시작 →</button><div class="intro-import">${importControl('다른 기기의 기록 불러오기')}</div></section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
}

export function renderStandings() {
  return `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>구단</th><th>승</th><th>패</th><th>무</th><th>득실</th><th>종합</th></tr></thead><tbody>${rankRows().map((row, i) => `<tr class="${row.id === state.teamId ? 'mine' : ''}"><td>${i + 1}</td><td><span class="team-dot" style="background:${row.color}"></span>${row.short}</td><td>${row.w}</td><td>${row.l}</td><td>${row.t}</td><td>${row.runs - row.allowed > 0 ? '+' : ''}${row.runs - row.allowed}</td><td>${ratingsOf(row).overall}</td></tr>`).join('')}</tbody></table></div>`;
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

export function lineupAlignment(mine = team(state.teamId)) {
  return alignDefense(state.lineup.map(id => mine.hitters.find(p => p.id === id)).filter(Boolean), state.positions ?? {});
}

// 수비가 좋은 포지션 두 곳
export function bestPositions(p) {
  return [...FIELD_POSITIONS].sort((a, b) => fieldValue(p, b) - fieldValue(p, a)).slice(0, 2).map(pos => `${pos} ${fieldValue(p, pos)}`).join(' · ');
}

function positionControl(p, current) {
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
  const number = p.position ? mine.hitters.indexOf(p) + 1 : 21 + index;
  const align = p.position && !bench ? lineupAlignment(mine) : null;
  const pos = align ? positionOf(align, p.id) : null;
  const role = bench ? `후보 · ${p.bench ?? p.position}` : p.position ? `${index + 1}번 · ${pos ?? p.position}` : starter ? '선발' : '불펜';
  return `<article class="player-card ${starter ? 'starter' : ''}" style="--club:${mine.color}">
    <header>
      <svg viewBox="0 0 42 40" aria-hidden="true">${playerSprite(19, 35, mine.id, p.position ? 'batter' : 'pitcher')}</svg>
      <div><small>${role} · ${handLabel(p)} · ${p.age}세${p.rookie ? ' · 신인' : ''}</small><strong>${p.name} <small>#${number}</small></strong>${moraleBadge(p)}</div>
      ${bench ? benchControl(p, mine) : p.position ? `<div class="lineup-controls">
        <button title="위로" data-action="move" data-from="${index}" data-to="${index - 1}" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button title="아래로" data-action="move" data-from="${index}" data-to="${index + 1}" ${index === 8 ? 'disabled' : ''}>↓</button>
      </div>` : `<label><input type="radio" name="starter" value="${p.id}" ${starter ? 'checked' : ''}>선발</label>`}
    </header>
    <small>${seasonLine(p)} · 종합 ${playerOverall(p)} · 연봉 ${money(p.salary)}</small>
    ${traitBadge(p)}
    ${p.position ? `<small class="field-line">${pos ? `수비 ${POSITION_NAMES[pos]}${pos === 'DH' ? '' : ` ${fieldValue(p, pos)}`} · ` : ''}잘하는 자리 ${bestPositions(p)}</small>` : ''}
    ${pos ? positionControl(p, pos) : ''}
    <small class="role-line">${expectedRole(mine, p)} 기대${leaders(mine).includes(p) ? ' · 리더' : ''}${concerns(mine, p).length ? ` · ${concerns(mine, p).join(' · ')}` : ''}</small>
    ${p.position ? '' : `<div class="condition">${readiness(p, state.load)}</div><small class="repertoire">구종 · ${pitchNames(p)}</small>`}
    ${playerPlan(p, state.tactics)}
  </article>`;
}

export function renderLineup() {
  const mine = team(state.teamId);
  const ordered = state.lineup.map(id => mine.hitters.find(p => p.id === id));
  return `<section class="panel lineup-panel">
    <div class="panel-heading"><h2>오늘의 타순</h2><span class="subtle">↑ ↓ 타순 변경</span></div>
    <div class="card-grid">${ordered.map((p, i) => playerCard(p, i, mine)).join('')}</div>
    <h2>후보 선수</h2>
    <div class="card-grid">${mine.hitters.filter(p => !state.lineup.includes(p.id)).map((p, i) => playerCard(p, i, mine, true)).join('')}</div>
    <h2>투수진</h2>
    <div class="card-grid">${mine.pitchers.map((p, i) => playerCard(p, i, mine)).join('')}</div>
  </section>`;
}

export const tacticOptions = [
  { group: 'batting', title: '타격 방침', choices: [
    ['balanced', '균형', '기본 타격 확률'],
    ['contact', '정교', '안타↑ · 홈런↓ · 삼진↓'],
    ['power', '장타', '장타↑ · 안타↓ · 삼진↑']
  ] },
  { group: 'pitching', title: '투구 방침', choices: [
    ['balanced', '균형', '기본 투구 확률'],
    ['attack', '공격', '삼진↑ · 볼넷·홈런↑'],
    ['control', '제구', '볼넷↓ · 피안타↑ · 삼진↓']
  ] },
  { group: 'late', title: '7회 이후 운영', choices: [
    ['balanced', '기본', '기존 방침 유지'],
    ['chase', '역전 우선', '뒤질 때 장타·공격 투구'],
    ['protect', '리드 수비', '앞설 때 정교·제구 중심']
  ] }
];

export function renderTactics() {
  return `<section class="panel tactics-panel"><div class="panel-heading"><div><p class="eyebrow">GAME PLAN</p><h2>전술 보드</h2></div><span class="subtle">경기 시작 전 설정</span></div>${tacticOptions.map(group => `<div class="tactic-group"><h3>${group.title}</h3><div class="tactic-choices">${group.choices.map(([value, label, note]) => `<button class="tactic-choice ${state.tactics[group.group] === value ? 'selected' : ''}" data-action="tactic" data-group="${group.group}" data-value="${value}" aria-pressed="${state.tactics[group.group] === value}"><strong>${label}</strong><small>${note}</small></button>`).join('')}</div></div>`).join('')}<p class="tactic-note">지시 우선순위 · 득점권 개인 지시 → 후반 운영 → 좌우 상성 → 평소 개인 지시 → 팀 방침</p>
    <p class="tactic-note">좌우 상대 능력치는 상대 투수의 투구 손과 타자의 타석 방향에 따라 단타 확률에 반영됩니다. 선구안은 볼넷과 삼진, 변화구는 탈삼진에 영향을 줍니다. 2·3루에 주자가 있으면 타자의 찬스와 투수의 위기관리가 안타 확률을 바꿉니다. 도루 성공률은 주력과 도루 기술로 결정됩니다.</p></section>`;
}

export function postseasonPanel(rank) {
  const ps = state.postseason;
  const stageName = { semi: '4강', final: '결승' };
  const games = (ps?.games ?? []).map(g => `<div class="recent-row"><span>${stageName[g.stage]}</span><strong>${team(g.awayId).short} ${g.awayScore} : ${g.homeScore} ${team(g.homeId).short}</strong><em class="${g.winnerId === state.teamId ? 'win' : ''}">${team(g.winnerId).short} ${g.stage === 'final' ? '우승' : '진출'}</em></div>`).join('');
  if (ps?.stage === 'done') {
    const finish = postseasonFinish(state.teamId);
    return `<section class="panel next-card">
      <p class="eyebrow">시즌 종료 · 정규시즌 ${rank}위 · ${finish}</p>
      <h2>${ps.champion === state.teamId ? '포스트시즌 우승을 축하합니다!' : team(ps.champion).name + ' 우승'}</h2>
      ${games}
      <p class="condition">구단주 목표 · ${GOALS[ps.goal.id].text} · ${ps.goal.achieved ? '달성' : '실패'} · 신뢰도 ${state.trust}</p>
      <p class="card-note">${ps.goal.achieved ? '목표를 달성해 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다. ' : ''}선수는 나이와 출전 기록에 따라 성장하거나 하락하고, 노장은 은퇴하면 신인이 들어옵니다.</p>
      <button class="primary" data-action="next-season">시즌 ${state.season + 1} 시작 →</button>
    </section>`;
  }
  const seeds = ps?.seeds ?? rankRows().slice(0, 4).map(t => t.id);
  const pairs = ps ? postseasonPairs() : [[seeds[0], seeds[3]], [seeds[1], seeds[2]]];
  const stage = ps?.stage ?? 'semi';
  const mine = pairs.some(pair => pair.includes(state.teamId));
  return `<section class="panel next-card">
    <p class="eyebrow">정규시즌 종료 · ${rank}위 · 포스트시즌 ${stageName[stage]}</p>
    <h2>${seeds.includes(state.teamId) ? (mine ? `${stageName[stage]} 진출!` : '탈락') : '포스트시즌 진출 실패'}</h2>
    ${games}
    ${pairs.map(([h, a]) => `<div class="recent-row"><span>${stageName[stage]}</span><strong>${team(a).short} vs ${team(h).short}</strong><em>${seeds.indexOf(h) + 1}위 홈</em></div>`).join('')}
    <button class="primary" data-action="postseason">${stageName[stage]} ${mine ? '경기 시작' : '결과 보기'} →</button>
    <p class="card-note">단판 승부입니다. 비기면 정규시즌 순위가 높은 팀이 올라갑니다.</p>
  </section>`;
}

export function roundPanel(next, rank) {
  if (state.currentGame) {
    const game = state.currentGame;
    return `<section class="panel next-card"><p class="eyebrow">${game.postseason ? '포스트시즌' : `${state.round}라운드 · ${dateLabel(dateOf(state.round))}`} · 진행 중</p>
      <h2>${team(game.awayId).short} ${game.score[game.awayId]} : ${game.score[game.homeId]} ${team(game.homeId).short}</h2>
      <p class="condition">${game.finished ? '경기가 끝났습니다. 결과를 확인하세요.' : `${game.inning}회 ${game.half === 'top' ? '초' : '말'} · ${game.outs}아웃`}</p>
      <button class="primary" data-action="nav" data-to="game">경기로 돌아가기 →</button></section>`;
  }
  if (!next) return postseasonPanel(rank);
  const mine = team(state.teamId);
  const opponent = next.opponent;
  const pitcher = starterFor(opponent);
  return `<section class="panel next-card">
    <p class="eyebrow">${state.round + 1}라운드 · ${dateLabel(dateOf(state.round + 1))} · ${next.home ? '홈' : '원정'}</p>
    <div class="matchup">${[mine, opponent].map(club => `<div>
      <span class="match-icon" style="--club:${club.color}">${club.short.slice(0, 1)}</span>
      <strong>${club.short}</strong><span>${starterFor(club).name} · ${handLabel(starterFor(club))}</span><span>종합 ${ratingsOf(club).overall} · 타격 ${ratingsOf(club).batting} · 투수 ${ratingsOf(club).pitching}</span>
    </div>`).join('<span class="versus">VS</span>')}</div>
    <p class="condition">상대 선발 · 구위 ${pitcher.stuff} / 제구 ${pitcher.control} / 변화구 ${pitcher.breaking} · ${pitchNames(pitcher)}</p>
    <p class="condition">내 선발 · ${readiness(starterFor(mine), state.load)}</p>
    ${seasonBlocker() ? `<p class="pause-hint">${seasonBlocker()} · 해결해야 시즌을 시작할 수 있습니다. <button class="link-button" data-action="view" data-view="${pendingContracts(team(state.teamId)).length ? 'contracts' : 'market'}">해결하러 가기 ›</button></p>` : ''}
    <button class="primary" data-action="play" ${seasonBlocker() ? 'disabled' : ''}>경기 시작 →</button>
    <p class="card-note">상대한 타자 수만큼 피로가 쌓이고 매 경기 후 9타자분을 회복합니다.</p>
  </section>`;
}

// 리그 기록 순위. 타율은 팀 경기당 2.5타수, 평균자책점은 팀 경기당 1이닝 이상인 선수만.
export function leaderBoards() {
  const tracked = Math.max(0, Math.min(state.round, schedule.length) - (state.trackedFrom - 1));
  const rows = group => teams.flatMap(club => club[group].map(p => ({ p, club, line: state.stats[p.id] }))).filter(row => row.line);
  const hitters = rows('hitters').filter(r => r.line.ab);
  const pitchers = rows('pitchers').filter(r => r.line.faced);
  const avg = line => line.h / line.ab;
  const boards = [
    ['홈런', hitters.sort((a, b) => b.line.hr - a.line.hr || b.line.rbi - a.line.rbi || b.line.h - a.line.h).slice(0, 3), r => `${r.line.hr}홈런 · ${r.line.rbi}타점`],
    ['타율', hitters.filter(r => r.line.ab >= 2.5 * tracked).sort((a, b) => avg(b.line) - avg(a.line) || b.line.ab - a.line.ab).slice(0, 3), r => `${avg(r.line).toFixed(3).replace(/^0/, '')} · ${r.line.ab}타수`],
    ['평균자책점', pitchers.filter(r => (r.line.outs ?? 0) >= 3 * tracked && r.line.outs).sort((a, b) => b.line.outs * a.line.er - a.line.outs * b.line.er || b.line.outs - a.line.outs).slice(0, 3), r => `${era(r.line)} · ${innings(r.line.outs)}이닝`],
    ['탈삼진', pitchers.sort((a, b) => b.line.k - a.line.k || (b.line.outs ?? 0) - (a.line.outs ?? 0)).slice(0, 3), r => `${r.line.k}탈삼진 · ${innings(r.line.outs)}이닝`]
  ];
  if (!hitters.length) return '<p class="empty">첫 경기 후 선수 기록이 표시됩니다.</p>';
  return `<div class="leader-grid">${boards.map(([title, list, text]) => `<div class="leader-board"><h3>${title}</h3>${list.map(r => `<div class="recent-row${r.club.id === state.teamId ? ' mine' : ''}"><strong>${r.club.short} · ${r.p.name}</strong>${text(r)}</div>`).join('') || '<p class="empty">규정 기록 충족 선수 없음</p>'}</div>`).join('')}</div>`;
}

export function seasonPanel() {
  return `<section class="panel">
    <h2>리그 기록 순위</h2>
    <p class="subtle">${state.trackedFrom > schedule.length ? '다음 시즌부터 집계 · ' : state.trackedFrom > 1 ? state.trackedFrom + '라운드부터 집계 · ' : ''}타율은 팀 경기당 2.5타수, 평균자책점은 팀 경기당 1이닝 이상</p>
    ${leaderBoards()}
    ${state.history.length ? '<h2>지난 시즌</h2>' : ''}
    ${state.history.map(h => `<div class="recent-row"><strong>시즌 ${h.season} · ${h.rank}위</strong>${h.w}승 ${h.l}패 ${h.t}무${h.finish ? ` · ${h.finish}` : ''}${h.goal ? ` · 목표 ${h.achieved ? '달성' : '실패'}` : ''} · ${team(h.champion).short} 우승</div>`).join('')}
  </section>`;
}

export function offseasonPanel() {
  const report = state.offseason;
  if (!report || report.season !== state.season) return '';
  const grown = report.changes.filter(c => c.kind === 'develop').sort((a, b) => b.delta - a.delta);
  const row = c => `<div class="recent-row"><strong>${c.name} · ${c.age}세</strong>능력 평균 ${c.delta > 0 ? '+' : ''}${c.delta}</div>`;
  const retired = report.changes.filter(c => c.kind === 'retire');
  return `<section class="panel offseason-panel"><div class="panel-heading"><div><p class="eyebrow">OFFSEASON</p><h2>시즌 ${report.season} 선수단 변화</h2></div></div>
    <h3>성장</h3>${grown.filter(c => c.delta > 0).slice(0, 3).map(row).join('') || '<p class="empty">눈에 띄게 성장한 선수가 없습니다.</p>'}
    <h3>하락</h3>${grown.filter(c => c.delta < 0).slice(-3).reverse().map(row).join('') || '<p class="empty">능력이 떨어진 선수가 없습니다.</p>'}
    ${retired.length ? `<h3>은퇴와 신인</h3>${retired.map(c => `<div class="recent-row"><strong>${c.name} 은퇴 (${c.age}세)</strong>신인 ${c.rookieName} 입단</div>`).join('')}` : ''}
  </section>`;
}

export const VIEWS = [
  ['home', '홈'], ['squad', '라커룸'], ['tactics', '전술'], ['contracts', '연봉 협상'],
  ['training', '훈련'], ['market', '이적시장'], ['league', '리그'], ['club', '구단']
];

export function inboxItems() {
  const mine = team(state.teamId);
  const items = [];
  const pending = pendingContracts(mine).length;
  const m = squadMorale(mine);
  if (pending) items.push(['contracts', `연봉 협상이 남은 선수 ${pending}명`, '협상을 마쳐야 시즌 첫 경기를 시작할 수 있습니다.']);
  if (state.round === 0 && payroll(mine) > mine.finance.operating) items.push(['market', '연봉 총액이 운영재정을 넘었습니다', `연봉 총액 ${money(payroll(mine))} / 운영재정 ${money(mine.finance.operating)}`]);
  const players = [...mine.hitters, ...mine.pitchers];
  if (m.requests) items.push(['squad', `이적을 요청한 선수 ${m.requests}명`, '달래거나 출전을 약속하거나 이적을 허용하세요.']);
  else if (m.unhappy) items.push(['squad', `사기가 나쁜 선수 ${m.unhappy}명`, '사기가 낮으면 경기력이 떨어집니다.']);
  const benched = players.filter(p => concerns(mine, p).includes('출전 시간 부족')).length;
  if (benched) items.push(['squad', `출전 시간에 불만인 선수 ${benched}명`, '기대 역할만큼 내보내지 않으면 사기가 계속 떨어집니다.']);
  const promised = players.filter(p => p.promise);
  if (promised.length) items.push(['squad', `출전 약속 진행 중 ${promised.length}명`, promised.map(p => `${p.name} ${p.promise.played}/${p.promise.needed}경기`).join(' · ')]);
  if (state.round === 0 && !state.currentGame) items.push(['market', '이적시장이 열려 있습니다', '시즌 첫 경기 전까지 FA 영입과 트레이드를 할 수 있습니다.']);
  if (state.offseason?.season === state.season && state.round === 0) items.push(['club', `시즌 ${state.season} 선수단 변화`, '성장·하락한 선수와 은퇴·신인을 확인하세요.']);
  return items;
}

export function inboxPanel() {
  const items = inboxItems();
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">INBOX</p><h2>할 일</h2></div></div>
    ${items.map(([view, title, note]) => `<button class="inbox-item" data-action="view" data-view="${view}"><strong>${title}</strong><small>${note}</small><span>${VIEWS.find(v => v[0] === view)[1]} ›</span></button>`).join('') || '<p class="empty">처리할 일이 없습니다. 다음 경기를 준비하세요.</p>'}</section>`;
}

export function recentPanel() {
  return `<section class="panel recent"><div class="panel-heading"><div><p class="eyebrow">RECENT GAMES</p><h2>경기 기록</h2></div></div>${state.results.length ? state.results.map(r => `<div class="recent-row"><span title="${r.round}라운드">${shortDate(dateOf(r.round))}</span><strong>${team(r.awayId).short} ${r.awayScore} : ${r.homeScore} ${team(r.homeId).short}</strong><em class="${r.winnerId === state.teamId ? 'win' : ''}">${r.winnerId === null ? '무' : r.winnerId === state.teamId ? '승' : '패'}</em></div>`).join('') : '<p class="empty">아직 치른 경기가 없습니다.</p>'}</section>`;
}

export function standingsPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">LEAGUE TABLE</p><h2>리그 순위</h2></div></div>${renderStandings()}</section>`;
}

export function contractsOverview() {
  const mine = team(state.teamId);
  const rows = [...mine.hitters, ...mine.pitchers].sort((a, b) => b.salary - a.salary);
  return `<section class="panel market-panel"><div class="panel-heading"><div><p class="eyebrow">PAYROLL</p><h2>선수 계약</h2></div><span class="subtle">연봉 순</span></div>
    ${rows.map(p => `<div class="market-row"><div><strong>${p.name} ${moraleBadge(p)}</strong><small>${p.position ?? '투수'} · ${p.age}세 · 종합 ${playerOverall(p)}</small></div><span>${money(p.salary)}</span></div>`).join('')}
    <p class="card-note">연봉 협상은 시즌이 끝난 뒤 새 시즌 첫 경기 전에 열립니다.</p></section>`;
}

export function closedMarket() {
  const log = state.market.log.slice(0, 8).map(l => `<div class="recent-row"><strong>${team(l.buyerId).short} · ${l.inName} 영입</strong>${l.outName} ${l.sellerId === null ? '방출' : `→ ${team(l.sellerId).short}`}</div>`).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TRANSFER MARKET</p><h2>이적시장 마감</h2></div></div>
    <p class="empty">이적시장은 시즌이 끝난 뒤 새 시즌 첫 경기 전까지 열립니다.</p>${log ? `<h3>이번 시즌 이적</h3>${log}` : ''}</section>`;
}

export function goalPanel() {
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">BOARD</p><h2>구단주 목표</h2></div></div>
    <div class="rating-row finance-row"><span>목표</span><div></div><strong>${GOALS[state.goal].text}</strong></div>
    <div class="rating-row"><span>신뢰</span><div class="rating-bar"><i style="width:${state.trust}%"></i></div><strong>${state.trust}</strong></div>
    <p class="card-note">목표를 달성하면 신뢰도가 오르고 다음 오프시즌에 27세 이하 선수의 성장 폭이 커집니다.</p></section>`;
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

// 시즌 진행 막대: 4~9월 칸마다 그달 내 성적, 지금 위치 표시
export function calendarPanel() {
  const done = Math.min(state.round, schedule.length);
  const months = SEASON_MONTHS.map(month => {
    const games = Array.from({ length: schedule.length }, (_, i) => i + 1).filter(n => dateOf(n).month === month);
    const played = games.filter(n => n <= done).length;
    const box = state.monthly?.[month];
    const status = played === 0 ? 'upcoming' : played === games.length ? 'done' : 'current';
    return `<li class="month month-${status}" style="--fill:${games.length ? played / games.length * 100 : 0}%"><span>${month}월</span><i></i><small>${box ? `${box.w}승 ${box.l}패${box.t ? ` ${box.t}무` : ''}` : `${games.length}경기`}</small></li>`;
  }).join('');
  return `<section class="panel calendar-panel"><div class="panel-heading"><div><p class="eyebrow">SEASON CALENDAR</p><h2>${calendarMeta()}</h2></div><span class="subtle">${done} / ${schedule.length}경기</span></div>
    <ol class="season-months" aria-label="월별 시즌 진행">${months}</ol></section>`;
}

const hitterLine = l => `타율 ${l.ab ? (l.h / l.ab).toFixed(3).replace(/^0/, '') : '—'} · ${l.hr}홈런 · ${l.rbi}타점`;
const pitcherLine = l => `평균자책 ${era(l)} · ${innings(l.outs)}이닝 · ${l.k}탈삼진`;

// 월간 결산. 확인을 누를 때까지 홈 맨 위에 둔다.
export function monthReportPanel() {
  const r = state.monthReport;
  if (!r) return '';
  const mine = team(state.teamId);
  const players = state.monthly?.[r.month]?.players ?? {};
  const name = id => [...mine.hitters, ...mine.pitchers].find(p => p.id === id)?.name ?? '—';
  const change = r.rankBefore === null ? `개막 첫 달 ${r.rank}위` : r.rankBefore === r.rank ? `${r.rank}위 유지` : `${r.rankBefore}위 → ${r.rank}위 ${r.rank < r.rankBefore ? '▲' : '▼'}`;
  return `<section class="panel month-report"><div class="panel-heading"><div><p class="eyebrow">MONTHLY REPORT</p><h2>${r.month}월 결산</h2></div><button data-action="dismiss-month">확인</button></div>
    <p class="month-summary"><b>${r.w}승 ${r.l}패${r.t ? ` ${r.t}무` : ''}</b> · 득점 ${r.runs} / 실점 ${r.allowed} · ${change}</p>
    ${r.hitter ? `<div class="recent-row"><strong>월간 MVP 타자 · ${name(r.hitter)}</strong>${hitterLine(players[r.hitter])}</div>` : ''}
    ${r.pitcher ? `<div class="recent-row"><strong>월간 MVP 투수 · ${name(r.pitcher)}</strong>${pitcherLine(players[r.pitcher])}</div>` : ''}
    ${(() => { const rows = Object.entries(seasonGains(g => g.month === r.month)).map(([id, row]) => [[...mine.hitters, ...mine.pitchers].find(p => p.id === id), row]).filter(([p]) => p).sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0)).slice(0, 3); return rows.length ? `<div class="recent-row"><strong>이달의 성장</strong>${rows.map(([p, row]) => `${p.name} ${gainText(p, row)}`).join(' / ')}</div>` : ''; })()}
    ${(r.discoveries ?? []).map(d => { const p = [...mine.hitters, ...mine.pitchers].find(x => x.id === d.id); const line = players[d.id]; return p ? `<div class="coach-note"><strong>코치 보고 · ${p.name}</strong><span>${TRAITS[d.trait].name}: ${TRAITS[d.trait].hint}. ${r.month}월 ${p.position ? hitterLine(line) : pitcherLine(line)}</span></div>` : ''; }).join('')}
  </section>`;
}

// 리그 화면의 월별 성적표
export function monthlyPanel() {
  const rows = SEASON_MONTHS.filter(m => state.monthly?.[m]).map(m => {
    const box = state.monthly[m];
    const report = state.monthReports?.find(r => r.month === m);
    return `<tr><th>${m}월</th><td>${box.w}-${box.l}${box.t ? `-${box.t}` : ''}</td><td>${box.runs}</td><td>${box.allowed}</td><td>${report ? `${report.rank}위` : '진행 중'}</td></tr>`;
  }).join('');
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">MONTHLY</p><h2>월별 성적</h2></div></div>
    ${rows ? `<div class="table-wrap"><table class="month-table"><thead><tr><th>월</th><th>승-패</th><th>득점</th><th>실점</th><th>월말 순위</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">첫 경기 후 월별 성적이 표시됩니다.</p>'}</section>`;
}

// 이번 시즌 훈련으로 오른 능력치 요약: { id: { key: n } }
export function seasonGains(filter = () => true) {
  const out = {};
  for (const g of state.training?.gains ?? []) if (filter(g)) { const row = out[g.id] ??= {}; row[g.key] = (row[g.key] ?? 0) + 1; }
  return out;
}

const gainText = (p, row) => Object.entries(row ?? {}).sort((a, b) => b[1] - a[1]).map(([key, n]) => `${keyName(p, key)} +${n}`).join(' · ');

function trainingRow(p) {
  const plan = state.training;
  const names = RATING_NAMES[groupOf(p)];
  const focus = plan.focus[p.id] ?? '';
  const potential = potentialOf(p);
  const progress = focus ? Math.round((plan.progress[p.id]?.[focus] ?? 0) * 100) : null;
  const perSeason = focus ? (isFieldKey(focus) ? fieldXp(p, focus.slice(6), plan) : seasonXp(p, focus, plan)) : null;
  const gains = gainText(p, seasonGains(g => g.id === p.id)[p.id]);
  return `<div class="training-row">
    <div class="training-who"><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${p.age}세</small></div>
    <span class="potential potential-${potential.grade}" title="성장 속도 ×${potential.rate}">잠재력 ${potential.grade}</span>
    <small class="fast-keys">잘 느는 능력 · ${fastKeys(p).map(k => names[k]).join('·')}</small>
    <label class="training-focus">개인 훈련<select data-train-focus="${p.id}" aria-label="${p.name} 개인 훈련">
      <option value="">없음(고르게)</option><optgroup label="능력치">${Object.entries(names).map(([key, name]) => `<option value="${key}" ${focus === key ? 'selected' : ''}>${name} (${p[key]})</option>`).join('')}</optgroup>
      ${p.position ? `<optgroup label="수비">${FIELD_POSITIONS.map(pos => `<option value="${fieldKey(pos)}" ${focus === fieldKey(pos) ? 'selected' : ''}>${POSITION_NAMES[pos]} 수비 (${fieldValue(p, pos)})</option>`).join('')}</optgroup>` : ''}
    </select></label>
    ${focus ? `<div class="training-progress" title="다음 +1까지"><i style="width:${progress}%"></i></div><small>${keyName(p, focus)} 시즌당 약 +${perSeason.toFixed(1)}</small>` : '<small class="subtle">능력치를 고르면 그 능력치가 ×' + FOCUS_RATE + ' 빨리 자랍니다</small>'}
    ${gains ? `<small class="training-gains">이번 시즌 ${gains}</small>` : ''}
  </div>`;
}

export function trainingPanel() {
  const plan = state.training;
  const mine = team(state.teamId);
  const buttons = (action, options, current) => `<div class="season-length" role="group">${Object.entries(options).map(([key, o]) => `<button data-action="${action}" data-value="${key}" class="${current === key ? 'selected' : ''}" aria-pressed="${current === key}">${o.name}</button>`).join('')}</div>`;
  return `<section class="panel"><div class="panel-heading"><div><p class="eyebrow">TEAM TRAINING</p><h2>팀 훈련</h2></div></div>
    ${buttons('training-team', TEAM_FOCUS, plan.team)}<p class="card-note">${TEAM_FOCUS[plan.team].note}</p>
    <h3>강도</h3>${buttons('training-intensity', INTENSITY, plan.intensity)}<p class="card-note">${INTENSITY[plan.intensity].note}</p>
    <p class="card-note">훈련은 매 경기일마다 쌓이고 능력치가 1씩 오릅니다. 어릴수록, 잠재력이 높을수록, 잘 느는 능력일수록 빨리 자랍니다. 시즌이 끝나면 나이에 따른 하락만 반영됩니다.</p></section>
  <section class="panel"><div class="panel-heading"><div><p class="eyebrow">INDIVIDUAL</p><h2>개인 훈련</h2></div></div>
    <h3>타자</h3>${mine.hitters.map(trainingRow).join('')}
    <h3>투수</h3>${mine.pitchers.map(trainingRow).join('')}</section>`;
}

export function renderView(view, next, rank) {
  if (view === 'squad') return `<div class="content-grid"><div>${moralePanel()}${renderLineup()}</div><div class="league-side">${moraleSummary()}${ratingsPanel()}</div></div>`;
  if (view === 'tactics') return `<div class="content-grid"><div>${renderTactics()}</div><div class="league-side">${ratingsPanel()}</div></div>`;
  if (view === 'contracts') return `<div class="content-grid"><div>${negotiationPanel() || contractsOverview()}</div><div class="league-side">${financePanel()}${moraleSummary()}</div></div>`;
  if (view === 'training') return `<div class="training-view">${trainingPanel()}</div>`;
  if (view === 'market') return `<div class="content-grid"><div>${marketPanel() || closedMarket()}</div><div class="league-side">${financePanel()}</div></div>`;
  if (view === 'league') return `<div class="content-grid"><div>${standingsPanel()}${monthlyPanel()}${recentPanel()}</div><div class="league-side">${seasonPanel()}</div></div>`;
  if (view === 'club') return `<div class="content-grid"><div>${goalPanel()}${offseasonPanel()}${seasonLengthPanel()}</div><div class="league-side">${financePanel()}${ratingsPanel()}</div></div>`;
  return `<div class="content-grid"><div>${monthReportPanel()}${inboxPanel()}${recentPanel()}</div><div class="league-side">${roundPanel(next, rank)}${calendarPanel()}${standingsPanel()}</div></div>`;
}

export function renderDashboard() {
  const mine = team(state.teamId);
  const next = nextOpponent();
  const rank = rankRows().findIndex(t => t.id === mine.id) + 1;
  const rec = state.standings[mine.id];
  const view = VIEWS.some(([id]) => id === state.view) ? state.view : 'home';
  const badges = { contracts: pendingContracts(mine).length, squad: squadMorale(mine).unhappy + squadMorale(mine).requests, home: inboxItems().length };
  const nav = `<nav class="side-nav" aria-label="구단 메뉴">${VIEWS.map(([id, label]) => `<button data-action="view" data-view="${id}" class="${view === id ? 'selected' : ''}" aria-current="${view === id ? 'page' : 'false'}">${label}${badges[id] ? `<span class="nav-badge">${badges[id]}</span>` : ''}</button>`).join('')}</nav>`;
  return `<div class="shell"><header class="topbar"><div class="top-left">${brandButton()}${view !== 'home' ? backButton() : ''}</div><span class="top-meta">SEASON ${String(state.season).padStart(2, '0')} <span class="divider">/</span> ${calendarMeta()} <span class="divider">/</span> ${state.round} OF ${schedule.length} GAMES</span></header>
  <div class="manager">${nav}<main>
  <section class="club-strip" style="--club:${mine.color}"><span class="match-icon">${mine.short.slice(0, 1)}</span><div><h1>${mine.name}</h1><p><b>${ordinal(rank)}</b> · ${rec.w}승 ${rec.l}패 ${rec.t}무 · 사기 ${squadMorale(mine).label}<span class="strip-goal"> · 목표 ${GOALS[state.goal].text}</span></p></div><span class="next-chip">${next ? `다음 · ${next.home ? '홈' : '원정'} ${next.opponent.short}` : '정규시즌 종료'}</span></section>
  ${state.currentGame ? `<button class="live-banner" data-action="nav" data-to="game"><span>${state.currentGame.finished ? '경기 종료 · 결과 확인' : '경기 진행 중'} · ${team(state.currentGame.awayId).short} ${state.currentGame.score[state.currentGame.awayId]} : ${state.currentGame.score[state.currentGame.homeId]} ${team(state.currentGame.homeId).short}</span><strong>경기로 돌아가기 →</strong></button>` : ''}
  ${renderView(view, next, rank)}</main></div><footer class="foot"><span>가상 구단과 가상 선수로 구성된 독립 작품</span><div class="foot-actions"><button data-action="export">기록 내보내기</button>${importControl('기록 불러오기')}<button data-action="reset">새 구단으로 시작</button></div></footer></div>`;
}
