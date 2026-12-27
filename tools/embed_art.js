#!/usr/bin/env node
/* assets/ 최적화 그림 3장을 index.html 의 DESIGN_ART 에 base64 data URI 로 넣는다.
   GitHub 푸시 도구가 UTF-8 텍스트 파일만 받기 때문 (바이너리 webp 를 따로 올릴 수 없음).
   여러 번 실행해도 같은 결과 (src 가 assets/ 경로든 이미 넣은 data URI 든 교체).
   실행: node tools/embed_art.js  (의존성 없음, tools/embed_art.py 와 같은 동작) */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const htmlPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

for (const key of ['duo', 'hajun', 'hagun']) {
  const data = fs.readFileSync(path.join(ROOT, 'assets', 'space-' + key + '.webp'));
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP file: space-' + key + '.webp');
  const uri = 'data:image/webp;base64,' + data.toString('base64');
  const re = new RegExp("(\\n  " + key + ": \\{ src: ')(?:assets/space-" + key + "\\.webp|data:image/webp;base64,[A-Za-z0-9+/=]+)(')", 'g');
  let n = 0;
  html = html.replace(re, (m, a, b) => { n++; return a + uri + b; });
  if (n !== 1) throw new Error('DESIGN_ART.' + key + ' src not found exactly once (' + n + ')');
  console.log(key + ': ' + data.length + ' bytes -> ' + uri.length + ' chars');
}
fs.writeFileSync(htmlPath, html, 'utf8');
console.log('index.html ' + Buffer.byteLength(html) + ' bytes');
