// 구단 로고(프로야구 구단 로고의 관례를 따름: 영문 워드마크가 중심, 모자에는 이니셜).
// primary: 마스코트 그림 + 영문 워드마크(큰 자리). mark: 이니셜 모노그램(순위표·점수판 같은 작은 자리).
// 색 규칙은 모두 같고, 마스코트·이름·글씨체가 구단마다 다르다.
const INK = '#10171c';
const LIGHT = '#f4f1e8';

// 글씨체 세 가지. width: 글자 하나의 대략 폭(글자 크기 대비), 워드마크 크기를 맞추는 데 쓴다.
const TYPE = {
  script: { family: "'Yellowtail', cursive", style: 'normal', weight: 400, width: .44 },
  varsity: { family: "'Graduate', serif", style: 'normal', weight: 400, width: .66 },
  italic: { family: "'Barlow Condensed', sans-serif", style: 'italic', weight: 700, width: .46 }
};

// 영문 이름, 연고지 로마자, 글씨체
export const CLUB_EN = [
  ['Unicorns', 'Seoul', 'script'], ['Titans', 'Busan', 'varsity'], ['Dragons', 'Incheon', 'italic'], ['Hawks', 'Daejeon', 'script'],
  ['Jaguars', 'Gwangju', 'script'], ['Buffalos', 'Daegu', 'varsity'], ['Guardians', 'Suwon', 'varsity'], ['Raptors', 'Changwon', 'italic'],
  ['Knights', 'Seoul', 'varsity'], ['Wolves', 'Ulsan', 'italic']
];

// 유니폼 글씨처럼 바깥 밝은 테두리 → 안쪽 어두운 테두리 → 구단 색 순으로 겹친 글자
function jerseyText(text, { x, y, size, color, type, outer = .26, inner = .13 }) {
  const t = TYPE[type];
  const base = `x="${x}" y="${y}" text-anchor="middle" font-family="${t.family}" font-style="${t.style}" font-weight="${t.weight}" font-size="${size}" stroke-linejoin="round"`;
  return `<text ${base} fill="${LIGHT}" stroke="${LIGHT}" stroke-width="${size * outer}">${text}</text>
    <text ${base} fill="${INK}" stroke="${INK}" stroke-width="${size * inner}">${text}</text>
    <text ${base} fill="${color}">${text}</text>`;
}

// 마스코트 그림(assets/mascots/<번호>.webp, scripts/generate-mascots.sh로 만들고 scripts/mascot-art.py로 가공) 위에 워드마크를 겹친다.
export function clubPrimary(club, width = 200) {
  const [name, , type] = CLUB_EN[club.id];
  const size = Math.min(50, 176 / (name.length * TYPE[type].width));
  return `<svg class="club-primary" width="${width}" height="${width * .66}" viewBox="0 0 200 132" role="img" aria-label="${club.name} 로고">
    <image href="assets/mascots/${club.id}.webp" x="46" y="0" width="108" height="100" preserveAspectRatio="xMidYMid meet"/>
    <path d="M18 124 C70 116 140 116 184 108 L178 118 C134 126 72 128 18 124 Z" fill="${club.color}"/>
    ${jerseyText(name, { x: 100, y: 112, size, color: club.color, type })}
  </svg>`;
}

// 이니셜이 칸 안에 들어오는 크기와 기준선(필기체는 꼬리가 길어 작게)
const MARK_FIT = { script: { size: 64, y: 70 }, varsity: { size: 74, y: 80 }, italic: { size: 86, y: 80 } };

export function clubMark(club, size = 28) {
  const [name, , type] = CLUB_EN[club.id];
  return `<svg class="club-mark" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${club.short}">
    ${jerseyText(name[0], { ...MARK_FIT[type], x: 50, color: club.color, type, outer: .2, inner: .1 })}
  </svg>`;
}
