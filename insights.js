// 코치 판단: 선수의 숨은 성향과 그것을 알려 주는 말. 값은 모두 선수 ID로 정해져 저장하지 않고,
// 무엇을 알아냈는지만 진행 상황(state.insightsKnown)에 남는다(league.js discoverInsights 등).
// 전성기·노화(aging.js), 몸(condition.js 부상 체질), 연봉(탐욕, contract 요구액), 멘탈(사기가 깎이는 폭).
import { agingOf } from './aging.js';
import { durabilityOf } from './condition.js';
import { AFFINITY_NAMES, affinities, clubName } from './affinity.js';

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
const three = (p, key, [low, mid, high]) => { const roll = hash(`${key}:${p.id}`) % 100; return roll < 20 ? low : roll < 80 ? mid : high; };

// 탐욕: 연봉 협상 요구액 배수
export const greedOf = p => three(p, 'greed', [{ id: 'modest', rate: 0.9 }, { id: 'normal', rate: 1 }, { id: 'greedy', rate: 1.2 }]);
// 멘탈: 사기가 깎일 때의 배수
export const mentalOf = p => three(p, 'mental', [{ id: 'strong', rate: 0.7 }, { id: 'normal', rate: 1 }, { id: 'fragile', rate: 1.4 }]);

// 항목마다 카드에 붙는 짧은 말(note)과 코치 보고 문장(report)
export const INSIGHTS = {
  peak: {
    name: '전성기',
    note: p => `전성기 ${agingOf(p).peak}세 무렵`,
    report: p => { const peak = agingOf(p).peak; return peak <= 28 ? `일찍 꽃피는 유형입니다. ${peak}세 무렵 정점을 찍을 겁니다.` : peak >= 31 ? `늦게 꽃피는 유형입니다. ${peak}세 무렵까지 성장할 겁니다.` : `${peak}세 무렵 정점을 찍는 전형적인 유형입니다.`; }
  },
  pace: {
    name: '노화',
    note: p => `노화 ${agingOf(p).pace.name}`,
    report: p => ({ slow: '몸 관리를 잘해 30대에도 기량을 오래 지킬 선수입니다.', normal: '나이에 따른 기량 변화는 평범한 편입니다.', fast: '30대에 들어서면 기량이 빨리 떨어질 수 있습니다.' })[agingOf(p).pace.id]
  },
  durability: {
    name: '몸',
    note: p => ({ fragile: '잔부상 잦음', normal: '몸 보통', sturdy: '튼튼함' })[durabilityOf(p).id],
    report: p => ({ fragile: '잔부상이 잦은 체질입니다. 무리하지 않게 관리가 필요합니다.', normal: '부상 위험은 평범한 편입니다.', sturdy: '좀처럼 다치지 않는 튼튼한 몸입니다.' })[durabilityOf(p).id]
  },
  greed: {
    name: '연봉',
    note: p => ({ modest: '연봉 욕심 적음', normal: '연봉 보통', greedy: '연봉 욕심 큼' })[greedOf(p).id],
    report: p => ({ modest: '돈보다 팀을 먼저 생각하는 편입니다. 협상이 수월할 겁니다.', normal: '연봉 협상은 성적만큼 요구할 겁니다.', greedy: '연봉 욕심이 큽니다. 성적보다 높게 부를 겁니다.' })[greedOf(p).id]
  },
  affinity: {
    name: '애정',
    note: p => { const a = affinities(p)[0]; return a ? `${AFFINITY_NAMES[a.kind]} ${clubName(a.clubId).split(' ')[1] ?? ''}` : '특별한 구단 없음'; },
    report: p => {
      const a = affinities(p)[0];
      if (!a) return '특별히 마음 둔 구단은 없어 보입니다.';
      const name = clubName(a.clubId);
      return a.kind === 'hometown' ? `${name}가 고향 팀입니다. 그 팀과는 연봉도 덜 부르고, 그 팀으로 가면 신이 날 겁니다.`
        : a.kind === 'fan' ? `어릴 적 ${name}를 응원하며 자랐습니다. 그 팀 유니폼에 각별한 마음이 있습니다.`
          : `${name}가 친정팀입니다. 그 팀 이야기만 나오면 눈빛이 달라집니다.`;
    }
  },
  mental: {
    name: '멘탈',
    note: p => ({ strong: '멘탈 강함', normal: '멘탈 보통', fragile: '멘탈 여림' })[mentalOf(p).id],
    report: p => ({ strong: '멘탈이 강해 부진과 벤치에도 쉽게 흔들리지 않습니다.', normal: '기분의 오르내림은 평범한 편입니다.', fragile: '멘탈이 여려 부진이나 출전 기회에 쉽게 흔들립니다.' })[mentalOf(p).id]
  }
};
export const INSIGHT_KEYS = Object.keys(INSIGHTS);

// 알아낸 항목의 짧은 말들(카드·라커룸용)
export const knownNotes = (p, known = {}) => INSIGHT_KEYS.filter(key => known[key]).map(key => INSIGHTS[key].note(p));
