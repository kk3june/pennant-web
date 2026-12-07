import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createTeams } from './data.js';
import { simulateGame } from './sim.js';

const teams = createTeams();
const values = { batting: ['balanced', 'contact', 'power'], pitching: ['balanced', 'attack', 'control'], late: ['balanced', 'chase', 'protect'] };
const hash = token => createHash('sha256').update(token).digest('hex');

function publicClub(club) {
  const { id, nickname, teamId, wins, losses, ties, rating } = club;
  return { id, nickname, teamId, wins, losses, ties, rating };
}

function validateEntry(input) {
  const teamId = Number(input.teamId);
  const team = teams[teamId];
  const nickname = typeof input.nickname === 'string' ? input.nickname.trim() : '';
  if (!team || !Number.isInteger(teamId)) throw new Error('구단을 다시 선택해 주세요.');
  if (nickname.length < 2 || nickname.length > 16) throw new Error('구단주 이름은 2~16자로 입력해 주세요.');
  const playerIds = team.hitters.map(player => player.id);
  if (!Array.isArray(input.lineup) || input.lineup.length !== 9 || new Set(input.lineup).size !== 9 || !input.lineup.every(id => playerIds.includes(id))) throw new Error('타순이 올바르지 않습니다.');
  if (!team.pitchers.some(p => p.id === input.pitcherId)) throw new Error('선발 투수가 올바르지 않습니다.');
  if (!input.tactics || !Object.entries(values).every(([key, allowed]) => allowed.includes(input.tactics[key]))) throw new Error('전술 설정이 올바르지 않습니다.');
  const orders = {};
  const requested = input.tactics.orders ?? {};
  for (const [id, order] of Object.entries(requested)) {
    const allowed = playerIds.includes(id) ? values.batting : team.pitchers.some(p => p.id === id) ? values.pitching : null;
    if (!allowed || !order || typeof order !== 'object') throw new Error('선수 지시를 확인해 주세요.');
    orders[id] = {};
    for (const [situation, value] of Object.entries(order)) {
      if (!['normal', 'scoring', 'left', 'right'].includes(situation) || !allowed.includes(value)) throw new Error('선수 지시를 확인해 주세요.');
      orders[id][situation] = value;
    }
  }
  return { nickname, teamId, lineup: [...input.lineup], pitcherId: input.pitcherId, tactics: { orders, batting: input.tactics.batting, pitching: input.tactics.pitching, late: input.tactics.late } };
}

function matchTeam(teamId, gameId, lineup, pitcherId) {
  const original = teams[teamId];
  const ids = new Map(original.hitters.map((player, index) => [player.id, `h${gameId}-${index}`]));
  return {
    team: {
      ...original, id: gameId,
      hitters: original.hitters.map(player => ({ ...player, rosterId: player.id, id: ids.get(player.id) })),
      pitchers: original.pitchers.map((player, index) => ({ ...player, rosterId: player.id, id: `p${gameId}-${index}` }))
    },
    lineup: lineup.map(id => ids.get(id)),
    pitcherId: `p${gameId}-${original.pitchers.findIndex(player => player.id === pitcherId)}`
  };
}

export class CupStore {
  constructor(path) {
    this.path = path;
    this.data = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { clubs: [], matches: [] };
  }

  save() {
    const temp = `${this.path}.tmp`;
    writeFileSync(temp, JSON.stringify(this.data));
    renameSync(temp, this.path);
  }

  snapshot() {
    return {
      clubs: this.data.clubs.map(publicClub).sort((a, b) => b.rating - a.rating || b.wins - a.wins),
      matches: this.data.matches.slice().reverse()
    };
  }

  join(input) {
    const details = validateEntry(input);
    const token = randomBytes(24).toString('hex');
    const club = { id: randomUUID(), tokenHash: hash(token), ...details, wins: 0, losses: 0, ties: 0, rating: 1000 };
    this.data.clubs.push(club);
    this.save();
    return { club: publicClub(club), token };
  }

  match(token, opponentId) {
    const club = typeof token === 'string' ? this.data.clubs.find(entry => entry.tokenHash === hash(token)) : null;
    const opponent = this.data.clubs.find(entry => entry.id === opponentId);
    if (!club) throw new Error('구단주 인증을 다시 확인해 주세요.');
    if (!opponent || opponent.id === club.id) throw new Error('상대 구단을 다시 선택해 주세요.');
    if (this.data.matches.some(match => [match.homeClubId, match.awayClubId].includes(club.id) && [match.homeClubId, match.awayClubId].includes(opponent.id))) throw new Error('이 구단과는 이미 공식 경기를 치렀습니다.');
    const home = matchTeam(club.teamId, 100, club.lineup, club.pitcherId);
    const away = matchTeam(opponent.teamId, 101, opponent.lineup, opponent.pitcherId);
    const game = simulateGame(home.team, away.team, {
      seed: randomInt(1, 0x7fffffff),
      lineups: { 100: home.lineup, 101: away.lineup },
      pitchers: { 100: home.pitcherId, 101: away.pitcherId },
      tactics: { 100: club.tactics, 101: opponent.tactics }
    });
    const homeScore = game.score[100];
    const awayScore = game.score[101];
    const result = homeScore === awayScore ? 0.5 : homeScore > awayScore ? 1 : 0;
    const expected = 1 / (1 + 10 ** ((opponent.rating - club.rating) / 400));
    const change = Math.round(24 * (result - expected));
    club.rating += change;
    opponent.rating -= change;
    if (result === 1) { club.wins++; opponent.losses++; }
    else if (result === 0) { club.losses++; opponent.wins++; }
    else { club.ties++; opponent.ties++; }
    const match = { id: randomUUID(), homeClubId: club.id, awayClubId: opponent.id, homeScore, awayScore, winnerId: result === 0.5 ? null : result === 1 ? club.id : opponent.id, playedAt: new Date().toISOString() };
    this.data.matches.push(match);
    this.save();
    return match;
  }
}
