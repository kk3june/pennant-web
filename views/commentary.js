// 짧은 중계 문구: 결과와 타구 방향, 주자·점수 상황으로 한 줄을 만든다. 같은 장면은 늘 같은 문구다.
import { fielderFor } from '../sim.js';

const POSITION = { '3B': '3루수', SS: '유격수', '2B': '2루수', '1B': '1루수', P: '투수', LF: '좌익수', CF: '중견수', RF: '우익수' };
const pick = (list, seed) => list[seed % list.length];
const side = x => (x < 150 ? '좌중간' : x > 250 ? '우중간' : '중견수 쪽');
const corner = x => (x < 150 ? '좌익선' : x > 250 ? '우익선' : '중앙');
const field = x => (x < 135 ? '좌익수 앞' : x > 265 ? '우익수 앞' : '중견수 앞');

// 중계 문장과 경기장 연출에 같은 득점 상황을 쓴다.
export function scoringTurn(game, event) {
  if (!event.runs) return '';
  const me = event.offenseId;
  if (game.finished && event === game.events.at(-1) && event.half === 'bottom' && game.winnerId === me) return '끝내기';
  if (!event.beforeScore || !event.score) return '';
  const them = event.defenseId ?? Object.keys(event.score).map(Number).find(id => id !== me);
  const before = event.beforeScore[me] - event.beforeScore[them];
  const after = event.score[me] - event.score[them];
  if (before < 0 && after === 0) return '동점';
  if (before < 0 && after > 0) return '역전';
  if (before === 0 && after > 0) return event.beforeScore[me] === 0 ? '선취점' : '리드';
  return '';
}

export function commentary(game, event, index = game.events.indexOf(event)) {
  if (!event) return '';
  const seed = Math.max(0, index);
  const x = event.hitX ?? 200;
  const runs = event.runs ? ` ${event.runs}점!` : '';
  const scoring = event.beforeBases?.[1] || event.beforeBases?.[2];
  const loaded = event.beforeBases?.every(Boolean);
  const kind = event.outcome === 'E' ? event.errorOn ?? 'GO' : event.outcome;
  let line = '';
  switch (event.outcome) {
    case 'HR': line = event.runs === 4 ? '만루 홈런! 경기장이 뒤집힙니다!' : pick([`${side(x)} 담장을 넘깁니다! ${event.runs}점 홈런!`, `큼지막하게 날아갑니다… 넘어갔습니다! ${event.runs}점 홈런!`], seed); break;
    case '3B': line = `${corner(x)} 구석으로 빠집니다! 3루까지!${runs}`; break;
    case '2B': line = pick([`${side(x)}을 가르는 2루타!`, `${corner(x)} 따라 빠지는 2루타!`], seed) + runs; break;
    case '1B': line = (event.runs ? `${field(x)} 적시타!` : pick([`${field(x)} 안타.`, `깨끗하게 ${field(x)}로 빠집니다.`], seed)) + runs; break;
    case 'GO': line = `${POSITION[fielderFor('GO', x)]} 앞 땅볼, 1루에서 아웃.`; break;
    case 'FC': line = `${POSITION[fielderFor('GO', x)]} 앞 땅볼, ${event.forceBase === 4 ? '홈' : `${event.forceBase}루`}에서 선행 주자 포스 아웃. 타자 주자는 1루에 도착합니다.${runs}`; break;
    case 'DP': line = `${POSITION[fielderFor('GO', x)]} 앞 땅볼… 병살! ${event.outs >= 3 ? '이닝 끝.' : '두 개를 잡습니다.'}`; break;
    case 'FO': line = pick([`${POSITION[fielderFor('FO', x)]} 뜬공.`, `높이 뜬 공, ${POSITION[fielderFor('FO', x)]}가 잡습니다.`], seed); break;
    case 'SF': line = `${POSITION[fielderFor('FO', x)]} 희생플라이, 3루 주자 홈인!`; break;
    case 'K': line = event.pitches?.at(-1) === 'C' ? pick(['꼼짝 못 하고 루킹 삼진!', '방망이가 나오지 않습니다. 루킹 삼진!'], seed) : pick(['헛스윙 삼진!', '방망이가 허공을 가릅니다. 삼진!'], seed); if (scoring) line = `위기에서 ${line}`; break;
    case 'BB': line = loaded ? '밀어내기 볼넷, 1점!' : pick(['볼넷으로 걸어 나갑니다.', '침착하게 골라 볼넷.'], seed); break;
    case 'IBB': line = '고의사구로 거릅니다.'; break;
    case 'SB': line = `${event.base + 1}루 도루 성공!`; break;
    case 'CS': line = `${event.base + 1}루에서 태그 아웃! 도루 실패.`; break;
    case 'SAC': line = '희생번트 성공, 주자를 한 베이스 보냅니다.'; break;
    case 'BH': line = '허를 찌르는 번트 안타!'; break;
    case 'BF': line = '번트 실패, 선행 주자가 잡힙니다.'; break;
    case 'E': line = `${POSITION[fielderFor(kind === 'FO' ? 'FO' : 'GO', x)]} 실책! 타자가 살아 나갑니다.${runs}`; break;
    default: line = '';
  }
  const turn = scoringTurn(game, event);
  if (turn) line += turn === '끝내기' ? ' 경기 끝! 끝내기!' : ` ${turn}!`;
  return line;
}

// 공 하나를 보는 동안의 짧은 문구: 승부처 볼카운트.
export function countLine(event, balls, strikes) {
  const scoring = event.beforeBases?.[1] || event.beforeBases?.[2];
  if (balls === 3 && strikes === 2) return event.beforeBases?.every(Boolean) ? '만루 풀카운트!' : '풀카운트 승부.';
  if (strikes === 2 && scoring) return '득점권, 2스트라이크.';
  if (balls === 3 && strikes < 2) return '볼이 많습니다.';
  return '';
}
