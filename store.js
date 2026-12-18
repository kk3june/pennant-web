import { SEASON_LENGTHS, makeSchedule } from './data.js';
import { loadLeague, saveLeague } from './save.js';
import { assignNumbers } from './roster.js';

export const loaded = loadLeague(localStorage);

export const state = loaded.state;

// 불러오기·저장 문제를 화면에 알린다: corrupt, unknown-version, unavailable, save-failed
export let storageNotice = loaded.problem;

export function setStorageNotice(value) { storageNotice = value; }

export const teams = state.teams;

// 시즌 일정. 다른 모듈이 같은 배열을 쓰므로 시즌 길이가 바뀌면 내용만 바꾼다.
export const schedule = makeSchedule(8, state.seasonLength / 14);

export function setSeasonLength(games) {
  if (!SEASON_LENGTHS.includes(games)) return false;
  state.seasonLength = games;
  schedule.splice(0, schedule.length, ...makeSchedule(8, games / 14));
  return true;
}

export function persist() {
  // 영입·방출·이적·신인 입단 같은 로스터 변화가 어디서 일어나든, 저장 전에 새 선수에게 등번호를 준다.
  teams.forEach(assignNumbers);
  const ok = saveLeague(localStorage, state);
  if (!ok) setStorageNotice('save-failed');
  else if (storageNotice === 'save-failed') setStorageNotice(null);
}

export function team(id) { return teams[id]; }
