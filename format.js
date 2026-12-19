export const labels = { BB: '볼넷', '1B': '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', K: '삼진', GO: '땅볼 아웃', FC: '야수 선택', FO: '뜬공 아웃', SB: '도루 성공', CS: '도루 실패', SAC: '희생번트', BH: '번트 안타', BF: '번트 실패', IBB: '고의사구', DP: '병살타', SF: '희생플라이', E: '실책 출루' };

export function ordinal(n) { return `${n}위`; }

export const money = value => `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억`;

// 받침에 따라 '로/으로', '와/과'를 고른다. ㄹ 받침은 '로'.
export function josa(word, withFinal, withoutFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return withoutFinal;
  const final = code % 28;
  if (withFinal === '으로' && final === 8) return withoutFinal;
  return final ? withFinal : withoutFinal;
}

export const rate = value => value.toFixed(3).replace(/^0/, '');

// 아웃 수를 이닝 표기로: 7아웃 → '2.1'
export function innings(outs = 0) {
  return `${Math.floor(outs / 3)}${outs % 3 ? '.' + (outs % 3) : ''}`;
}

// 평균자책점: 9이닝(27아웃)당 자책점
export function era(line) {
  return line?.outs ? (line.er * 27 / line.outs).toFixed(2) : '—';
}

// " · "로 이은 짧은 항목들: 줄은 항목 사이에서만 바꾸고 항목 안(예: "장타 +1")에서는 끊지 않는다.
export const keepParts = text => text.split(' · ').map(part => `<span class="nb">${part}</span>`).join(' · ');
