# /// script
# dependencies = ["numpy", "pillow"]
# ///
"""선수 그림 가공: uv run scripts/player-art.py

art-src/*.png(초록 배경, 파란 유니폼으로 생성한 원본)을 읽어 게임에서 쓰는 파일을 만든다.
- assets/players/<이름>.webp       배경을 걷어 내고 유니폼을 회색 명암으로 바꾼 그림
- assets/players/<이름>-mask.webp  유니폼 자리(구단 색을 곱해 칠할 영역)
- assets/players/<이름>-sm*.webp   목록의 작은 카드용 축소본
- views/art.js                     그림 목록(역할·나이대·손·크기)
"""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / 'art-src', ROOT / 'assets' / 'players'
HEIGHT = 720
SMALL = 240

# 그림마다 어떤 선수에게 줄지: 나이대(young ≤24, prime 25~30, vet ≥31), 왼손으로 그려진 그림은 LEFT에 적는다.
TAGS = {
    'h-slugger': 'young', 'h-speed': 'young', 'h-rookie': 'young', 'h-young': 'young', 'h-prospect': 'young', 'h-switch': 'young', 'h-cool': 'young', 'h-bunt': 'young', 'h-first': 'young',
    'h-contact': 'prime', 'h-third': 'prime', 'h-speed2': 'prime', 'h-clutch': 'prime', 'h-captain': 'prime', 'h-wild': 'prime', 'h-quiet': 'prime', 'h-strong': 'prime',
    'h-slugger2': 'vet', 'h-veteran': 'vet', 'h-grit': 'vet', 'h-mentor': 'vet', 'h-power3': 'vet',
    'c-young': 'young', 'c-prime': 'prime', 'c-veteran': 'vet',
    'p-control': 'young', 'p-young': 'young', 'p-rookie': 'young', 'p-lefty2': 'young', 'p-flame': 'young',
    'p-ace': 'prime', 'p-lefty': 'prime', 'p-submarine': 'prime', 'p-crafty': 'prime', 'p-work': 'prime', 'p-ice': 'prime',
    'p-closer': 'vet', 'p-vet': 'vet'
}
# h-old·p-old는 30대 후반으로 주문했지만 60대 노인처럼 그려져 쓰지 않는다(태그가 없으면 건너뛴다).
LEFT = {'p-lefty', 'p-lefty2'}
# 얼굴 자동 찾기가 팔(소매)을 모자로 잘못 잡은 그림은 직접 적는다: [가운데 x, 가운데 y, 반지름] (그림 폭·높이 비율).
HEAD_FIX = {
    'c-p02': [.46, .27, .2], 'c-y01': [.52, .2, .22], 'c-y02': [.5, .25, .22], 'h-bunt': [.49, .22, .22], 'h-clutch': [.46, .18, .18],
    'h-contact': [.49, .3, .22], 'h-grit': [.5, .22, .2], 'h-p02': [.67, .32, .24], 'h-p03': [.49, .17, .22], 'h-p05': [.62, .29, .24],
    'h-p06': [.62, .33, .24], 'h-p14': [.52, .16, .22], 'h-p15': [.49, .17, .23], 'h-power3': [.62, .27, .22],
    'h-speed2': [.36, .16, .21], 'h-v03': [.41, .19, .21], 'h-v06': [.51, .22, .22], 'h-v07': [.41, .15, .23], 'h-y01': [.53, .17, .22],
    'h-y02': [.6, .29, .25], 'h-y04': [.49, .24, .21], 'h-y05': [.39, .16, .21], 'h-y07': [.46, .18, .21], 'h-y08': [.46, .17, .21],
    'h-y10': [.47, .44, .17], 'h-y11': [.49, .16, .21], 'p-lefty2': [.47, .14, .19], 'p-p05': [.51, .17, .22]
}
ROLES = {'h': 'hitter', 'p': 'pitcher', 'c': 'catcher'}


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    return h, d / (mx + 1e-9), mx


def process(path):
    src = Image.open(path).convert('RGB')
    src = src.resize((round(HEIGHT * src.width / src.height), HEIGHT), Image.LANCZOS)
    rgb = np.asarray(src).astype(float) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # 초록 배경 걷어 내기: 초록이 빨강·파랑보다 센 만큼 투명하게, 가장자리의 초록 번짐은 뺀다.
    key = g - np.maximum(r, b)
    alpha = np.clip(1 - (key - .16) / .35, 0, 1)
    rgb = np.dstack([r, np.where(key > 0, np.maximum(r, b), g), b])
    # 파란 계열이면서 채도가 있는 곳이 유니폼. 그 자리는 명암만 남긴다.
    h, s, v = hsv(rgb)
    uniform = np.clip(1 - np.abs(h - .63) / .1, 0, 1) * np.clip((s - .25) / .2, 0, 1) * alpha
    # 유니폼 자리는 단계를 줄여 두면 무손실로 작게 저장된다(가장자리만 부드럽게 남는다).
    uniform = np.round(uniform * 8) / 8
    grey = np.clip(v * 1.04, 0, 1)[..., None]
    rgb = rgb * (1 - uniform[..., None]) + grey * uniform[..., None]
    # 투명한 여백을 잘라 선수만 꽉 차게 한다.
    ys, xs = np.where(alpha > .05)
    box = (max(xs.min() - 2, 0), max(ys.min() - 2, 0), min(xs.max() + 3, alpha.shape[1]), min(ys.max() + 3, alpha.shape[0]))
    art = Image.fromarray((np.dstack([rgb, alpha]) * 255).astype('uint8'), 'RGBA').crop(box)
    mask = Image.fromarray((np.dstack([np.ones_like(rgb), uniform]) * 255).astype('uint8'), 'RGBA').crop(box)
    return art, mask, find_head(uniform[box[1]:box[3], box[0]:box[2]], rgb[box[1]:box[3], box[0]:box[2]], alpha[box[1]:box[3], box[0]:box[2]])


