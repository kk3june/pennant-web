// 저장 알림 띠, 확인 창, 기록 파일 내보내기·불러오기.
import { BACKUP_KEY, MAX_IMPORT_BYTES, SAVE_KEY, exportSave, freshLeague, parseImport, saveLeague } from '../save.js';
import { archive, state, storageNotice, teams } from '../store.js';
import { cardDialog } from '../views/card.js';
import { tradeChoices } from '../views/office.js';
import { ui } from './hooks.js';
import { stop } from './watch.js';

const STORAGE_NOTICES = {
  corrupt: '저장된 진행 기록을 읽을 수 없어 새 리그로 시작했습니다. 원래 기록은 백업해 두었습니다.',
  'unknown-version': '이 버전에서 열 수 없는 저장 기록이 있어 새 리그로 시작했습니다. 원래 기록은 백업해 두었습니다.',
  unavailable: '브라우저 저장소를 쓸 수 없어 진행 상황이 저장되지 않습니다.',
  'save-failed': '진행 상황을 저장하지 못했습니다. 브라우저 저장 공간이나 시크릿 모드 설정을 확인해 주세요.',
  'archive-failed': '지난 시즌 기록을 보관하지 못했습니다. 기록은 진행 상황에 남겨 두었다가 다음에 다시 보관합니다.'
};

export function renderStorageNotice() {
  if (!storageNotice) return '';
  return `<div class="storage-notice" role="alert"><span>${STORAGE_NOTICES[storageNotice]}</span><button type="button" data-action="dismiss-notice" aria-label="알림 닫기">닫기</button></div>`;
}

// 확인 창. 저장하지 않는 화면 상태다.
// kind: reset(새 구단으로 시작), import(기록 불러오기 확인), error(알림만), trade(맞바꿀 선수 고르기), card(선수 카드 크게 보기). returnFocus: 닫은 뒤 포커스를 돌려줄 요소.
let dialog = null;
export const dialogKind = () => dialog?.kind ?? null;

// 확인 창을 닫되 포커스는 돌려주지 않는다(창 안의 선택으로 화면이 바뀐 경우).
export function dismissDialog() { dialog = null; }

// 새 구단으로 시작: 진행 상황을 새 리그로 바꾸고 지난 시즌 보관함도 비운다.
export async function resetLeague() {
  saveLeague(localStorage, freshLeague());
  await archive.clear().catch(() => {});
  window.location.reload();
}

export function renderDialog() {
  if (!dialog) return '';
  if (dialog.kind === 'card') return cardDialog(dialog.playerId);
  if (dialog.kind === 'trade') {
    const trade = tradeChoices(dialog.targetId);
    if (!trade) return '';
    return `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-desc">
    <h2 id="dialog-title">${trade.title}</h2>
    <p id="dialog-desc">${trade.desc}</p>${trade.body}
    <div class="modal-actions"><button data-action="dialog-cancel">취소</button></div>
  </div></div>`;
  }
  const content = {
    reset: ['새 구단으로 시작할까요?', '현재 구단과 지난 시즌 기록이 모두 지워지고 되돌릴 수 없습니다.', '<button class="danger" data-action="reset-confirm">모두 지우고 새로 시작</button>'],
    import: ['이 기록을 불러올까요?', `${dialog.summary?.clubName ?? '구단 선택 전'} · 시즌 ${dialog.summary?.season} · ${dialog.summary?.round}경기 진행. 지금 진행 중인 기록은 이 기록으로 바뀝니다(직전 기록은 브라우저에 백업).`, '<button class="danger" data-action="import-confirm">불러오기</button>'],
    error: ['기록을 불러오지 못했습니다', dialog.message, '']
  }[dialog.kind];
  return `<div class="modal-backdrop"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-desc">
    <h2 id="dialog-title">${content[0]}</h2>
    <p id="dialog-desc">${content[1]}</p>
    <div class="modal-actions"><button data-action="dialog-cancel">${content[2] ? '취소' : '확인'}</button>${content[2]}</div>
  </div></div>`;
}

function focusSoon(selector) { document.querySelector?.(selector)?.focus?.(); }

// 선수 카드 창은 브라우저 기록을 하나 쌓아, 뒤로가기로 화면 대신 창이 닫히게 한다.
let ignorePop = false;
export function openDialog(next) {
  dialog = next;
  if (next.kind === 'card' && window.history?.pushState) { window.history.pushState(null, '', window.location?.hash ?? ''); dialog.history = true; }
  ui.render();
  focusSoon('[data-action="dialog-cancel"]');
}

// 뒤로가기(popstate)를 창이 받았으면 true: 열린 카드 창을 닫거나, 창을 닫으며 되돌린 기록이다.
export function dialogPopState() {
  if (ignorePop) { ignorePop = false; return true; }
  if (!dialog?.history) return false;
  const back = dialog.returnFocus;
  dialog = null;
  ui.render();
  if (back) focusSoon(back);
  return true;
}

export function closeDialog() {
  const back = dialog?.returnFocus;
  // 창이 쌓은 기록을 되돌린다. 그때 오는 popstate는 화면 이동이 아니므로 무시한다.
  if (dialog?.history && window.history?.back) { ignorePop = true; window.history.back(); }
  dialog = null;
  ui.render();
  if (back) focusSoon(back);
}

export async function exportLeague() {
  const seasons = await archive.all().catch(() => []);
  const { text, filename } = exportSave(state, new Date(), seasons);
  if (!document.createElement || typeof Blob === 'undefined') return;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importLeague(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  stop();
  const text = file.size > MAX_IMPORT_BYTES ? null : await file.text();
  const result = parseImport(text, teams.length);
  if (result.error) openDialog({ kind: 'error', message: result.error, returnFocus: '[data-import]' });
  else openDialog({ kind: 'import', data: result.data, seasons: result.seasons, summary: result.summary, returnFocus: '[data-import]' });
}

export async function confirmImport() {
  if (dialog?.kind !== 'import') return;
  const { seasons } = dialog;
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current !== null) localStorage.setItem(BACKUP_KEY, current);
  } catch { /* 백업에 실패해도 불러오기는 계속한다 */ }
  if (!saveLeague(localStorage, dialog.data)) {
    openDialog({ kind: 'error', message: '브라우저에 기록을 저장하지 못했습니다. 저장 공간이나 시크릿 모드 설정을 확인해 주세요.' });
    return;
  }
  // 지난 시즌 보관함도 파일의 기록으로 바꾼다. 실패해도 진행 상황은 이미 저장했으므로 다시 연다.
  try {
    await archive.clear();
    for (const record of seasons ?? []) await archive.put(record);
  } catch { /* 보관함을 못 바꿔도 진행 상황은 불러온다 */ }
  window.location.reload();
}
