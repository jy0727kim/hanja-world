#!/usr/bin/env python3
"""design/ 원본 카드 그림 20장(우주 기사단 16 + 테마 대표 4) + 얼굴 아바타 2장을 assets/ 로 최적화 복사.
카드: 최대 가로 640px, WebP 품질 82에서 시작해 한 장이 BUDGET 을 넘으면 품질을 조금씩 낮춘다 (최저 55).
      최저 품질에서도 BUDGET 을 넘으면 가로를 8%씩 줄인다 (최소 MIN_W=400) → 한 장이 BUDGET 을 넘지 않게.
      (MIN_W 480 일 때는 세밀한 그림(hajun_mecha)이 q55·480px 에서도 66KB 라 예산을 넘었음 → 400 으로 낮춤)
합계 목표: 카드 20장 x 56KB = 원본 최대 1120KB → base64 최대 약 1.49MB (+아바타 약 22KB) < 1.6MB,
  index.html(그림 뺀 코드 약 370KB) 최대 약 1.88MB < 2MB.
  (16장일 때 72KB 예산이었으나 테마 대표 4장 추가로 56KB 로 낮춤. 72KB 로 만든 옛 파일이 남아 있으면 2MB 를 넘으므로
   실행이 끝날 때 assets/ 의 카드 20장 전부를 BUDGET 으로 검사하고, 넘는 파일이 있으면 종료 코드 1)
일부 키만 지정해 실행해도 끝의 검사는 20장 전부 대상. 처음 한 번은 키 없이 전부 다시 만드는 것을 권장.
아바타: design/avatar-<id>.webp (정사각형 얼굴 그림) 를 192x192 로 줄여 한 장 AVATAR_BUDGET(14KB) 이하.
실행: python3 -I tools/optimize_art.py            (카드 20장 + 아바타 2장, Pillow 필요)
      python3 -I tools/optimize_art.py theme_travel theme_season theme_job theme_art  (지정한 카드 그림만, 아바타 제외)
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
    # 2차 추가 4장 (No.121~124)
    'hajun_mecha': 'battle-hajun-mecha.webp',        # 하준 메카 전투 (에픽)
    'hagun_mecha': 'battle-hagun-mecha.webp',        # 하건 메카 출격 (에픽)
    'duo_mecha': 'battle-duo-mecha.webp',            # 형제 메카 대전투 (레전드)
    'duo_cruiser': 'battle-duo-ship.webp',           # 형제 우주전함 출항 (레전드) — duo_ship 키는 이미 '형제 우주선 출동'
    # 테마 대표 카드 4장 (기본 카드 테마의 최고 등급 카드 그림, index.html THEME_HERO_ART)
    'theme_travel': 'theme-travel.webp',             # 여행 테마 대표
    'theme_season': 'theme-season.webp',             # 계절 테마 대표
    'theme_job': 'theme-job.webp',                   # 직업 테마 대표
    'theme_art': 'theme-art.webp',                   # 명화 (화가 카드)
}
MAX_W, MIN_W, Q_START, Q_MIN, BUDGET = 640, 400, 82, 55, 56 * 1024
# AVATAR_ART 키 -> design/ 원본 (정사각형 얼굴 그림). 결과 = assets/avatar-<키>.webp (AVATAR_SIZE 정사각형)
# 얼굴 위치 맞춤(crop 비율)은 index.html 의 AVATAR_ART.crop 에서 하므로 여기서는 크기만 줄인다 (해상도와 무관)
AVATAR_SRC = {'hajun': 'avatar-hajun.webp', 'hagun': 'avatar-hagun.webp'}
AVATAR_SIZE, AVATAR_BUDGET = 192, 14 * 1024


def out_name(key):
    """assets/ 결과 파일 이름: theme_* → theme-*.webp, 그 밖(우주 기사단) → space-*.webp"""
    return ('%s.webp' if key.startswith('theme_') else 'space-%s.webp') % key.replace('_', '-')


def encode(im):
    """BUDGET 안에 들도록 품질 → (최저 품질에서도 크면) 가로 크기 순으로 줄여 WebP 로 인코딩"""
    while True:
        q = Q_START
        while True:
            buf = io.BytesIO()
            im.save(buf, 'WEBP', quality=q, method=6)
            if buf.tell() <= BUDGET or q <= Q_MIN:
                break
            q -= 3
        if buf.tell() <= BUDGET or im.width <= MIN_W:
            return im, q, buf
        w = max(MIN_W, int(im.width * 0.92))
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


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
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    for key in only:
        if key not in MAP:
            print('unknown key: %s (가능: %s)' % (key, ', '.join(MAP)))
            return 1
    for key, src in MAP.items():
        if only and key not in only:
            continue
        im = Image.open(os.path.join(ROOT, 'design', src)).convert('RGB')
        if im.width > MAX_W:
            im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
        im, q, buf = encode(im)
        with open(os.path.join(ROOT, 'assets', out_name(key)), 'wb') as f:
            f.write(buf.getvalue())
        total += buf.tell()
        print('%-15s -> %-26s %dx%d q%d %.0f KB' % (key, out_name(key), im.width, im.height, q, buf.tell() / 1024))
    print('total %.0f KB (base64 ~%.0f KB)' % (total / 1024, total * 4 / 3 / 1024))
    if not only:
        avatars()
    return check_all()


def check_all():
    """assets/ 의 카드 20장 전부가 BUDGET 이하인지 검사 (예전 예산으로 만든 파일이 남아 index.html 이 2MB 를 넘는 것 방지)"""
    over, missing, total = [], [], 0
    for key in MAP:
        p = os.path.join(ROOT, 'assets', out_name(key))
        if not os.path.exists(p):
            missing.append(key)
            continue
        n = os.path.getsize(p)
        total += n
        if n > BUDGET:
            over.append('%s(%.0fKB)' % (key, n / 1024))
    print('assets cards %d/%d, %.0f KB (base64 ~%.0f KB, budget %d KB each)'
          % (len(MAP) - len(missing), len(MAP), total / 1024, total * 4 / 3 / 1024, BUDGET // 1024))
    if over or missing:
        if over:
            print('ERROR: 예산(%dKB) 초과: %s' % (BUDGET // 1024, ', '.join(over)), file=sys.stderr)
        if missing:
            print('ERROR: 없음: %s' % ', '.join(missing), file=sys.stderr)
        print('→ python3 -I tools/optimize_art.py %s' % ' '.join([o.split('(')[0] for o in over] + missing), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
