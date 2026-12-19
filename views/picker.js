import { playerOverall, teamRatings } from '../data.js';
import { josa, money } from '../format.js';
import { payroll } from '../market.js';
import { schedule, state, teams } from '../store.js';
import { miniCard } from './card.js';
import { brandButton, handLabel, importControl, seasonLengthPanel } from './common.js';
import { clubPrimary } from './logo.js';
import { parkPanel } from './park.js';

export function clubPreview(club) {
  const ratings = teams.map(t => ({ id: t.id, ...teamRatings(t) }));
  const mine = ratings[club.id];
  const rankOf = key => ratings.filter(r => r[key] > mine[key]).length + 1;
  const overallRank = rankOf('overall');
  const difficulty = overallRank <= 2 ? ['쉬움', '리그 최상위 전력입니다. 우승을 노려볼 만합니다.'] : overallRank <= 5 ? ['보통', '중위권 전력입니다. 운영에 따라 포스트시즌이 갈립니다.'] : ['어려움', '하위권 전력입니다. 선수 기용과 이적시장 활용이 중요합니다.'];
  const pay = payroll(club);
  const f = club.finance;
  const top = (list, n) => [...list].sort((a, b) => playerOverall(b) - playerOverall(a)).slice(0, n);
  const playerRow = p => `<div class="market-row"><div class="who">${miniCard(p, club, { size: 'chip' })}<div><strong>${p.name}</strong><small>${p.position ?? '투수'} · ${handLabel(p)} · ${p.age}세${p.bench ? ` · ${p.bench}` : ''}</small></div></div><span>종합 ${playerOverall(p)}<small>연봉 ${money(p.salary)}</small></span></div>`;
  const ratingRow = (key, label) => `<div class="rating-row"><span>${label}</span><div class="rating-bar"><i style="width:${mine[key]}%"></i></div><strong>${mine[key]}</strong><small>리그 ${rankOf(key)}위</small></div>`;
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="clubs">← 다른 구단 보기</button></div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="club-strip club-preview-head" style="--club:${club.color}">${clubPrimary(club)}<div><h1>${club.name}</h1><p>${club.city} 연고 · 전력 <b>${overallRank}위</b> / ${teams.length} · 난이도 <b>${difficulty[0]}</b></p></div></section>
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
      ${parkPanel(club.id)}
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

export function renderPicker() {
  if (state.pickStep === 'club' && teams[state.pickClubId]) return clubPreview(teams[state.pickClubId]);
  if (state.pickStep === 'clubs') {
    return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero pick-step"><button class="back-button" data-action="nav" data-to="intro">← 처음으로</button><p class="eyebrow">STEP 1 · CHOOSE YOUR CLUB</p><h1>운영할 구단을 고르세요</h1><p>${teams.length}개 가상 구단 중 하나를 맡아 ${schedule.length}경기 정규시즌과 포스트시즌에 도전합니다. 팀 능력치는 선수 능력치로 계산한 값입니다.</p></section>
  <section class="pick-grid">${teams.map(t => `<button class="club-card" data-action="preview" data-id="${t.id}" style="--club:${t.color}">${clubPrimary(t)}<span class="club-city">${t.city}</span><strong>${t.short}</strong><span class="club-rating">종합 ${teamRatings(t).overall} · 타격 ${teamRatings(t).batting} · 투수 ${teamRatings(t).pitching}</span><span class="club-arrow">구단 정보 보기 ↗</span></button>`).join('')}</section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
  }
  return `<div class="shell pick-shell"><header class="topbar"><div class="top-left">${brandButton()}</div><span class="top-meta">FICTIONAL BASEBALL LEAGUE</span></header>
  <section class="pick-hero"><p class="eyebrow">YOUR CLUB. YOUR CALL.</p><h1>야구의 다음 장면을<br><em>직접 결정하세요.</em></h1><p>컴퓨터가 운영하는 ${teams.length - 1}개 구단과 홈·원정 ${schedule.length}경기를 치러 리그 우승에 도전하세요.</p><p>운영할 구단을 고른 뒤, 구단 홈의 개막 준비 목록을 따라 첫 경기를 시작하세요.</p><button class="primary guest-start" data-action="guest-start">게스트로 바로 시작 →</button><div class="intro-import">${importControl('다른 기기의 기록 불러오기')}</div></section>
  <footer class="foot">PENNANT · 브라우저에서 바로 시작하는 가상 야구 리그</footer></div>`;
}
