import { SEASON_LENGTHS, scheduleFor } from './data.js';
import { loadLeague, saveLeague } from './save.js';
import { assignNumbers } from './roster.js';
import { archiveStore } from './archive.js';
import { makePastSeasons } from './history.js';

export const loaded = loadLeague(localStorage);

export const state = loaded.state;

// 불러오기·저장 문제를 화면에 알린다: corrupt, unknown-version, unavailable, save-failed
export let storageNotice = loaded.problem;

export function setStorageNotice(value) { storageNotice = value; }

export const teams = state.teams;

// 시즌 일정. 다른 모듈이 같은 배열을 쓰므로 시즌 길이가 바뀌면 내용만 바꾼다.
export const schedule = scheduleFor(state.teams.length, state.seasonLength);

export function setSeasonLength(games) {
  if (!SEASON_LENGTHS.includes(games)) return false;
  state.seasonLength = games;
  schedule.splice(0, schedule.length, ...scheduleFor(teams.length, games));
  return true;
}

// 여러 경기를 한꺼번에 진행하는 동안에는 저장을 미루고 끝날 때 한 번만 저장한다.
let batching = false;
export function batch(work) {
  batching = true;
  try { return work(); } finally { batching = false; persist(); }
}

export function persist() {
  if (batching) return;
  // 영입·방출·이적·신인 입단 같은 로스터 변화가 어디서 일어나든, 저장 전에 새 선수에게 등번호를 준다.
  teams.forEach(assignNumbers);
  const ok = saveLeague(localStorage, state);
  if (!ok) setStorageNotice('save-failed');
  else if (storageNotice === 'save-failed') setStorageNotice(null);
}

export function team(id) { return teams[id]; }

// 지난 시즌 보관함(archive.js). 보관할 시즌은 먼저 진행 중 세이브의 대기열(archivePending)에 넣고 저장한 뒤
// 보관함에 쓴다. 쓰기가 끝나기 전에 창을 닫아도 대기열이 남아 있어 다음에 열 때 다시 쓴다.
export const archive = archiveStore(localStorage);

// 화면이 바로 읽는 보관함 사본. 앱을 열 때 한 번 읽고(loadArchive), 새로 보관하는 시즌은 바로 더한다.
export let archived = [];
const remember = record => { archived = [...archived.filter(r => r.season !== record.season), record].sort((a, b) => a.season - b.season); };

export function archiveSeason(record) {
  state.archivePending = [...(state.archivePending ?? []).filter(r => r.season !== record.season), record];
  remember(record);
}

export async function loadArchive() {
  try { (await archive.all()).forEach(remember); } catch { /* 못 읽으면 보관함 없이 보인다 */ }
  (state.archivePending ?? []).forEach(remember);
  return archived;
}

// 새 리그(시즌 1 시작 전)의 선수에게 지난 3시즌 기록을 만들어 보관한다(history.js). 리그마다 한 번.
export function ensurePastSeasons() {
  if (state.pastSeasons || state.season !== 1 || state.round !== 0) return false;
  makePastSeasons(teams).forEach(archiveSeason);
  state.pastSeasons = true;
  persist();
  flushArchive();
  return true;
}

let flushing = null;
export function flushArchive() {
  if (flushing || !state.archivePending?.length) return flushing ?? Promise.resolve();
  flushing = (async () => {
    try {
      while (state.archivePending?.length) {
        const record = state.archivePending[0];
        await archive.put(record);
        state.archivePending = state.archivePending.filter(r => r !== record);
        if (!state.archivePending.length) delete state.archivePending;
        persist();
      }
    } catch {
      setStorageNotice('archive-failed');
    } finally { flushing = null; }
  })();
  return flushing;
}
flushArchive();
