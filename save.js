import { TEAM_INFO, createTeams, fitPayroll, makeFreeAgents, rng, salaryFor } from './data.js';
import { DEFAULT_TACTICS } from './sim.js';

export const SAVE_KEY = 'pennant-mvp-v1';
export const BACKUP_KEY = 'pennant-mvp-v1-backup';
export const SAVE_VERSION = 2;

export function freshLeague() {
  return {
    version: SAVE_VERSION, teamId: null, round: 0, results: [], lineup: [], pitcherId: null, currentGame: null,
    standings: TEAM_INFO.map(() => ({ w: 0, l: 0, t: 0, runs: 0, allowed: 0 }))
  };
}

// 저장 문자열을 읽는다. 읽을 수 없거나 이 버전이 모르는 데이터면 새 리그로 시작하고,
// 원본은 덮어쓰지 않도록 problem에 이유를 담아 돌려준다.
export function parseSave(raw) {
  if (raw === null || raw === undefined) return { data: null, problem: null };
  let data;
  try { data = JSON.parse(raw); } catch { return { data: null, problem: 'corrupt' }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { data: null, problem: 'corrupt' };
  if (data.version !== 1 && data.version !== SAVE_VERSION) return { data: null, problem: 'unknown-version' };
  return { data, problem: null };
}

// 예전 저장 데이터를 현재 형식으로 맞춘다. 이미 현재 형식이면 아무것도 바꾸지 않는다.
export function migrate(saved) {
  const state = saved ?? freshLeague();
  if (state.version === 1) {
    state.version = 2;
    if (state.currentGame) { state.currentGame.finished = true; state.currentGame.reported = true; state.currentGame.decisions = []; }
  }
  state.tactics ??= { ...DEFAULT_TACTICS };
  state.season ??= 1;
  state.teams ??= createTeams();
  const defaultTeams = createTeams();
  for (const club of state.teams) {
    club.hitters.push(...defaultTeams[club.id].hitters.slice(club.hitters.length));
    for (const p of [...club.hitters, ...club.pitchers]) p.salary ??= salaryFor(p);
    if (!club.finance || club.finance.cash !== undefined) {
      club.finance = { ...defaultTeams[club.id].finance, ...(club.finance ? { revenue: club.finance.revenue, operating: club.finance.budget, transfer: club.finance.cash } : {}) };
      fitPayroll(club, rng(4500 + club.id));
    }
  }
  const mine = state.teams[state.teamId ?? 0];
  for (const p of [...mine.hitters, ...mine.pitchers]) {
    if (p.morale) { p.mood ??= { 만족: 75, 보통: 55, 불만: 30 }[p.morale] ?? 55; delete p.morale; }
  }
  state.market ??= { season: state.season, freeAgents: makeFreeAgents(state.season), log: [] };
  state.market.season ??= state.season;
  state.marketRelease ??= {};
  state.history ??= [];
  state.stats ??= {};
  state.load ??= {};
  state.trackedFrom ??= state.round + (state.currentGame && !state.currentGame.reported ? 0 : 1);
  state.trust ??= 50;
  state.speed ??= 1;
  return state;
}

// 저장소에서 리그를 불러온다. 문제가 있던 원본은 백업 키에 옮겨 둔다.
export function loadLeague(storage) {
  let raw = null;
  try { raw = storage.getItem(SAVE_KEY); } catch { return { state: migrate(null), problem: 'unavailable' }; }
  const { data, problem } = parseSave(raw);
  if (problem) {
    try { storage.setItem(BACKUP_KEY, raw); } catch { /* 백업 실패는 무시: 원본은 아직 덮어쓰지 않았다 */ }
  }
  return { state: migrate(data), problem };
}

// 저장에 실패해도 게임 진행은 멈추지 않는다. 성공 여부만 돌려준다.
export function saveLeague(storage, state) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(state)); return true; } catch { return false; }
}
