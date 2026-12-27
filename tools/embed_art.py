#!/usr/bin/env python3
"""assets/ 최적화 그림 3장을 index.html 의 DESIGN_ART 에 base64 data URI 로 넣는다.
GitHub 푸시 도구가 UTF-8 텍스트 파일만 받기 때문 (바이너리 webp 를 따로 올릴 수 없음).
여러 번 실행해도 같은 결과 (src 가 assets/ 경로든 이미 넣은 data URI 든 교체).
실행: python3 -I tools/embed_art.py  (표준 라이브러리만 사용)"""
import base64
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEYS = ('duo', 'hajun', 'hagun')
html_path = os.path.join(ROOT, 'index.html')
with open(html_path, encoding='utf-8') as f:
    html = f.read()

for key in KEYS:
    with open(os.path.join(ROOT, 'assets', 'space-%s.webp' % key), 'rb') as f:
        data = f.read()
    if data[:4] != b'RIFF' or data[8:12] != b'WEBP':
        sys.exit('not a WebP file: space-%s.webp' % key)
    uri = 'data:image/webp;base64,' + base64.b64encode(data).decode('ascii')
    pat = re.compile(r"(\n  %s: \{ src: ')(?:assets/space-%s\.webp|data:image/webp;base64,[A-Za-z0-9+/=]+)(')" % (key, key))
    html, n = pat.subn(lambda m: m.group(1) + uri + m.group(2), html)
    if n != 1:
        sys.exit('DESIGN_ART.%s src not found exactly once (%d)' % (key, n))
    print('%s: %d bytes -> %d chars' % (key, len(data), len(uri)))

with open(html_path, 'w', encoding='utf-8', newline='') as f:
    f.write(html)
print('index.html %d bytes' % len(html.encode('utf-8')))
