# /// script
# dependencies = ["numpy", "pillow"]
# ///
"""경기 화면 그림 가공: uv run scripts/match-art.py

art-src/match/의 원본(scripts/generate-match-art.sh)을 읽어 assets/match/에 저장한다.
- field.png → field.webp (선수 없는 야구장 배경)
- pitch·swing·catcher.png (자홍 배경, 파란 상의·모자의 동작 그림) → sprites.webp 한 장(칸 CELL_W×CELL_H를 가로로 이어 붙임)
  파란 상의와 모자는 회색 명암으로 바꾸고, 그 자리를 sprites-jersey.webp·sprites-cap.webp(흰색=칠할 곳)로 따로 남긴다.
  화면에서 그 자리에 구단 색을 곱해 칠한다(views/sprite.js).
칸 순서와 동작 이름은 views/sprite.js의 FRAMES와 맞춘다.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / 'art-src' / 'match', ROOT / 'assets' / 'match'
CELL_W, CELL_H, GROUND, STAND = 200, 184, 176, 150  # 칸 크기, 발이 닿는 줄, 선 키(픽셀)
# 원본 파일: (프레임 수, 선 키를 재는 프레임)
SHEETS = [('pitch', 6, 0), ('swing', 6, 5), ('catcher', 3, 2)]
CAP_BOX = {4: (114, 46, 142, 67)}  # 칸 번호: 모자 자리


def cut(name, count):
    """자홍 배경을 걷어 내고 프레임별 RGBA 그림으로 나눈다."""
    rgb = np.asarray(Image.open(SRC / f'{name}.png').convert('RGB')).astype(float) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    key = np.minimum(r, b) - g
    alpha = np.clip(1 - (key - .16) / .35, 0, 1)
    alpha[(r > .55) & (b > .55) & (g < .45) & (np.abs(r - b) < .25)] = 0
    # 가장자리에 남은 자홍 번짐을 뺀다.
    spill = np.clip(np.minimum(r, b) - g, 0, 1) * (alpha < 1)
    rgb = np.dstack([r - spill, g, b - spill]).clip(0, 1)
    solid = (alpha > .5).sum(0) > 2
    runs, start = [], None
    for x, on in enumerate(list(solid) + [False]):
        if on and start is None: start = x
        if not on and start is not None: runs.append([start, x]); start = None
    while len(runs) > count:  # 떨어진 조각(방망이 끝 등)은 가까운 프레임에 붙인다
        i = min(range(len(runs)), key=lambda k: runs[k][1] - runs[k][0])
        left = runs[i][0] - runs[i - 1][1] if i else 1e9
        right = runs[i + 1][0] - runs[i][1] if i < len(runs) - 1 else 1e9
        j = i - 1 if left < right else i + 1
        lo, hi = min(i, j), max(i, j)
        runs[lo] = [runs[lo][0], runs[hi][1]]; del runs[hi]
    assert len(runs) == count, f'{name}: 프레임 {len(runs)}개'
    frames = []
    for x0, x1 in runs:
        a = alpha[:, x0:x1]
        rows = np.where((a > .5).any(1))[0]
        y0, y1 = rows[0], rows[-1] + 1
        frames.append(np.dstack([rgb[y0:y1, x0:x1], a[y0:y1]]))
    return frames


def labels(mask):
    """이어진 덩어리마다 번호를 붙인다(4방향)."""
    out = np.zeros(mask.shape, int); n = 0
    for y, x in zip(*np.where(mask)):
        if out[y, x]: continue
        n += 1; stack = [(y, x)]; out[y, x] = n
        while stack:
            cy, cx = stack.pop()
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] and mask[ny, nx] and not out[ny, nx]:
                    out[ny, nx] = n; stack.append((ny, nx))
    return out, n


def cell(frame, scale, box=None):
    """프레임 하나를 칸에 놓는다: 발은 GROUND 줄, 몸통 가운데는 칸 가운데."""
    h, w = frame.shape[:2]
    img = Image.fromarray((frame * 255).astype('uint8'), 'RGBA').resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    a = np.asarray(img)[..., 3] > 127
    hh = a.shape[0]
    band = a[max(0, hh - round(STAND * .65)):max(1, hh - round(STAND * .4))]
    xs = np.where(band.any(0))[0] if band.any() else np.where(a.any(0))[0]
    center = (xs[0] + xs[-1]) / 2
    canvas = Image.new('RGBA', (CELL_W, CELL_H))
    canvas.paste(img, (round(CELL_W / 2 - center), GROUND - hh))
    px = np.asarray(canvas).astype(float) / 255
    r, g, b, al = px[..., 0], px[..., 1], px[..., 2], px[..., 3]
    blue = (al > .5) & (b > r * 1.35 + .08) & (b > g * 1.2 + .06)
    lab, n = labels(blue)
    jersey, cap = np.zeros_like(blue), np.zeros_like(blue)
    if n:
        # 모자·헬멧: 파란 자리 맨 위에서 머리 높이 안에 가운데가 있는 덩어리. 나머지는 상의.
        line = np.where(blue.any(1))[0][0] + STAND * .13
        for i in range(1, n + 1):
            part = lab == i
            (cap if np.where(part)[0].mean() < line else jersey)[part] = True
    if box:  # 모자가 상의와 붙어 그려진 프레임은 모자 자리를 직접 정한다(칸 좌표 x0, y0, x1, y1)
        x0, y0, x1, y1 = box
        area = np.zeros_like(blue); area[y0:y1, x0:x1] = True
        cap, jersey = blue & area, blue & ~area
    # 칠할 자리는 밝기만 남긴다(가장 밝은 곳이 거의 흰색이 되게).
    light = px[..., :3].max(2)
    top = np.percentile(light[blue], 90) if blue.any() else 1
    grey = np.clip(light / top, 0, 1) * .96
    for c in range(3): px[..., c] = np.where(blue, grey, px[..., c])
    return (px * 255).astype('uint8'), jersey, cap


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    field = Image.open(SRC / 'field.png').convert('RGB').resize((1600, 1200), Image.LANCZOS)
    field.save(OUT / 'field.webp', quality=80, method=6)
    cells, jerseys, caps = [], [], []
    for name, count, stand in SHEETS:
        frames = cut(name, count)
        scale = STAND / frames[stand].shape[0]
        for frame in frames:
            px, jersey, cap = cell(frame, scale, CAP_BOX.get(len(cells)))
            cells.append(px); jerseys.append(jersey); caps.append(cap)
    Image.fromarray(np.hstack(cells), 'RGBA').save(OUT / 'sprites.webp', quality=90, method=6)
    for name, parts in (('jersey', jerseys), ('cap', caps)):
        Image.fromarray((np.hstack(parts) * 255).astype('uint8'), 'L').save(OUT / f'sprites-{name}.webp', lossless=True)
    print(len(cells), '칸', [p.name for p in OUT.iterdir()])


main()
