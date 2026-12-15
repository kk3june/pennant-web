import { makeSchedule } from './data.js';
import { loadLeague, saveLeague } from './save.js';

export const schedule = makeSchedule();

export const loaded = loadLeague(localStorage);

export const state = loaded.state;

// 불러오기·저장 문제를 화면에 알린다: corrupt, unknown-version, unavailable, save-failed
export let storageNotice = loaded.problem;

export function setStorageNotice(value) { storageNotice = value; }

export const teams = state.teams;

export function persist() {
  const ok = saveLeague(localStorage, state);
  if (!ok) setStorageNotice('save-failed');
  else if (storageNotice === 'save-failed') setStorageNotice(null);
}

export function team(id) { return teams[id]; }
