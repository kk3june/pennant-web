// 지난 시즌 보관함. 시즌이 끝날 때 그 시즌의 기록을 한 덩어리로 묶어 한 번만 저장하고, 기록을 볼 때만 꺼내 읽는다.
// 진행 중 상태(save.js, localStorage)는 행동마다 저장되므로 작게 두고, 시즌 기록은 여기에 쌓는다.
// 저장소는 IndexedDB이고, 쓸 수 없는 환경(일부 시크릿 모드·테스트)에서는 localStorage에 시즌마다 키를 나눠 쓴다.
import { RATING_KEYS } from './data.js';

export const ARCHIVE_DB = 'pennant-archive';
export const ARCHIVE_PREFIX = 'pennant-season-';
const STORE = 'seasons';

// 시즌 기록 한 덩어리. 시즌을 넘기기 전(나이·능력치가 바뀌기 전)에 만든다.
// players: 이번 시즌에 뛴 선수와 시즌 끝 명단의 선수. 소속·나이·포지션·등번호·시즌 성적·시즌 끝 능력치.
export function buildSeasonArchive(state, teams) {
  const players = {};
  const add = (p, teamId) => {
    if (players[p.id]) return;
    const group = p.position ? 'hitters' : 'pitchers';
    players[p.id] = {
      name: p.name, teamId, age: p.age, position: p.position ?? null, number: p.number ?? null,
      stats: state.stats?.[p.id] ?? null,
      ratings: Object.fromEntries(RATING_KEYS[group].map(key => [key, p[key]]))
    };
  };
  for (const club of teams) for (const p of [...club.hitters, ...club.pitchers]) add(p, club.id);
  for (const p of state.market?.freeAgents ?? []) if (state.stats?.[p.id]) add(p, null);
  // 훈련으로 오른 능력치는 선수별 시즌 합계로 줄인다: { id: { key: n } }
  const gains = {};
  for (const g of state.training?.gains ?? []) { const row = gains[g.id] ??= {}; row[g.key] = (row[g.key] ?? 0) + 1; }
  return {
    season: state.season, games: state.seasonLength, teamId: state.teamId,
    standings: state.standings, postseason: state.postseason ?? null,
    results: state.results ?? [], monthly: state.monthly ?? {}, monthReports: state.monthReports ?? [],
    players, gains
  };
}

const idb = () => (typeof indexedDB === 'undefined' ? null : indexedDB);

function openDb() {
  return new Promise((resolve, reject) => {
    const request = idb().open(ARCHIVE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'season' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, work) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const result = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// localStorage 대체 경로: 시즌마다 키 하나, 보관한 시즌 번호 목록은 따로 둔다.
const INDEX_KEY = `${ARCHIVE_PREFIX}index`;
const readIndex = storage => JSON.parse(storage.getItem(INDEX_KEY) ?? '[]');

// storage: IndexedDB가 없을 때 쓸 localStorage
export function archiveStore(storage) {
  if (idb()) return {
    put: record => withStore('readwrite', store => { store.put(record); }),
    get: season => withStore('readonly', store => store.get(season)),
    all: () => withStore('readonly', store => store.getAll()),
    clear: () => withStore('readwrite', store => { store.clear(); })
  };
  return {
    put: async record => {
      storage.setItem(ARCHIVE_PREFIX + record.season, JSON.stringify(record));
      storage.setItem(INDEX_KEY, JSON.stringify([...new Set([...readIndex(storage), record.season])].sort((a, b) => a - b)));
    },
    get: async season => JSON.parse(storage.getItem(ARCHIVE_PREFIX + season) ?? 'null'),
    all: async () => readIndex(storage).map(season => JSON.parse(storage.getItem(ARCHIVE_PREFIX + season))).filter(Boolean),
    clear: async () => {
      for (const season of readIndex(storage)) storage.removeItem?.(ARCHIVE_PREFIX + season);
      storage.setItem(INDEX_KEY, '[]');
    }
  };
}
