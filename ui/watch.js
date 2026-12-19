// 경기 관전 진행: 자동 관전 타이머와 지금 보여 주는 공.
import { progressGame } from '../league.js';
import { state } from '../store.js';
import { AUTO_MS, resultDelay } from '../views/game.js';
import { SLOW } from '../views/field.js';
import { playCues } from './sound.js';
import { ui } from './hooks.js';

let timer = null;

// 마지막 타석에서 지금까지 보여 준 공 수. null이면 타석 결과까지 모두 보여 준 상태다. 화면 상태라 저장하지 않는다.
let shownPitches = null;
const lastEvent = () => state.currentGame?.events.at(-1) ?? null;
const pitchTotal = event => event?.pitches?.length ?? 0;
export const revealing = () => shownPitches !== null && shownPitches < pitchTotal(lastEvent());
export const autoOn = () => Boolean(timer);
// 화면에 넘길 공 수: 공을 보여 주는 중이면 그 수, 아니면 null
export const shownNow = () => (revealing() ? shownPitches : null);
// 보던 타석의 남은 공을 건너뛰고 결과를 보여 줄 상태로 둔다.
export function revealResult() { shownPitches = null; }

function autoDelay() {
  const event = lastEvent();
  let ms = AUTO_MS.pitch;
  if (event && !revealing()) ms = resultDelay(event, state.speed);
  return Math.round(ms / state.speed);
}

export function stop() { if (timer) clearTimeout(timer); timer = null; }

// 다음 공 하나를 보여 준다. 지금 타석의 공을 다 보여 줬으면 다음 타석을 계산하고 첫 공부터 보여 준다.
export function nextPitch() {
  const game = state.currentGame;
  // 경기가 끝나 화면을 나간 뒤 남은 버튼·타이머가 눌려도 아무 일도 하지 않는다.
  if (!game) { stop(); return; }
  if (revealing()) shownPitches++;
  else if (!game.finished) shownPitches = pitchTotal(progressGame('step').events.at(-1)) > 1 ? 1 : null;
  if (!revealing()) {
    shownPitches = null;
    if (game.finished) stop();
  }
  ui.render(true);
}

export function startAuto() {
  stop();
  const tick = () => { timer = setTimeout(() => { nextPitch(); if (timer) tick(); }, autoDelay()); };
  tick();
}

// 타석·승부처·경기 끝까지 진행한다(mode: step, decision, finish).
export function advanceGame(mode = 'step') {
  if (!state.currentGame) { stop(); return; }
  // 공을 보여 주던 타석이 있으면 '다음 타석'은 먼저 그 타석의 결과를 보여 준다.
  if (mode === 'step' && revealing()) {
    shownPitches = null;
    if (state.currentGame.finished) stop();
    ui.render(true);
    return;
  }
  shownPitches = null;
  const game = progressGame(mode);
  if (game.pauseReason || game.finished) stop();
  ui.render(mode !== 'finish');
}

// 자동 관전 중에는 야구장 애니메이션도 배속에 맞춰 재생한다. 그래야 4배속에서도 판정이 다음 공 전에 보인다.
// 아슬아슬한 판정 장면(.field[data-slow="시작,끝"])은 그 구간만 SLOW.rate배로 느리게 재생한다.
let slowTimers = [];
export function matchAnimationSpeed() {
  const rate = timer ? state.speed : 1;
  const animations = () => [...(document.querySelectorAll?.('.watch-panel') ?? [])].flatMap(el => el.getAnimations?.({ subtree: true }) ?? []);
  const setRate = value => { for (const animation of animations()) animation.playbackRate = value; };
  setRate(rate);
  slowTimers.forEach(clearTimeout);
  slowTimers = [];
  const field = document.querySelector?.('.watch-panel .field');
  const [from, to] = field?.dataset.slow?.split(',').map(Number) ?? [Infinity, Infinity];
  // 1배속 시간 → 실제로 기다릴 시간(배속과 슬로모션 구간을 반영)
  const wall = at => (Math.min(at, from) + Math.max(0, Math.min(at, to) - from) / SLOW.rate + Math.max(0, at - to)) / rate;
  playCues(field?.dataset.sfx, wall);
  if (!Number.isFinite(from)) return;
  slowTimers.push(setTimeout(() => { if (!field.isConnected) return; setRate(rate * SLOW.rate); field.classList.add('slowmo'); }, from / rate * 1000));
  slowTimers.push(setTimeout(() => { if (!field.isConnected) return; setRate(rate); field.classList.remove('slowmo'); }, (from / rate + (to - from) / (rate * SLOW.rate)) * 1000));
}
