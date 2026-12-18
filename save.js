import { ROSTER, assignNumbers } from './roster.js';
import { DEFAULT_TRAINING, INTENSITY, TEAM_FOCUS, isFieldKey } from './training.js';
import { LINEUP_POSITIONS, ensureFielding } from './fielding.js';
import { DEFAULT_SEASON_LENGTH, RATING_KEYS, SEASON_LENGTHS, TEAM_INFO, createTeams, fitPayroll, makeFreeAgents, rng, salaryFor } from './data.js';
import { DEFAULT_TACTICS, LEVEL_GROUPS, tacticLevel } from './sim.js';

export const SAVE_KEY = 'pennant-mvp-v1';
export const BACKUP_KEY = 'pennant-mvp-v1-backup';
export const SAVE_VERSION = 2;

export function freshLeague() {
  return {
    version: SAVE_VERSION, teamId: null, round: 0, results: [], lineup: [], pitcherId: null, currentGame: null, seasonLength: DEFAULT_SEASON_LENGTH,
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

// 10구단 확장: 예전 8구단 리그에 빠진 구단을 새 선수단으로 더하고 순위표를 새로 만든다. 더한 구단 수를 돌려준다.
// 시즌을 시작하기 전에만 부른다(진행 중인 시즌은 8구단 일정 그대로 마치고 다음 시즌에 합류한다).
export function expandLeague(state) {
  const fresh = createTeams();
  const added = fresh.slice(state.teams.length);
  state.teams.push(...added);
  if (added.length) state.standings = freshLeague().standings;
  return added.length;
}

// 예전 저장 데이터를 현재 형식으로 맞춘다. 이미 현재 형식이면 아무것도 바꾸지 않는다.
export function migrate(saved) {
  const state = saved ?? freshLeague();
  if (state.version === 1) {
    state.version = 2;
    if (state.currentGame) { state.currentGame.finished = true; state.currentGame.reported = true; state.currentGame.decisions = []; }
  }
  state.tactics = { ...DEFAULT_TACTICS, ...state.tactics };
  // 예전 이름 지시(정교·제구 등)를 -3~+3 눈금으로 옮긴다.
  for (const group of LEVEL_GROUPS) state.tactics[group] = tacticLevel(state.tactics[group]);
  for (const order of Object.values(state.tactics.orders ?? {})) {
    for (const key of Object.keys(order)) if (order[key] !== '') order[key] = tacticLevel(order[key]);
  }
  state.season ??= 1;
  state.teams ??= createTeams();
  const defaultTeams = createTeams();
  for (const club of state.teams) {
    // 구단명·약칭·연고지·색상·유니폼은 코드(TEAM_INFO)가 정한다. 저장된 옛 값은 매번 최신 값으로 맞춘다.
    const { name, short, city, color, kit, alt } = TEAM_INFO[club.id];
    Object.assign(club, { name, short, city, color, kit: { ...kit }, alt: { ...alt } });
    // 후보 선수가 없던 예전 기록(타자 9명)만 기본 후보로 채운다. 지금은 인원이 바뀔 수 있으므로 최소 인원보다 적을 때만.
    if (club.hitters.length < ROSTER.hitters.min) club.hitters.push(...defaultTeams[club.id].hitters.slice(club.hitters.length));
    // 투수가 4명뿐이던 예전 구단은 기본 투수진(선발 5명·불펜 7명)이 되도록 새 투수를 더한다.
    if (club.pitchers.length < ROSTER.pitchers.min) {
      const have = new Set(club.pitchers.map(p => p.id));
      club.pitchers.push(...defaultTeams[club.id].pitchers.filter(p => !have.has(p.id)).slice(0, defaultTeams[club.id].pitchers.length - club.pitchers.length));
      // 늘어난 연봉 때문에 시즌을 못 시작하는 일이 없게, 넘치면 운영재정을 연봉 총액보다 조금 높게 올린다.
      if (club.finance) fitPayroll(club, rng(4600 + club.id));
    }
    for (const p of [...club.hitters, ...club.pitchers]) p.salary ??= salaryFor(p);
    if (!club.finance || club.finance.cash !== undefined) {
      club.finance = { ...defaultTeams[club.id].finance, ...(club.finance ? { revenue: club.finance.revenue, operating: club.finance.budget, transfer: club.finance.cash } : {}) };
      fitPayroll(club, rng(4500 + club.id));
    }
  }
  if (state.round === 0 && !state.currentGame) expandLeague(state);
  const mine = state.teams[state.teamId ?? 0];
  for (const p of [...mine.hitters, ...mine.pitchers]) {
    if (p.morale) { p.mood ??= { 만족: 75, 보통: 55, 불만: 30 }[p.morale] ?? 55; delete p.morale; }
  }
  state.market ??= { season: state.season, freeAgents: makeFreeAgents(state.season), log: [] };
  state.market.season ??= state.season;
  state.marketRelease ??= {};
  state.history ??= [];
  state.stats ??= {};
  state.monthly ??= {};
  state.traitsKnown ??= {};
  // 등번호가 없던 세이브는 지금 보이던 번호(타자 1번부터, 투수 21번부터 명단 순서)를 그대로 저장한다.
  for (const club of state.teams) {
    if (![...club.hitters, ...club.pitchers].some(p => p.number)) {
      club.hitters.forEach((p, i) => { p.number = i + 1; });
      club.pitchers.forEach((p, i) => { p.number = 21 + i; });
    }
    assignNumbers(club);
  }
  state.potentialSeen ??= {};
  state.training ??= structuredClone(DEFAULT_TRAINING);
  const plan = state.training;
  if (!TEAM_FOCUS[plan.team]) plan.team = 'balanced';
  if (!INTENSITY[plan.intensity]) plan.intensity = 'normal';
  plan.focus = plan.focus && typeof plan.focus === 'object' ? plan.focus : {};
  for (const [id, key] of Object.entries(plan.focus)) if (!Object.values(RATING_KEYS).flat().includes(key) && !isFieldKey(key)) delete plan.focus[id];
  plan.progress = plan.progress && typeof plan.progress === 'object' ? plan.progress : {};
  plan.gains = Array.isArray(plan.gains) ? plan.gains : [];
  for (const club of state.teams) club.hitters.forEach(ensureFielding);
  for (const p of state.market?.freeAgents ?? []) ensureFielding(p);
  state.positions = state.positions && typeof state.positions === 'object' ? state.positions : {};
  for (const [id, pos] of Object.entries(state.positions)) if (!LINEUP_POSITIONS.includes(pos)) delete state.positions[id];
  state.monthReports ??= [];
  state.monthReport ??= null;
  state.monthStartRank ??= null;
  state.load ??= {};
  state.trackedFrom ??= state.round + (state.currentGame && !state.currentGame.reported ? 0 : 1);
  // 예전 시즌 길이(8구단 시절 14의 배수): 아직 시작하지 않은 시즌이면 바로 새 기본 길이로, 진행 중이면 이번 시즌은 그대로 마치고 다음 시즌부터 바꾼다.
  state.seasonLength ??= 14;
  if (state.nextSeasonLength !== undefined && !SEASON_LENGTHS.includes(state.nextSeasonLength)) delete state.nextSeasonLength;
  if (!SEASON_LENGTHS.includes(state.seasonLength)) {
    const legacy = state.teams.length === 8 && Number.isInteger(state.seasonLength / 14) && state.seasonLength >= 14 && state.seasonLength <= 140;
    if (!legacy || (state.round === 0 && !state.currentGame)) { state.seasonLength = state.nextSeasonLength ?? DEFAULT_SEASON_LENGTH; delete state.nextSeasonLength; }
    else state.nextSeasonLength ??= DEFAULT_SEASON_LENGTH;
  }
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

export const EXPORT_FORMAT = 'pennant-save';
// 지난 시즌 보관함까지 담으므로 넉넉히 잡는다(시즌당 수십 KB).
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

// 내보낼 파일 내용과 파일 이름을 만든다. seasons: 지난 시즌 보관함(archive.js)의 기록.
export function exportSave(state, now = new Date(), seasons = []) {
  const club = state.teamId === null ? 'no-club' : `club${state.teamId}`;
  const stamp = now.toISOString().slice(0, 10);
  const text = JSON.stringify({ format: EXPORT_FORMAT, exportedAt: now.toISOString(), save: state, seasons });
  return { text, filename: `pennant-season${state.season ?? 1}-${club}-${stamp}.json` };
}

// 화면은 저장된 문자열을 HTML에 그대로 넣으므로, 게임이 만들지 않는 특수문자가 든 파일은 받지 않는다.
const UNSAFE = /[<>"'`&\\]/;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const COLOR_KEYS = new Set(['color', 'jersey', 'cap', 'trim', 'pants']);

function unsafeValue(value, key = '') {
  if (typeof value === 'string') return UNSAFE.test(value) || (COLOR_KEYS.has(key) && !COLOR.test(value));
  if (typeof value === 'number') return !Number.isFinite(value);
  if (value === null || typeof value === 'boolean') return false;
  if (typeof value !== 'object') return true;
  return Object.entries(value).some(([k, v]) => UNSAFE.test(k) || unsafeValue(v, k));
}

// 가져온 파일을 검사한다. 성공하면 data에 저장할 리그, summary에 확인 창용 요약을 담는다.
export function parseImport(text, teamCount) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) return { error: '파일이 너무 크거나 읽을 수 없습니다.' };
  let file;
  try { file = JSON.parse(text); } catch { return { error: 'PENNANT 기록 파일이 아닙니다.' }; }
  const data = file?.format === EXPORT_FORMAT ? file.save : file;
  const { problem } = parseSave(JSON.stringify(data ?? null));
  if (!data || problem === 'corrupt') return { error: 'PENNANT 기록 파일이 아닙니다.' };
  if (problem === 'unknown-version') return { error: '이 버전에서 열 수 없는 기록입니다.' };
  // 예전 8구단 기록도 받는다(불러온 뒤 확장한다).
  const teamsOk = Array.isArray(data.teams) && data.teams.length >= 8 && data.teams.length <= teamCount
    && data.teams.every((club, i) => club?.id === i && Array.isArray(club.hitters) && Array.isArray(club.pitchers) && club.pitchers.length > 0 && club.hitters.length >= 9);
  const teamIdOk = data.teamId === null || (Number.isInteger(data.teamId) && data.teamId >= 0 && data.teamId < data.teams.length);
  const standingsOk = Array.isArray(data.standings) && data.standings.length === data.teams.length;
  if (!teamsOk || !teamIdOk || !standingsOk) return { error: '기록 파일의 구단 정보가 올바르지 않습니다.' };
  const seasons = file?.format === EXPORT_FORMAT ? (file.seasons ?? []) : [];
  if (!Array.isArray(seasons) || !seasons.every(r => r && typeof r === 'object' && Number.isInteger(r.season))) return { error: '기록 파일의 지난 시즌 기록이 올바르지 않습니다.' };
  if (unsafeValue(data) || unsafeValue(seasons)) return { error: '기록 파일에 허용되지 않는 내용이 있습니다.' };
  const club = data.teamId === null ? null : data.teams[data.teamId];
  return { data, seasons, summary: { season: data.season ?? 1, round: data.round ?? 0, clubName: club ? club.name : null } };
}
