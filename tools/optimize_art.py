#!/usr/bin/env python3
"""design/ 원본 카드 그림 12장(우주 기사단 전체) + 얼굴 아바타 2장을 assets/ 로 최적화 복사.
카드: 최대 가로 640px, WebP 품질 82에서 시작해 한 장이 BUDGET 을 넘으면 품질을 조금씩 낮춘다 (최저 55).
합계 목표: 원본 바이트 900KB 미만 → base64 로 넣어도 약 1.2MB 미만.
아바타: design/avatar-<id>.webp (정사각형 얼굴 그림) 를 192x192 로 줄여 한 장 AVATAR_BUDGET(14KB) 이하.
실행: python3 -I tools/optimize_art.py            (카드 12장 + 아바타 2장, Pillow 필요)
      python3 -I tools/optimize_art.py --avatars  (아바타 2장만 다시 만들기)"""
import io
import os
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# DESIGN_ART 키 -> design/ 원본 파일. assets/ 결과 파일 이름 = space-<키에서 _ 를 - 로>.webp
MAP = {
    'duo': 'media-generation-0-9b12a243-0e68-4e96-aa7a-f3d6f4c5f78f.webp',     # 별빛 대전투
    'hajun': 'media-generation-0-a1754544-be7b-42da-bea2-4035618ee809.webp',   # 은하 수호 망토
    'hagun': 'media-generation-0-a7ed457f-fefe-4edd-8453-62982ad1c49d.webp',   # 버섯 행성 탐험
    'hajun_training': 'space-hajun-training.webp',   # 빛검 수련생
    'hajun_ship': 'space-hajun-ship.webp',           # 별빛 정찰선
    'hajun_planet': 'space-hajun-planet.webp',       # 고리 행성 착륙
    'hagun_robot': 'space-hagun-robot.webp',         # 꼬마 로봇 삐뽀
    'hagun_lesson': 'space-hagun-lesson.webp',       # 빛검 첫 수업
    'hagun_cape': 'space-hagun-cape.webp',           # 우주 기사 망토
    'duo_ship': 'space-duo-ship.webp',               # 형제 우주선 출동
    'duo_rescue': 'space-duo-rescue.webp',           # 로봇 친구 구출 작전
    'duo_sabers': 'space-duo-sabers.webp',           # 쌍빛검 합체
}
MAX_W, Q_START, Q_MIN, BUDGET = 640, 82, 55, 72 * 1024
# AVATAR_ART 키 -> design/ 원본 (정사각형 얼굴 그림). 결과 = assets/avatar-<키>.webp (AVATAR_SIZE 정사각형)
# 얼굴 위치 맞춤(crop 비율)은 index.html 의 AVATAR_ART.crop 에서 하므로 여기서는 크기만 줄인다 (해상도와 무관)
AVATAR_SRC = {'hajun': 'avatar-hajun.webp', 'hagun': 'avatar-hagun.webp'}
AVATAR_SIZE, AVATAR_BUDGET = 192, 14 * 1024


def out_name(key):
    return 'space-%s.webp' % key.replace('_', '-')


def avatars():
    total = 0
    for key, src in AVATAR_SRC.items():
        im = Image.open(os.path.join(ROOT, 'design', src)).convert('RGB')
        side = min(im.width, im.height)
        im = im.crop((0, 0, side, side)).resize((AVATAR_SIZE, AVATAR_SIZE), Image.LANCZOS)
        q = Q_START
        while True:
            buf = io.BytesIO()
            im.save(buf, 'WEBP', quality=q, method=6)
            if buf.tell() <= AVATAR_BUDGET or q <= Q_MIN:
                break
            q -= 3
        name = 'avatar-%s.webp' % key
        with open(os.path.join(ROOT, 'assets', name), 'wb') as f:
            f.write(buf.getvalue())
        total += buf.tell()
        print('%-15s -> %-26s %dx%d q%d %.1f KB' % ('avatar ' + key, name, AVATAR_SIZE, AVATAR_SIZE, q, buf.tell() / 1024))
    print('avatars %.1f KB (base64 ~%.1f KB)' % (total / 1024, total * 4 / 3 / 1024))


def main():
    os.makedirs(os.path.join(ROOT, 'assets'), exist_ok=True)
    if '--avatars' in sys.argv[1:]:
        avatars()
        return 0
    total = 0
    for key, src in MAP.items():
        im = Image.open(os.path.join(ROOT, 'design', src)).convert('RGB')
        if im.width > MAX_W:
            im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
        q = Q_START
        while True:
            buf = io.BytesIO()
            im.save(buf, 'WEBP', quality=q, method=6)
            if buf.tell() <= BUDGET or q <= Q_MIN:
                break
            q -= 3
        with open(os.path.join(ROOT, 'assets', out_name(key)), 'wb') as f:
            f.write(buf.getvalue())
        total += buf.tell()
        print('%-15s -> %-26s %dx%d q%d %.0f KB' % (key, out_name(key), im.width, im.height, q, buf.tell() / 1024))
    print('total %.0f KB (base64 ~%.0f KB)' % (total / 1024, total * 4 / 3 / 1024))
    avatars()
    return 0


if __name__ == '__main__':
    sys.exit(main())
