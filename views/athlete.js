// A안의 준비 자세와 2×2 스윙 원화. 뒷발을 기준으로 각 칸의 크기와 위치를 맞춘다.
// [원본, 가로, 세로, 칸 x, 칸 y, 칸 너비, 칸 높이, 중심 x, 발끝 y, 배율, 헬멧 하단]
const batting = [
  ['batter-studies',1536,1024,0,0,512,1024,211,999,.166,71],
  ['swing',1254,1254,0,0,627,627,288,601,.281,69],
  ['swing',1254,1254,627,0,627,627,895,601,.281,72],
  ['swing',1254,1254,0,627,627,627,252,1231,.281,66],
  ['swing',1254,1254,627,627,627,627,888,1233,.281,63]
];

// 원화의 녹색 부분만 분리해 주름과 명암을 살린 채 팀 색으로 바꾼다.
const cloth = `<filter id="cloth" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
  <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -13 16 -3 0 -.12"/>
  <feComposite in2="SourceGraphic" operator="in"/>
</filter>
<filter id="fabric-light" color-interpolation-filters="sRGB">
  <feColorMatrix values="0 2.6 0 0 .08  0 2.6 0 0 .08  0 2.6 0 0 .08  0 0 0 1 0"/>
</filter>`;

function batter(frame) {
  const [file,w,h,x,y,width,height,cx,foot,k,cap] = batting[frame-6];
  return `<svg id="pose-${frame}" x="${100+(x-cx)*k}" y="${200+(y-foot)*k}" width="${width*k}" height="${height*k}" viewBox="${x} ${y} ${width} ${height}" overflow="hidden">
    <image href="assets/match/${file}.png" width="${w}" height="${h}"/>
  </svg>
  <mask id="cloth-${frame}" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="208" style="mask-type:alpha">
    <g filter="url(#cloth)"><use href="#pose-${frame}"/></g>
  </mask>
  <g id="athlete-${frame}"><use href="#pose-${frame}"/>
    <g mask="url(#cloth-${frame})" style="isolation:isolate">
      <rect width="200" height="${cap}"/><rect y="${cap}" width="200" height="${208-cap}" fill="currentColor"/>
      <g filter="url(#fabric-light)" style="mix-blend-mode:multiply"><use href="#pose-${frame}"/></g>
    </g>
  </g>`;
}

function original(frame) {
  const image = part => `<image href="assets/match/sprites${part}.webp" x="${-frame*200}" width="7400" height="208"/>`;
  const mask = part => `<mask id="spr-${part}-${frame}" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="208" style="mask-type:luminance">${image('-'+part)}</mask>`;
  return `${mask('jersey')}${mask('cap')}<g id="athlete-${frame}" clip-path="url(#spr-cell)" style="isolation:isolate">
    ${image('')}
    <rect width="200" height="208" fill="currentColor" mask="url(#spr-jersey-${frame})" style="mix-blend-mode:multiply"/>
    <rect width="200" height="208" mask="url(#spr-cap-${frame})" style="mix-blend-mode:multiply"/>
  </g>`;
}

export const athleteDefs = `<clipPath id="spr-cell"><rect width="200" height="208"/></clipPath>${cloth}`
  + Array.from({length:37}, (_,i)=>i>=6 && i<=10 ? batter(i) : original(i)).join('');
