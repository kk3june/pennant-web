# /// script
# dependencies = ["numpy", "pillow"]
# ///
"""구단 마스코트 그림 가공: uv run scripts/mascot-art.py

art-src/mascot-<번호>.png(단색 배경으로 생성한 원본, scripts/generate-mascots.sh)를 읽어
배경을 걷어 내고 여백을 자르고 밝은 바깥 테두리를 둘러 assets/mascots/<번호>.webp로 저장한다. 배경은 초록(#00FF00), 구단 색이
초록·청록인 구단(드래곤즈·울브스)은 자홍(#FF00FF)이다.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / 'art-src', ROOT / 'assets' / 'mascots'
SIZE = 360
BORDER = 7  # 워드마크 글씨처럼 두르는 밝은 바깥 테두리(픽셀, 가공 뒤 크기 기준)
LIGHT = (244, 241, 232)
MAGENTA = {2, 9}


def process(path, magenta):
    src = Image.open(path).convert('RGB')
    rgb = np.asarray(src).astype(float) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # 배경색이 다른 채널보다 센 만큼 투명하게 하고, 가장자리의 배경색 번짐은 뺀다.
    if magenta:
        key = np.minimum(r, b) - g
        alpha = np.clip(1 - (key - .16) / .35, 0, 1)
        rgb = np.dstack([np.where(key > 0, g + (r - g) * .3, r), g, np.where(key > 0, g + (b - g) * .3, b)])
    else:
        key = g - np.maximum(r, b)
        alpha = np.clip(1 - (key - .16) / .35, 0, 1)
        rgb = np.dstack([r, np.where(key > 0, np.maximum(r, b), g), b])
    ys, xs = np.where(alpha > .05)
    box = (max(xs.min() - 2, 0), max(ys.min() - 2, 0), min(xs.max() + 3, alpha.shape[1]), min(ys.max() + 3, alpha.shape[0]))
    art = Image.fromarray((np.dstack([rgb, alpha]) * 255).astype('uint8'), 'RGBA').crop(box)
    art.thumbnail((SIZE - BORDER * 2, SIZE - BORDER * 2), Image.LANCZOS)
    # 어두운 외곽선이 어두운 화면 배경에 묻히지 않게, 모양을 넓힌 밝은 테두리를 그림 뒤에 깐다.
    canvas = Image.new('RGBA', (art.width + BORDER * 2, art.height + BORDER * 2), (0, 0, 0, 0))
    canvas.paste(art, (BORDER, BORDER))
    edge = canvas.getchannel('A').filter(ImageFilter.MaxFilter(BORDER * 2 + 1)).filter(ImageFilter.GaussianBlur(1))
    border = Image.new('RGBA', canvas.size, LIGHT + (255,))
    border.putalpha(edge)
    return Image.alpha_composite(border, canvas)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for path in sorted(SRC.glob('mascot-*.png')):
        club = int(path.stem.split('-')[1])
        art = process(path, club in MAGENTA)
        art.save(OUT / f'{club}.webp', 'WEBP', quality=88, method=6)
        print(f'{club}: {art.width}x{art.height}')


if __name__ == '__main__':
    main()
