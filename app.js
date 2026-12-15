// 앱 시작점: 화면을 그리고 클릭·입력·주소 변경·단축키를 화면 동작 모듈(ui/)에 연결한다.
import { patch } from './dom.js';
import { shortcutFor } from './keys.js';
import { state } from './store.js';
import { renderDashboard } from './views/dashboard.js';
import { renderGame } from './views/game.js';
import { renderPicker } from './views/picker.js';
import { onChange, onClick } from './ui/actions.js';
import { dialogKind, renderDialog, renderStorageNotice } from './ui/dialog.js';
import { ui } from './ui/hooks.js';
import { onPopState, syncHistory } from './ui/routes.js';
import { closeSheet, sheetOpen } from './ui/sheet.js';
import { autoOn, matchAnimationSpeed, revealing, shownNow } from './ui/watch.js';

function screen(animate) {
  if (state.teamId === null) return renderPicker();
  if (state.currentGame && !state.gameHidden) return renderGame(animate, autoOn(), shownNow(), sheetOpen());
  return renderDashboard();
}

function render(animate = false) {
  patch(document.getElementById('app'), renderStorageNotice() + screen(animate) + renderDialog());
  syncHistory();
  document.querySelector?.('.side-nav .selected')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  if (animate) matchAnimationSpeed();
}
ui.render = render;

const root = document.getElementById('app');
root.addEventListener('click', onClick);
root.addEventListener('change', onChange);
window.addEventListener?.('popstate', onPopState);

render();

document.addEventListener?.('keydown', (e) => {
  if (e.key === 'Escape' && sheetOpen()) { e.preventDefault(); closeSheet(); render(); return; }
  const inGame = Boolean(state.teamId !== null && state.currentGame && !state.gameHidden && (!state.currentGame.finished || revealing()));
  const action = shortcutFor(e, { inGame, dialogOpen: Boolean(dialogKind()) });
  if (!action) return;
  const button = document.querySelector?.(`[data-action="${action}"]`);
  if (!button || button.disabled) return;
  e.preventDefault();
  button.click();
});
