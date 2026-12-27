#!/usr/bin/env python3
"""assets/ 최적화 그림 12장(우주 기사단 전체)을 index.html 의 DESIGN_ART 에, 얼굴 아바타 2장을 AVATAR_ART 에
base64 data URI 로 넣는다. 아바타는 assets/avatar-<id>.webp (192px 최적화본), 아직 없으면 design/avatar-<id>.webp 원본을 쓰고 경고.
GitHub 푸시 도구가 UTF-8 텍스트 파일만 받기 때문 (바이너리 webp 를 따로 올릴 수 없음).
src 와 함께 w/h 도 WebP 머리에서 읽어 고쳐 쓴다 (fy 는 손대지 않음).
여러 번 실행해도 같은 결과 (src 가 assets/ 경로든 이미 넣은 data URI 든 교체).
실행: python3 -I tools/embed_art.py  (표준 라이브러리만 사용, tools/embed_art.js 와 같은 동작)"""
import base64
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEYS = ('duo', 'hajun', 'hagun',
        'hajun_training', 'hajun_ship', 'hajun_planet',
        'hagun_robot', 'hagun_lesson', 'hagun_cape',
        'duo_ship', 'duo_rescue', 'duo_sabers')
LIMIT_ART, LIMIT_HTML = int(1.2 * 1024 * 1024), 2 * 1024 * 1024
AVATAR_KEYS, LIMIT_AVATAR = ('hajun', 'hagun'), 64 * 1024


def webp_size(b):
    if b[:4] != b'RIFF' or b[8:12] != b'WEBP':
        raise ValueError('not a WebP file')
    t = b[12:16]
    if t == b'VP8 ':
        w, h = struct.unpack('<HH', b[26:30])
        return w & 0x3fff, h & 0x3fff
    if t == b'VP8L':
        v = struct.unpack('<I', b[21:25])[0]
        return (v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1
    if t == b'VP8X':
        return int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1
    raise ValueError('unknown WebP chunk %r' % t)


def main():
    html_path = os.path.join(ROOT, 'index.html')
    with open(html_path, encoding='utf-8') as f:
        html = f.read()
    art_total = 0
    for key in KEYS:
        fname = 'space-%s.webp' % key.replace('_', '-')
        with open(os.path.join(ROOT, 'assets', fname), 'rb') as f:
            data = f.read()
        try:
            w, h = webp_size(data)
        except ValueError as e:
            sys.exit('%s: %s' % (fname, e))
        uri = 'data:image/webp;base64,' + base64.b64encode(data).decode('ascii')
        pat = re.compile(r"(\n  %s: \{ src: ')(?:assets/%s|data:image/webp;base64,[A-Za-z0-9+/=]+)', w: \d+, h: \d+"
                         % (key, re.escape(fname)))
        html, n = pat.subn(lambda m: "%s%s', w: %d, h: %d" % (m.group(1), uri, w, h), html)
        if n != 1:
            sys.exit('DESIGN_ART.%s src not found exactly once (%d)' % (key, n))
        art_total += len(uri)
        print('%-15s %dx%d %d bytes -> %d chars' % (key, w, h, len(data), len(uri)))
    for key in AVATAR_KEYS:
        fname = 'avatar-%s.webp' % key
        src = os.path.join(ROOT, 'assets', fname)
        if not os.path.exists(src):
            src = os.path.join(ROOT, 'design', fname)
            print('WARNING: assets/%s 없음 → design/ 원본을 넣음. python3 -I tools/optimize_art.py --avatars 후 다시 실행하면 192px 로 작아짐.'
                  % fname, file=sys.stderr)
        with open(src, 'rb') as f:
            data = f.read()
        try:
            w, h = webp_size(data)
        except ValueError as e:
            sys.exit('%s: %s' % (fname, e))
        if len(data) > LIMIT_AVATAR:
            sys.exit('%s 너무 큼 (%d bytes > 64KB)' % (fname, len(data)))
        uri = 'data:image/webp;base64,' + base64.b64encode(data).decode('ascii')
        pat = re.compile(r"(\n  '%s': \{ src: ')(?:assets/%s|data:image/webp;base64,[A-Za-z0-9+/=]+)', w: \d+, h: \d+"
                         % (key, re.escape(fname)))
        html, n = pat.subn(lambda m: "%s%s', w: %d, h: %d" % (m.group(1), uri, w, h), html)
        if n != 1:
            sys.exit('AVATAR_ART.%s src not found exactly once (%d)' % (key, n))
        art_total += len(uri)
        print('%-15s %dx%d %d bytes -> %d chars (%s)' % ('avatar ' + key, w, h, len(data), len(uri), os.path.relpath(src, ROOT)))
    with open(html_path, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    html_bytes = len(html.encode('utf-8'))
    print('embedded art %d KB, index.html %d KB' % (art_total // 1024, html_bytes // 1024))
    if art_total > LIMIT_ART or html_bytes > LIMIT_HTML:
        print('WARNING: 목표 초과 (그림 합계 < 1.2MB, index.html < 2MB). tools/optimize_art.py 의 BUDGET 을 낮춰 다시 실행하세요.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
