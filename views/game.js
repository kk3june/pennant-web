// 경기 관전 화면 틀과 관전 속도.
import { dateLabel } from '../calendar.js';
import { labels } from '../format.js';
import { schedule, state, team } from '../store.js';
import { moraleChangesPanel, pitchLog, renderBoxScore, renderLineScore, renderTacticReview } from './boxscore.js';
import { brandButton, dateOf } from './common.js';
import { pitchCall, renderBench, shortcutHint, shortcutKeys } from './controls.js';
import { playHoldMs, renderField, renderPitchField, slowExtraMs, uniform } from './field.js';
import { miniCard, styleOf } from './card.js';
import { commentary } from './commentary.js';
import { winGraph } from './winprob.js';
import { ui } from '../ui/hooks.js';
import { soundOn } from '../ui/sound.js';
import { parkSummary } from './park.js';

export const SPEEDS = [0.5, 1, 2, 4];

// 투타 대결 띠: 지금 장면의 타자와 투수 카드. 카드를 누르면 큰 카드가 열린다.
// 장면이 없으면(경기 시작 전) 다음 타자와 지금 투수를 보여 준다.
export function matchupBar(game, event, nextBatter, shown = null) {
  const offenseId = event?.offenseId ?? (game.half === 'top' ? game.awayId : game.homeId);
  const defenseId = offenseId === game.homeId ? game.awayId : game.homeId;
  const batter = event ? team(offenseId).hitters.find(p => p.id === event.batterId) : nextBatter;
  const pitcher = team(defenseId).pitchers.find(p => p.id === (event?.pitcherId ?? game.pitcherIds?.[defenseId]));
  if (!batter || !pitcher) return '';
  const line = game.batting?.[batter.id];
  const remaining = shown === null ? 0 : event.pitches.length - shown;
  const side = (p, teamId, role, stat) => `<div class="duel-side">${miniCard(p, team(teamId), { kit: uniform(teamId, game), size: 'chip' })}<div><strong><em>${role}</em>${p.name}</strong><small title="${styleOf(p)}">${stat}</small></div></div>`;
  const bat = side(batter, offenseId, '타자', remaining ? `현재 ${shown}구` : line?.ab || line?.bb ? `오늘 ${line.ab}타수 ${line.h}안타` : '오늘 첫 타석');
  const arm = side(pitcher, defenseId, '투수', `투구 ${Math.max(0, (game.pitchCount?.[pitcher.id] ?? 0) - remaining)}구`);
  // 점수판과 동일하게 왼쪽은 원정, 오른쪽은 홈으로 고정한다.
  return `<div class="duel">${offenseId === game.awayId ? bat : arm}<span class="duel-vs">VS</span>${offenseId === game.awayId ? arm : bat}</div>`;
}

// 자동 관전 간격(1배속, 밀리초). 타구 장면은 아래에서 실제 연출 시간도 고려한다.
export const AUTO_MS = { pitch: 1800, quickResult: 1900, result: 2400, runs: 600 };

// 타석 결과 장면 뒤 대기(밀리초, 1배속): 결과 연출(타구·송구·주루)이 끝난 뒤 잠깐 머문다.
// 삼진·볼넷처럼 짧은 결과도 quickResult보다 짧지 않게, 득점이 나면 runs만큼, 아슬아슬한 판정의 슬로모션만큼 더 머문다.
export function resultDelay(event) {
  const play = playHoldMs(event);
  const base = play === null ? (['K', 'BB', 'IBB'].includes(event.outcome) ? AUTO_MS.quickResult : AUTO_MS.result) : Math.max(AUTO_MS.quickResult, play);
  return base + (event.runs ? AUTO_MS.runs : 0) + slowExtraMs(event);
}

function watchControls(autoPlaying) {
  return `<div class="watch-row"><div class="watch-controls watch-main" role="group" aria-label="경기 진행">
    <button data-action="pitch" aria-keyshortcuts="${shortcutKeys('pitch')}">다음 공</button>
    <button data-action="step" aria-keyshortcuts="${shortcutKeys('step')}">다음 타석</button>
    <button data-action="auto" aria-pressed="${autoPlaying}" aria-keyshortcuts="${shortcutKeys('auto')}">${autoPlaying ? '일시정지' : '자동 관전'}</button>
  </div><div class="watch-controls watch-more" role="group" aria-label="건너뛰기">
    <button data-action="decision" aria-keyshortcuts="${shortcutKeys('decision')}">승부처로</button>
    <button data-action="skip">결과 바로 보기</button>
  </div></div><div class="speed-controls" role="group" aria-label="관전 설정"><span>관전 속도</span>
    ${SPEEDS.map(v => `<button data-action="speed" data-value="${v}" class="${state.speed === v ? 'selected' : ''}" aria-pressed="${state.speed === v}">${v}x</button>`).join('')}
    <button data-action="camera" aria-pressed="${ui.fullField}" class="camera-toggle${ui.fullField ? ' selected' : ''}">구장 전체</button>
    <button data-action="sound" class="sound-toggle${soundOn() ? ' selected' : ''}" aria-pressed="${soundOn()}">${soundOn() ? '소리 켬' : '소리 끔'}</button>
  </div>${shortcutHint()}`;
}