def blobs(on):
    """켜진 칸의 이웃끼리 묶은 덩어리 목록(칸 좌표 목록)."""
    seen = np.zeros_like(on, bool)
    found = []
    for y0, x0 in zip(*np.where(on)):
        if seen[y0, x0]:
            continue
        stack, cells = [(y0, x0)], []
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            cells.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < on.shape[0] and 0 <= nx < on.shape[1] and on[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        found.append(np.array(cells))
    return found


def find_head(uniform, rgb, alpha, cell=6):
    """얼굴 위치 [가운데 x, 가운데 y, 반지름] (그림 폭·높이에 대한 비율).
    모자·헬멧은 유니폼과 같은 파란색이므로, 바로 아래에 피부가 가장 많은 파란 덩어리를 모자로 본다."""
    H, W = uniform.shape
    small = lambda a: a[:H // cell * cell, :W // cell * cell].reshape(H // cell, cell, W // cell, cell).mean((1, 3))
    h, s, v = hsv(rgb)
    skin = small(((h < .12) | (h > .97)) & (s > .18) & (s < .7) & (v > .3) & (alpha > .5))
    dark = small((v < .28) & (alpha > .5))  # 눈·눈썹·머리카락

    blue = small(uniform) > .5
    blue[int(blue.shape[0] * .55):] = False  # 모자는 그림 위쪽 절반 안에 있다
    best, best_score = None, 0
    for cells in blobs(blue):
        if len(cells) < 6:
            continue
        y0, y1, x0, x1 = cells[:, 0].min(), cells[:, 0].max(), cells[:, 1].min(), cells[:, 1].max()
        width, height = x1 - x0 + 1, y1 - y0 + 1
        rows = slice(y1 + 1, y1 + 1 + max(2, int(width * .8)))
        cols = slice(x0, x1 + 1)
        # 얼굴에는 피부와 함께 눈·눈썹·머리카락 같은 어두운 부분이 있다. 팔에는 없다.
        score = skin[rows, cols].mean() * (.3 + min(.7, dark[rows, cols].mean() * 4)) if skin[rows, cols].size else 0
        score *= 1 - .4 * y0 / blue.shape[0]  # 위에 있을수록 모자일 가능성이 크다
        if score > best_score:
            best, best_score = (y0, y1, x0, x1), score
    if best is None:  # 못 찾으면 위쪽 가운데
        return [.5, .18, .16]
    y0, y1, x0, x1 = best
    width = (x1 - x0 + 1) * cell
    cx, cy = (x0 + x1 + 1) / 2 * cell, y0 * cell + width * .62
    return [round(cx / W, 3), round(cy / H, 3), round(width * .6 / W, 3)]


OUT.mkdir(parents=True, exist_ok=True)
manifest = []
for path in sorted(SRC.glob('*.png')):
    name = path.stem
    # scripts/generate-art.py가 만든 그림은 이름에 나이대가 있다: <역할>-<y|p|v><번호>[l]
    named = re.fullmatch(r'[hcp]-([ypv])\d+(l?)', name)
    if named:
        TAGS[name] = {'y': 'young', 'p': 'prime', 'v': 'vet'}[named[1]]
        if named[2]:
            LEFT.add(name)
    if name not in TAGS:
        print('건너뜀(태그 없음):', name)
        continue
    art, mask, head = process(path)
    art.save(OUT / f'{name}.webp', quality=86, method=6)
    mask.save(OUT / f'{name}-mask.webp', lossless=True, method=6)
    # 목록의 작은 카드용 축소본(높이 SMALL)
    small = (round(SMALL * art.width / art.height), SMALL)
    art.resize(small, Image.LANCZOS).save(OUT / f'{name}-sm.webp', quality=82, method=6)
    small_mask = mask.resize(small, Image.LANCZOS)
    small_mask.putalpha(small_mask.getchannel('A').point(lambda a: round(a / 32) * 32 if a < 240 else 255))
    small_mask.save(OUT / f'{name}-sm-mask.webp', lossless=True, method=6)
    manifest.append({'id': name, 'role': ROLES[name[0]], 'age': TAGS[name], 'hand': 'left' if name in LEFT else 'right', 'w': art.width, 'h': art.height, 'head': HEAD_FIX.get(name, head)})
    print(name, art.size, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')

lines = ',\n'.join('  ' + json.dumps(item, ensure_ascii=False) for item in manifest)
(ROOT / 'views' / 'art.js').write_text(f'// scripts/player-art.py가 만든 선수 그림 목록. 직접 고치지 않는다.\nexport const ART = [\n{lines}\n];\n')
print(len(manifest), '장')
