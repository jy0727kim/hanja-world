#!/usr/bin/env node
/* assets/ 최적화 그림 20장(우주 기사단 16 + 테마 대표 4)을 index.html 의 DESIGN_ART 에, 얼굴 아바타 2장을 AVATAR_ART 에
   base64 data URI 로 넣는다. 아바타는 assets/avatar-<id>.webp (192px 최적화본), 아직 없으면 design/avatar-<id>.webp 원본을 쓰고 경고.
   GitHub 푸시 도구가 UTF-8 텍스트 파일만 받기 때문 (바이너리 webp 를 따로 올릴 수 없음).
   src 와 함께 w/h 도 WebP 머리에서 읽어 고쳐 쓴다 (fy 는 손대지 않음).
   여러 번 실행해도 같은 결과 (src 가 assets/ 경로든 이미 넣은 data URI 든 교체).
   실행: node tools/embed_art.js  (의존성 없음, tools/embed_art.py 와 같은 동작) */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const KEYS = ['duo', 'hajun', 'hagun',
  'hajun_training', 'hajun_ship', 'hajun_planet',
  'hagun_robot', 'hagun_lesson', 'hagun_cape',
  'duo_ship', 'duo_rescue', 'duo_sabers',
  'hajun_mecha', 'hagun_mecha', 'duo_mecha', 'duo_cruiser',
  'theme_travel', 'theme_season', 'theme_job', 'theme_art'];
const LIMIT_ART = 1.6 * 1024 * 1024, LIMIT_HTML = 2 * 1024 * 1024;
/* 카드 한 장 상한 = tools/optimize_art.py BUDGET (56KB). 넘는 파일이 하나라도 있거나 합계가 상한을 넘으면 index.html 을 쓰지 않는다 */
const CARD_BUDGET = 56 * 1024;
const overBudget = [];

function webpSize(b) {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
  const t = b.toString('latin1', 12, 16);
  if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1]; }
  if (t === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error('unknown WebP chunk ' + t);
}

const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
let artTotal = 0;
for (const key of KEYS) {
  /* theme_* → assets/theme-*.webp, 우주 기사단 → assets/space-*.webp (optimize_art.py out_name 과 같은 규칙) */
  const file = (key.startsWith('theme_') ? '' : 'space-') + key.replace(/_/g, '-') + '.webp';
  const data = fs.readFileSync(path.join(ROOT, 'assets', file));
  const [w, h] = webpSize(data);
  if (data.length > CARD_BUDGET) overBudget.push(key + '(' + Math.round(data.length / 1024) + 'KB)');
  const uri = 'data:image/webp;base64,' + data.toString('base64');
  const re = new RegExp("(\\n  " + key + ": \\{ src: ')(?:assets/" + file.replace(/\./g, '\\.') + "|data:image/webp;base64,[A-Za-z0-9+/=]+)', w: \\d+, h: \\d+", 'g');
  let n = 0;
  html = html.replace(re, (m, a) => { n++; return a + uri + "', w: " + w + ', h: ' + h; });
  if (n !== 1) throw new Error('DESIGN_ART.' + key + ' src not found exactly once (' + n + ')');
  artTotal += uri.length;
  console.log(key.padEnd(15) + ' ' + w + 'x' + h + ' ' + data.length + ' bytes -> ' + uri.length + ' chars');
}
const AVATAR_KEYS = ['hajun', 'hagun'], LIMIT_AVATAR = 64 * 1024;
for (const key of AVATAR_KEYS) {
  const file = 'avatar-' + key + '.webp';
  let src = path.join(ROOT, 'assets', file);
  if (!fs.existsSync(src)) {
    src = path.join(ROOT, 'design', file);
    console.error('WARNING: assets/' + file + ' 없음 → design/ 원본을 넣음. python3 -I tools/optimize_art.py --avatars 후 다시 실행하면 192px 로 작아짐.');
  }
  const data = fs.readFileSync(src);
  const [w, h] = webpSize(data);
  if (data.length > LIMIT_AVATAR) throw new Error(file + ' 너무 큼 (' + data.length + ' bytes > 64KB)');
  const uri = 'data:image/webp;base64,' + data.toString('base64');
  const re = new RegExp("(\\n  '" + key + "': \\{ src: ')(?:assets/" + file.replace(/\./g, '\\.') + "|data:image/webp;base64,[A-Za-z0-9+/=]+)', w: \\d+, h: \\d+", 'g');
  let n = 0;
  html = html.replace(re, (m, a) => { n++; return a + uri + "', w: " + w + ', h: ' + h; });
  if (n !== 1) throw new Error('AVATAR_ART.' + key + ' src not found exactly once (' + n + ')');
  artTotal += uri.length;
  console.log(('avatar ' + key).padEnd(15) + ' ' + w + 'x' + h + ' ' + data.length + ' bytes -> ' + uri.length + ' chars (' + path.relative(ROOT, src) + ')');
}
const htmlBytes = Buffer.byteLength(html);
console.log('embedded art ' + Math.round(artTotal / 1024) + ' KB, index.html ' + Math.round(htmlBytes / 1024) + ' KB');
if (overBudget.length || artTotal > LIMIT_ART || htmlBytes > LIMIT_HTML) {
  if (overBudget.length) console.error('ERROR: 카드 그림 한 장 56KB 초과: ' + overBudget.join(', ') + ' → python3 -I tools/optimize_art.py 로 다시 만드세요.');
  console.error('ERROR: 목표 초과 시 index.html 을 쓰지 않음 (카드 한 장 ≤ 56KB, 그림 합계 < 1.6MB, index.html < 2MB).');
  process.exitCode = 1;
} else {
  fs.writeFileSync(htmlPath, html, 'utf8');
  console.log('index.html 저장');
}