function resultCall(game, event) {
  if (!event) return '';
  const half = `${event.inning}회 ${event.half === 'top' ? '초' : '말'}`;
  const subject = event.runnerName ?? event.batterName;
  const score = event.score ?? game.score;
  const call = commentary(game, event);
  return `<div class="play-call" aria-live="polite" aria-atomic="true">
    <span class="sr-only">${half}, ${team(game.awayId).short} ${score[game.awayId]} 대 ${team(game.homeId).short} ${score[game.homeId]}.</span>
    <span class="sr-only">${subject} ${labels[event.outcome]}.</span>
    ${call ? `<em class="call-line">${call}</em>` : ''}
    ${event.note ? `<span>${event.hitAndRun ? '히트앤드런 · ' : ''}${event.note}</span>` : ''}
    ${pitchLog(event)}
  </div>`;
}

function gameInsights(game, partial, ended) {
  const visible = game.events.slice(0, ended ? game.events.length : -1);
  const feed = visible.filter(e => e.runs || e.runnerName).slice(-7).reverse();
  const mineId = [game.homeId, game.awayId].includes(state.teamId) ? state.teamId : game.homeId;
  return `<section class="panel game-insights" aria-label="경기 흐름">
    ${winGraph(game, mineId, game.events.length - Number(partial))}
    ${feed.length ? `<h2>주요 장면</h2><div class="feed">${feed.map(e => `<div class="feed-item">
      <small>${e.inning}회 ${e.half === 'top' ? '초' : '말'}</small><strong>${e.runnerName ?? e.batterName} ${labels[e.outcome]}</strong><span>${e.runs ? `${e.runs}득점` : ''}</span>
    </div>`).join('')}</div>` : ''}
  </section>`;
}

// shown: 마지막 타석에서 지금까지 보여 준 공 수. 비어 있으면 타석 결과까지 모두 보여 준다.
// sheetOpen: 모바일 작전 시트를 펼쳤는지.
export function renderGame(animate, autoPlaying = false, shown = null, sheetOpen = false) {
  const game = state.currentGame;
  const event = game.events.at(-1) ?? null;
  const partial = Boolean(event?.pitches && shown !== null && shown < event.pitches.length);
  const ended = game.finished && !partial;
  const offense = team(game.half === 'top' ? game.awayId : game.homeId);
  const nextBatterId = game.lineups?.[offense.id]?.[(game.cursor?.[offense.id] ?? 0) % 9];
  const nextBatter = offense.hitters.find(player => player.id === nextBatterId);
  const result = game.winnerId === null ? '무승부' : game.winnerId === state.teamId ? '승리' : '패배';
  const next = game.postseason ? '포스트시즌으로' : state.round === schedule.length ? '시즌 결과 보기' : '다음 경기 준비';
  const resultBlock = `<div class="result-block"><button class="primary" data-action="continue">${next} →</button></div>`;
  const situation = partial ? event : game;
  const progress = ended ? 100 : Math.min(98, Math.round(((situation.inning - 1 + (situation.half === 'bottom' ? 0.5 : 0)) / 9) * 100));
  return `<div class="shell${ended ? '' : ' in-game'}">
    <header class="topbar"><div class="top-left">${brandButton()}<button class="back-button" data-action="nav" data-to="home">← 구단 화면</button></div><span class="top-meta">SEASON ${String(state.season).padStart(2, '0')} <span class="divider">/</span> ${game.postseason ? `POSTSEASON ${game.postseason === 'semi' ? 'SEMIFINAL' : 'FINAL'}` : `GAME ${state.round} <span class="divider">/</span> <span class="meta-date">${dateLabel(dateOf(state.round))}</span>`}</span></header>
    <main>
      <div class="game-top"><div><h1>${ended ? '경기 결과' : '경기 관전'}</h1>${game.park ? `<p class="game-park">${parkSummary(game.homeId, game.park)}</p>` : ''}</div>${ended ? `<strong class="game-status">${result}</strong>` : ''}</div>
      <div class="game-grid"><section class="panel watch-panel" data-camera="${ui.fullField ? 'full' : 'broadcast'}" aria-label="점수판과 경기장">
        <div class="broadcast-head">
        ${partial ? renderLineScore(game, { score: event.beforeScore }) : renderLineScore(game, event, animate)}
        ${ended ? '' : matchupBar(game, event, nextBatter, partial ? shown : null)}
        </div>
        ${partial ? renderPitchField(game, event, shown, animate) : renderField(game, event, animate)}
        ${ended ? resultBlock : watchControls(autoPlaying)}
        ${partial ? pitchCall(game, event, shown) : resultCall(game, event)}
        <div class="progress"><div style="width:${progress}%"></div></div>
      </section>
      <aside class="game-side">${renderBench(game, partial, sheetOpen)}${gameInsights(game, partial, ended)}</aside></div>
      ${ended ? `${moraleChangesPanel(game)}${renderTacticReview(game)}${renderBoxScore(game)}` : ''}
    </main>
  </div>`;
}
