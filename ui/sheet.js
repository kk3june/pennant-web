// 모바일 경기 화면의 작전 시트(아래에서 올라오는 벤치 지시 창). 화면 상태라 저장하지 않는다.
// 열면 자동 관전을 멈추고, 닫을 때 원래 자동 관전 중이었으면 다시 이어 간다.
import { state } from '../store.js';
import { autoOn, startAuto, stop } from './watch.js';

let open = false;
let resume = false;

export const sheetOpen = () => open;

export function openSheet() {
  if (!open) resume = autoOn();
  stop();
  open = true;
}

export function closeSheet() {
  open = false;
  const game = state.currentGame;
  if (resume && game && !game.finished) startAuto();
  resume = false;
}

// 경기를 떠날 때: 자동 관전을 되살리지 않고 닫는다.
export function resetSheet() { open = false; resume = false; }
