#!/usr/bin/env python3
"""design/ 원본 카드 그림을 assets/ 로 최적화 복사 (최대 가로 800px, WebP 품질 78).
실행: python3 -I tools/optimize_art.py  (Pillow 필요)"""
import os
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = {
    'media-generation-0-9b12a243-0e68-4e96-aa7a-f3d6f4c5f78f.webp': 'space-duo.webp',
    'media-generation-0-a1754544-be7b-42da-bea2-4035618ee809.webp': 'space-hajun.webp',
    'media-generation-0-a7ed457f-fefe-4edd-8453-62982ad1c49d.webp': 'space-hagun.webp',
}
MAX_W, QUALITY = 800, 78

os.makedirs(os.path.join(ROOT, 'assets'), exist_ok=True)
total = 0
for src, dst in MAP.items():
    im = Image.open(os.path.join(ROOT, 'design', src)).convert('RGB')
    if im.width > MAX_W:
        im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
    out = os.path.join(ROOT, 'assets', dst)
    im.save(out, 'WEBP', quality=QUALITY, method=6)
    size = os.path.getsize(out)
    total += size
    print('%s -> %s %dx%d %.0f KB' % (src[:28], dst, im.width, im.height, size / 1024))
print('total %.0f KB' % (total / 1024))
sys.exit(0)
