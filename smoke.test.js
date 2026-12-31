#!/usr/bin/env node
/* 한자 월드 스모크 테스트 — 의존성 없이 `node smoke.test.js` 로 실행 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
let pass = 0, fail = 0;
const fails = [];
function ok(cond, name) { if (cond) pass++; else { fail++; fails.push(name); console.log('  ✗ ' + name); } }
function eq(a, b, name) { ok(a === b, name + ' (기대 ' + JSON.stringify(b) + ', 실제 ' + JSON.stringify(a) + ')'); }
function section(t) { console.log('\n▶ ' + t); }
/* HTML 주석 안의 <script id="…"> 표기를 실제 태그로 착각하지 않도록 주석을 지운 본문에서 찾는다 */
const CODE = HTML.replace(/<!--[\s\S]*?-->/g, '');
function script(id) {
  const m = CODE.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  if (!m) throw new Error('script#' + id + ' 없음');
  return m[1];
}
/* 과목 모듈(콘텐츠) → 코어(로직) 순서로 실행 */
function loadCore() { const ctx = vm.createContext({}); vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); return ctx.HW; }
const HW = loadCore();
const D = (s) => new Date(s + 'T10:00:00');
/* 내장 디자인 그림(DESIGN_ART) 20개(우주 기사단 16 + 테마 대표 4)의 base64 data URI 는 글자 검사(NaN·금지어 등)에서 우연히 걸릴 수 있으므로
   그 20개 문자열과 정확히 같은 부분만 자리표시로 바꿔서 검사한다. 그 밖의 data URI·본문은 그대로 검사된다. */
const SPACE_ART_KEYS = ['duo', 'hajun', 'hagun', 'hajun_training', 'hajun_ship', 'hajun_planet',
  'hagun_robot', 'hagun_lesson', 'hagun_cape', 'duo_ship', 'duo_rescue', 'duo_sabers',
  'hajun_mecha', 'hagun_mecha', 'duo_mecha', 'duo_cruiser'];
const THEME_ART_KEYS = ['theme_travel', 'theme_season', 'theme_job', 'theme_art'];
const ART_KEYS = SPACE_ART_KEYS.concat(THEME_ART_KEYS);
/* assets/ 최적화본 파일 이름 (tools/optimize_art.py out_name 과 같은 규칙) */
const artFile = (k) => (k.startsWith('theme_') ? '' : 'space-') + k.replace(/_/g, '-') + '.webp';
const ART_SRCS = Object.keys(HW.DESIGN_ART).map(k => HW.DESIGN_ART[k].src);
const ART_SRC_OK = /^data:image\/webp;base64,[A-Za-z0-9+\/]+={0,2}$/;
/* 얼굴 아바타 2장(AVATAR_ART)도 같은 이유로 자리표시 대상 */
const AVATAR_KEYS = ['hajun', 'hagun'];
const AVATAR_SRCS = AVATAR_KEYS.map(k => HW.AVATAR_ART[k].src);
function stripArt(s) {
  /* 애플 터치 아이콘(png 1개) base64 도 글자 검사에서 우연히 걸릴 수 있어 함께 자리표시로 바꾼다 */
  const noApple = s.replace(/data:image\/png;base64,[A-Za-z0-9+\/=]+/g, 'data:image/png;base64,ICON');
  return ART_SRCS.concat(AVATAR_SRCS).reduce((t, src) => t.split(src).join('data:image/webp;base64,ART'), noApple);
}
function seq(values) { let i = 0; return () => values[i++ % values.length]; }
const J = (x) => JSON.stringify(x);

/* ------------------------------------------------------------------ */
section('1. 정적 파일 점검');
ok(/<html lang="ko">/.test(HTML), 'html lang=ko');
ok(/name="viewport"/.test(HTML), 'viewport 메타(반응형)');
ok(/@media \(min-width:/.test(HTML) && /@media \(max-width:/.test(HTML), '반응형 미디어쿼리');
ok(HTML.includes('글코 제작'), '"글코 제작" 표기');
ok(!/ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(HTML), '코드에 GitHub 토큰 없음');
{
  /* 그림 파일 참조(assets/·외부 URL)는 전혀 없고, 디자인 그림 20장(DESIGN_ART) + 얼굴 아바타 2장(AVATAR_ART)만 data:image/webp;base64 로 내장. <img> 태그 금지
     (assets/ 경로가 남아 있으면 → python3 -I tools/optimize_art.py && node tools/embed_art.js) */
  const refs = HTML.match(/[\w.\/:-]+\.(jpe?g|png|webp|gif|svg)(?=["')?#])/gi) || [];
  ok(!/<img\b/i.test(HTML) && refs.length === 0, '그림 파일 참조 없음 (assets/·외부 그림 URL 없음) ' + refs.join(','));
  ok(!/https?:\/\/[^"'\s)]*\.(jpe?g|png|webp|gif|svg)/i.test(HTML) && !/url\(\s*['"]?https?:/i.test(HTML), '외부 그림 URL 금지');
  const uris = HTML.match(/data:image\/[\w+.-]+;base64,[A-Za-z0-9+\/=]*/g) || [];
  eq(uris.length, 23, '내장 base64 그림은 딱 23개 (카드 20 + 얼굴 아바타 2 + 애플 터치 아이콘 1) — 아니면 python3 -I tools/optimize_art.py && node tools/embed_art.js');
  ok(uris.filter(u => u.startsWith('data:image/webp;base64,')).length === 22 && uris.filter(u => u.startsWith('data:image/png;base64,')).length === 1, '내장 그림은 webp 22개 + 애플 아이콘 png 1개만');
  const inArt = ART_KEYS.map(k => (HTML.match(new RegExp("\\n  " + k + ": \\{ src: '(data:image\\/webp;base64,[A-Za-z0-9+\\/=]+)'")) || [])[1]);
  const inAv = AVATAR_KEYS.map(k => (HTML.match(new RegExp("\\n  '" + k + "': \\{ src: '(data:image\\/webp;base64,[A-Za-z0-9+\\/=]+)'")) || [])[1]);
  const all = inArt.concat(inAv);
  ok(all.every(Boolean) && new Set(all).size === 22 && uris.every(u => all.includes(u) || u.startsWith('data:image/png;base64,')), '내장 webp 22개는 모두 DESIGN_ART 20자리 + AVATAR_ART 2자리에만 (서로 다른 그림)');
  eq(Object.keys(HW.AVATAR_ART).sort().join(), 'hagun,hajun', 'AVATAR_ART 키 = 하준·하건');
  eq(Object.keys(HW.DESIGN_ART).sort().join(), ART_KEYS.slice().sort().join(), 'DESIGN_ART 키 = 우주 기사단 16장 + 테마 대표 4장');
}
ok(!/매일국어/.test(HTML), '타사 캐릭터/브랜드 이름 없음');
ok(!/<script[^>]+src=/i.test(HTML), '외부 스크립트 의존 없음 (단일 파일)');
{
  const sheets = HTML.match(/<link[^>]+rel="stylesheet"[^>]*>/gi) || [];
  ok(sheets.length === 2 && sheets.every(l => /href="https:\/\/(cdn\.jsdelivr\.net\/gh\/orioncactus\/pretendard@|fonts\.googleapis\.com\/css2\?family=Noto\+Serif\+KR)/.test(l)), '외부 스타일은 웹폰트 2개(Pretendard·Noto Serif KR)만');
  const csp = (HTML.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  ok(/style-src 'unsafe-inline' https:\/\/cdn\.jsdelivr\.net https:\/\/fonts\.googleapis\.com;/.test(csp) && /font-src https:\/\/cdn\.jsdelivr\.net https:\/\/fonts\.gstatic\.com;/.test(csp), 'CSP가 웹폰트 CDN만 허용');
  ok(/script-src 'unsafe-inline';/.test(csp) && !/script-src[^;]*https:/.test(csp), 'CSP 스크립트는 외부 허용 안 함');
  /* PWA 앱 설치: manifest·아이콘·서비스워커·CSP 최소 확장 */
  ok(/manifest-src 'self';/.test(csp) && /worker-src 'self';/.test(csp), 'CSP가 manifest·서비스워커(같은 사이트)만 허용');
  ok(HTML.includes('<link rel="manifest" href="manifest.webmanifest">'), 'manifest 링크');
  ok(/apple-mobile-web-app-title" content="한자 월드"/.test(HTML) && /rel="apple-touch-icon" sizes="180x180" href="data:image\/png;base64,/.test(HTML), '애플 홈 화면 이름·아이콘(180 png 내장)');
  ok(HTML.includes("navigator.serviceWorker.register('sw.js')"), '서비스워커 등록');
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.webmanifest'), 'utf8'));
  ok(man.name === '한자 월드' && man.short_name === '한자 월드' && man.lang === 'ko' && man.display === 'standalone', 'manifest 이름·언어·standalone');
  ok(man.id === '/hanja-world/' && man.start_url === './' && man.scope === './', 'manifest id·start_url·scope (/hanja-world/ 경로)');
  ok(man.theme_color === '#fff6e5' && man.background_color === '#fff6e5', 'manifest 테마·배경색');
  ok(Array.isArray(man.icons) && man.icons.length === 1 && man.icons[0].src === 'icon.svg' && man.icons[0].sizes === 'any' && /maskable/.test(man.icons[0].purpose), 'manifest 아이콘 icon.svg (any·maskable)');
  const icon = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
  ok(/viewBox="0 0 512 512"/.test(icon) && icon.includes('漢') && icon.includes('#f97316'), '아이콘 512 SVG 주황 그라데이션 + 漢');
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  ok(sw.includes("var PREFIX = 'hanja-world-';") && sw.includes("'./index.html'") && sw.includes("'./manifest.webmanifest'") && sw.includes("'./icon.svg'"), '서비스워커 앱 셸 캐시 목록');
  ok(sw.includes('url.origin !== self.location.origin') && !/api\.github\.com|gist\.githubusercontent/.test(sw.replace(/\/\/.*$/gm, '')), '서비스워커는 외부(Gist 동기화) 요청을 건드리지 않음');
  ok(sw.includes("cache: 'no-cache'") && sw.includes('caches.match') || sw.includes('c.match(req'), '서비스워커 네트워크 우선 + 캐시 폴백');
  const ui = (HTML.match(/--ui-font:([^;]+);/) || [])[1] || '';
  ok(/^"Pretendard Variable","Pretendard"/.test(ui) && /"Noto Sans KR"/.test(ui) && /"Apple SD Gothic Neo"/.test(ui) && /"Malgun Gothic"/.test(ui) && /sans-serif$/.test(ui), '본문 글꼴: Pretendard → 시스템 한글 글꼴 대체');
  ok(/--hanja-font:"Noto Serif KR"[^;]*serif;/.test(HTML), '한자 글꼴: Noto Serif KR 우선');
  ok(/body\{font-family:var\(--ui-font\)[^}]*line-height:1\.[6-9][^}]*letter-spacing:\.0\d+em[^}]*word-break:keep-all/.test(HTML), '본문 줄 간격·자간·단어 단위 줄바꿈');
  ok(/html\{font-size:10[6-9]/.test(HTML) && /html\{font-size:11\d/.test(HTML), '기본 글자 크기 확대 (17px / 태블릿 18px)');
  ok(!/font-family:system-ui,sans-serif\}/.test(HTML), '작은 글씨도 본문 글꼴 사용');
}
{
  /* 흔들림 금지: 급수 지도(현재 급수·내 아바타)와 연속 불꽃, 보물상자는 움직이지 않는다 */
  const rule = (sel) => { const m = HTML.match(new RegExp('(?:^|\\n|\\})' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}')); return m ? m[1] : null; };
  const still = (sel) => { const r = rule(sel); return r !== null && !/animation:(?!none)/.test(r) && !/animation-name/.test(r); };
  ok(still('.mstop.here'), '현재 급수 노드: 애니메이션 없음');
  ok(/box-shadow:0 0 0 \d+px rgba\(249,115,22/.test(rule('.mstop.here') || ''), '현재 급수 노드: 고정 주황 테두리로 강조');
  ok(still('.map-me'), '지도 내 아바타: 떠다니기 없음');
  ok(still('.mot.streak .flame'), '연속 불꽃: 깜빡임/흔들림 없음');
  ok(still('.mot.chest.ready .chest-ico'), '보물상자: 흔들림 없음');
  ok(!/@keyframes mapPulse/.test(HTML), '지도 펄스 키프레임 제거');
  const rm = (HTML.match(/@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?\})\}/) || [])[1] || '';
  ok(/animation-iteration-count:1!important/.test(rm) && /animation-duration:\.01ms!important/.test(rm), '동작 줄이기: 반복 애니메이션 1회로 제한');
  ok(/\.mstop\.here,\.map-me,\.mot\.streak \.flame,\.mot\.chest \.chest-ico\{animation:none!important\}/.test(rm), '동작 줄이기: 지도·불꽃·상자 animation:none 보장');
}
ok(/id="setBtn"[^>]*data-act="nav"[^>]*data-arg="settings"[^>]*>[^<]*<span class="long">설정·동기화<\/span>/.test(HTML), '헤더에 "설정·동기화" 버튼');
['app', 'nav', 'overlayRoot', 'toasts', 'recovery', 'recoveryMsg', 'whoSwitch', 'coinVal', 'syncDot', 'setBtn'].forEach(id => ok(HTML.includes('id="' + id + '"'), '#' + id + ' 존재'));
['subject-hanja', 'hw-core', 'hw-ui'].forEach(id => {
  try { new vm.Script(script(id)); ok(true, id + ' 스크립트 문법'); } catch (e) { ok(false, id + ' 스크립트 문법: ' + e.message); }
});
ok(!/<!--(?:(?!-->)[\s\S])*<script\b/i.test(HTML), 'HTML 주석 안에 <script 태그 표기 없음');
ok(CODE.indexOf('id="subject-hanja"') < CODE.indexOf('id="hw-core"') && CODE.indexOf('id="hw-core"') < CODE.indexOf('id="hw-ui"'), '스크립트 순서: 과목 모듈 → 코어 → 화면');
ok(/data-arg="arena"/.test(HTML), '하단 메뉴에 대결·놀이');

/* ------------------------------------------------------------------ */
section('2. 한자 데이터 무결성 (8급 · 7급Ⅱ · 7급 = 150자)');
eq(HW.HANJA.length, 150, '한자 150자');
eq(new Set(HW.HANJA.map(h => h.h)).size, 150, '한자 중복 없음 (급수 사이에도)');
[['g8', 50], ['g7_2', 50], ['g7', 50]].forEach(([g, n]) => {
  const chars = HW.HANJA.filter(h => h.grade === g).map(h => h.h);
  eq(chars.length, n, g + ' ' + n + '자');
  eq([...HW.OFFICIAL[g]].length, n, g + ' 공식 목록 ' + n + '자');
  eq([...HW.OFFICIAL[g]].sort().join(''), chars.slice().sort().join(''), g + ' 데이터 = 공식 신규 배정한자 목록');
  eq(HW.GRADE_MAP[g].chars.join(''), chars.join(''), g + ' 급수 지도 글자 목록');
  ok(chars.every((c, i) => HW.HANJA_MAP[c].gorder === i + 1), g + ' 급수 안 순번');
});
eq([...HW.OFFICIAL_8].length, 50, '공식 8급 목록 50자');
ok([...HW.OFFICIAL_8].every(c => HW.HANJA_MAP[c] && HW.HANJA_MAP[c].grade === 'g8'), '공식 8급 목록과 일치');
HW.HANJA.forEach(H => {
  const t = H.h;
  ok(H.hun && H.eum, t + ' 훈/음');
  ok(H.words.length === 3, t + ' 단어 3개');
  ok(H.words.every(w => w.w.includes(t) && /^[가-힣]+$/.test(w.r) && w.r.length === [...w.w].length && w.m), t + ' 단어에 한자 포함, 읽기 글자수 일치, 뜻 있음');
  ok(H.sents.length === 2, t + ' 문장 2개');
  ok(H.sents.every(s => { const f = HW.findSentWord(s, t); return f && f.reading.length === [...f.hanja].length; }), t + ' 문장에 "읽기(한자)" 형식으로 한자 포함');
  ok(typeof HW.HINTS[t] === 'string' && HW.HINTS[t].length > 3, t + ' 그림·모양 연상 힌트');
});
ok(HW.HANJA_MAP['六'].words.some(w => w.r === '유월'), '六月=유월 특수 읽기');
ok(HW.HANJA_MAP['十'].words.some(w => w.r === '시월'), '十月=시월 특수 읽기');
ok(Object.keys(HW.PICTO).length >= 10 && Object.keys(HW.PICTO).every(c => HW.HANJA_MAP[c] && !/script|on\w+=/i.test(HW.PICTO[c])), '그림 힌트(SVG) 대상 한자 유효, 스크립트 없음');
{
  const ks = Object.keys(HW.STROKES);
  ok(ks.length >= 30, '획순 데이터 30자 이상 (' + ks.length + ')');
  let sOK = true, sBad = '';
  ks.forEach(c => {
    if (!HW.HANJA_MAP[c]) { sOK = false; sBad = c + ' 없는 한자'; }
    HW.STROKES[c].forEach(st => { if (st.length < 2 || st.some(p => !(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100))) { sOK = false; sBad = c; } });
  });
  ok(sOK, '획순 좌표 0~100, 획마다 점 2개 이상 ' + sBad);
}

/* ------------------------------------------------------------------ */
section('3. 급수 지도 / 단계 상승');
eq(HW.GRADES.length, 13, '8급~1급 13단계');
eq(HW.GRADES[0].name, '8급', '첫 단계 8급');
eq(HW.GRADES[HW.GRADES.length - 1].name, '1급', '마지막 단계 1급');
eq(HW.GRADES.filter(g => g.playable).map(g => g.name).join(), '8급,7급Ⅱ,7급', '8급·7급Ⅱ·7급 플레이 가능');
ok(HW.GRADES.every((g, i) => !i || g.count > HW.GRADES[i - 1].count), '배정한자 수 증가');
ok(HW.GRADES.filter(g => !g.playable).every(g => g.chars.length === 0), '나머지 급수는 로드맵(데이터 자리만)');
{
  const d = HW.createDefaultData(), p = d.profiles.hajun, g8 = HW.GRADE_MAP.g8.chars, g72 = HW.GRADE_MAP.g7_2.chars;
  ok(HW.gradeUnlocked(p, 'g8') && !HW.gradeUnlocked(p, 'g7_2') && !HW.gradeUnlocked(p, 'g6'), '처음엔 8급만 열림');
  eq(HW.currentGrade(p).id, 'g8', '현재 급수 8급');
  g8.slice(0, 39).forEach(c => { p.learned[c] = '2026-12-01'; });
  ok(!HW.gradeUnlocked(p, 'g7_2'), '8급 39자(78%)로는 7급Ⅱ 잠김');
  p.learned[g8[39]] = '2026-12-01';
  ok(HW.gradeUnlocked(p, 'g7_2') && !HW.gradeUnlocked(p, 'g7'), '8급 40자(80%) → 7급Ⅱ 열림, 7급은 아직');
  eq(HW.currentGrade(p).id, 'g8', '8급을 끝내기 전엔 현재 급수 8급');
  g8.forEach(c => { p.learned[c] = '2026-12-01'; });
  eq(HW.currentGrade(p).id, 'g7_2', '8급 완료 → 현재 급수 7급Ⅱ');
  g72.slice(0, 40).forEach(c => { p.learned[c] = '2026-12-02'; });
  ok(HW.gradeUnlocked(p, 'g7'), '7급Ⅱ 80% → 7급 열림');
  const gp = HW.gradeProgress(p);
  ok(gp.length === 3 && gp[0].done && gp[0].pct === 100 && gp[1].learned === 40, '급수별 진도');
  eq(HW.SUBJECT_LIST.map(s => s.id).join(), 'hanja,korean,english,math', '과목 모듈 4개 (한자/국어/영어/수학)');
  ok(HW.SUBJECT_LIST[0].enabled && HW.SUBJECT_LIST.slice(1).every(s => !s.enabled && s.grades.length === 0), '한자만 활성, 나머지는 자리만');
  let threw = null;
  try { vm.runInContext(script('hw-core'), vm.createContext({})); } catch (e) { threw = e; }
  ok(threw && /subject-hanja/.test(threw.message), '과목 모듈 없이 코어만 실행하면 분명한 오류');
}

/* ------------------------------------------------------------------ */
section('4. 카드 102장 + 시즌 카드');
const C = HW.CARDS;
eq(C.length, 102, '카드 102장');
eq(new Set(C.map(c => c.id)).size, 102, '카드 id 고유');
eq(new Set(C.map(c => c.name)).size, 102, '카드 이름 고유');
ok(C.every((c, i) => c.no === i + 1), '카드 번호 1~102 연속');
['hajun', 'hagun', 'duo'].forEach(o => eq(C.filter(c => c.owner === o).length, 34, o + ' 34장'));
eq(HW.THEMES.map(t => t.name).join(','), '계절,여행,직업,스포츠,모험,음식', '테마 6종');
HW.THEMES.forEach(t => { eq(C.filter(c => c.theme === t.id).length, 17, t.name + ' 17장'); eq(t.subjects.length, 17, t.name + ' 주제 17개'); });
eq(HW.RARITIES.map(r => r.name).join(','), '일반,레어,에픽,레전드', '등급 4종');
['hajun', 'hagun', 'duo'].forEach(o => {
  const g = C.filter(c => c.owner === o);
  ok(HW.RARITIES.every(r => g.some(c => c.rarity === r.id)), o + ' 모든 등급 포함');
  eq(g.filter(c => c.rarity === 'legend').length, 2, o + ' 레전드 2장');
});
let artOK = true, artErr = '';
HW.ALL_CARDS.forEach(c => {
  const s = HW.cardArt(c);
  const opens = (s.match(/<g\b/g) || []).length, closes = (s.match(/<\/g>/g) || []).length;
  if (!s.startsWith('<svg') || !s.endsWith('</svg>') || !/linearGradient/.test(s) || opens !== closes || /NaN|undefined/.test(stripArt(s))) { artOK = false; artErr = c.id; }
  if (c.owner === 'duo' && (s.match(/translate\(\d+ \d+\) scale/g) || []).length < 2) { artOK = false; artErr = c.id + ' 듀오 캐릭터 2명'; }
});
ok(artOK, '모든 카드(시즌 포함) SVG 일러스트 정상 ' + artErr);
const a1 = HW.cardArt(C[0]), a2 = HW.cardArt(C[0]);
ok(a1.match(/id="([^"]+)"/)[1] !== a2.match(/id="([^"]+)"/)[1], '같은 카드를 두 번 그려도 그라데이션 id 고유');
ok(HW.avatarSVG('hajun').includes('<svg') && HW.avatarSVG('hagun').includes('stroke="#1f2937" stroke-width="2"'), '하건 아바타 안경');
eq(HW.SEASON_CARDS.length, 22, '시즌 카드 22장 (겨울 6 + 우주 기사단 16)');
eq(HW.SEASON_CARDS.slice(0, 6).map(c => c.id).join(), 's103,s104,s105,s106,s107,s108', '시즌 카드 번호는 102 뒤로 이어짐');
eq(new Set(HW.ALL_CARDS.map(c => c.id)).size, 124, '전체 카드 id 고유 124');
ok(HW.SEASON_CARDS.every(c => HW.RARITY_MAP[c.rarity] && HW.SEASONS.some(s => s.id === c.season)), '시즌 카드 등급/시즌 유효');
ok(HW.SEASON_CARDS.filter(c => c.season === '2026-winter').length === 6 && HW.SEASON_CARDS.filter(c => c.season === '2026-winter').every(c => c.theme === 'season'), '겨울 시즌 6장은 그대로');
eq(HW.collection(HW.createDefaultData().profiles.hajun, 'season').total, 6, '시즌 도감 6칸 (겨울)');
eq(HW.collection(HW.createDefaultData().profiles.hajun).total, 102, '기본 도감은 102장 그대로');

/* 우주 기사단 테마 */
{
  const S = HW.SPACE_CARDS;
  eq(S.length, 16, '우주 기사단 16장 (기존 12 + 새 4)');
  eq(S.map(c => c.id).join(), Array.from({ length: 16 }, (_, i) => 's' + (109 + i)).join(), '우주 기사단 번호 s109~s124 (겨울 시즌 뒤, 새 4장은 기존 다음 번호)');
  eq(S.slice(0, 12).map(c => c.id + ':' + c.name + ':' + c.rarity).join(),
    's109:빛검 수련생:common,s110:별빛 정찰선:rare,s111:고리 행성 착륙:rare,s112:은하 수호 망토:epic,s113:꼬마 로봇 삐뽀:common,s114:빛검 첫 수업:common,' +
    's115:우주 기사 망토:rare,s116:버섯 행성 탐험:epic,s117:형제 우주선 출동:rare,s118:로봇 친구 구출 작전:rare,s119:쌍빛검 합체:epic,s120:별빛 대전투:legend',
    '기존 우주 기사단 12장의 id·이름·등급 그대로 (저장된 소유 카드 호환)');
  eq(S.slice(12).map(c => [c.no, c.id, c.name, c.owner, c.rarity].join(':')).join(),
    '121:s121:하준 메카 전투:hajun:epic,122:s122:하건 메카 출격:hagun:epic,123:s123:형제 메카 대전투:duo:legend,124:s124:형제 우주전함 출항:duo:legend',
    '새 카드 4장: No.121 하준 메카 전투(에픽) · No.122 하건 메카 출격(에픽) · No.123 형제 메카 대전투(레전드) · No.124 형제 우주전함 출항(레전드)');
  eq(HW.cardNoStr(S[15].no), 'No.124', '새 카드 번호 표시');
  ok(S.every(c => c.theme === 'space' && c.season === '2027-space'), '우주 기사단 카드 테마/시즌');
  [['hajun', 5], ['hagun', 5], ['duo', 6]].forEach(([o, n]) => eq(S.filter(c => c.owner === o).length, n, '우주 기사단 ' + o + ' ' + n + '장'));
  {
    /* 기존 저장 데이터(우주 기사단 12장 소유)가 새 카드 추가 뒤에도 그대로 읽힘 */
    const d = HW.createDefaultData();
    d.profiles.hajun.cards = { s109: { n: 2, at: 1, isNew: false }, s120: { n: 1, at: 1, isNew: false } };
    const back = HW.normalizeData(JSON.stringify(d));
    ok(back.profiles.hajun.cards.s109 && back.profiles.hajun.cards.s120 && HW.collection(back.profiles.hajun, 'space').owned === 2 && HW.collection(back.profiles.hajun, 'space').total === 16,
      '기존 소유 카드(s109·s120) 유지, 도감 2 / 16');
  }
  ok(HW.RARITIES.every(r => S.some(c => c.rarity === r.id)), '우주 기사단에 모든 등급');
  ok(['saber', 'ship', 'robot', 'planet', 'battle', 'robe'].every(sc => S.some(c => c.scene === sc)) && S.every(c => HW.SPACE_SCENES.includes(c.scene)), '장면 6종 (빛검·우주선·로봇·행성·대전투·망토) 모두 사용');
  const banned = /제다이|jedi|스타\s*워즈|star\s*wars|다스\s*베이더|darth|베이더|vader|요다|yoda|루크|luke|스카이워커|skywalker|R2-?D2|C-?3PO|츄바카|chewbacca|한\s*솔로|han\s*solo|레아|leia|광선검|lightsaber|라이트세이버|데스\s*스타|death\s*star|X-?wing|TIE\s*파이터|tie\s*fighter|밀레니엄|millennium|포스(?!터)|the\s*force|디즈니|disney|루카스|lucas|그로구|grogu|만달로리안|mandalorian|\bBB-8\b|스톰\s*트루퍼|stormtrooper|건담|gundam|자쿠|zaku|모빌\s*슈트|mobile\s*suit|RX-?78|반다이|bandai/i;
  eq(ART_SRCS.length, 20, '제외 대상 디자인 그림 data URI 는 정확히 20개 (우주 기사단 16장 + 테마 대표 4장)');
  ok(ART_SRCS.every(src => ART_SRC_OK.test(src) && src.length > 1000 && HTML.split(src).length === 2), '디자인 그림 data URI 는 순수 WebP base64 이고 HTML 에 한 번씩만 있음');
  ok(AVATAR_SRCS.every(src => ART_SRC_OK.test(src) && src.length > 1000 && HTML.split(src).length === 2), '얼굴 아바타 data URI 2개도 순수 WebP base64 이고 HTML 에 한 번씩만 있음');
  ok(!banned.test(stripArt(HTML)), '스타워즈/건담/디즈니 캐릭터·용어·로고 이름 없음 (디자인 그림 20개 + 아바타 2개 base64 제외, 메카·테마 카드 문구 포함)');
  eq(stripArt(HTML).split('data:image/webp;base64,ART').length - 1, 22, '금지어 검사에서 빠지는 부분은 그림 22개 자리뿐 (카드 20 + 아바타 2)');
  ok(S.every(c => !banned.test(c.name)), '우주 기사단 카드 이름은 오리지널');
  ok(S.slice(12).every(c => /메카|우주전함/.test(c.name)), '새 카드 이름은 일반 표현 (메카·우주전함)');
  const scenes = S.map(c => HW.cardArt(c));
  /* 허용: 내장 디자인 그림(<image class="design-art" href="data:image/webp;base64,…">) 카드당 1개만. 그 밖의 <image>·외부 URL·<text>는 금지 */
  const localArt = /<image class="design-art" href="data:image\/webp;base64,[A-Za-z0-9+\/=]+"[^>]*\/>/g;
  const stripped = scenes.map(s => s.replace(localArt, '').replace(' xmlns="http://www.w3.org/2000/svg"', ''));
  ok(scenes.every((s, i) => s.startsWith('<svg') && s.endsWith('</svg>') && !/NaN|undefined|<image|<text|href=|https?:|\/\//.test(stripped[i])), '우주 기사단 SVG 정상 (로컬 디자인 그림 외 외부 그림·글자 없음)');
  eq(scenes.filter(s => (s.match(localArt) || []).length === 1).length, 16, '우주 기사단 16장 모두 디자인 그림 (각 1개)');
  const byScene = sc => HW.cardArt(S.find(c => c.scene === sc));
  ok(/stroke="#38bdf8" stroke-width="3\.6"/.test(byScene('saber')), '빛검 장면에 빛나는 날');
  ok(byScene('ship').includes('fill="#7dd3fc" stroke="#0369a1"'), '우주선 장면에 조종석');
  ok(byScene('robot').includes('fill="#67e8f9"'), '로봇 친구 장면에 화면 얼굴');
  ok(byScene('planet').includes('stroke="#fde68a" stroke-width="2.4"'), '행성 장면에 고리');
  ok(byScene('battle').includes('fill="#a855f7"') && byScene('battle').includes('stroke-dasharray="6 5"'), '대전투 장면에 괴물·레이저');
  ok(byScene('robe').includes('fill="#fbbf24"') && byScene('robe').includes(HW.robeSVG('#2563eb').slice(0, 40)), '망토 장면에 오리지널 기사 망토');
  const duoSaber = HW.cardArt(S.find(c => c.owner === 'duo' && c.scene === 'saber'));
  ok(duoSaber.includes('#38bdf8') && duoSaber.includes('#facc15') && duoSaber.includes('#ea580c'), '쌍빛검: 하준 파랑·하건 노랑 빛검 + 각자 망토');
  eq(HW.collection(HW.createDefaultData().profiles.hajun, 'space').total, 16, '우주 기사단 도감 16칸');
  eq(HW.setCards('space', 'all', 'hagun').length, 5, '우주 기사단 도감: 하건 필터 5장');
  eq(HW.setCards('space', 'legend').map(c => c.name).join(), '별빛 대전투,형제 메카 대전투,형제 우주전함 출항', '우주 기사단 레전드 3장 (모두 듀오)');
  eq(HW.setCards('space', 'epic').map(c => c.name).join(), '은하 수호 망토,버섯 행성 탐험,쌍빛검 합체,하준 메카 전투,하건 메카 출격', '우주 기사단 에픽 5장');
  eq(HW.setCards('hajun').length, 34, '캐릭터 탭은 기본 카드만 (우주 기사단 섞이지 않음)');
  ok(HW.avatarSVG('hajun', 'starknight').includes('#1e3a8a') && !HW.avatarSVG('hajun', 'basic').includes('#fbbf24'), '우주 기사 망토 의상');
}
ok(HW.avatarSVG('hajun', 'hero').includes('#7c3aed') && !HW.avatarSVG('hajun', 'basic').includes('#7c3aed'), '의상에 따라 아바타가 달라짐 (영웅 망토)');
ok(HW.avatarSVG('hagun', 'winter').includes('#dc2626'), '겨울 털모자 색');

/* ------------------------------------------------------------------ */
section('5. 코인 / 카드팩 / 중복 전환');
{
  const d = HW.createDefaultData();
  const p = d.profiles.hajun;
  eq(p.coins, 0, '시작 코인 0');
  let r = HW.openPacks(d, 'hajun', 1, Math.random, D('2026-12-01'));
  ok(!r.ok && r.error === 'coins' && r.need === 10, '코인 부족 시 실패 (10 필요)');
  r = HW.openPacks(d, 'hajun', 5, Math.random);
  ok(!r.ok && r.error === 'invalid', '1/11팩 외 개수 거부');
  p.coins = 10;
  r = HW.openPacks(d, 'hajun', 1, seq([0.0, 0.0]), D('2026-12-01'));
  ok(r.ok && r.cost === 10 && r.results.length === 1, '1팩 = 10코인, 1장');
  eq(p.coins, 0, '1팩 후 코인 0');
  const first = r.results[0];
  ok(p.cards[first.id] && p.cards[first.id].isNew, '새 카드 NEW 표시');
  p.coins = 10;
  r = HW.openPacks(d, 'hajun', 1, seq([0.0, 0.0]), D('2026-12-01'));
  ok(r.results[0].dup && r.results[0].id === first.id, '같은 카드 → 중복');
  eq(r.dupCoins, HW.RARITY_MAP[first.rarity].dup, '중복 코인 = 등급별 전환값');
  eq(p.coins, HW.RARITY_MAP[first.rarity].dup, '중복 코인 지급');
  eq(p.cards[first.id].n, 2, '중복 장수 기록');
  ok(HW.markSeen(d, 'hajun', first.id) && !p.cards[first.id].isNew, 'NEW 확인 처리');
  p.coins = 100;
  r = HW.openPacks(d, 'hajun', 11, seq([0.01]), D('2026-12-01'));
  ok(r.ok && r.cost === 100 && r.results.length === 11, '11팩 = 100코인, 11장');
  ok(r.results.some(x => x.rarity !== 'common'), '11팩 레어 이상 1장 보장 (모두 일반 나오는 난수에서도)');
  const dupSum = r.results.reduce((s, x) => s + x.coins, 0);
  eq(r.dupCoins, dupSum, '중복 코인 합계 일치');
  eq(p.coins, dupSum, '11팩 후 코인 = 중복 전환 코인');
  const rng = HW.mulberry32(42), cnt = { common: 0, rare: 0, epic: 0, legend: 0 };
  for (let i = 0; i < 20000; i++) cnt[HW.drawCard(rng).rarity]++;
  ok(Math.abs(cnt.common / 20000 - .60) < .02 && Math.abs(cnt.legend / 20000 - .02) < .006, '등급 확률 60/28/10/2 근사 ' + JSON.stringify(cnt));
  ok(HW.CARDS.every(c => !c.season) && Array.from({ length: 500 }, () => HW.drawCard(rng)).every(c => !c.season), '카드팩에서는 시즌 카드가 나오지 않음');
  const d2 = HW.createDefaultData(); d2.profiles.hagun.coins = 100000;
  const rng2 = HW.mulberry32(7);
  for (let i = 0; i < 400; i++) HW.openPacks(d2, 'hagun', 11, rng2);
  eq(HW.collection(d2.profiles.hagun).owned, 102, '충분히 열면 102장 모두 수집 가능');
  ok(!Object.keys(d2.profiles.hagun.cards).some(id => HW.ALL_CARD_MAP[id].theme === 'space'), '기본 팩에서는 우주 기사단 카드가 나오지 않음');

  /* 우주 기사단 카드팩 */
  const d3 = HW.createDefaultData(), q = d3.profiles.hajun;
  q.coins = 10;
  let sr = HW.openPacks(d3, 'hajun', 1, Math.random, D('2026-12-20'), 'space');
  ok(!sr.ok && sr.error === 'season' && q.coins === 10, '우주 기사단 팩: 시즌 전에는 열 수 없음 (코인 그대로)');
  sr = HW.openPacks(d3, 'hajun', 1, Math.random, D('2027-04-01'), 'space');
  ok(!sr.ok && sr.error === 'season', '우주 기사단 팩: 시즌 끝나면 닫힘');
  ok(!HW.openPacks(d3, 'hajun', 1, Math.random, D('2026-12-27'), 'nope').ok, '없는 팩 종류 거부');
  ok(HW.packOpen('space', '2026-12-27') && HW.packOpen('space', '2027-03-31') && HW.packOpen('base', '2030-01-01'), '팩 열림 기간');
  sr = HW.openPacks(d3, 'hajun', 1, seq([0.0, 0.0]), D('2026-12-27'), 'space');
  ok(sr.ok && sr.kind === 'space' && sr.cost === 10 && HW.ALL_CARD_MAP[sr.results[0].id].theme === 'space', '우주 기사단 팩 1개 = 10코인, 우주 기사단 카드');
  q.coins = 100;
  sr = HW.openPacks(d3, 'hajun', 11, seq([0.01]), D('2026-12-27'), 'space');
  ok(sr.ok && sr.results.length === 11 && sr.results.every(x => HW.ALL_CARD_MAP[x.id].theme === 'space'), '우주 기사단 11팩: 모두 우주 기사단 카드');
  ok(sr.results.some(x => x.rarity !== 'common'), '우주 기사단 11팩도 레어 이상 1장 보장');
  const r3 = HW.mulberry32(9), cnt3 = { common: 0, rare: 0, epic: 0, legend: 0 };
  for (let i = 0; i < 20000; i++) cnt3[HW.drawCard(r3, false, HW.SPACE_CARDS).rarity]++;
  ok(Math.abs(cnt3.common / 20000 - .60) < .02 && cnt3.legend > 0, '우주 기사단 팩 등급 확률 유지 ' + JSON.stringify(cnt3));
  q.coins = 100000;
  const r4 = HW.mulberry32(3);
  for (let i = 0; i < 200; i++) HW.openPacks(d3, 'hajun', 11, r4, D('2027-01-10'), 'space');
  eq(HW.collection(q, 'space').owned, 16, '우주 기사단 16장 모두 수집 가능 (새 메카·우주전함 4장 포함)');
  eq(HW.collection(q).owned, 0, '우주 기사단 팩은 기본 도감 수집률에 영향 없음');
  ok(HW.costumeOK(q, 'starknight', '2027-01-10') && !HW.costumeOK(q, 'starknight', '2026-12-20'), '우주 기사 망토는 시즌 동안만');
  ok(d2.profiles.hagun.coins >= 0, '코인 음수 없음');
}

/* ------------------------------------------------------------------ */
section('6. 미션 / 연속일수 / 학습 / 코인 상한');
{
  const d = HW.createDefaultData(), day = D('2026-12-01');
  const ms = HW.missionStatus(d, 'hajun', day);
  eq(ms.chars.join(''), '一二三四', '첫 미션 새 한자 4자');
  let ev = HW.learnChar(d, 'hajun', '一', day);
  eq(ev.streakBonus, 2, '첫날 연속 보너스 2코인');
  ok(ev.newLearn && ev.xp === 10, '새 한자 XP 10');
  ev = HW.learnChar(d, 'hajun', '一', day);
  eq(ev.streakBonus, 0, '같은 날 연속 보너스 중복 없음');
  eq(ev.xp, 0, '같은 날 같은 한자 재학습 XP 없음');
  ['二', '三', '四'].forEach(c => HW.learnChar(d, 'hajun', c, day));
  eq(HW.missionStatus(d, 'hajun', day).learn.done, 4, '미션 학습 4/4');
  ok(!HW.learnChar(d, 'hajun', 'X', day).ok, '없는 한자 거부');
  let q = HW.recordQuiz(d, 'hajun', { correct: 8, total: 8 }, day);
  eq(q.coins, 8 + 5, '퀴즈 정답 8 + 만점 보너스 5');
  eq(q.damage, 80, '퀴즈 보스 공격');
  ok(!HW.recordWrite(d, 'hajun', '一', 0, day).ok, '별 0개 쓰기는 보상 없음');
  HW.recordWrite(d, 'hajun', '一', 3, day);
  ev = HW.recordWrite(d, 'hajun', '二', 2, day);
  ok(ev.mission && ev.mission.coins === 30 && ev.mission.eventBonus === 0, '세 가지 완료 시 미션 보상 30코인 (이벤트 기간 아님)');
  ok(HW.missionStatus(d, 'hajun', day).claimed, '미션 보상 수령 표시');
  ev = HW.recordWrite(d, 'hajun', '三', 2, day);
  ok(!ev.mission, '미션 보상 하루 1번');
  const p = d.profiles.hajun;
  eq(p.coins, 2 + 13 + 2 + 2 + 30 + 2, '코인 합계 (연속2+퀴즈13+쓰기6+미션30)');
  eq(p.weeks[HW.weekKey('2026-12-01')].missions, 1, '주간 리그 기록: 미션 1회');
  for (let i = 0; i < 10; i++) HW.recordQuiz(d, 'hajun', { correct: 10, total: 10 }, day);
  eq(p.daily.quizCoins, HW.ECON.quizDailyCap, '퀴즈 코인 하루 상한');
  for (let i = 0; i < 10; i++) HW.recordWrite(d, 'hajun', '一', 3, day);
  eq(p.daily.writeCoins, HW.ECON.writeDailyCap, '쓰기 코인 하루 상한');
  const day2 = D('2026-12-02'), day4 = D('2026-12-04');
  ev = HW.learnChar(d, 'hajun', '五', day2);
  ok(p.streak === 2 && ev.streakBonus === 4, '다음 날 연속 2일, 보너스 4');
  eq(p.daily.quizCoins, 0, '날짜가 바뀌면 일일 기록 초기화');
  eq(HW.missionStatus(d, 'hajun', day2).chars.join(''), '五六七八', '둘째 날 미션은 다음 미학습 한자');
  HW.learnChar(d, 'hajun', '六', day4);
  eq(p.streak, 1, '하루 건너뛰면 연속 1일로');
  eq(HW.prevDayKey('2026-03-01'), '2026-02-28', '월 경계 이전 날짜');
  eq(HW.prevDayKey('2027-01-01'), '2026-12-31', '연 경계 이전 날짜');
  const d3 = HW.createDefaultData();
  HW.HANJA_ORDER.forEach(c => HW.learnChar(d3, 'hagun', c, D('2026-11-01')));
  const rv = HW.missionStatus(d3, 'hagun', D('2026-11-05'));
  ok(rv.chars.length === 4 && rv.review, '150자 모두 배운 뒤 복습 미션 4자');
  const d4 = HW.createDefaultData();
  HW.GRADE_MAP.g8.chars.forEach(c => HW.learnChar(d4, 'hagun', c, D('2026-11-01')));
  eq(HW.missionStatus(d4, 'hagun', D('2026-11-02')).chars.join(''), HW.GRADE_MAP.g7_2.chars.slice(0, 4).join(''), '8급 완료 후 미션은 7급Ⅱ 새 한자');
  eq(HW.levelInfo(0).level, 1, 'XP 0 = Lv.1');
  eq(HW.levelInfo(100).level, 2, 'XP 100 = Lv.2');
  eq(HW.levelInfo(249).level, 2, 'XP 249 = Lv.2');
  eq(HW.levelInfo(250).level, 3, 'XP 250 = Lv.3');
  // 이벤트 보너스
  const de = HW.createDefaultData(), dayE = D('2026-12-28');
  eq(HW.activeEvents('2026-12-27').length, 0, '12-27에는 이벤트 없음');
  eq(HW.activeEvents('2026-12-28').length, 1, '12-28 새해 이벤트 시작');
  HW.missionStatus(de, 'hajun', dayE).chars.forEach(c => HW.learnChar(de, 'hajun', c, dayE));
  HW.recordQuiz(de, 'hajun', { correct: 5, total: 5 }, dayE);
  HW.recordWrite(de, 'hajun', '一', 1, dayE);
  ev = HW.recordWrite(de, 'hajun', '二', 1, dayE);
  ok(ev.mission && ev.mission.coins === 40 && ev.mission.eventBonus === 10, '이벤트 기간 미션 보상 +10 (40코인)');
}

/* ------------------------------------------------------------------ */
section('7. 퀴즈 범위 (배운 한자만) / 8가지 문제 유형');
{
  eq(HW.generateQuiz(['一', '二', '三'], 10, Math.random).length, 0, '3자 이하면 퀴즈 없음');
  eq(HW.generateQuiz(['一', '一', '二', '三', '없음'], 10, Math.random).length, 0, '중복/잘못된 글자 제외 후 4자 미만이면 없음');
  const ALL = HW.HANJA_ORDER.slice();
  const sets = [['一', '二', '三', '四'], ['日', '月', '火', '水', '木', '金', '土'], ALL.slice(20, 35), HW.GRADE_MAP.g7.chars.slice(), ALL];
  let allIn = true, valid = true, types = new Set(), bad = '';
  const no = (m) => { valid = false; if (!bad) bad = m; };
  sets.forEach((learned, si) => {
    for (let seed = 1; seed <= 120; seed++) {
      const qs = HW.generateQuiz(learned, 10, HW.mulberry32(seed * 31 + si));
      if (qs.length !== 10) no('len');
      qs.forEach(q => {
        types.add(q.type);
        if (!learned.includes(q.target)) { allIn = false; bad = bad || ('target ' + q.target); }
        if (typeof q.hint !== 'string' || !q.ask) no('hint/ask ' + q.type);
        if (q.type === 'build') {
          if (![...q.answerSeq, ...q.tiles].every(c => learned.includes(c))) { allIn = false; bad = bad || ('build ' + q.tiles.join('')); }
          const rest = q.tiles.slice();
          const has = q.answerSeq.every(c => { const i = rest.indexOf(c); if (i < 0) return false; rest.splice(i, 1); return true; });
          const word = q.answerSeq.join(''), rev = q.answerSeq.slice().reverse();
          if (!has || !q.answerSeq.includes(q.target)) no('build tiles ' + J(q));
          if (!HW.HANJA_MAP[q.target].words.some(w => w.w === word && w.r === q.prompt)) no('build word ' + word);
          if (!HW.checkAnswer(q, q.answerSeq.slice()) || (rev.join('') !== word && HW.checkAnswer(q, rev))) no('build check ' + word);
        } else if (q.type === 'match') {
          const cs = q.pairs.map(x => x.char);
          if (q.pairs.length !== 4 || new Set(cs).size !== 4 || !cs.includes(q.target)) no('match pairs ' + J(q.pairs));
          if (!cs.every(c => learned.includes(c))) { allIn = false; bad = bad || ('match ' + cs.join('')); }
          if (!q.pairs.every(x => x.label === HW.hunum(x.char)) || q.right.slice().sort().join() !== q.pairs.map(x => x.label).sort().join()) no('match labels');
          if (!HW.checkAnswer(q, { mistakes: 0 }) || HW.checkAnswer(q, { mistakes: 1 })) no('match check');
        } else {
          const labels = q.options.map(o => o.label), n = q.options.length;
          if (q.type === 'find' ? (n < 2 || n > 4) : n !== 4) no('opt count ' + q.type + ' ' + n);
          if (new Set(labels).size !== n || q.answer < 0 || q.answer >= n || q.options[q.answer].char !== q.target) no('opt ' + J(q).slice(0, 150));
          if (!HW.checkAnswer(q, q.answer) || HW.checkAnswer(q, (q.answer + 1) % n) || HW.checkAnswer(q, null)) no('check ' + q.type);
          if (q.type === 'find') {
            if (!q.prompt.includes(q.word) || !q.word.includes(q.target) || q.options.some(o => !q.word.includes(o.char)) || q.prompt.includes(q.word + ')')) no('find ' + q.prompt);
          } else q.options.forEach(o => { if (!learned.includes(o.char)) { allIn = false; bad = bad || (q.type + ' ' + o.char); } });
          if (q.type === 's2w' && q.prompt.includes(labels[q.answer])) no('정답 노출 ' + q.prompt);
          if (q.type === 'blank') {
            const m = q.prompt.match(/\(([^)]*□[^)]*)\)/);
            if (!m) no('blank □ ' + q.prompt);
            else {
              const word = m[1].split('□').join(q.target);
              if (!HW.HANJA_MAP[q.target].sents.some(s => s.includes('(' + word + ')'))) no('blank word ' + word);
              if (q.options.some((o, i) => i !== q.answer && word.includes(o.char))) no('blank 보기가 낱말 글자와 겹침 ' + word);
            }
          }
          if (q.type === 'w2r' && !HW.HANJA_MAP[q.target].words.some(w => w.w === q.prompt && w.r === labels[q.answer])) no('w2r ' + q.prompt);
          if (q.type === 'h2m' && labels[q.answer] !== HW.hunum(q.target)) no('h2m');
          if (q.type === 'm2h' && q.prompt !== HW.hunum(q.target)) no('m2h');
        }
      });
    }
  });
  ok(allIn, '문제/보기 한자가 모두 배운 범위 안 (문장 속 찾기 보기는 그 낱말의 글자) ' + bad);
  ok(valid, '문제 형식(보기, 정답 위치, 채점, 예문/조립/연결) ' + bad.slice(0, 160));
  eq([...types].sort().join(), HW.QUIZ_TYPES.slice().sort().join(), '8가지 문제 유형 모두 출제');
  ok(['find', 'blank', 'build', 'match'].every(t => HW.QUIZ_TYPES.includes(t)), '예문 중심 유형: 문장 속 찾기·빈칸·단어 조립·뜻 연결');
  const learnedOnly = ['一', '二', '三', '四'];
  ok(HW.generateQuiz(learnedOnly, 8, HW.mulberry32(3)).every(q => learnedOnly.includes(q.target)), '4자 학습 시 그 4자에서만');
  ok(HW.generateQuiz(ALL, 30, HW.mulberry32(5), { types: HW.FAST_TYPES }).every(q => HW.FAST_TYPES.includes(q.type)), '유형 제한 옵션');
  const fq = HW.generateQuiz(ALL, 8, HW.mulberry32(9), { focus: ['水', '火', '없음'] });
  ok(fq[0].target === '水' && fq[1].target === '火', '복습 우선(focus) 한자가 먼저 출제');
  eq(HW.generateQuiz(ALL, 999, HW.mulberry32(1)).length, 60, '한 번에 최대 60문제');
  ok(HW.checkAnswer({ type: 'read' }) && !HW.checkAnswer(null, 0), '소리 내어 읽기는 항상 통과, 빈 문제는 오답');
}

/* ------------------------------------------------------------------ */
section('8. 프로필 분리 / 공유 / 병합');
{
  const d = HW.createDefaultData(), day = D('2026-12-10');
  HW.learnChar(d, 'hajun', '一', day);
  HW.recordQuiz(d, 'hajun', { correct: 5, total: 5 }, day);
  const g = d.profiles.hagun;
  ok(g.xp === 0 && g.coins === 0 && !Object.keys(g.learned).length && g.updatedAt === 0, '하준 활동이 하건 데이터에 영향 없음');
  ok(d.profiles.hajun.xp > 0, '하준 데이터 반영');
  eq(HW.collection(g).owned, 0, '하건 카드 0장 (카드 분리)');
  d.profiles.hajun.coins = 10; HW.openPacks(d, 'hajun', 1, HW.mulberry32(1), day);
  eq(Object.keys(g.cards).length, 0, '하준 팩 열기 후 하건 카드 변화 없음');
  ok(Object.keys(d.profiles).sort().join() === 'hagun,hajun', '두 프로필이 한 데이터에 저장');
  const json = JSON.stringify(d), back = HW.normalizeData(json);
  eq(JSON.stringify(back), json, 'JSON 왕복 보존');
  ['xp', 'coins', 'learned', 'cards', 'streak', 'srs', 'weeks', 'medals', 'inbox', 'costume'].forEach(k => ok(k in back.profiles.hajun && k in back.profiles.hagun, '프로필 필드 ' + k));
  const A = HW.createDefaultData(), B = HW.createDefaultData();
  HW.learnChar(A, 'hajun', '一', D('2026-12-10'));
  HW.learnChar(B, 'hajun', '二', D('2026-12-09'));
  HW.learnChar(B, 'hagun', '三', D('2026-12-11'));
  const M = HW.mergeData(A, B);
  ok(M.profiles.hajun.learned['一'] && M.profiles.hajun.learned['二'], '병합: 하준 배운 한자는 두 기기 합집합 (덮어쓰지 않음)');
  ok(M.profiles.hagun.learned['三'], '병합: 하건은 B의 기록 반영');
  eq(JSON.stringify(HW.mergeData(B, A)), JSON.stringify(M), '병합 순서 무관 (결정적)');
  eq(M.updatedAt, Math.max(A.updatedAt, B.updatedAt), '병합 updatedAt = 최대값');
  const T = HW.createDefaultData(), same = D('2026-12-12');
  HW.learnChar(T, 'hajun', '一', same); const u1 = T.profiles.hajun.updatedAt;
  HW.learnChar(T, 'hajun', '二', same);
  ok(T.profiles.hajun.updatedAt > u1, '같은 시각 연속 수정도 updatedAt 증가');
  ok(HW.normalizeData('{망가진 json').profiles.hajun.xp === 0, '손상 JSON → 기본 데이터');
  ok(HW.normalizeData(null).profiles.hagun, 'null → 기본 데이터');
  const dirty = HW.normalizeData({ profiles: { hajun: { xp: -5, coins: 'abc', learned: { '一': '2026-01-01', 'X': 1 }, cards: { c001: { n: 0 }, c999: { n: 1 }, s103: { n: 2 } }, writing: { '一': 99 },
    srs: { '一': { b: 99, due: 'x', ok: -1, bad: 2 }, 'X': { b: 1 } }, weeks: { 'bad': { xp: 1 }, '2026-12-07': { xp: 5, missions: -1 } },
    medals: { leagueGold: 'x', trophies: 2 }, costume: 'none', inbox: [{ msg: 'a'.repeat(200), coins: 999 }, 'junk'], art: { c001: 'javascript:alert(1)' }, speed: { 'nope': { best: 1 }, 'g8-u1': { best: 5000, runs: 2 } } } } });
  const dh = dirty.profiles.hajun;
  ok(dh.xp === 0 && dh.coins === 0, '음수/문자 숫자 정리');
  ok(dh.learned['一'] && !dh.learned['X'], '잘못된 한자 제거');
  ok(dh.cards.c001.n === 1 && !dh.cards.c999 && dh.cards.s103.n === 2, '잘못된 카드 제거, 장수 최소 1, 시즌 카드 유지');
  eq(dh.writing['一'], 3, '쓰기 별 최대 3');
  ok(dh.srs['一'].b === 6 && dh.srs['一'].due === '' && dh.srs['一'].bad === 2 && !dh.srs['X'], 'SRS 기록 정리');
  ok(!dh.weeks.bad && dh.weeks['2026-12-07'].missions === 0, '주간 기록 정리');
  ok(dh.medals.leagueGold === 0 && dh.medals.trophies === 2, '메달 정리');
  eq(dh.costume, 'basic', '모르는 의상 → 기본 옷');
  ok(dh.inbox.length === 1 && dh.inbox[0].msg.length === 80 && dh.inbox[0].coins === HW.ECON.cheerMax, '응원함 정리 (80자, 코인 최대 50)');
  ok(!dh.art.c001, '위험한 그림 URL 제거');
  ok(!dh.speed.nope && dh.speed['g8-u1'].best === 5000, '스피드런 기록 정리');
  ok(!JSON.stringify(d).includes('token'), '공유 데이터에 토큰 필드 없음');
}

/* ------------------------------------------------------------------ */
section('9. 협동 보스전');
{
  const d = HW.createDefaultData();
  let s = HW.bossState(d);
  ok(s.index === 0 && s.remaining === 200, '첫 보스 HP 200');
  d.profiles.hajun.bossDamage = 150; d.profiles.hagun.bossDamage = 60;
  s = HW.bossState(d);
  ok(s.defeated === 1 && s.damage === 10 && s.hp === 300, '형제 합산 210 → 첫 보스 처치, 둘째 보스 10 피해');
  eq(HW.bossClaimable(d, 'hajun'), 1, '하준 보상 1');
  const c = HW.claimBoss(d, 'hajun', D('2026-12-01'));
  ok(c.ok && c.coins === 20, '하준 보상 20코인');
  eq(HW.bossClaimable(d, 'hajun'), 0, '하준 중복 수령 불가');
  eq(HW.bossClaimable(d, 'hagun'), 1, '하건도 별도로 보상 가능');
  ok(HW.bossSVG(s).startsWith('<svg'), '보스 SVG');
}

/* ------------------------------------------------------------------ */
section('10. 쓰기 채점 / 획순 즉시 피드백');
{
  const W = 16, g = new Uint8Array(W * W), u = new Uint8Array(W * W), far = new Uint8Array(W * W);
  for (let i = 3; i < 13; i++) { g[8 * W + i] = 1; g[i * W + 8] = 1; }
  u.set(g);
  far[0] = far[1] = far[W] = 1;
  eq(HW.inkScore(u, g, W, W).stars, 3, '똑같이 쓰면 별 3');
  eq(HW.inkScore(new Uint8Array(W * W), g, W, W).stars, 0, '빈 판은 별 0');
  eq(HW.inkScore(far, g, W, W).stars, 0, '엉뚱한 곳 낙서는 별 0');
  const N = 48, box = new Uint8Array(N * N), top = new Uint8Array(N * N);
  for (let i = 10; i <= 38; i++) { box[10 * N + i] = box[38 * N + i] = box[i * N + 10] = box[i * N + 38] = 1; top[10 * N + i] = 1; }
  const part = HW.inkScore(top, box, N, N).stars;
  ok(part >= 1 && part < 3, '일부만 쓰면 별 1~2 (실제 ' + part + ')');
  // 획순
  let selfOK = true, selfBad = '';
  Object.keys(HW.STROKES).forEach(c => HW.STROKES[c].forEach((st, i) => { if (!HW.checkStroke(st, st).ok) { selfOK = false; selfBad = c + i; } }));
  ok(selfOK, '획순 데이터 그대로 그으면 모두 통과 ' + selfBad);
  const one = HW.STROKES['一'][0];
  ok(HW.checkStroke(one.map(p => ({ x: p.x, y: p.y + 8 })), one).ok, '조금 비뚤어도 통과 (허용 오차)');
  const wobble = []; for (let i = 0; i <= 10; i++) wobble.push({ x: 12 + i * 7.6, y: 50 + (i % 2 ? 4 : -4) });
  ok(HW.checkStroke(wobble, one).ok, '삐뚤빼뚤한 선도 통과');
  eq(HW.checkStroke(one.slice().reverse(), one).reason, 'reverse', '거꾸로 그으면 "거꾸로" 피드백');
  eq(HW.checkStroke([{ x: 50, y: 10 }, { x: 88, y: 50 }], one).reason, 'start', '시작점이 다르면 "시작" 피드백');
  eq(HW.checkStroke([{ x: 12, y: 50 }, { x: 50, y: 90 }], one).reason, 'end', '끝점이 다르면 "끝" 피드백');
  const six = HW.STROKES['六'][0];
  eq(HW.checkStroke(six.slice().reverse(), six).reason, 'dir', '짧은 획을 반대로 그으면 "방향" 피드백');
  eq(HW.checkStroke([], one).reason, 'empty', '빈 획');
  ok(HW.strokeStars(0) === 3 && HW.strokeStars(2) === 2 && HW.strokeStars(5) === 1, '획순 실수 수 → 별');
  const ten = HW.STROKES['十'];
  ok(!HW.checkStroke(ten[1], ten[0]).ok, '十: 세로획을 먼저 그으면 1획째 오답 (획순 확인)');
}

/* ------------------------------------------------------------------ */
section('11. 간격 반복(SRS) / 틀린 한자 재등장 / 5분 학습');
{
  const d = HW.createDefaultData(), p = d.profiles.hajun;
  ['一', '二', '三', '四', '五'].forEach(c => HW.learnChar(d, 'hajun', c, D('2026-12-07')));
  eq(p.srs['一'].due, '2026-12-08', '배운 다음 날 첫 복습');
  eq(HW.srsDue(p, '2026-12-07').length, 0, '배운 날에는 복습 없음');
  ok(HW.srsDue(p, '2026-12-08').includes('一'), '다음 날 복습 등장');
  HW.srsAnswer(p, '一', true, '2026-12-08');
  ok(p.srs['一'].b === 2 && p.srs['一'].due === '2026-12-10', '맞히면 다음 상자 (2일 뒤)');
  HW.srsAnswer(p, '一', true, '2026-12-09');
  eq(p.srs['一'].b, 2, '기한 전 반복은 상자를 올리지 않음');
  HW.srsAnswer(p, '一', false, '2026-12-09');
  ok(p.srs['一'].b === 1 && p.srs['一'].due === '2026-12-09' && p.srs['一'].bad === 1, '틀리면 상자 1, 오늘 다시');
  ok(HW.srsDue(p, '2026-12-09').includes('一'), '틀린 한자는 오늘 다시 등장');
  ok(HW.srsAnswer(p, '九', true, '2026-12-09') === null && HW.srsAnswer(p, '一', true, 'x') === null, '안 배운 한자/잘못된 날짜 무시');
  const q = HW.createDefaultData(), qp = q.profiles.hagun;
  HW.learnChar(q, 'hagun', '一', D('2026-01-01'));
  let day = '2026-01-02', last = day;
  for (let i = 0; i < 10; i++) { last = day; HW.srsAnswer(qp, '一', true, day); day = qp.srs['一'].due; }
  ok(qp.srs['一'].b === HW.SRS_DAYS.length - 1 && qp.srs['一'].due === HW.addDays(last, 30), '상자 최대 6, 마지막 간격 30일');
  eq(HW.SRS_DAYS.slice(1).join(), '1,2,4,7,15,30', '복습 간격 1·2·4·7·15·30일');
  HW.srsAnswer(p, '二', false, '2026-12-09'); HW.srsAnswer(p, '二', false, '2026-12-09');
  HW.recordQuiz(d, 'hajun', { correct: 4, total: 5, answers: [{ ch: '三', ok: false }, { ch: '四', ok: true }, { ch: '없음', ok: false }] }, D('2026-12-09'));
  eq(p.srs['三'].bad, 1, '퀴즈 결과가 SRS에 반영');
  const w = HW.weakChars(p, 5);
  ok(w.length === 3 && w[0].ch === '二' && w[0].bad === 2, '약한 한자: 많이 틀린 순');
  const due = HW.srsDue(p, '2026-12-09');
  const ss = HW.buildSession(p, '2026-12-09', HW.mulberry32(4));
  eq(ss.length, HW.ECON.sessionQuestions + 1, '5분 학습: 문제 8개 + 소리 내어 읽기 1개');
  eq(ss.filter(x => x.type === 'read').length, 1, '소리 내어 읽기 1장');
  ok(ss[3].type === 'read' && HW.findSentWord(ss[3].prompt, ss[3].target), '읽기 단계는 예문');
  ok(ss.filter(x => x.type !== 'read').slice(0, due.length).every(x => due.includes(x.target)), '복습 기한·틀린 한자가 먼저');
  ok(ss.filter(x => x.type !== 'read').some(x => x.target === '二'), '틀린 한자가 다시 출제');
  eq(HW.buildSession(HW.createDefaultData().profiles.hajun, '2026-12-09').length, 0, '4자 미만이면 5분 학습 없음');
  eq(HW.ECON.sessionMs, 300000, '5분 제한');
}

/* ------------------------------------------------------------------ */
section('12. 미니게임 (낚시 · 카드 뒤집기 · 시간 도전)');
{
  eq(HW.gameRound(['一', '二', '三'], Math.random), null, '3자 이하면 게임 없음');
  const pool = HW.HANJA_ORDER.slice(0, 10);
  let gOK = true;
  for (let s = 1; s < 50; s++) {
    const r = HW.gameRound(pool, HW.mulberry32(s), 5);
    if (r.options.length !== 5 || new Set(r.options).size !== 5 || !r.options.includes(r.target) || r.prompt !== HW.hunum(r.target) || !r.options.every(c => pool.includes(c))) gOK = false;
  }
  ok(gOK, '낚시: 물고기 5마리 중 정답 1, 배운 한자에서만');
  const deck = HW.memoryDeck(pool, HW.mulberry32(2), 6);
  eq(deck.length, 12, '카드 뒤집기 12장(6쌍)');
  ok([0, 1, 2, 3, 4, 5].every(i => { const pr = deck.filter(x => x.pair === i); return pr.length === 2 && pr.some(x => x.kind === 'h' && x.label === x.char) && pr.some(x => x.kind === 'm' && x.label === HW.hunum(x.char)); }), '한자 ↔ 훈음 짝');
  eq(new Set(deck.map(x => x.id)).size, 12, '카드 id 고유');
  eq(HW.memoryDeck(['一', '二'], Math.random).length, 0, '2자로는 카드 뒤집기 없음');
  const d = HW.createDefaultData(), day = D('2026-12-07'), p = d.profiles.hajun;
  ok(!HW.recordGame(d, 'hajun', 'nope', 3, day).ok, '없는 게임 거부');
  let r = HW.recordGame(d, 'hajun', 'fishing', 8, day);
  ok(r.ok && r.coins === 4 && !r.newRecord && r.best === 8, '첫 기록: 코인 4, 기록 경신 보너스 없음');
  r = HW.recordGame(d, 'hajun', 'fishing', 9, day);
  ok(r.newRecord && r.recordBonus === 5 && r.coins === 10 && r.prevBest === 8, '개인 기록 경신 +5');
  r = HW.recordGame(d, 'hajun', 'fishing', 20, day);
  eq(r.coins, 6 + 5, '하루 상한까지 + 기록 보너스');
  eq(p.daily.gameCoins, HW.ECON.gameDailyCap, '게임 코인 하루 상한 15');
  r = HW.recordGame(d, 'hajun', 'fishing', 2, day);
  ok(r.coins === 0 && r.xp === 4, '상한 후 코인 0, XP는 계속');
  ok(p.best.fishing === 20 && p.stats.games === 4, '최고 기록/게임 수');
  HW.recordGame(d, 'hajun', 'memory', 7, day); HW.recordGame(d, 'hajun', 'timeattack', 12, day);
  ok(p.best.memory === 7 && p.best.timeattack === 12 && !d.profiles.hagun.best.fishing, '게임별 기록, 형제와 분리');
}

/* ------------------------------------------------------------------ */
section('13. 6자 단원 스피드런');
{
  ['g8', 'g7_2', 'g7'].forEach(g => {
    const us = HW.UNITS.filter(u => u.grade === g), all = new Set();
    us.forEach(u => u.chars.forEach(c => all.add(c)));
    ok(us.length === 9 && us.every(u => u.chars.length === 6 && new Set(u.chars).size === 6 && u.chars.every(c => HW.HANJA_MAP[c].grade === g)), g + ' 6자 단원 9개');
    eq(all.size, 50, g + ' 단원이 50자를 모두 덮음');
  });
  eq(new Set(HW.UNITS.map(u => u.id)).size, HW.UNITS.length, '단원 id 고유');
  const d = HW.createDefaultData(), p = d.profiles.hajun, U = HW.UNIT_MAP['g8-u1'], day = D('2026-12-07');
  ok(!HW.unitReady(p, 'g8-u1'), '단원 한자를 다 배우기 전엔 잠김');
  U.chars.forEach(c => HW.learnChar(d, 'hajun', c, day));
  ok(HW.unitReady(p, 'g8-u1') && !HW.unitReady(p, 'g8-u2'), '6자 배우면 열림');
  const qs = HW.speedrunQuiz('g8-u1', HW.mulberry32(3));
  ok(qs.length === 12 && qs.every(q => U.chars.includes(q.target) && HW.FAST_TYPES.includes(q.type) && q.options.every(o => U.chars.includes(o.char))), '스피드런 12문제, 단원 6자에서만, 빠른 유형');
  ok(!HW.recordSpeedrun(d, 'hajun', 'nope', { correct: 1, total: 1, ms: 1 }, day).ok && !HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 1, total: 1, ms: 0 }, day).ok, '잘못된 기록 거부');
  let r = HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 11, total: 12, ms: 40000 }, day);
  ok(!r.perfect && r.perfectBonus === 0 && r.best === 0 && r.coins === 3, '100%가 아니면 기록 없음, 기본 3코인');
  r = HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 12, total: 12, ms: 50000 }, day);
  ok(r.perfect && r.perfectBonus === 10 && r.best === 50000 && !r.newRecord && r.coins === 13, '100% 정답 → 보너스 +10, 기록 50초');
  r = HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 12, total: 12, ms: 45000 }, day);
  ok(r.newRecord && r.best === 45000 && r.coins === 18, '더 빠르면 기록 경신 +5');
  r = HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 12, total: 12, ms: 60000 }, day);
  ok(r.best === 45000 && r.coins === 6, '느리면 기록 유지, 하루 상한까지만 코인');
  eq(p.daily.speedCoins, HW.ECON.speedDailyCap, '스피드런 코인 하루 상한 40');
  r = HW.recordSpeedrun(d, 'hagun', 'g8-u1', { correct: 12, total: 12, ms: 40000 }, day);
  ok(r.sibling === 45000 && r.beatSibling, '하건: 형 기록(45초)과 비교 → 더 빠름');
  eq(J(HW.speedBoard(d, 'g8-u1')), J({ hajun: 45000, hagun: 40000 }), '형제 기록판');
}

/* ------------------------------------------------------------------ */
section('14. 오늘의 대결 3분 (같은 문제 · 첫 판만 · 메달 조각)');
{
  const d = HW.createDefaultData(), chars = HW.HANJA_ORDER.slice(0, 8);
  ['hajun', 'hagun'].forEach(pid => chars.forEach(c => HW.learnChar(d, pid, c, D('2026-12-06'))));
  HW.learnChar(d, 'hagun', HW.HANJA_ORDER[8], D('2026-12-06'));
  ok(!HW.duelInfo(d, D('2026-12-06')).ready, '오늘 배운 한자는 오늘 대결에 안 나옴');
  const info = HW.duelInfo(d, D('2026-12-07'));
  ok(info.ready && info.pool.join('') === chars.join(''), '어제까지 둘 다 배운 한자 8자가 범위');
  const qa = HW.duelQuestions(d, new Date('2026-12-07T08:00:00')), qb = HW.duelQuestions(d, new Date('2026-12-07T20:00:00'));
  ok(qa.length === HW.ECON.duelQuestions && J(qa) === J(qb), '형제 모두 똑같은 문제 (같은 날 언제 풀어도)');
  ok(qa.every(q => chars.includes(q.target) && HW.FAST_TYPES.includes(q.type)), '대결 문제는 공통 범위 + 빠른 유형');
  ok(J(HW.duelQuestions(d, D('2026-12-08'))) !== J(qa), '날마다 다른 문제');
  let r = HW.recordDuel(d, 'hajun', { correct: 10, total: 12, ms: 180000 }, D('2026-12-07'));
  ok(r.ok && !r.practice && r.coins === 3, '첫 판 기록 + 참가 3코인');
  r = HW.recordDuel(d, 'hajun', { correct: 30, total: 30, ms: 100000 }, D('2026-12-07'));
  ok(r.practice && r.coins === 0 && d.profiles.hajun.duels['2026-12-07'].c === 10, '두 번째 판은 연습 (기록 안 바뀜)');
  eq(HW.duelResult(d, '2026-12-07'), null, '형제가 아직 안 했으면 결과 없음');
  eq(HW.duelClaimable(d, 'hajun', D('2026-12-07')).length, 0, '결과 전엔 조각 수령 불가');
  HW.recordDuel(d, 'hagun', { correct: 9, total: 11, ms: 180000 }, D('2026-12-07'));
  const res = HW.duelResult(d, '2026-12-07');
  ok(res.winner === 'hagun' && res.scores.hagun === 10.8 && res.scores.hajun === 10, '동생 핸디캡 ×1.2 (9개 → 10.8점) 승리');
  d.profiles.hagun.medals.pieces = 9;
  let c = HW.claimDuels(d, 'hagun', D('2026-12-07'));
  ok(c.ok && c.pieces === 3 && c.trophies === 1 && c.coins === 20 && d.profiles.hagun.medals.pieces === 2, '승리 조각 3 → 10개 모이면 트로피 + 20코인');
  c = HW.claimDuels(d, 'hajun', D('2026-12-07'));
  ok(c.ok && c.pieces === 1, '져도 조각 1');
  ok(!HW.claimDuels(d, 'hajun', D('2026-12-07')).ok, '중복 수령 불가');
  r = HW.recordDuel(d, 'hajun', { correct: 15, total: 15, ms: 180000 }, D('2026-12-08'));
  ok(r.newRecord && r.coins === 8, '개인 최고 기록 경신 → +5 보너스 (지더라도 보상)');
  eq(HW.duelClaimable(d, 'hajun', D('2026-12-08')).length, 0, '혼자 한 날은 그날엔 대기');
  c = HW.claimDuels(d, 'hajun', D('2026-12-09'));
  ok(c.ok && c.days[0].solo && c.pieces === 1, '다음 날 혼자 참가 조각 1');
}

/* ------------------------------------------------------------------ */
section('15. 형제 경시대회 (같은 세트 · 메달 · 포인트 · 기록)');
{
  const d = HW.createDefaultData(), chars = HW.HANJA_ORDER.slice(0, 6), now = D('2026-12-08');
  ['hajun', 'hagun'].forEach(pid => chars.forEach(c => HW.learnChar(d, pid, c, D('2026-12-01'))));
  eq(HW.weekKey('2026-12-08'), '2026-12-07', '주 키 = 월요일');
  ok(HW.weekKey('2026-12-13') === '2026-12-07' && HW.weekKey('2026-12-14') === '2026-12-14' && HW.weekKey('2027-01-01') === '2026-12-28', '주 경계 (일요일/월요일/연도)');
  /* D()는 테스트 realm의 Date, HW는 vm realm — instanceof 실패로 '오늘'로 떨어지면 안 됨 */
  ok(HW.weekKey(D('2026-12-10')) === '2026-12-07' && HW.weekKey(D('2026-12-13')) === '2026-12-07' && HW.weekKey(D('2026-12-14')) === '2026-12-14', '주 키: 다른 realm의 Date 객체도 그 날짜 기준');
  const info = HW.contestInfo(d, now);
  ok(info.ready && info.id === 'K2026-12-07' && info.pool.join('') === chars.join(''), '이번 주 경시대회 범위 = 둘 다 배운 한자');
  const qs = HW.contestQuestions(info.pool, info.id);
  ok(qs.length === 15 && J(qs) === J(HW.contestQuestions(info.pool.slice(), info.id)) && qs.every(q => HW.OPTION_TYPES.includes(q.type)), '같은 문제 세트 15문제');
  let r = HW.recordContest(d, 'hajun', { id: info.id, pool: info.pool, correct: 12, total: 15, ms: 100000 }, now);
  ok(r.ok && !r.practice && r.coins === 5, '참가 포인트 +5');
  ['hajun', 'hagun'].forEach(pid => HW.HANJA_ORDER.slice(6, 8).forEach(c => HW.learnChar(d, pid, c, D('2026-12-08'))));
  eq(HW.contestInfo(d, D('2026-12-09')).pool.join(''), chars.join(''), '먼저 시작한 사람의 범위로 세트 고정 (순차 응시)');
  r = HW.recordContest(d, 'hajun', { id: info.id, pool: info.pool, correct: 15, total: 15, ms: 50000 }, now);
  ok(r.practice && d.profiles.hajun.contests[info.id].c === 12, '두 번째는 연습');
  eq(HW.contestResult(d, info.id), null, '한 명만 하면 결과 없음');
  HW.recordContest(d, 'hagun', { id: info.id, pool: info.pool, correct: 10, total: 15, ms: 90000 }, D('2026-12-10'));
  const res = HW.contestResult(d, info.id);
  ok(res.scores.hajun === 80 && res.scores.hagun === 80 && res.winner === 'hagun', '핸디캡 후 동점 → 더 빨리 푼 하건 승리');
  ok(res.medals.hagun === 'gold' && res.medals.hajun === 'silver', '금/은 메달');
  let c = HW.claimContests(d, 'hajun', now);
  ok(c.ok && c.coins === 15 && d.profiles.hajun.medals.contestSilver === 1, '은메달 +15');
  c = HW.claimContests(d, 'hagun', now);
  ok(c.ok && c.coins === 30 && d.profiles.hagun.medals.contestGold === 1, '금메달 +30');
  ok(!HW.claimContests(d, 'hagun', now).ok, '중복 수령 불가');
  const h = HW.contestHistory(d);
  ok(h.length === 1 && h[0].week === '2026-12-07' && h[0].result.winner === 'hagun', '경시대회 기록(히스토리)');
  eq(HW.contestId(D('2026-12-15')), 'K2026-12-14', '다음 주는 새 경시대회');
}

/* ------------------------------------------------------------------ */
section('16. 주간 형제 리그 (금·은·함께상 · 보너스 코인)');
{
  const t = HW.createDefaultData();
  HW.learnChar(t, 'hajun', '一', D('2026-12-09'));
  eq(t.profiles.hajun.weeks['2026-12-07'].xp, 10, '활동 XP가 이번 주 리그에 쌓임');
  const d = HW.createDefaultData(), W = '2026-12-07', W2 = '2026-12-14';
  d.profiles.hajun.weeks[W] = { xp: 100, missions: 3, qc: 8, qt: 10 };
  d.profiles.hagun.weeks[W] = { xp: 90, missions: 3, qc: 5, qt: 10 };
  const st = HW.leagueStanding(d, W);
  ok(st.base.hajun === 200 && st.base.hagun === 175 && st.scores.hagun === 210, '점수 = XP + 미션×20 + 정확도×50, 동생 ×1.2');
  ok(st.leader === 'hagun' && st.medals.hagun === 'gold' && st.medals.hajun === 'silver' && st.together, '금/은 + 함께상(둘 다 미션 3회)');
  eq(HW.leagueClaimable(d, 'hajun', D('2026-12-10')).length, 0, '주가 끝나기 전엔 수령 불가');
  eq(HW.leagueClaimable(d, 'hajun', D('2026-12-14')).join(), W, '주가 끝나면 수령 가능');
  let c = HW.claimLeague(d, 'hajun', D('2026-12-14'));
  const w0 = c.weeks[0];
  ok(c.ok && w0.medal === 'silver' && w0.together && w0.coins === 25 + 20, '은메달 25 + 함께상 20');
  ok(w0.card && HW.SEASON_CARDS.some(x => x.id === w0.card.id) && d.profiles.hajun.cards[w0.card.id], '함께상 → 시즌 카드');
  ok(d.profiles.hajun.medals.leagueSilver === 1 && d.profiles.hajun.medals.together === 1, '메달 기록');
  ok(!HW.claimLeague(d, 'hajun', D('2026-12-14')).ok, '중복 수령 불가');
  c = HW.claimLeague(d, 'hagun', D('2026-12-14'));
  ok(c.ok && c.weeks[0].medal === 'gold' && c.coins === 40 + 20 && d.profiles.hagun.best.week === 175, '금메달 40 + 함께상 20, 주간 최고 기록 저장');
  d.profiles.hagun.weeks[W2] = { xp: 300, missions: 0, qc: 0, qt: 0 };
  c = HW.claimLeague(d, 'hagun', D('2026-12-21'));
  ok(c.ok && c.weeks[0].week === W2 && !c.weeks[0].together && c.weeks[0].newRecord && c.coins === 40 + 10, '혼자 한 주: 금 40 + 개인 최고 기록 +10');
  eq(HW.leagueClaimable(d, 'hajun', D('2026-12-21')).length, 0, '활동 없는 주는 메달 없음');
}

/* ------------------------------------------------------------------ */
section('17. 협동 퀴즈 (번갈아 답하기 · 듀오 카드)');
{
  const d = HW.createDefaultData(), day = D('2026-12-07');
  const A = HW.HANJA_ORDER.slice(0, 6), B = HW.HANJA_ORDER.slice(10, 16);
  A.forEach(c => HW.learnChar(d, 'hajun', c, D('2026-12-06')));
  eq(HW.coopQuestions(d, Math.random).length, 0, '둘 중 한 명이 4자 미만이면 협동 퀴즈 없음');
  B.forEach(c => HW.learnChar(d, 'hagun', c, D('2026-12-06')));
  const qs = HW.coopQuestions(d, HW.mulberry32(5));
  ok(qs.length === 10 && qs.every((q, i) => q.player === (i % 2 ? 'hagun' : 'hajun')), '하준 → 하건 → … 번갈아 10문제');
  ok(qs.every(q => (q.player === 'hajun' ? A : B).includes(q.target) && HW.OPTION_TYPES.includes(q.type)), '각자 배운 한자에서 출제');
  let r = HW.recordCoop(d, { hajun: { c: 4, n: 5, answers: [{ ch: A[0], ok: false }] }, hagun: { c: 3, n: 5 } }, HW.mulberry32(1), day);
  ok(r.win && r.damage === 70, '정답 7개 × 10 = 보스 체력 70 처치');
  ['hajun', 'hagun'].forEach(pid => {
    const pl = r.players[pid], card = pl.card && HW.CARD_MAP[pl.card.id];
    ok(pl.coins === 10 && card && card.owner === 'duo' && d.profiles[pid].cards[card.id], pid + ' 듀오 카드 + 10코인');
  });
  ok(d.profiles.hajun.srs[A[0]].bad === 1 && d.profiles.hajun.stats.coopWins === 1, '협동 결과도 SRS/통계 반영');
  r = HW.recordCoop(d, { hajun: { c: 5, n: 5 }, hagun: { c: 5, n: 5 } }, HW.mulberry32(2), day);
  ok(r.win && r.players.hajun.coins === 0 && !r.players.hajun.card, '협동 보상은 하루 1번');
  r = HW.recordCoop(d, { hajun: { c: 1, n: 5 }, hagun: { c: 1, n: 5 } }, HW.mulberry32(3), D('2026-12-08'));
  ok(!r.win && r.players.hagun.coins === 0, '체력을 못 깎으면 보상 없음');
  r = HW.recordCoop(d, { hajun: { c: 4, n: 5 }, hagun: { c: 4, n: 5 } }, HW.mulberry32(4), D('2026-12-08'));
  ok(r.win && r.players.hagun.coins === 10, '같은 날 다시 성공하면 보상');
}

/* ------------------------------------------------------------------ */
section('18. 부모 보기 (읽기 전용) / 응원 메시지 · 보너스 코인');
{
  const d = HW.createDefaultData(), day = D('2026-12-09');
  ['一', '二', '三', '四', '五'].forEach(c => HW.learnChar(d, 'hajun', c, day));
  HW.recordQuiz(d, 'hajun', { correct: 3, total: 5, answers: [{ ch: '二', ok: false }, { ch: '二', ok: false }, { ch: '五', ok: false }] }, day);
  const before = J(d);
  const s = HW.parentSummary(d, 'hajun', day), s2 = HW.parentSummary(d, 'hagun', day);
  eq(J(d), before, '부모 요약은 데이터를 바꾸지 않음');
  ok(s.learned === 5 && s.grade.id === 'g8' && s.accuracy === 60 && s.weak[0].ch === '二' && s.mission && s.mission.steps >= 1, '부모 요약: 진도/정확도/약한 한자/미션');
  ok(s2.learned === 0 && s2.weak.length === 0 && s2.mission === null, '하건 요약 분리');
  const coins0 = d.profiles.hajun.coins;
  let r = HW.sendCheer(d, 'hajun', '  오늘도   잘했어!  ', 999, '엄마', D('2026-12-09T20:00:00'));
  ok(r.ok && r.message.msg === '오늘도 잘했어!' && r.message.coins === 50 && r.message.from === '엄마', '응원 메시지 정리, 보너스 최대 50');
  eq(d.profiles.hajun.coins, coins0 + 50, '보너스 코인 지급');
  ok(!HW.sendCheer(d, 'hajun', '   ', 0, '엄마').ok, '빈 응원은 거부');
  eq(HW.sendCheer(d, 'hajun', 'ㅋ'.repeat(120), 0, '아빠').message.msg.length, 80, '메시지 80자 제한');
  for (let i = 0; i < 25; i++) HW.sendCheer(d, 'hajun', '응원 ' + i, 0, '아빠');
  eq(d.profiles.hajun.inbox.length, 20, '응원함 최근 20개');
  eq(d.profiles.hagun.inbox.length, 0, '형제 응원함 분리');
  eq(HW.readInbox(d, 'hajun', day), 20, '읽음 처리');
  eq(HW.readInbox(d, 'hajun', day), 0, '두 번 읽어도 0');
}

/* ------------------------------------------------------------------ */
section('19. 시즌 · 의상 · 아이 그림 카드');
{
  const d = HW.createDefaultData(), p = d.profiles.hajun;
  ok(HW.costumeOK(p, 'basic', '2026-12-27') && !HW.costumeOK(p, 'explorer', '2026-12-27'), '레벨 미달 의상 잠김');
  ok(HW.costumeOK(p, 'winter', '2026-12-27') && !HW.costumeOK(p, 'winter', '2027-03-01'), '시즌 의상은 시즌 동안만');
  ok(!HW.setCostume(d, 'hajun', 'hero', D('2026-12-27')) && p.costume === 'basic', '잠긴 의상 거부');
  p.xp = 5000;
  ok(HW.setCostume(d, 'hajun', 'hero', D('2026-12-27')) && p.costume === 'hero', 'Lv.8 이상 영웅 망토');
  ok(!HW.setCostume(d, 'hajun', 'nope'), '없는 의상 거부');
  eq(HW.activeSeasons('2026-12-26').map(s => s.id).join(), '2026-winter', '12/26까지는 겨울 시즌만');
  eq(HW.activeSeasons('2026-12-27').map(s => s.id).join(), '2026-winter,2027-space', '12/27부터 겨울 + 우주 기사단 시즌');
  eq(HW.activeSeasons('2027-03-15').map(s => s.id).join(), '2027-space', '3월에는 우주 기사단 시즌만');
  const url = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  ok(HW.isArtUrl(url) && HW.isArtUrl('data:image/png;base64,iVBORw0KGgo='), '그림 data URL 허용');
  ok(!HW.isArtUrl('javascript:alert(1)') && !HW.isArtUrl('data:image/svg+xml;base64,PHN2Zz4=') && !HW.isArtUrl('data:image/png;base64,' + 'A'.repeat(200001)) && !HW.isArtUrl('https://x.y/a.png'), 'SVG/외부 URL/너무 큰 그림 거부');
  ok(HW.setCardArt(d, 'hagun', 's103', url) && HW.cardArtUrl(d, 's103') === url, '시즌 카드 그림을 아이 그림으로');
  ok(!HW.setCardArt(d, 'hagun', 'zzz', url) && !HW.setCardArt(d, 'hagun', 's104', 'javascript:x'), '잘못된 카드/URL 거부');
  const art = HW.cardArt(HW.ALL_CARD_MAP.s103, HW.cardArtUrl(d, 's103'));
  ok(art.includes('<image href="' + url + '"') && art.startsWith('<svg'), '카드 그림을 SVG image로 표시');
  ok(!HW.cardArt(HW.ALL_CARD_MAP.s103, 'javascript:x').includes('<image'), '위험한 URL은 기본 그림');
  ok(HW.setCardArt(d, 'hagun', 's103', null) && HW.cardArtUrl(d, 's103') === null, '원래 그림으로');
  const g = HW.createDefaultData(); const sc = HW.grantSeasonCard(g.profiles.hajun, 1, D('2026-12-20'));
  ok(sc && HW.ALL_CARD_MAP[sc.id].season === '2026-winter', '시즌 카드 지급');
}

/* ------------------------------------------------------------------ */
section('20. 모든 활동 후 JSON 왕복 / 병합');
{
  const d = HW.createDefaultData(), day = D('2026-12-07'), rng = HW.mulberry32(77);
  HW.HANJA_ORDER.slice(0, 12).forEach(c => { HW.learnChar(d, 'hajun', c, D('2026-12-06')); HW.learnChar(d, 'hagun', c, D('2026-12-06')); });
  HW.recordQuiz(d, 'hajun', { correct: 4, total: 5, answers: [{ ch: '一', ok: false }, { ch: '二', ok: true }] }, day);
  HW.recordWrite(d, 'hagun', '一', 3, day);
  HW.recordGame(d, 'hajun', 'fishing', 6, day); HW.recordGame(d, 'hajun', 'fishing', 7, day);
  HW.recordSpeedrun(d, 'hajun', 'g8-u1', { correct: 12, total: 12, ms: 33000 }, day);
  HW.recordDuel(d, 'hajun', { correct: 9, total: 10, ms: 180000 }, day); HW.recordDuel(d, 'hagun', { correct: 7, total: 9, ms: 180000 }, day);
  HW.claimDuels(d, 'hajun', day);
  const ci = HW.contestInfo(d, day);
  HW.recordContest(d, 'hajun', { id: ci.id, pool: ci.pool, correct: 10, total: 15, ms: 70000 }, day);
  HW.recordContest(d, 'hagun', { id: ci.id, pool: ci.pool, correct: 11, total: 15, ms: 80000 }, day);
  HW.claimContests(d, 'hagun', day);
  HW.recordCoop(d, { hajun: { c: 4, n: 5 }, hagun: { c: 4, n: 5 } }, rng, day);
  d.profiles.hajun.weeks['2026-11-30'] = { xp: 50, missions: 3, qc: 1, qt: 5 };
  d.profiles.hagun.weeks['2026-11-30'] = { xp: 40, missions: 3, qc: 4, qt: 5 };
  HW.claimLeague(d, 'hajun', day);
  HW.sendCheer(d, 'hagun', '최고!', 10, '아빠', day);
  d.profiles.hajun.coins = 200; HW.openPacks(d, 'hajun', 11, rng, day);
  HW.setCardArt(d, 'hajun', 'c001', 'data:image/png;base64,iVBORw0KGgo=', day);
  d.profiles.hagun.xp += 300; HW.setCostume(d, 'hagun', 'explorer', day);
  const json = J(d);
  eq(J(HW.normalizeData(json)), json, '대결·경시대회·리그·협동·응원·그림 기록 모두 JSON 왕복 보존');
  eq(J(HW.mergeData(d, HW.createDefaultData())), json, '빈 기기와 병합해도 기록 보존');
  ok(json.length < 200000, '공유 데이터 크기 적당 (' + json.length + '자)');
}

/* ------------------------------------------------------------------ */
section('22. 동기부여 ① 연속 불꽃 + 보호권 (날짜 경계 · 자동 사용 · 정리)');
{
  eq(HW.daysBetween('2026-12-31', '2027-01-01'), 1, '연 경계 하루 차이');
  eq(HW.daysBetween('2024-02-28', '2024-03-01'), 2, '윤년 2월 경계');
  eq(HW.daysBetween('2026-03-28', '2026-03-30'), 2, '3월 말 (서머타임 지역에서도 UTC 비교)');
  ok(isNaN(HW.daysBetween('x', '2026-01-01')), '잘못된 날짜 → NaN');
  const d = HW.createDefaultData(), p = d.profiles.hajun;
  eq(J([p.freezes, p.freezeDays, p.chests, p.titles, p.title, p.duo]), J([0, [], {}, [], '', { weeks: [], tickets: 0, used: 0, wins: 0 }]), '새 필드 기본값');
  let ev;
  for (let i = 1; i <= 7; i++) ev = HW.learnChar(d, 'hajun', HW.HANJA_ORDER[i], D('2026-12-0' + i));
  ok(p.streak === 7 && p.freezes === 1 && ev.freezeGot === 1, '7일 연속 → 보호권 1개 지급');
  ok(ev.newTitles && ev.newTitles.includes('steady'), '7일 연속 → 꾸준왕 칭호 알림');
  HW.learnChar(d, 'hajun', HW.HANJA_ORDER[20], D('2026-12-07'));
  eq(p.freezes, 1, '같은 날 다시 공부해도 보호권 중복 지급 없음');
  let si = HW.streakInfo(p, D('2026-12-07'));
  ok(si.studiedToday && si.streak === 7 && si.nextFreezeIn === 7, '오늘 공부함, 다음 보호권까지 7일');
  si = HW.streakInfo(p, D('2026-12-09'));
  ok(si.alive && si.streak === 7 && si.willUse === 1 && !si.studiedToday, '하루 놓친 다음 날: 보호권 1개로 지킬 예정 (표시만, 데이터 그대로)');
  eq(p.freezes, 1, 'streakInfo 는 보호권을 쓰지 않음');
  ev = HW.learnChar(d, 'hajun', HW.HANJA_ORDER[9], D('2026-12-09'));
  ok(ev.freezeUsed === 1 && p.streak === 8 && p.freezes === 0 && p.freezeDays.join() === '2026-12-08', '놓친 날(12-08) 보호권 자동 사용 → 연속 8일');
  si = HW.streakInfo(p, D('2026-12-12'));
  ok(!si.alive && si.broken && si.streak === 0, '보호권 없이 이틀 놓치면 불꽃 꺼짐 표시');
  HW.learnChar(d, 'hajun', HW.HANJA_ORDER[10], D('2026-12-12'));
  eq(p.streak, 1, '보호권 없으면 연속 1일로');
  /* 보호권이 모자라면 쓰지 않고 남김 */
  const d2 = HW.createDefaultData(), q = d2.profiles.hagun;
  q.lastDay = '2026-12-01'; q.streak = 5; q.freezes = 1;
  ev = HW.learnChar(d2, 'hagun', '一', D('2026-12-04'));
  ok(q.streak === 1 && q.freezes === 1 && !ev.freezeUsed, '놓친 날 2일 > 보호권 1개 → 연속 1일, 보호권 유지');
  q.lastDay = '2026-12-04'; q.streak = 3; q.freezes = 2;
  ev = HW.learnChar(d2, 'hagun', '二', D('2026-12-07'));
  ok(q.streak === 4 && q.freezes === 0 && ev.freezeUsed === 2 && q.freezeDays.join() === '2026-12-05,2026-12-06', '놓친 날 2일 = 보호권 2개 → 둘 다 사용, 연속 유지');
  /* 연·월 경계 */
  q.lastDay = '2026-12-31'; q.streak = 6; q.freezes = 0;
  ev = HW.learnChar(d2, 'hagun', '三', D('2027-01-01'));
  ok(q.streak === 7 && q.freezes === 1 && ev.freezeGot === 1, '12/31 → 1/1 연속 + 7일째 보호권');
  q.lastDay = '2027-01-31'; q.streak = 2; q.freezes = 1;
  HW.learnChar(d2, 'hagun', '四', D('2027-02-02'));
  ok(q.streak === 3 && q.freezes === 0 && q.freezeDays.includes('2027-02-01'), '월 경계에서 놓친 날(2/1) 보호권 사용');
  /* 최대 2개 */
  const d3 = HW.createDefaultData(), r = d3.profiles.hajun;
  for (let i = 0; i < 21; i++) HW.learnChar(d3, 'hajun', '一', new Date(2026, 10, 1 + i, 10));
  ok(r.streak === 21 && r.freezes === HW.ECON.freezeMax && HW.ECON.freezeMax === 2, '21일 연속이어도 보호권 최대 2개');
  eq(HW.streakInfo(r, new Date(2026, 10, 21, 10)).nextFreezeIn, 7, '보호권 가득일 때도 다음 7의 배수 안내');
  /* 정리(sanitize) */
  const bad = HW.normalizeData({ profiles: { hajun: { freezes: 99, freezeDays: ['2026-12-01', 'x', '2026-12-01', 5], daily: { day: '2026-12-01', freezeUsed: 50, freezeGot: 9 } }, hagun: { freezes: -3 } } });
  ok(bad.profiles.hajun.freezes === 2 && bad.profiles.hajun.freezeDays.join() === '2026-12-01' && bad.profiles.hagun.freezes === 0, '보호권 수/날짜 정리 (최대 2, 음수 0, 중복·잘못된 날 제거)');
  ok(bad.profiles.hajun.daily.freezeUsed === 2 && bad.profiles.hajun.daily.freezeGot === 1, '오늘 보호권 기록 정리');
  const legacy = HW.normalizeData({ profiles: { hajun: { xp: 120, streak: 3, lastDay: '2026-12-01', learned: { '一': '2026-12-01' } } } });
  ok(legacy.profiles.hajun.freezes === 0 && Array.isArray(legacy.profiles.hajun.titles) && legacy.profiles.hajun.duo.tickets === 0 && legacy.profiles.hajun.streak === 3, '구버전 데이터(새 필드 없음) → 기본값, 기존 값 유지');
  eq(J(HW.normalizeData(J(d))), J(d), '보호권 기록 JSON 왕복 보존');
}

/* ------------------------------------------------------------------ */
section('23. 동기부여 ② 레벨업 진화');
{
  eq(HW.EVOLUTIONS.map(e => e.level).join(), '1,3,6,10,15', '진화 단계 레벨 1·3·6·10·15');
  let e = HW.evolutionInfo(0);
  ok(e.index === 0 && e.level === 1 && e.next.level === 3 && e.levelsLeft === 2, 'Lv.1 새싹, 다음 진화까지 2레벨');
  e = HW.evolutionInfo(250);
  ok(e.index === 1 && e.levelsLeft === 3, 'XP 250 = Lv.3 → 2단계, 다음까지 3레벨');
  ok(HW.evolutionInfo(999999).max && HW.evolutionInfo(999999).levelsLeft === 0, '최고 단계');
  const d = HW.createDefaultData(), p = d.profiles.hajun;
  p.xp = 245;
  const ev = HW.learnChar(d, 'hajun', '一', D('2026-12-01'));
  ok(ev.levelUp === 3 && ev.evolved && ev.evolved.index === 1 && ev.evolved.name === '초록빛 수련생', '레벨업으로 진화 단계가 바뀌면 진화 알림');
  const ev2 = HW.learnChar(d, 'hajun', '二', D('2026-12-01'));
  ok(!ev2.evolved, '진화 단계가 그대로면 알림 없음');
  const a4 = HW.avatarSVG('hajun', 'basic', 4), a0 = HW.avatarSVG('hajun', 'basic');
  ok(a4.includes('#facc15') && a4.includes('황금 한자 마스터') && !a0.includes('#a3e635') && !a0.includes('#facc15'), '진화 단계별 빛검 색, 단계 미지정이면 예전 그림');
  const heroEvo = HW.avatarSVG('hajun', 'hero', 2);
  ok(heroEvo.includes('#7c3aed') && heroEvo.includes('#38bdf8') && heroEvo.includes('#0284c7'), '의상(영웅 망토) + 진화(하늘빛 빛검·목도리) 함께');
  ok(HW.EVOLUTIONS.every((x, i) => { const s = HW.avatarSVG('hagun', 'winter', i); return s.startsWith('<svg') && s.endsWith('</svg>') && !/NaN|undefined/.test(s); }), '모든 진화 단계 SVG 정상');
  eq(HW.COSTUMES.length, 6, '기존 의상 6종 그대로');
}

/* ------------------------------------------------------------------ */
section('24. 동기부여 ③ 미션 보물상자 (하루 1번 · 랜덤 범위)');
{
  function missionDone(d, pid, day) {
    HW.missionStatus(d, pid, day).chars.forEach(c => HW.learnChar(d, pid, c, day));
    HW.recordQuiz(d, pid, { correct: 4, total: 5 }, day);
    HW.recordWrite(d, pid, '一', 2, day); return HW.recordWrite(d, pid, '二', 2, day);
  }
  const d = HW.createDefaultData(), day = D('2026-12-05'), p = d.profiles.hajun;
  ok(!HW.chestStatus(d, 'hajun', day).ready && HW.openChest(d, 'hajun', Math.random, day).error === 'mission', '미션 전엔 상자 없음');
  const ev = missionDone(d, 'hajun', day);
  ok(ev.mission && ev.chestReady, '미션 완료 → 보물상자 등장 알림');
  ok(HW.chestStatus(d, 'hajun', day).ready, '상자 열 수 있음');
  ok(!HW.chestStatus(d, 'hagun', day).ready, '형제 상자는 따로');
  const c0 = p.coins;
  let r = HW.openChest(d, 'hajun', seq([0.0, 0.0]), day);
  ok(r.ok && r.kind === 'coins' && r.coins === 10 && p.coins === c0 + 10, '시드 고정: 코인 10 (최소값)');
  eq(J(p.chests['2026-12-05']), J({ r: 'coins', n: 10 }), '오늘 상자 기록');
  r = HW.openChest(d, 'hajun', seq([0.0, 0.99]), day);
  ok(!r.ok && r.error === 'opened' && p.coins === c0 + 10, '하루 1번 (두 번째는 거부, 코인 그대로)');
  ok(!HW.chestStatus(d, 'hajun', D('2026-12-06')).ready, '다음 날은 다시 미션을 끝내야 함');
  eq(HW.chestKind(() => 0.49), 'coins', '확률표: 0~50% 코인');
  eq(HW.chestKind(() => 0.5), 'xp', '확률표: 50~75% XP');
  eq(HW.chestKind(() => 0.8), 'piece', '확률표: 75~90% 메달 조각');
  eq(HW.chestKind(() => 0.9999), 'card', '확률표: 90~100% 카드');
  /* 여러 시드로 범위 검증 */
  const seen = {}; let inRange = true, bad = '';
  for (let s = 1; s <= 400; s++) {
    const x = HW.createDefaultData(), xp = x.profiles.hagun, dd = D('2026-12-10');
    HW.rollDaily(xp, dd); xp.daily.missionClaimed = true;
    const xp0 = xp.xp, co0 = xp.coins, res = HW.openChest(x, 'hagun', HW.mulberry32(s), dd);
    seen[res.kind] = (seen[res.kind] || 0) + 1;
    const E = HW.ECON;
    if (res.kind === 'coins' && !(res.coins >= E.chestCoins[0] && res.coins <= E.chestCoins[1] && xp.coins === co0 + res.coins)) { inRange = false; bad = 'coins ' + res.coins; }
    if (res.kind === 'xp' && !(res.xp >= E.chestXP[0] && res.xp <= E.chestXP[1] && xp.xp === xp0 + res.xp)) { inRange = false; bad = 'xp ' + res.xp; }
    if (res.kind === 'piece' && !(res.pieces >= E.chestPieces[0] && res.pieces <= E.chestPieces[1] && xp.medals.pieces === res.pieces)) { inRange = false; bad = 'piece ' + res.pieces; }
    if (res.kind === 'card' && !(res.card && xp.cards[res.card.id] && ['hagun', 'duo'].includes(HW.CARD_MAP[res.card.id].owner))) { inRange = false; bad = 'card'; }
  }
  ok(inRange, '보상 범위: 코인 10~25 · XP 30~60 · 조각 1~2 · 카드(내 카드/듀오) ' + bad);
  ok(HW.CHEST_ORDER.every(k => seen[k] > 0) && seen.coins > seen.card, '네 가지 보상 모두 나옴, 코인이 가장 흔함 ' + J(seen));
  const t = HW.createDefaultData(), tp = t.profiles.hajun, td = D('2026-12-11');
  HW.rollDaily(tp, td); tp.daily.missionClaimed = true; tp.medals.pieces = 9;
  r = HW.openChest(t, 'hajun', seq([0.8, 0.99]), td);
  ok(r.kind === 'piece' && r.pieces === 2 && r.trophies === 1 && tp.medals.pieces === 1 && r.coins === HW.ECON.trophyCoins, '조각 10개 모이면 트로피 + 20코인');
  const dirty = HW.normalizeData({ profiles: { hajun: { chests: { '2026-12-01': { r: 'coins', n: 9999 }, '2026-12-02': { r: 'nope', n: 1 }, 'bad': { r: 'xp', n: 1 }, '2026-12-03': { r: 'card', n: 3, id: 'c999' } } } } });
  eq(J(dirty.profiles.hajun.chests), J({ '2026-12-01': { r: 'coins', n: 25 }, '2026-12-03': { r: 'card', n: 3 } }), '상자 기록 정리 (상한·모르는 보상·잘못된 날짜·카드 id)');
  eq(J(HW.normalizeData(J(d))), J(d), '상자 기록 JSON 왕복 보존');
}

/* ------------------------------------------------------------------ */
section('25. 동기부여 ④ 형제 협동 주간 게이지 + 듀오 레전드 도전권');
{
  const d = HW.createDefaultData(), W = '2026-12-07';
  d.profiles.hajun.weeks[W] = { xp: 200, missions: 3, qc: 0, qt: 0 };
  d.profiles.hagun.weeks[W] = { xp: 250, missions: 2, qc: 0, qt: 0 };
  let g = HW.duoGauge(d, W);
  ok(g.points.hajun === 260 && g.points.hagun === 290 && g.total === 550 && g.pct === 92 && !g.done, '게이지 = 둘의 (XP + 미션×20) 합계, 550/600 = 92%');
  eq(HW.duoClaimable(d, 'hajun', D('2026-12-10')).length, 0, '목표 전엔 도전권 없음');
  d.profiles.hagun.weeks[W].xp = 300;
  g = HW.duoGauge(d, W);
  ok(g.total === 600 && g.done && g.pct === 100, '600 달성 → 100%');
  d.profiles.hagun.weeks[W].xp = 2000;
  eq(HW.duoGauge(d, W).pct, 100, '게이지는 100%를 넘지 않음');
  eq(HW.duoClaimable(d, 'hajun', D('2026-12-10')).join(), W, '달성한 주(진행 중이어도) 도전권 받기 가능');
  eq(HW.duoClaimable(d, 'hajun', D('2026-12-01')).length, 0, '미래 주는 받을 수 없음');
  let c = HW.claimDuoTicket(d, 'hajun', D('2026-12-10'));
  ok(c.ok && c.tickets === 1 && d.profiles.hajun.duo.tickets === 1, '하준 도전권 1장');
  ok(!HW.claimDuoTicket(d, 'hajun', D('2026-12-12')).ok, '같은 주 중복 수령 불가');
  ok(HW.claimDuoTicket(d, 'hagun', D('2026-12-12')).tickets === 1, '하건도 자기 도전권 1장');
  const W2 = '2026-12-14';
  d.profiles.hajun.weeks[W2] = { xp: 700, missions: 0, qc: 0, qt: 0 };
  d.profiles.hajun.duo.tickets = HW.ECON.duoTicketMax;
  c = HW.claimDuoTicket(d, 'hajun', D('2026-12-15'));
  ok(c.ok && c.tickets === 0 && c.overflow === 1 && d.profiles.hajun.duo.tickets === 3, '최대 3장 보관');
  /* 레전드 도전 */
  const L = HW.createDefaultData(), lp = L.profiles.hajun;
  ok(HW.recordLegend(L, 'hajun', { correct: 10, total: 10 }, Math.random, D('2026-12-10')).error === 'ticket', '도전권 없으면 도전 불가');
  eq(HW.legendQuiz(lp, Math.random).length, 0, '배운 한자 4자 미만이면 문제 없음');
  HW.HANJA_ORDER.slice(0, 8).forEach(ch => { lp.learned[ch] = '2026-12-01'; });
  ok(HW.legendQuiz(lp, HW.mulberry32(1)).length === 10 && HW.legendQuiz(lp, HW.mulberry32(1)).every(q => lp.learned[q.target]), '레전드 도전 10문제 (배운 한자에서만)');
  lp.duo.tickets = 2;
  let r = HW.recordLegend(L, 'hajun', { correct: 8, total: 10 }, HW.mulberry32(3), D('2026-12-10'));
  const lc = r.card && HW.CARD_MAP[r.card.id];
  ok(r.ok && r.win && lc && lc.owner === 'duo' && lc.rarity === 'legend' && lp.cards[lc.id], '8/10 이상 → 듀오 레전드 카드');
  ok(lp.duo.tickets === 1 && lp.duo.used === 1 && lp.duo.wins === 1, '도전권 1장 사용 기록');
  const co = lp.coins;
  r = HW.recordLegend(L, 'hajun', { correct: 7, total: 10 }, HW.mulberry32(4), D('2026-12-10'));
  ok(r.ok && !r.win && r.coins === 5 && lp.coins === co + 5 && lp.duo.tickets === 0, '7개 이하 → 위로 5코인, 도전권 소모');
  /* 동기화 병합: 프로필별로 보관되어 서로 덮어쓰지 않음 */
  const A = HW.createDefaultData(), B = HW.createDefaultData();
  A.profiles.hajun.duo.tickets = 2; A.profiles.hajun.duo.weeks = [W]; A.profiles.hajun.updatedAt = 10;
  B.profiles.hagun.duo.tickets = 1; B.profiles.hagun.duo.weeks = [W]; B.profiles.hagun.updatedAt = 20;
  const M = HW.mergeData(A, B);
  ok(M.profiles.hajun.duo.tickets === 2 && M.profiles.hagun.duo.tickets === 1, '병합 후 형제 도전권 모두 보존');
  eq(J(HW.mergeData(B, A)), J(M), '병합 순서 무관');
  const nd = HW.normalizeData({ profiles: { hajun: { duo: { weeks: ['x', W, W], tickets: 99, used: -1, wins: 'a' } } } });
  eq(J(nd.profiles.hajun.duo), J({ weeks: [W], tickets: 3, used: 0, wins: 0 }), '도전권 데이터 정리');
  eq(J(HW.normalizeData(J(d))), J(d), '게이지·도전권 JSON 왕복 보존');
}

/* ------------------------------------------------------------------ */
section('26. 동기부여 ⑤ 칭호 (실제 기록 조건)');
{
  eq(HW.TITLES.map(t => t.name).join(), '꾸준왕,정확왕,스피드왕,한자 박사,수집왕,협동왕,메달왕', '칭호 7종');
  const d = HW.createDefaultData(), p = d.profiles.hajun;
  eq(HW.titleOf(p), null, '처음엔 칭호 없음');
  p.stats.quizTotal = 50; p.stats.quizCorrect = 44;
  eq(HW.refreshTitles(p).length, 0, '정답률 88% → 정확왕 아님');
  p.stats.quizCorrect = 45;
  eq(HW.refreshTitles(p).join(), 'accurate', '50문제·90% → 정확왕');
  p.stats.quizTotal = 49; p.stats.quizCorrect = 49;
  const p2 = HW.createDefaultData().profiles.hagun; p2.stats.quizTotal = 49; p2.stats.quizCorrect = 49;
  eq(HW.refreshTitles(p2).length, 0, '49문제는 아직 (문제 수 조건)');
  ok(p.titles.includes('accurate'), '한 번 얻은 칭호는 유지');
  p.speed['g8-u1'] = { best: 41000, runs: 1, perfect: 1 };
  ok(!HW.refreshTitles(p).includes('speed'), '스피드런 41초 → 스피드왕 아님');
  p.speed['g8-u2'] = { best: 40000, runs: 1, perfect: 1 };
  ok(HW.refreshTitles(p).includes('speed'), '100% 기록 40초 → 스피드왕');
  p.bestStreak = 6; ok(!HW.refreshTitles(p).includes('steady'), '최고 연속 6일 → 꾸준왕 아님');
  p.bestStreak = 7; ok(HW.refreshTitles(p).includes('steady'), '최고 연속 7일 → 꾸준왕');
  HW.GRADE_MAP.g8.chars.slice(0, 49).forEach(c => { p.learned[c] = '2026-12-01'; });
  ok(!HW.refreshTitles(p).includes('scholar'), '49자 → 한자 박사 아님');
  p.learned[HW.GRADE_MAP.g8.chars[49]] = '2026-12-01';
  ok(HW.refreshTitles(p).includes('scholar'), '50자 → 한자 박사');
  HW.CARDS.slice(0, 33).forEach(c => { p.cards[c.id] = { n: 1, at: 0, isNew: false }; });
  ok(!HW.refreshTitles(p).includes('collector'), '카드 33장 → 수집왕 아님');
  p.cards[HW.CARDS[33].id] = { n: 1, at: 0, isNew: false };
  ok(HW.refreshTitles(p).includes('collector'), '카드 34장 → 수집왕');
  p.stats.coopWins = 5; ok(HW.refreshTitles(p).includes('buddy'), '협동 5번 → 협동왕');
  p.medals.leagueGold = 2; p.medals.contestGold = 0; ok(!HW.refreshTitles(p).includes('champion'), '금메달 2개 → 메달왕 아님');
  p.medals.contestGold = 1;
  ok(HW.setTitle(d, 'hajun', '', D('2026-12-10')) && p.titles.includes('champion'), '금 3개 → 기록이 바뀔 때(touch) 메달왕 자동 확인');
  eq(p.titles.join(), HW.TITLES.map(t => t.id).join(), '칭호 목록은 정해진 순서');
  eq(HW.titleOf(p).name, '꾸준왕', '대표 칭호 자동 = 목록 첫 칭호');
  ok(HW.setTitle(d, 'hajun', 'speed', D('2026-12-10')) && HW.titleOf(p).name === '스피드왕', '대표 칭호 고르기');
  const q = d.profiles.hagun;
  ok(!HW.setTitle(d, 'hagun', 'speed') && !HW.setTitle(d, 'hagun', 'nope') && q.title === '', '없는/안 얻은 칭호는 고를 수 없음');
  const nd = HW.normalizeData({ profiles: { hajun: { titles: ['nope', 'speed', 'steady', 'speed'], title: 'accurate' } } });
  ok(nd.profiles.hajun.titles.join() === 'steady,speed' && nd.profiles.hajun.title === '', '칭호 정리 (모르는 칭호·중복 제거, 안 가진 대표 칭호 해제)');
  eq(J(HW.normalizeData(J(d))), J(d), '칭호 JSON 왕복 보존');
}

/* ------------------------------------------------------------------ */
section('27. 동기부여 ⑥ 부모 응원 스탬프 (엄마/아빠 구분)');
{
  ok(HW.cheerKind('엄마') === 'mom' && HW.cheerKind('아빠') === 'dad' && HW.cheerKind('부모님') === 'parent' && HW.cheerKind(null) === 'parent', '보낸 사람 → 엄마/아빠 도장 색');
  const d = HW.createDefaultData();
  HW.sendCheer(d, 'hajun', '최고!', 10, '아빠', D('2026-12-10'));
  ok(d.profiles.hajun.inbox[0].from === '아빠' && !d.profiles.hajun.inbox[0].read && HW.readInbox(d, 'hajun') === 1, '기존 응원 메시지·읽음 처리 유지');
}

/* ------------------------------------------------------------------ */
section('28. 동기부여 ⑦ 일요일 주간 시상식 (보기 전용 · 중복 보상 없음)');
{
  ok(HW.isSunday('2026-12-27') && !HW.isSunday('2026-12-28') && HW.isSunday(D('2026-12-20')), '일요일 판별 (문자열·Date)');
  eq(HW.ceremonyWeek('2026-12-27'), '2026-12-21', '일요일 → 이번 주 시상식');
  eq(HW.ceremonyWeek('2026-12-28'), '2026-12-21', '월요일 → 지난주 시상식');
  eq(HW.ceremonyWeek('2026-12-24'), '2026-12-14', '평일 → 지난주 시상식');
  const d = HW.createDefaultData(), W = '2026-12-21';
  d.profiles.hajun.weeks[W] = { xp: 300, missions: 3, qc: 9, qt: 10 };
  d.profiles.hagun.weeks[W] = { xp: 200, missions: 3, qc: 8, qt: 10 };
  d.profiles.hajun.titles = ['steady'];
  const before = J(d);
  const c = HW.ceremony(d, null, '2026-12-27');
  ok(c.week === W && c.live && c.sunday && !c.final, '일요일 시상식 = 진행 중인 이번 주');
  const st = HW.leagueStanding(d, W);
  ok(c.players.hajun.score === st.scores.hajun && c.players.hagun.score === st.scores.hagun && c.leader === st.leader, '시상식 점수 = 주간 리그 점수');
  ok(c.players.hajun.medal === st.medals.hajun && c.together && c.players.hajun.title === '꾸준왕', '메달·함께상·대표 칭호');
  ok(c.gauge.total === 300 + 60 + 200 + 60 && c.gauge.done === (c.gauge.total >= 600), '협동 게이지 결과');
  eq(J(d), before, '시상식은 데이터를 바꾸지 않음 (보상 없음)');
  eq(HW.leagueClaimable(d, 'hajun', D('2026-12-27')).length, 0, '일요일엔 아직 리그 메달 수령 불가 (주가 안 끝남)');
  const c2 = HW.ceremony(d, null, '2026-12-28');
  ok(c2.week === W && c2.final && !c2.live && !c2.players.hajun.claimed, '월요일엔 지난주 결과로 확정');
  const r = HW.claimLeague(d, 'hajun', D('2026-12-28'));
  ok(r.ok && HW.ceremony(d, W, '2026-12-28').players.hajun.claimed, '리그 메달 수령 후 시상식에 "받음" 표시');
  ok(!HW.claimLeague(d, 'hajun', D('2026-12-29')).ok, '시상식을 다시 봐도 메달 보상은 한 번뿐');
  ok(HW.ceremony(d, '2026-12-14', '2026-12-28').empty, '기록 없는 주 = 빈 시상식');
  eq(HW.ceremony(d, '2026-12-23', '2026-12-28').week, '2026-12-21', '주 안의 아무 날짜를 줘도 그 주 월요일 기준');
}

/* ------------------------------------------------------------------ */
section('29. 급수 지도 = 모험 길 (진행률 · 잠금 · 깃발 · 왕관 · 텐트)');
{
  const L = HW.mapLayout(13);
  ok(L.pts.length === 13 && L.h === 140 + 12 * 120 && L.pts.every(p => p.x >= 0 && p.x <= L.w && p.y > 0 && p.y < L.h), '길 좌표 13개, 지도 안');
  ok(new Set(L.pts.slice(0, 4).map(p => p.x)).size === 3 && /^M180 70( C[\d. ]+){12}$/.test(L.path), '구불구불한 곡선 길 (가운데→오른쪽→가운데→왼쪽)');
  eq(L.tents.length, 4, '3칸마다 텐트 쉼터 4곳');
  const d = HW.createDefaultData(), p = d.profiles.hajun, g8 = HW.GRADE_MAP.g8.chars, g72 = HW.GRADE_MAP.g7_2.chars;
  let nodes = HW.mapNodes(p);
  eq(nodes.map(n => n.state).join(), 'current,locked,locked,' + Array(10).fill('roadmap').join(), '처음: 8급 현재, 7급Ⅱ·7급 잠김, 나머지 로드맵');
  ok(nodes[0].here && nodes.filter(n => n.here).length === 1, '현재 위치는 한 곳');
  ok(nodes[1].need === 40 && nodes[1].needTotal === 40 && nodes[1].prevName === '8급', '잠긴 7급Ⅱ: 8급 40자 필요 (기존 80% 규칙)');
  ok(HW.mapLockMsg(nodes[1]).includes('40자') && HW.mapLockMsg(nodes[1]).includes('잠겨') && HW.mapLockMsg(nodes[0]) === '', '잠김 안내 문구');
  ok(HW.mapLockMsg(nodes[5]).includes('로드맵'), '로드맵 급수 안내');
  let mp = HW.mapProgress(p);
  ok(mp.done === 0 && mp.total === 3 && mp.roadmap === 13 && mp.pct === 0 && mp.chars === 150, '진행률 0/3, 0%');
  g8.slice(0, 39).forEach(c => { p.learned[c] = '2026-12-01'; });
  nodes = HW.mapNodes(p);
  ok(nodes[1].state === 'locked' && nodes[1].need === 1, '39자: 아직 잠김, 1자 남음');
  ok(nodes[1].state === 'locked' === !HW.gradeUnlocked(p, 'g7_2'), '지도 잠금 = gradeUnlocked (해금 로직 공유)');
  p.learned[g8[39]] = '2026-12-01';
  nodes = HW.mapNodes(p);
  ok(nodes[0].state === 'current' && nodes[1].state === 'open' && nodes[2].state === 'locked', '40자: 7급Ⅱ 열림 (현재는 여전히 8급)');
  g8.forEach(c => { p.learned[c] = '2026-12-01'; }); g72.slice(0, 10).forEach(c => { p.learned[c] = '2026-12-02'; });
  nodes = HW.mapNodes(p); mp = HW.mapProgress(p);
  ok(nodes[0].state === 'done' && nodes[1].state === 'current' && nodes[1].here && nodes[1].pct === 20, '8급 완료(왕관) → 7급Ⅱ 현재 20%');
  ok(mp.done === 1 && mp.learned === 60 && mp.pct === 40, '진행률: 완료 급수 1/3, 60/150자 = 40%');
  const art = HW.mapArtSVG(nodes);
  ok(art.startsWith('<svg') && art.endsWith('</svg>') && !/NaN|undefined|<image|href=/.test(art), '지도 SVG 정상 (외부 그림 없음)');
  eq((art.match(/class="flag /g) || []).length, 13, '노드마다 깃발 13개');
  eq((art.match(/class="crown"/g) || []).length, 1, '완료한 급수에만 왕관 (1개)');
  eq((art.match(/class="tent"/g) || []).length, 4, '텐트 쉼터 4곳');
  ok(art.includes('class="flag done"') && art.includes('class="flag current"') && art.includes('class="flag locked"') && art.includes('class="flag roadmap"'), '깃발 색이 상태별로 다름');
  HW.HANJA_ORDER.forEach(c => { p.learned[c] = '2026-12-03'; });
  nodes = HW.mapNodes(p); mp = HW.mapProgress(p);
  ok(mp.done === 3 && mp.pct === 100 && nodes.slice(0, 3).every(n => n.state === 'done') && nodes[2].here, '150자 모두: 3/3, 100%, 마지막 급수에 현재 위치');
  eq((HW.mapArtSVG(nodes).match(/class="crown"/g) || []).length, 3, '왕관 3개');
}

/* ------------------------------------------------------------------ */
section('30. 새 기능 모두 사용 후 JSON 왕복 / 병합');
{
  const d = HW.createDefaultData(), day = D('2026-12-07');
  HW.missionStatus(d, 'hajun', day).chars.forEach(c => HW.learnChar(d, 'hajun', c, day));
  HW.recordQuiz(d, 'hajun', { correct: 5, total: 5 }, day); HW.recordWrite(d, 'hajun', '一', 2, day); HW.recordWrite(d, 'hajun', '二', 2, day);
  HW.openChest(d, 'hajun', HW.mulberry32(5), day);
  d.profiles.hajun.weeks['2026-12-07'].xp = 700; HW.claimDuoTicket(d, 'hajun', day);
  d.profiles.hajun.freezes = 1; d.profiles.hajun.freezeDays = ['2026-12-05'];
  d.profiles.hajun.bestStreak = 9; HW.refreshTitles(d.profiles.hajun);
  ok(HW.setTitle(d, 'hajun', 'steady', day), '대표 칭호 설정');
  const json = J(d);
  ok(json.includes('"chests"') && json.includes('"duo"') && json.includes('"titles":["steady"]'), '새 필드가 공유 데이터에 들어감');
  eq(J(HW.normalizeData(json)), json, '보물상자·도전권·칭호·보호권 JSON 왕복 보존');
  eq(J(HW.mergeData(d, HW.createDefaultData())), json, '빈 기기와 병합해도 보존');
  ok(!json.includes('token'), '토큰 필드 없음');
}

/* ------------------------------------------------------------------ */
section('31. 디자인 그림 (우주 기사단 16장 전부 + 홈 대표 그림, SVG 대체, 세로 그림 전체 표시)');
{
  const csp = (HTML.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  ok(/img-src data: blob:;/.test(csp) && !/img-src[^;]*(https?:|'self'|\*)/.test(csp), 'CSP 이미지: data/blob 만 (내장 그림, 외부·같은 사이트 파일 금지)');
  const byName = n => HW.SPACE_CARDS.find(c => c.name === n);
  const legend = byName('별빛 대전투'), hj = byName('은하 수호 망토'), hg = byName('버섯 행성 탐험');
  ok(legend.rarity === 'legend' && legend.owner === 'duo' && legend.art === 'duo', '우주 기사단 레전드(듀오) = 듀오 그림');
  ok(hj.rarity === 'epic' && hj.owner === 'hajun' && hj.art === 'hajun', '하준 우주 에픽 = 하준 그림');
  ok(hg.rarity === 'epic' && hg.owner === 'hagun' && hg.art === 'hagun', '하건 우주 에픽 = 하건 그림');
  eq(HW.SPACE_HERO_CARD, legend, '대표 카드 = 우주 기사단 레전드');
  /* 카드 이름 → 그림 키 (Jenny 디자인 16장, 이름·주인과 맞아야 함) */
  const MAP = {
    '빛검 수련생': 'hajun_training', '별빛 정찰선': 'hajun_ship', '고리 행성 착륙': 'hajun_planet', '은하 수호 망토': 'hajun',
    '꼬마 로봇 삐뽀': 'hagun_robot', '빛검 첫 수업': 'hagun_lesson', '우주 기사 망토': 'hagun_cape', '버섯 행성 탐험': 'hagun',
    '형제 우주선 출동': 'duo_ship', '로봇 친구 구출 작전': 'duo_rescue', '쌍빛검 합체': 'duo_sabers', '별빛 대전투': 'duo',
    '하준 메카 전투': 'hajun_mecha', '하건 메카 출격': 'hagun_mecha', '형제 메카 대전투': 'duo_mecha', '형제 우주전함 출항': 'duo_cruiser'
  };
  eq(HW.SPACE_CARDS.length, 16, '우주 기사단 카드 16장');
  ok(HW.SPACE_CARDS.every(c => MAP[c.name] && c.art === MAP[c.name]), '우주 기사단 16장 모두 맞는 디자인 그림 (이름 → 그림 키)');
  ok(HW.SPACE_CARDS.every(c => c.art.split('_')[0] === c.owner), '그림 주인 = 카드 주인 (하준·하건·듀오)');
  eq(new Set(HW.SPACE_CARDS.map(c => c.art)).size, 16, '16장이 서로 다른 그림');
  eq(HW.ALL_CARDS.filter(c => c.art).length, 20, '디자인 그림 카드 = 우주 기사단 16장 + 테마 대표 4장 (나머지 기본·계절 카드는 SVG)');
  /* 테마 대표 카드 4장: 계절·여행·직업 = 그 테마 최고 등급 카드(같으면 번호 빠른 순), 명화 = 직업 「화가」 카드 */
  {
    const TH = HW.THEME_HERO_CARDS, RK = HW.RARITY_RANK;
    eq(Object.keys(TH).sort().join(), 'art,job,season,travel', '테마 대표 카드 4장 (계절·여행·직업·명화)');
    for (const t of ['season', 'travel', 'job']) {
      const pool = HW.CARDS.filter(x => x.theme === t && !(t === 'job' && x.name === '화가'));
      const best = Math.max(...pool.map(x => RK[x.rarity])), first = pool.filter(x => RK[x.rarity] === best).sort((a, b) => a.no - b.no)[0];
      ok(TH[t] === first && TH[t].art === 'theme_' + t, t + ' 테마 대표 = 최고 등급 카드 ' + TH[t].name + '(' + TH[t].rarity + ') + theme_' + t + ' 그림');
    }
    ok(TH.art.name === '화가' && TH.art.theme === 'job' && TH.art.art === 'theme_art', '명화 그림 = 직업 테마 「화가」 카드 (기본 카드에 명화 테마 없음)');
    eq(new Set(Object.values(TH).map(c => c.id)).size, 4, '테마 그림 4장이 서로 다른 카드에');
    ok(HW.CARDS.filter(c => c.art).every(c => Object.values(TH).includes(c)) && HW.CARDS.filter(c => c.art).length === 4, '기본 102장 중 그림 카드는 테마 대표 4장뿐 (스포츠·모험·음식은 SVG)');
    ok(Object.values(TH).every(c => /^c\d{3}$/.test(c.id) && HW.CARD_MAP[c.id] === c), '테마 대표 카드 id·번호 그대로 (저장 데이터 호환)');
  }
  /* 카드 그림 전체 표시: 세로 120×160(3:4) 틀 + meet(contain) → 세로 그림이 위아래 잘림 없이 통째로 보임 */
  eq([HW.TALL_ART_W, HW.TALL_ART_H].join('x'), '120x160', '디자인 그림 카드 틀 = 세로 3:4');
  for (const c of HW.SPACE_CARDS.concat(Object.values(HW.THEME_HERO_CARDS))) {
    const a = HW.DESIGN_ART[c.art], src = a.src, svg = HW.cardArt(c);
    const img = svg.indexOf('<image class="design-art" href="' + src + '"');
    ok(svg.startsWith('<svg viewBox="0 0 120 160"') && /^<svg[^>]* preserveAspectRatio="xMidYMid meet"/.test(svg) && svg.includes('class="tall-art has-design"'), c.name + ': 카드 그림 틀이 세로(120×160) + 전체 보이기(meet)');
    ok(img > 0 && svg.indexOf('<rect width="120" height="160"') < img && /<circle|<path/.test(svg.slice(0, img)) && svg.indexOf('viewBox="0 0 160 120"') > 0 && svg.indexOf('viewBox="0 0 160 120"') < img,c.name + ': SVG 대체 그림 위에 디자인 그림을 겹침 (못 읽으면 SVG가 보임)');
    const tag = svg.slice(img, svg.indexOf('/>', img));
    ok(/ x="0" y="0" width="120" height="160" preserveAspectRatio="xMidYMid meet"$/.test(tag) && !/slice/.test(svg.split(src).join('')),c.name + ': 그림 전체가 틀 안에 (meet, slice 없음 = 잘림 없음)');
    /* meet 으로 들어갔을 때 그림이 보이는 크기: 틀의 90% 이상을 채움 (너무 작게 보이지 않음) */
    const k = Math.min(120 / a.w, 160 / a.h);
    ok(a.w * k >= 108 && a.h * k >= 144, c.name + ': 그림이 틀을 거의 채움 (' + (a.w * k).toFixed(0) + '×' + (a.h * k).toFixed(0) + ' / 120×160)');
    ok(HW.cardArtTall(c, null) && !HW.cardArtTall(c, 'data:image/png;base64,iVBORw0KGgo='), c.name + ': 세로 카드 배치 (아이 그림으로 바꾸면 가로 배치)');
  }
  const base = HW.CARDS.find(c => !c.art), seasonPlain = HW.SEASON_CARDS.find(c => c.theme !== 'space');
  ok(!HW.cardArt(base).includes('design-art') && (!seasonPlain || !HW.cardArt(seasonPlain).includes('design-art')), '기본 카드·계절 시즌 카드는 SVG 그대로');
  ok(HW.cardArt(base).startsWith('<svg viewBox="0 0 160 120"') && !HW.cardArtTall(base, null), '기본 카드는 가로 160×120 그대로');
  const kid = 'data:image/png;base64,iVBORw0KGgo=';
  for (const c of [legend, byName('빛검 수련생'), byName('로봇 친구 구출 작전'), byName('형제 우주전함 출항'), HW.THEME_HERO_CARDS.travel, HW.THEME_HERO_CARDS.art]) {
    const kidSvg = HW.cardArt(c, kid);
    ok(kidSvg.includes(kid) && !kidSvg.includes('design-art'), c.name + ': 아이가 직접 그린 그림이 있으면 그것이 우선');
    ok(kidSvg.includes('href="' + kid + '" x="0" y="0" width="160" height="120" preserveAspectRatio="xMidYMid meet"') && !/slice/.test(kidSvg), c.name + ': 아이 그림도 잘림 없이 전체 (meet)');
  }
  /* 카드 CSS: 세로 카드(.tall)의 그림 칸이 남은 높이를 차지하고, SVG 가 칸 전체(100%×100%)에 맞춰 들어감 */
  ok(/\.card\.tall \.art\{flex:1 1 0;min-height:0;position:relative;/.test(HTML) && /\.card\.tall \.art svg\{position:absolute;inset:0;width:100%;height:100%;/.test(HTML), 'CSS: 세로 그림 칸 = 남은 높이 전부, 그림은 칸 안에 contain');
  const tallCss = (HTML.match(/\.card\.tall[^{]*\{[^}]*\}/g) || []).join('');
  ok(tallCss && !/animation|transform/.test(tallCss), 'CSS: 세로 카드에 흔들림/움직임 애니메이션 없음');
  const hero = HW.heroArt();
  const hi = hero.indexOf('href="' + HW.DESIGN_ART.duo.src + '"');
  ok(hi > 0 && hero.indexOf('<rect width="320" height="140"') < hi && hero.indexOf('aria-label="우주 기사단') > 0, '홈 대표 그림: 듀오 그림 + SVG 형제 기사 대체 그림');
  ok(Object.values(HW.DESIGN_ART).every(a => a.w <= 800 && /^data:image\/webp;base64,[A-Za-z0-9+\/]+={0,2}$/.test(a.src)), '디자인 그림 = 내장 base64 WebP, 최대 가로 800px');
  /* 내장 데이터가 진짜 WebP인지, 크기(가로·세로)가 DESIGN_ART 값과 맞는지, 합계 크기 확인 */
  const webpSize = (b) => {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
    return [0, 0];
  };
  let total = 0;
  for (const [k, a] of Object.entries(HW.DESIGN_ART)) {
    const bin = Buffer.from(a.src.slice(a.src.indexOf(',') + 1), 'base64');
    total += bin.length;
    const [w, h] = webpSize(bin);
    ok(bin.toString('latin1', 0, 4) === 'RIFF' && bin.toString('latin1', 8, 12) === 'WEBP' && bin.readUInt32LE(4) + 8 === bin.length, k + ': 내장 데이터가 온전한 WebP');
    ok(w === a.w && h === a.h, k + ': 그림 크기 = DESIGN_ART (' + w + 'x' + h + ')');
    ok(w >= 320 && w <= 800 && h > w, k + ': 세로 그림, 가로 320~800px (' + w + 'px)');
    const file = path.join(__dirname, 'assets', artFile(k));
    if (fs.existsSync(file)) ok(fs.readFileSync(file).equals(bin), k + ': 내장 데이터 = assets/ 최적화본 (다시 만들었으면 node tools/embed_art.js)');
  }
  eq(Object.keys(HW.DESIGN_ART).length, 20, '내장 디자인 그림 20장 (우주 기사단 16 + 테마 대표 4)');
  ok(THEME_ART_KEYS.every(k => HW.DESIGN_ART[k] && HW.DESIGN_ART[k].w >= 320 && HW.DESIGN_ART[k].w <= 800 && /^data:image\/webp;base64,/.test(HW.DESIGN_ART[k].src)),
    '테마 대표 그림 4장 최적화 후 base64 내장 (아니면 python3 -I tools/optimize_art.py && node tools/embed_art.js)');
  /* 용량 관리: 20장으로 늘어 한 장 예산을 56KB 로 낮춤 (tools/optimize_art.py BUDGET).
     72KB 예산 때 만든 12장이 그대로 남아 index.html 이 2118KB 가 됐던 일 → 20장 전부를 실제 바이트로 검사 */
  const ART_BUDGET = 56 * 1024;
  const overArt = Object.keys(HW.DESIGN_ART).filter(k => Buffer.from(HW.DESIGN_ART[k].src.slice(HW.DESIGN_ART[k].src.indexOf(',') + 1), 'base64').length > ART_BUDGET);
  ok(overArt.length === 0, '디자인 그림 20장 각각 원본 56KB 이하 (optimize_art.py BUDGET)' + (overArt.length ? ' — 초과: ' + overArt.join(', ') + ' → python3 -I tools/optimize_art.py && node tools/embed_art.js' : ''));
  ok(total <= 20 * ART_BUDGET, '디자인 그림 20장 원본 합계 1120KB 이하 (' + Math.round(total / 1024) + 'KB)');
  const overFiles = Object.keys(HW.DESIGN_ART).filter(k => { const f = path.join(__dirname, 'assets', artFile(k)); return fs.existsSync(f) && fs.statSync(f).size > ART_BUDGET; });
  ok(overFiles.length === 0, 'assets/ 카드 그림 파일도 모두 56KB 이하 (예전 예산 파일 없음)' + (overFiles.length ? ' — ' + overFiles.join(', ') : ''));
  /* 도구 설정 = 테스트 기준 (한쪽만 바꾸면 실패) */
  const toolSrc = (f) => { const p = path.join(__dirname, 'tools', f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
  const optPy = toolSrc('optimize_art.py'), embJs = toolSrc('embed_art.js'), embPy = toolSrc('embed_art.py');
  if (optPy) {
    const m = optPy.match(/^MAX_W, MIN_W, Q_START, Q_MIN, BUDGET = (\d+), (\d+), (\d+), (\d+), (\d+) \* 1024$/m);
    ok(m && +m[5] * 1024 === ART_BUDGET, 'optimize_art.py BUDGET = 56KB (테스트 기준과 같음)');
    ok(m && +m[1] <= 800 && +m[2] >= 320 && +m[2] <= 400 && +m[2] < +m[1] && +m[4] >= 50, 'optimize_art.py 크기: 최대 가로 ≤ 800, 최소 가로 320~400 (예산을 꼭 맞출 수 있게), 최저 품질 ≥ 50');
    ok(/def check_all\(\)/.test(optPy) && /return check_all\(\)/.test(optPy), 'optimize_art.py 가 끝에 assets/ 카드 20장 전부를 예산으로 검사');
  }
  if (embJs) ok(/const CARD_BUDGET = 56 \* 1024;/.test(embJs) && /else \{\s*fs\.writeFileSync\(htmlPath/.test(embJs), 'embed_art.js: 카드 한 장 56KB 검사 + 목표 초과면 index.html 을 쓰지 않음');
  if (embPy) ok(/^CARD_BUDGET = 56 \* 1024$/m.test(embPy) && /return 1\n    with open\(html_path, 'w'/.test(embPy), 'embed_art.py: 카드 한 장 56KB 검사 + 목표 초과면 index.html 을 쓰지 않음');
  ok(['hajun_mecha', 'hagun_mecha', 'duo_mecha', 'duo_cruiser'].every(k => HW.DESIGN_ART[k] && HW.DESIGN_ART[k].w >= 320 && HW.DESIGN_ART[k].w <= 800 && /^data:image\/webp;base64,/.test(HW.DESIGN_ART[k].src)),
    '새 그림 4장(메카·우주전함) 최적화 후 base64 내장 (아니면 python3 -I tools/optimize_art.py hajun_mecha hagun_mecha duo_mecha duo_cruiser && node tools/embed_art.js)');
  /* 얼굴 아바타 2장: 192px 이하 정사각형 WebP, 작게 (assets/ 최적화본과 같아야 함) */
  let avTotal = 0;
  for (const k of AVATAR_KEYS) {
    const a = HW.AVATAR_ART[k], bin = Buffer.from(a.src.slice(a.src.indexOf(',') + 1), 'base64');
    avTotal += a.src.length;
    const [w, h] = webpSize(bin);
    ok(ART_SRC_OK.test(a.src) && bin.toString('latin1', 0, 4) === 'RIFF' && bin.toString('latin1', 8, 12) === 'WEBP' && bin.readUInt32LE(4) + 8 === bin.length, 'avatar ' + k + ': 내장 데이터가 온전한 WebP');
    ok(w === a.w && h === a.h && w === h, 'avatar ' + k + ': 정사각형, 크기 = AVATAR_ART (' + w + 'x' + h + ')');
    ok(w >= 128 && w <= 192 && bin.length <= 16 * 1024, 'avatar ' + k + ': 192px 이하 · 16KB 이하로 최적화 (' + w + 'px, ' + bin.length + ' bytes) — 아니면 python3 -I tools/optimize_art.py --avatars && node tools/embed_art.js');
    const file = path.join(__dirname, 'assets', 'avatar-' + k + '.webp');
    if (fs.existsSync(file)) ok(fs.readFileSync(file).equals(bin), 'avatar ' + k + ': 내장 데이터 = assets/ 최적화본');
    const c = a.crop;
    ok(Array.isArray(c) && c.length === 3 && c[0] >= 0 && c[1] >= 0 && c[2] > 0 && c[0] + c[2] <= 1 + 1e-9 && (c[1] + c[2]) * a.w <= a.h + 1e-6, 'avatar ' + k + ': 얼굴 자르기 비율이 그림 안쪽');
    /* 얼굴 그림은 SVG 얼굴 위(같은 동그라미 clip 안)에 겹치고, 틀(100×100)을 빈틈없이 덮음 */
    const on = HW.avatarSVG(k, 'basic', 4, true), off = HW.avatarSVG(k, 'basic', 4), img = on.indexOf('<image class="avatar-art" href="' + a.src + '"');
    const num = (n) => Number((on.match(new RegExp('class="avatar-art"[^>]* ' + n + '="(-?[\\d.]+)"')) || [])[1]);
    ok(img > 0 && /<circle|<path/.test(on.slice(on.indexOf('clip-path='), img)) && on.indexOf('clip-path=') < img && img < on.lastIndexOf('</g>'), 'avatar ' + k + ': SVG 얼굴 위에 얼굴 그림 (못 읽으면 SVG 가 보임)');
    ok(num('x') <= 0 && num('y') <= 0 && num('x') + num('width') >= 100 && num('y') + num('height') >= 100, 'avatar ' + k + ': 얼굴 그림이 동그라미 틀을 빈틈없이 덮음');
    ok(on.lastIndexOf('stroke-width="3" opacity=".85"') > img && !/NaN|undefined/.test(on.replace(a.src, '')), 'avatar ' + k + ': 진화 빛 테두리는 얼굴 그림 위 + 숫자 정상');
    ok(!off.includes('<image') && off.includes('<svg'), 'avatar ' + k + ': photo 없이 부르면 (의상·진화 고르기) SVG 그림만');
  }
  ok(!HW.parentAvatarSVG().includes('<image'), '부모 아바타는 SVG 그대로');
  ok(avTotal < 48 * 1024, '얼굴 아바타 2장 base64 합계 48KB 미만 (' + Math.round(avTotal / 1024) + 'KB)');
  const b64 = ART_SRCS.reduce((s, src) => s + src.length, 0) + avTotal;
  ok(b64 < 1.6 * 1024 * 1024, '내장 그림(카드 20 + 아바타 2, base64) 합계 1.6MB 미만 (' + Math.round(b64 / 1024) + 'KB, 카드 원본 ' + Math.round(total / 1024) + 'KB)');
  ok(Buffer.byteLength(HTML) < 2 * 1024 * 1024, 'index.html 2MB 미만 (' + Math.round(Buffer.byteLength(HTML) / 1024) + 'KB)');
}

/* ------------------------------------------------------------------ */
section('32. 카드 전투 게임 없음 (만들지 않기로 함)');
{
  ok(!Object.keys(HW).some(k => /battle|cardStats/i.test(k)), 'HW 에 카드 전투 함수 없음');
  ok(!Object.keys(HW.ECON).some(k => /^battle/.test(k)), 'ECON 에 카드 전투 설정 없음');
  const p = HW.createDefaultData().profiles.hajun;
  ok(!('battles' in p.stats) && !('battleWins' in p.stats) && !('battles' in p.daily), '프로필에 전투 기록 필드 없음 (저장 데이터 그대로)');
  const withOld = HW.createDefaultData(); withOld.profiles.hajun.stats.battles = 3; withOld.profiles.hajun.daily.battles = 1;
  const nb = HW.normalizeData(JSON.stringify(withOld)).profiles.hajun;
  ok(!('battles' in nb.stats) && !('battles' in nb.daily), '중단된 작업에서 남았을 수 있는 battles 필드는 읽을 때 버림');
  ok(!/\.bt-|\.cstat|data-act="battle-|카드 전투|viewBattle/.test(stripArt(HTML)), 'index.html 에 카드 전투 화면·CSS·문구 없음');
}

/* ------------------------------------------------------------------ */
section('33. 동기화 필드 단위 병합 — 기존 데이터 보존');
{
  const J = JSON.stringify, ORDER = HW.HANJA.map(x => x.h);
  /* 같은 출발 데이터(공통 조상)에서 두 기기가 따로 공부 */
  HW.setDeviceId('padA');
  const base = HW.createDefaultData();
  ORDER.slice(0, 6).forEach(c => HW.learnChar(base, 'hajun', c, D('2026-12-01')));
  base.profiles.hajun.coins = 100; base.profiles.hajun.xp = 300;
  const A = HW.normalizeData(J(base)), B = HW.normalizeData(J(base));
  /* 기기 A: 한자 2개 더 + 응원 메시지 + 코인 벌기 */
  HW.setDeviceId('padA');
  HW.learnChar(A, 'hajun', ORDER[6], D('2026-12-02')); HW.learnChar(A, 'hajun', ORDER[7], D('2026-12-02'));
  A.profiles.hajun.xp = 420;
  HW.sendCheer(A, 'hajun', 'A 기기 응원', 20, '엄마', D('2026-12-02'));
  /* 기기 B (나중에 수정): 다른 한자 + 카드팩으로 코인 쓰기 + 다른 응원 */
  HW.setDeviceId('padB');
  HW.learnChar(B, 'hajun', ORDER[8], D('2026-12-03'));
  B.profiles.hajun.xp = 380;
  const coinsB0 = B.profiles.hajun.coins;
  HW.openPacks(B, 'hajun', 1, HW.mulberry32(3), D('2026-12-03'));
  const spentB = coinsB0 - B.profiles.hajun.coins;
  HW.sendCheer(B, 'hajun', 'B 기기 응원', 0, '아빠', D('2026-12-03'));
  B.profiles.hajun.cards = Object.assign({}, B.profiles.hajun.cards);
  ok(B.profiles.hajun.updatedAt > A.profiles.hajun.updatedAt, '(준비) B 가 더 최근 수정');
  const M = HW.mergeData(A, B), m = M.profiles.hajun;
  ok(ORDER.slice(0, 9).every(c => m.learned[c]), '배운 한자 = 두 기기 합집합 (9자, 최근 쪽에 덮이지 않음)');
  eq(Object.keys(m.learned).length, 9, '배운 한자 수');
  eq(m.xp, 420, 'XP = 최댓값');
  ok(m.inbox.some(x => x.msg === 'A 기기 응원') && m.inbox.some(x => x.msg === 'B 기기 응원'), '응원 메시지 = 합집합');
  eq(m.inbox.length, 2, '응원 메시지 중복 없음');
  ok(A.profiles.hajun.coins >= 120 && spentB > 0, '(준비) A 는 코인을 벌고 B 는 썼음');
  eq(m.coins, A.profiles.hajun.coins - spentB, '코인: A 에서 번 코인(응원 20 포함) + B 에서 쓴 금액 모두 반영 (소실 없음)');
  ok(Object.keys(B.profiles.hajun.cards).every(k => m.cards[k]), '카드: B 에서 뽑은 카드 보존');
  eq(m.cheerDays.join(), '2026-12-02', '응원 코인 받은 날 합집합');
  eq(J(HW.mergeData(B, A)), J(M), '병합 순서 무관');
  eq(J(HW.mergeData(M, A)), J(M), '같은 기록과 다시 병합해도 그대로 (멱등: 코인 두 번 더하지 않음)');
  eq(J(HW.mergeData(M, B)), J(M), '멱등 (B)');
  eq(J(HW.mergeData(M, HW.createDefaultData())), J(M), '빈 기기와 병합 → 그대로');
  eq(J(HW.mergeData(HW.createDefaultData(), M)), J(M), '빈 기기 쪽이 로컬이어도 그대로');
  eq(J(HW.normalizeData(J(M))), J(M), '병합 결과 JSON 왕복 보존');
  /* 이어서: 병합본을 각 기기가 받은 뒤 또 따로 쓰고 벌어도 정확히 합산 */
  const A2 = HW.normalizeData(J(M)), B2 = HW.normalizeData(J(M));
  HW.setDeviceId('padA'); HW.sendCheer(A2, 'hajun', '또 응원', 30, '엄마', D('2026-12-04'));
  HW.setDeviceId('padB'); HW.openPacks(B2, 'hajun', 1, HW.mulberry32(9), D('2026-12-04'));
  const c0 = M.profiles.hajun.coins, M2 = HW.mergeData(A2, B2).profiles.hajun;
  ok(A2.profiles.hajun.coins === c0 + 30 && B2.profiles.hajun.coins < c0, '(준비) 두 번째: A +30, B 는 팩 구매');
  eq(M2.coins, c0 + (A2.profiles.hajun.coins - c0) + (B2.profiles.hajun.coins - c0), '두 번째 동기화도 코인 정확 (양쪽 증감 모두 반영)');
  /* 구버전 데이터(장부 없음)와 병합해도 코인 보존 */
  const legacy = HW.normalizeData({ profiles: { hajun: { coins: 70, xp: 50, learned: { [ORDER[0]]: '2026-11-01', [ORDER[20]]: '2026-11-02' }, updatedAt: 5 } } });
  const ML = HW.mergeData(legacy, M).profiles.hajun;
  ok(ML.learned[ORDER[20]] && ML.learned[ORDER[0]] === '2026-11-01', '구버전 기록: 배운 한자 합집합 + 처음 배운 날은 이른 날짜');
  ok(ML.coins >= M.profiles.hajun.coins && ML.coins >= 70, '구버전 기록과 병합해도 코인이 줄지 않음');
  /* 학습 세부: 쓰기 별·SRS·주간 기록·최고 기록·메달·카드 수 */
  const P = HW.createDefaultData(), Q = HW.createDefaultData(), W = '2026-11-30';
  P.profiles.hagun.writing[ORDER[0]] = 3; Q.profiles.hagun.writing[ORDER[0]] = 1; Q.profiles.hagun.writing[ORDER[1]] = 2;
  P.profiles.hagun.weeks[W] = { xp: 100, missions: 2, qc: 5, qt: 6 }; Q.profiles.hagun.weeks[W] = { xp: 80, missions: 3, qc: 4, qt: 9 };
  P.profiles.hagun.best.fishing = 30; Q.profiles.hagun.best.fishing = 25; Q.profiles.hagun.best.memory = 12;
  P.profiles.hagun.medals.pieces = 2; Q.profiles.hagun.medals.trophies = 1; Q.profiles.hagun.medals.pieces = 0;
  P.profiles.hagun.speed['g8-u1'] = { best: 41000, runs: 3, perfect: 1 }; Q.profiles.hagun.speed['g8-u1'] = { best: 39000, runs: 1, perfect: 1 };
  P.profiles.hagun.lastDay = '2026-12-05'; P.profiles.hagun.streak = 4; P.profiles.hagun.bestStreak = 9;
  Q.profiles.hagun.lastDay = '2026-12-06'; Q.profiles.hagun.streak = 5; Q.profiles.hagun.bestStreak = 5;
  P.profiles.hagun.updatedAt = 50; Q.profiles.hagun.updatedAt = 40;
  const g = HW.mergeData(P, Q).profiles.hagun;
  ok(g.writing[ORDER[0]] === 3 && g.writing[ORDER[1]] === 2, '쓰기 별 = 글자별 최댓값');
  eq(J(g.weeks[W]), J({ xp: 100, missions: 3, qc: 5, qt: 9 }), '주간 기록 = 항목별 최댓값');
  ok(g.best.fishing === 30 && g.best.memory === 12, '미니게임 최고 기록 = 최댓값');
  eq(J(g.speed['g8-u1']), J({ best: 39000, runs: 3, perfect: 1 }), '스피드런: 최고(가장 빠른) 기록·횟수 보존');
  ok(g.lastDay === '2026-12-06' && g.streak === 5 && g.bestStreak === 9, '연속일수: 마지막 공부일이 늦은 쪽 + 최고 연속은 최댓값');
  ok(g.medals.trophies === 1 && g.medals.pieces === 0, '메달 조각 → 트로피 변환은 두 번 세지 않음');
  HW.setDeviceId('local');
}

section('34. 부모 응원 코인 하루 1회 · 부모 보기 연속일수 · 부모 잠금');
{
  const d = HW.createDefaultData(), t = D('2026-12-15');
  let r = HW.sendCheer(d, 'hajun', '첫 응원', 20, '엄마', t);
  ok(r.ok && !r.coinBlocked && d.profiles.hajun.coins === 20, '첫 응원 코인 지급');
  ok(HW.cheerCoinGivenToday(d.profiles.hajun, t) && !HW.cheerCoinGivenToday(d.profiles.hagun, t), '오늘 받았는지 아이별로 구분');
  r = HW.sendCheer(d, 'hajun', '두 번째', 50, '아빠', new Date(t.getTime() + 3600000));
  ok(r.ok && r.coinBlocked && r.message.coins === 0 && d.profiles.hajun.coins === 20, '같은 날 두 번째: 메시지만, 코인 없음 (엄마/아빠 합쳐 하루 1번)');
  r = HW.sendCheer(d, 'hajun', '', 10, '엄마', t);
  ok(!r.ok && r.error === 'coin-daily' && d.profiles.hajun.coins === 20, '같은 날 코인만 보내기 → 거부');
  ok(HW.sendCheer(d, 'hagun', '하건 응원', 20, '엄마', t).ok && d.profiles.hagun.coins === 20, '다른 아이는 따로 1번');
  ok(!HW.sendCheer(d, 'hajun', '다음날', 20, '엄마', D('2026-12-16')).coinBlocked && d.profiles.hajun.coins === 40, '다음 날은 다시 지급');
  /* 다른 부모 기기에서 이미 준 것도 동기화 후 막힘 */
  const o = HW.createDefaultData(); HW.sendCheer(o, 'hagun', '아빠 패드', 10, '아빠', D('2026-12-20'));
  const mm = HW.mergeData(HW.createDefaultData(), o);
  ok(HW.sendCheer(mm, 'hagun', '엄마 패드', 10, '엄마', D('2026-12-20')).coinBlocked, '동기화된 다른 기기의 응원 코인도 하루 1번에 포함');

  /* 부모 보기 연속일수 = streakInfo (끊긴 연속은 0) */
  const s = HW.createDefaultData(), p = s.profiles.hajun;
  p.streak = 6; p.bestStreak = 6; p.lastDay = '2026-12-10'; p.freezes = 0;
  let sum = HW.parentSummary(s, 'hajun', D('2026-12-15'));
  ok(sum.streak === 0 && sum.streak === HW.streakInfo(p, D('2026-12-15')).streak && sum.bestStreak === 6, '며칠 쉬면 부모 보기 연속도 0 (저장값 6이 아니라)');
  sum = HW.parentSummary(s, 'hajun', D('2026-12-11'));
  ok(sum.streak === 6 && !sum.studiedToday && sum.streakAlive, '어제까지 공부 → 연속 유지');
  p.freezes = 2; sum = HW.parentSummary(s, 'hajun', D('2026-12-13'));
  eq(sum.streak, HW.streakInfo(p, D('2026-12-13')).streak, '보호권으로 이어지는 연속도 화면과 같은 값');

  /* 부모 잠금: PIN 전용 (계산 문제 없음) + 복구 코드 */
  ok(typeof HW.parentGateProblem === 'undefined', '계산 문제 함수(parentGateProblem) 제거됨');
  ok(!CODE.includes('계산 문제') && !/parentGateProblem|extGate|newGate|time-gate-new|parent-gate-new|pin-clear/.test(CODE), '앱 어디에도 계산 문제 문구·코드·PIN 끄기 없음');
  ok(HW.pinHash('1234') === HW.pinHash('1234') && HW.pinHash('1234') !== HW.pinHash('1235') && !HW.pinHash('1234').includes('1234'), 'PIN 해시');
  ok(/^p[0-9a-z]{1,10}$/.test(HW.pinHash('123456')), 'PIN 해시 형식은 기존 prefs 검증 정규식과 같음');
  const rng = HW.mulberry32(5), codes = new Set();
  for (let i = 0; i < 30; i++) { const c = HW.makeRecoveryCode(rng); codes.add(c); ok(/^\d{8}$/.test(c), '복구 코드 숫자 8자리 #' + i); }
  ok(codes.size >= 29, '복구 코드는 매번 다름');
  const rc = HW.makeRecoveryCode(rng), rh = HW.recoveryHash(rc);
  ok(/^r[0-9a-z]{1,10}$/.test(rh) && !rh.includes(rc), '복구 코드 해시 (원문 아님)');
  ok(HW.recoveryHash(rc.slice(0, 4) + '-' + rc.slice(4)) === rh && HW.recoveryHash(' ' + rc + ' ') === rh, '복구 코드: 하이픈·공백 무시');
  ok(HW.recoveryHash('1234567') === '' && HW.recoveryHash('abcdefgh') === '' && HW.recoveryHash('') === '', '복구 코드: 8자리 숫자가 아니면 빈 값');
  ok(HW.recoveryHash('12345678') !== HW.pinHash('12345678'), '복구 코드 해시와 PIN 해시는 구분됨');
}

section('35. 퀴즈: 아직 안 배운 한자는 낱말·예문에 나오지 않음');
{
  const ORDER = HW.HANJA.map(x => x.h), RE = /[\u3400-\u9fff\uf900-\ufaff]/g;
  [4, 8, 15, 30, 60, ORDER.length].forEach(n => {
    const pool = ORDER.slice(0, n); let leak = 0, total = 0; const types = {};
    for (let i = 0; i < 120; i++) HW.generateQuiz(pool, 10, HW.mulberry32(100 + i)).forEach(q => {
      total++; types[q.type] = 1;
      const txt = [q.prompt, (q.options || []).map(o => o.label).join(''), (q.tiles || []).join(''), q.word || '', (q.pairs || []).map(x => x.char).join('')].join('');
      (txt.match(RE) || []).forEach(c => { if (!pool.includes(c)) leak++; });
    });
    eq(leak, 0, '배운 ' + n + '자: 안 배운 한자 노출 0');
    ok(total === 1200, '배운 ' + n + '자: 문제 수 유지');
    if (n >= 30) ok(['s2w', 'blank', 'find', 'w2r', 'build'].every(t => types[t]), '배운 ' + n + '자: 예문·낱말 유형도 계속 나옴');
  });
}

section('37. 하루 사용시간 제한 — 20분 경계 · 연장 · 날짜 변경 · 병합 감소 없음 · 아이별 분리');
{
  const day = '2026-12-29', t0 = D(day), t1 = D('2026-12-30');
  const d = HW.createDefaultData();
  HW.setDeviceId('pada');
  let st = HW.screenStatus(d.profiles.hajun, t0);
  eq(HW.ECON.screenMin, 20, '기본 하루 20분');
  ok(st.limit === 1200 && st.left === 1200 && st.used === 0 && !st.over, '처음: 20분(1200초) 모두 남음');
  eq(J(d.profiles.hajun.screen), '{}', '상태를 보기만 해서는 데이터가 생기지 않음');
  HW.addScreenTime(d, 'hajun', 600, t0); st = HW.addScreenTime(d, 'hajun', 599, t0);
  ok(st.used === 1199 && st.left === 1 && !st.over, '19분 59초: 1초 남음, 아직 잠기지 않음');
  st = HW.addScreenTime(d, 'hajun', 1, t0);
  ok(st.used === 1200 && st.left === 0 && st.over, '정확히 20분: 끝 (over)');
  eq(HW.addScreenTime(d, 'hajun', 5000, t0).used, 1800, '한 번에 더하는 시간은 최대 600초 (시계 튐 방지)');
  /* 아이별 분리 */
  const g = HW.screenStatus(d.profiles.hagun, t0);
  ok(g.used === 0 && g.left === 1200 && !g.over, '하준이 시간을 다 써도 하건은 20분 그대로 (아이별 분리)');
  HW.addScreenTime(d, 'hagun', 30, t0);
  ok(HW.screenStatus(d.profiles.hagun, t0).used === 30 && HW.screenStatus(d.profiles.hajun, t0).used === 1800, '하건 사용은 하건에게만 누적');
  /* 연장 */
  const d2 = HW.createDefaultData();
  HW.addScreenTime(d2, 'hajun', 600, t0); HW.addScreenTime(d2, 'hajun', 600, t0);
  ok(HW.screenStatus(d2.profiles.hajun, t0).over, '연장 전: 20분 사용 → 잠김');
  ok(!HW.extendScreen(d2, 'hajun', 7, t0).ok && !HW.extendScreen(d2, 'hajun', 0, t0).ok && !HW.extendScreen(d2, 'hajun', -5, t0).ok, '연장은 +5/+10/+20 선택지만');
  let r = HW.extendScreen(d2, 'hajun', 5, t0);
  ok(r.ok && r.status.ext === 300 && r.status.limit === 1500 && r.status.left === 300 && !r.status.over, '+5분 연장 → 5분 남음, 잠금 풀림');
  HW.addScreenTime(d2, 'hajun', 299, t0); ok(!HW.screenStatus(d2.profiles.hajun, t0).over, '연장분 경계: 4분 59초까지는 열림');
  HW.addScreenTime(d2, 'hajun', 1, t0); ok(HW.screenStatus(d2.profiles.hajun, t0).over, '연장분을 다 쓰면 다시 잠김');
  ok(HW.extendScreen(d2, 'hajun', 10, t0).ok && HW.extendScreen(d2, 'hajun', 20, t0).ok, '+10분 · +20분 연장');
  eq(HW.screenStatus(d2.profiles.hajun, t0).ext, 35 * 60, '연장분 합계 35분');
  [20, 20, 20, 20].forEach(m => HW.extendScreen(d2, 'hajun', m, t0));
  eq(HW.screenStatus(d2.profiles.hajun, t0).ext, 115 * 60, '연장 115분');
  r = HW.extendScreen(d2, 'hajun', 10, t0);
  ok(!r.ok && r.error === 'max', '하루 연장 상한 120분 초과 거부');
  ok(HW.extendScreen(d2, 'hajun', 5, t0).ok && HW.screenStatus(d2.profiles.hajun, t0).ext === 7200, '상한까지는 연장 가능 (120분)');
  eq(HW.screenStatus(d2.profiles.hagun, t0).ext, 0, '연장은 그 아이에게만');
  ok(d2.profiles.hajun.updatedAt > 0, '연장은 기록 변경 시각(updatedAt)을 올림');
  /* 날짜 변경 (dayKey 기준, 자정) */
  const s1 = HW.screenStatus(d2.profiles.hajun, t1);
  ok(s1.used === 0 && s1.ext === 0 && s1.left === 1200 && !s1.over, '다음 날: 사용·연장 초기화, 다시 20분');
  ok(HW.screenStatus(d2.profiles.hajun, t0).used === 1500 && HW.screenStatus(d2.profiles.hajun, t0).ext === 7200, '지난 날 기록(사용 1500초·연장 120분)은 그대로 보관');
  const d3 = HW.createDefaultData();
  HW.addScreenTime(d3, 'hajun', 600, new Date('2026-12-29T23:59:30')); HW.addScreenTime(d3, 'hajun', 600, new Date('2026-12-29T23:59:50'));
  ok(HW.screenStatus(d3.profiles.hajun, new Date('2026-12-29T23:59:59')).over, '23:59:59: 아직 그날 → 잠김');
  ok(!HW.screenStatus(d3.profiles.hajun, new Date('2026-12-30T00:00:00')).over && HW.screenStatus(d3.profiles.hajun, new Date('2026-12-30T00:00:00')).left === 1200, '00:00:00 자정이 지나면 새 날 20분');
  HW.addScreenTime(d3, 'hajun', 10, new Date('2026-12-30T00:00:10'));
  ok(d3.profiles.hajun.screen['2026-12-29'].u.pada === 1200 && d3.profiles.hajun.screen['2026-12-30'].u.pada === 10, '자정 넘어 쓴 시간은 새 날 칸에');
  for (let i = 0; i < 20; i++) HW.addScreenTime(d3, 'hajun', 1, D(HW.addDays('2027-01-01', i)));
  eq(Object.keys(d3.profiles.hajun.screen).length, HW.SCREEN_KEEP, '최근 ' + HW.SCREEN_KEEP + '일만 보관');
  ok(d3.profiles.hajun.screen['2027-01-20'] && !d3.profiles.hajun.screen['2026-12-29'], '오래된 날부터 정리');
  /* 기존 데이터/백업 호환 (normalize 기본값) */
  const old = JSON.parse(J(HW.createDefaultData())); delete old.profiles.hajun.screen; delete old.profiles.hagun.screen; old.profiles.hajun.xp = 50;
  const on = HW.normalizeData(old);
  ok(J(on.profiles.hajun.screen) === '{}' && HW.screenStatus(on.profiles.hajun, t0).left === 1200 && on.profiles.hajun.xp === 50, '예전 데이터(screen 없음) → 기본값 {} · 20분 · 기존 기록 유지');
  const junk = HW.normalizeData({ profiles: { hajun: { screen: { 'bad': { u: { pada: 5 } }, '2026-12-29': { u: { 'BAD KEY': 5, pada: -3, padb: 'x', padc: 999999, padd: 12.7 }, x: 'nope' }, '2026-12-28': null } } } });
  eq(J(junk.profiles.hajun.screen), J({ '2026-12-29': { u: { pada: 0, padb: 0, padc: 86400, padd: 12 }, x: {} } }), 'screen 정리: 잘못된 날짜·기기 이름·음수·큰 값 정리');
  eq(J(HW.normalizeData(J(d2)).profiles.hajun.screen), J(d2.profiles.hajun.screen), 'JSON 왕복(백업)에도 사용시간·연장 유지');
  /* 병합: 같은 날은 기기별 최댓값 → 감소 없음 */
  const base = HW.createDefaultData();
  HW.setDeviceId('pada'); HW.addScreenTime(base, 'hajun', 400, t0);
  const A = JSON.parse(J(base)), B = JSON.parse(J(base));
  HW.setDeviceId('pada'); HW.addScreenTime(A, 'hajun', 300, t0);                     /* A 패드: 400 → 700 */
  HW.setDeviceId('padb'); HW.addScreenTime(B, 'hajun', 300, t0); HW.extendScreen(B, 'hajun', 5, t0);   /* B 패드(예전 복사본): 다른 칸에 300 + 연장 5분 */
  HW.addScreenTime(B, 'hagun', 100, t0);
  const sa = HW.screenStatus(A.profiles.hajun, t0), sb = HW.screenStatus(B.profiles.hajun, t0);
  const m1 = HW.mergeData(A, B), m2 = HW.mergeData(B, A);
  const ms1 = HW.screenStatus(m1.profiles.hajun, t0), ms2 = HW.screenStatus(m2.profiles.hajun, t0);
  ok(ms1.used === 1000 && ms1.ext === 300, '병합: 두 패드 사용 합산 (A 700 + B 300 = 1000초) · 연장 5분 유지');
  ok(ms1.used >= sa.used && ms1.used >= sb.used && ms1.ext >= sa.ext && ms1.ext >= sb.ext, '병합 후 사용시간·연장분이 어느 쪽보다도 줄지 않음');
  eq(J(m1.profiles.hajun.screen), J(m2.profiles.hajun.screen), '병합 순서와 무관 (A+B = B+A)');
  eq(J(HW.mergeData(m1, m1).profiles.hajun.screen), J(m1.profiles.hajun.screen), '같은 데이터를 다시 병합해도 그대로 (두 번 더해지지 않음)');
  eq(m1.profiles.hajun.screen[day].u.pada, 700, '같은 기기 칸은 최댓값 (예전 400 → 최신 700)');
  ok(HW.screenStatus(m1.profiles.hagun, t0).used === 100 && HW.screenStatus(m1.profiles.hajun, t0).used === 1000, '병합해도 아이별 분리 유지');
  const A2 = JSON.parse(J(A)); HW.setDeviceId('pada'); HW.addScreenTime(A2, 'hajun', 5, t1);
  const m3 = HW.mergeData(A2, B);
  ok(m3.profiles.hajun.screen[day] && m3.profiles.hajun.screen['2026-12-30'] && HW.screenStatus(m3.profiles.hajun, t0).used === 1000, '다른 날 기록도 모두 보존');
  /* 우회 방지: 새 패드(초기 데이터) / 사용시간만 있는 프로필도 병합에서 사라지지 않음 */
  const lockedRemote = HW.createDefaultData(); HW.setDeviceId('pada'); HW.addScreenTime(lockedRemote, 'hajun', 600, t0); HW.addScreenTime(lockedRemote, 'hajun', 600, t0);
  ok(!lockedRemote.profiles.hajun.updatedAt && !lockedRemote.profiles.hajun.xp, '(준비) 사용시간 말고는 아무 기록도 없는 프로필');
  const fresh = HW.createDefaultData();
  ok(HW.screenStatus(HW.mergeData(fresh, lockedRemote).profiles.hajun, t0).over, '새 패드(초기화 데이터)와 병합 → 오늘 시간 끝 상태 그대로 (초기화로 우회 불가)');
  ok(HW.screenStatus(HW.mergeData(lockedRemote, fresh).profiles.hajun, t0).over, '반대 순서 병합도 끝 상태 유지');
  const studied = HW.createDefaultData(); HW.setDeviceId('padb'); HW.learnChar(studied, 'hajun', HW.HANJA_ORDER[0], t0);
  const m4 = HW.mergeData(studied, lockedRemote);
  ok(HW.screenStatus(m4.profiles.hajun, t0).used === 1200 && m4.profiles.hajun.learned[HW.HANJA_ORDER[0]], '공부 기록 있는 패드 + 사용시간만 있는 패드 병합 → 둘 다 보존');
  /* 벽시계: 시작하면 앱을 닫아도 실제 지난 시간 차감 */
  const w = HW.createDefaultData(); HW.setDeviceId('pada');
  ok(HW.startScreen(w, 'hajun', t0).started, '벽시계: 처음 열면 시작 시각 저장');
  ok(!HW.startScreen(w, 'hajun', new Date(t0.getTime() + 60000)).started, '벽시계: 다시 열어도 시작 시각은 안 바뀜 (멈추지 않음)');
  let wst = HW.screenStatus(w.profiles.hajun, new Date(t0.getTime() + 5 * 60000));
  ok(wst.used === 300 && wst.left === 900 && wst.running, '벽시계: 5분 닫아 두면 5분 차감 (남은 15분)');
  wst = HW.screenStatus(w.profiles.hajun, new Date(t0.getTime() + 25 * 60000));
  ok(wst.over && wst.left === 0 && wst.used === 1200, '벽시계: 20분 넘게 닫아 두면 다시 열 때 잠김 (사용 표시는 한도까지)');
  ok(HW.screenStatus(w.profiles.hagun, new Date(t0.getTime() + 25 * 60000)).left === 1200, '벽시계: 시작 안 한 형제는 그대로 20분');
  const wExtAt = new Date(t0.getTime() + 2 * 3600000);
  const wr = HW.extendScreen(w, 'hajun', 5, wExtAt);
  ok(wr.ok && wr.status.left === 300 && !wr.status.over, '벽시계: 오래 지난 뒤 +5분 연장하면 지금부터 5분');
  ok(HW.screenStatus(w.profiles.hajun, new Date(wExtAt.getTime() + 4 * 60000)).left === 60, '벽시계: 연장분도 닫아 두면 흘러감');
  /* 예전 방식 누적만 있던 데이터: 남은 시간 보존한 채 벽시계로 전환 */
  const leg = HW.createDefaultData(); leg.profiles.hajun.screen[day] = { u: { otherpad: 600 }, x: {} };
  HW.startScreen(leg, 'hajun', t0);
  ok(HW.screenStatus(leg.profiles.hajun, t0).left === 600, '벽시계 전환: 예전 누적 10분 → 남은 10분 보존');
  ok(HW.screenStatus(leg.profiles.hajun, new Date(t0.getTime() + 10 * 60000)).over, '벽시계 전환: 그 뒤 10분 닫으면 잠김');
  /* 병합: 먼저 시작한 쪽 / 연장한 쪽 시작 시각 유지 */
  const wA = HW.createDefaultData(); HW.startScreen(wA, 'hajun', t0);
  const wB = HW.createDefaultData(); HW.startScreen(wB, 'hajun', new Date(t0.getTime() + 5 * 60000));
  ok(HW.screenStatus(HW.mergeData(wA, wB).profiles.hajun, new Date(t0.getTime() + 5 * 60000)).left === 900, '벽시계 병합: 먼저 시작한 패드 기준 (시간 되돌아가지 않음)');
  const wC = JSON.parse(J(wA)); HW.extendScreen(wC, 'hajun', 5, wExtAt);
  const wM = HW.mergeData(wA, wC);
  ok(HW.screenStatus(wM.profiles.hajun, wExtAt).left === 300 && HW.screenStatus(wM.profiles.hajun, wExtAt).ext === 300, '벽시계 병합: 연장한 패드의 시작 시각·연장분 유지');
  eq(J(HW.normalizeData(J(w)).profiles.hajun.screen), J(w.profiles.hajun.screen), '벽시계: JSON 왕복에도 시작 시각 유지');
  const junkA = HW.normalizeData({ profiles: { hajun: { screen: { [day]: { u: {}, x: {}, a: 'x' } } } } });
  ok(!junkA.profiles.hajun.screen[day].a, '벽시계: 잘못된 시작 시각은 정리');
  HW.setDeviceId('local');
}

section('38. 하루 사용시간 화면 — 남은 시간 표시 · 5분/1분 알림 · 잠금 · 형제 전환 · 부모 연장 · 자정');
{
  /* 흔들림 금지: 남은 시간 표시·사용시간 알림은 움직이지 않거나 기존 부드러운 나타남/사라짐만 */
  const rule = (sel) => { const m = HTML.match(new RegExp('(?:^|\\n|\\})' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}')); return m ? m[1] : null; };
  ok(rule('.time-pill') !== null && !/animation/.test(rule('.time-pill')) && !/animation/.test(rule('.time-pill.low') || '') && !/animation/.test(rule('.time-pill.out') || ''), '남은 시간 표시: 애니메이션 없음');
  const soft = rule('.toast.soft') || '';
  ok(/animation:toastIn [^,]+,toastOut /.test(soft) && !/shake|wiggle|bounce|pulse/i.test(soft), '사용시간 알림 토스트: 부드러운 나타남/사라짐만 (흔들림 없음)');
  ok(/id="timePill"[^>]*role="timer"/.test(HTML), '헤더에 남은 시간(role=timer) 자리');

  const els = {}, listeners = {}, winL = {}, intervals = [], made = [];
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', hidden: id === 'recovery', className: '', value: '', dataset: {}, style: {}, disabled: false, title: '',
    classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return null; }, clientWidth: 320 });
  /* 시계를 테스트가 움직임 (UI·코어 모두 이 Date 사용) */
  let T = new Date('2026-12-29T15:00:00').getTime();
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const KEY = 'hanjaWorld.v1', today = '2026-12-29';
  const seed = HW.createDefaultData();
  seed.profiles.hajun.screen[today] = { u: { otherpad: 1200 - 301 }, x: {} };   /* 다른 패드에서 이미 14분 59초 사용 → 5분 1초 남음 */
  const store = { 'hanjaWorld.current': 'hajun', 'hanjaWorld.device': 'testpad', [KEY]: J(seed) };
  const document = {
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return els[id] || (els[id] = mkEl(id)); } return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    createElement() { const e = mkEl('tmp'); made.push(e); return e; },
    documentElement: {}, hidden: false, body: { appendChild() {} }
  };
  const ctx = {
    document, console: { log() {}, error() {} }, setTimeout() { return 0; }, clearTimeout() {}, Date: FakeDate, Math, JSON, Promise,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { hash: '', reload() {} }, history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), scrollTo() {}, confirm: () => true,
    addEventListener(type, fn) { (winL[type] = winL[type] || []).push(fn); }, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  let bootErr = null;
  try { vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); vm.runInContext(script('hw-ui'), ctx); } catch (e) { bootErr = e; }
  ok(!bootErr, '사용시간 UI 부팅 ' + (bootErr && bootErr.message));
  const W = ctx.HW;
  const app = () => els.app.innerHTML, saved = () => JSON.parse(store[KEY]);
  const scrOf = (pid, k) => { const e = saved().profiles[pid].screen[k || today] || { u: {}, x: {} }; return { used: Object.values(e.u).reduce((a, b) => a + b, 0), ext: Object.values(e.x).reduce((a, b) => a + b, 0) }; };
  const liveUsed = (pid) => W.screenStatus(saved().profiles[pid], new Date(T)).used;
  function click(act, arg) { const el = { dataset: { act, arg }, disabled: false }; (listeners.click || []).forEach(fn => fn({ target: { closest: () => el } })); }
  const tick = (intervals.find(t => t.ms === 1000) || {}).fn;
  ok(!!tick, '1초마다 사용시간 타이머 등록');
  const step = (ms, n) => { for (let i = 0; i < (n || 1); i++) { T += ms; tick(); } };
  const toasts = (s) => made.filter(e => String(e.textContent).includes(s));
  const visible = (hidden) => { document.hidden = hidden; (listeners.visibilitychange || []).forEach(f => f()); };
  const LOCK = '오늘 한자 시간 끝';
  const noMath = () => !/\d+ × \d+[^<]*= \?/.test(app()) && !app().includes('계산') && !app().includes('확인 문제') && !app().includes('다른 문제');
  if (tick) {
    ok(els.timePill.hidden === false && els.timeVal.textContent === '5:01', '헤더에 남은 시간 표시 (5:01) ' + els.timeVal.textContent);
    ok(app().includes('형제 대결 보드') && !app().includes(LOCK), '시간이 남아 있으면 홈 정상');
    tick();   /* 시작 기준 시각 */
    step(1000);
    ok(els.timeVal.textContent === '5:00' && /\blow\b/.test(els.timePill.className), '1초 흐름 → 5:00, 5분 이하 색 표시(움직임 없음)');
    eq(toasts('5분 남았어요').length, 1, '5분 남았을 때 알림 1번');
    ok(toasts('5분 남았어요').every(e => e.className === 'toast soft'), '5분 알림은 부드러운 토스트');
    step(60000);
    eq(els.timeVal.textContent, '4:00', '벽시계: 1분 닫아 두면 실제 지난 1분 차감');
    step(1000, 180);
    eq(els.timeVal.textContent, '1:00', '1분 남음');
    eq(toasts('1분 남았어요').length, 1, '1분 남았을 때 알림 1번');
    eq(toasts('5분 남았어요').length, 1, '5분 알림은 다시 뜨지 않음');
    ok(saved().profiles.hajun.screen[today].a > 0, '시작 시각이 저장됨 (벽시계)');
    eq(saved().profiles.hajun.screen[today].u.otherpad, 899, '예전 누적 칸은 그대로 보존');
    /* 화면이 숨겨져도 멈추지 않음 */
    visible(true); T += 30000; visible(false);
    eq(els.timeVal.textContent, '0:30', '벽시계: 화면 숨긴 30초도 차감');
    step(1000);
    eq(els.timeVal.textContent, '0:29', '다시 보이면 남은 시간 그대로 이어짐');
    click('nav', 'learn');
    step(1000, 59);
    ok(app().includes(LOCK) && els.timeVal.textContent === '끝' && /\bout\b/.test(els.timePill.className), '20분 끝 → 잠금 화면 + 헤더 "끝"');
    eq(liveUsed('hajun'), 1200, '잠길 때 사용시간은 한도 1200초');
    step(1000, 10);
    eq(liveUsed('hajun'), 1200, '잠긴 뒤에도 사용 표시는 한도까지만');
    click('nav', 'learn'); ok(app().includes(LOCK) && !app().includes('오늘 미션'), '잠금 중 메뉴 이동해도 잠금 화면');
    click('nav', 'cards'); ok(app().includes(LOCK) && !app().includes('카드팩 상점'), '잠금 중 카드북도 막힘');
    click('quiz-start'); click('game-start', 'fishing'); click('pack', '1'); click('chest-open');
    ok(app().includes(LOCK) && !els.overlayRoot.innerHTML.includes('카드팩'), '잠금 중 퀴즈·게임·카드팩 동작 무시');
    ok(app().includes('data-act="profile" data-arg="hagun"') && app().includes('하건(으)로 바꾸기 · 남은 20분'), '다른 아이(하건)는 남은 시간이 있으면 바꾸기 버튼');
    /* 다른 아이로 바꾸면 그 아이 시간으로 */
    click('profile', 'hagun');
    ok(!app().includes(LOCK) && els.timeVal.textContent === '20:00', '하건으로 바꾸면 잠금 없음 + 하건 20:00');
    step(1000, 3);
    eq(els.timeVal.textContent, '19:57', '하건 시간으로 누적 (19:57)');
    click('profile', 'hajun');
    eq(liveUsed('hagun'), 3, '프로필을 바꿔도 하건 시작 시각 유지 (3초 경과)');
    ok(app().includes(LOCK), '하준으로 돌아오면 다시 잠금');
    eq(liveUsed('hajun'), 1200, '하건이 쓴 시간은 하준에게 더해지지 않음');
    /* 연장: PIN 이 없으면 연장 불가 (계산 문제 없음) → 부모 보기로 가는 길 */
    ok(app().includes('부모님 연장') && app().includes('아직 부모 PIN이 없어서 연장할 수 없어요') && app().includes('부모 보기에서 PIN을 정해 주세요'), 'PIN 없음: 연장 대신 PIN 먼저 정하라는 안내');
    ok(!app().includes('data-act="time-ext"') && !app().includes('id="extAns"') && noMath(), 'PIN 없음: 연장 버튼·입력·계산 문제 없음');
    ok(app().includes('data-act="profile" data-arg="parent"'), 'PIN 없음: 부모 보기로 가는 버튼');
    click('time-ext', '5'); document.querySelector('#extAns').value = '1234'; click('time-ext', '5');
    ok(scrOf('hajun').ext === 0 && app().includes(LOCK), 'PIN 없음: 연장 동작을 보내도 연장 안 됨');
    /* 부모 보기로 가서 PIN 정하기 → 바로 열림 */
    click('profile', 'parent');
    ok(app().includes('부모 PIN 정하기') && app().includes('id="setupPin"') && app().includes('id="setupPin2"') && !app().includes('오늘 사용시간') && noMath(), 'PIN 없음: 부모 보기 첫 진입 = PIN 정하기 화면');
    document.querySelector('#setupPin').value = '1357'; document.querySelector('#setupPin2').value = '1357'; click('parent-pin-setup');
    ok(app().includes('오늘 사용시간') && app().includes('PIN 복구 코드'), 'PIN 정하면 바로 부모 보기 열림 + 복구 코드 표시');
    click('profile', 'hajun');
    ok(app().includes(LOCK) && app().includes('부모님 PIN') && app().includes('data-act="time-ext" data-arg="5"') && app().includes('data-arg="10"') && app().includes('data-arg="20"') && noMath(), '잠금 화면: PIN 입력 + 연장 +5/+10/+20분 (계산 문제 없음)');
    click('time-ext', '5');
    eq(scrOf('hajun').ext, 0, 'PIN 없이 연장 버튼 → 연장 안 됨');
    document.querySelector('#extAns').value = '1358'; click('time-ext', '5');
    ok(scrOf('hajun').ext === 0 && app().includes(LOCK), '틀린 PIN → 연장 안 됨 · 계속 잠김');
    document.querySelector('#extAns').value = '1357'; click('time-ext', '7');
    eq(scrOf('hajun').ext, 0, '선택지에 없는 연장(+7분) 거부');
    document.querySelector('#extAns').value = '1357'; click('time-ext', '5');
    ok(scrOf('hajun').ext === 300 && !app().includes(LOCK) && els.timeVal.textContent === '5:00', '맞는 PIN + 5분 → 연장, 잠금 풀림 (5:00)');
    /* 연장분 다 쓰면 다시 잠김 → 3번 틀리면 잠깐 막힘 */
    tick(); step(1000, 300);
    ok(app().includes(LOCK), '연장분을 다 쓰면 다시 잠김');
    for (let i = 0; i < 3; i++) { document.querySelector('#extAns').value = '1111'; click('time-ext', '20'); }
    ok(app().includes('잠깐 쉬어요') && /data-act="time-ext" data-arg="20" disabled/.test(app()), '연장 PIN을 3번 틀리면 1분 동안 막힘');
    document.querySelector('#extAns').value = '1357'; click('time-ext', '20');
    eq(scrOf('hajun').ext, 300, '막힌 동안에는 맞는 PIN도 연장 불가');
    T += 61000; tick();
    ok(app().includes('id="extAns"') && !app().includes('잠깐 쉬어요') && app().includes(LOCK), '1분 뒤 저절로 PIN 입력칸 다시 표시');
    /* 부모 보기: 누적 없음 + 아이별 사용시간 + 연장 */
    const hj0 = liveUsed('hajun'), hg0 = liveUsed('hagun');
    click('profile', 'parent');
    ok(els.timePill.hidden === true, '부모 화면에서는 남은 시간 표시 숨김');
    step(1000, 20);
    ok(liveUsed('hajun') === hj0 && liveUsed('hagun') === hg0 + 20, '부모 잠금 화면에서도 시작된 벽시계는 멈추지 않음');
    ok(app().includes('부모 보기 잠금') && app().includes('id="gateAns"') && noMath(), 'PIN 있음: 부모 보기는 PIN 입력으로');
    document.querySelector('#gateAns').value = '1357'; click('parent-unlock');
    const kv = (k, v) => '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>';
    ok(app().includes('오늘 사용시간') && app().includes(kv('사용', '25분')) && app().includes(kv('사용', '6분 24초')), '부모 보기: 아이별 오늘 사용시간 (하준 25분 · 하건 6분 24초)');
    ok(app().includes(kv('남은 시간', '<span style="color:#b91c1c">끝 (잠김)</span>')) && app().includes(kv('남은 시간', '13분 36초')), '부모 보기: 아이별 남은 시간');
    ok(app().includes(kv('오늘 연장', '5분')) && app().includes(kv('오늘 연장', '없음')) && app().includes('data-act="parent-ext" data-arg="hagun:10"'), '부모 보기: 연장분 + 아이별 연장 버튼');
    step(1000, 20);
    ok(liveUsed('hajun') === hj0 && liveUsed('hagun') === hg0 + 40, '부모 보기에서도 벽시계 계속 흐름');
    click('parent-ext', 'hagun:10');
    eq(scrOf('hagun').ext, 600, '부모 보기에서 하건 +10분 연장');
    /* 잠금 화면 연장도 PIN 으로 */
    click('profile', 'hajun');
    ok(app().includes(LOCK) && app().includes('부모님 PIN') && noMath(), 'PIN 설정 후: 연장은 PIN으로');
    document.querySelector('#extAns').value = '2468'; click('time-ext', '10');
    eq(scrOf('hajun').ext, 300, '틀린 PIN → 연장 안 됨');
    document.querySelector('#extAns').value = '1357'; click('time-ext', '10');
    ok(scrOf('hajun').ext === 900 && !app().includes(LOCK) && els.timeVal.textContent === '10:00', '맞는 PIN + 10분 → 연장 (10:00)');
    tick(); step(1000, 600);
    ok(app().includes(LOCK), '연장분 다 쓰면 다시 잠김');
    /* 자정이 지나면 새 날 20분 */
    visible(true); T = new Date('2026-12-30T00:00:01').getTime(); visible(false); tick();   /* 밤새 패드가 꺼져 있다가 다음 날 켬 */
    ok(!app().includes(LOCK) && els.timeVal.textContent === '20:00', '자정이 지나면 잠금 풀리고 새 날 20:00');
    step(1000, 10);
    eq(W.screenStatus(saved().profiles.hajun, new Date(T)).used, 10, '새 날 벽시계 시작 (10초 경과)');
    ok(saved().profiles.hajun.screen[today].a > 0 && scrOf('hajun', today).ext === 900, '어제 기록(시작 시각·연장 15분)은 그대로');
    const rec = els.recovery && els.recovery.hidden === false ? els.recoveryMsg.textContent : null;
    ok(!rec, '복구 화면이 뜨지 않음 (사용시간 흐름) ' + (rec || ''));
  }
}

section('40. 부모 PIN 전용 — 기존 PIN 기기 유지 · 복구 코드 없을 때 안내 · 틀린 PIN 3번 1분 쉬기');
{
  const els = {}, listeners = {}, intervals = [], made = [];
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', hidden: id === 'recovery', className: '', value: '', dataset: {}, style: {}, disabled: false, title: '',
    classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return null; }, clientWidth: 320 });
  let T = new Date('2026-12-29T16:00:00').getTime();
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const KEY = 'hanjaWorld.v1', legacyPin = HW.pinHash('4321');
  /* 기존 기기: PIN 해시만 있고 복구 코드 없음 (+ 이상한 복구 값은 무시돼야 함) */
  const store = { 'hanjaWorld.current': 'parent', 'hanjaWorld.device': 'legacypad', [KEY]: J(HW.createDefaultData()),
    'hanjaWorld.prefs': J({ sound: true, parentName: '아빠', parentPin: legacyPin, parentPinRecovery: 'NOT-VALID' }) };
  const document = {
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return els[id] || (els[id] = mkEl(id)); } return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    createElement() { const e = mkEl('tmp'); made.push(e); return e; },
    documentElement: {}, hidden: false, body: { appendChild() {} }
  };
  const ctx = {
    document, console: { log() {}, error() {} }, setTimeout() { return 0; }, clearTimeout() {}, Date: FakeDate, Math, JSON, Promise,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { hash: '', reload() {} }, history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), scrollTo() {}, confirm: () => true,
    addEventListener() {}, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  let bootErr = null;
  try { vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); vm.runInContext(script('hw-ui'), ctx); } catch (e) { bootErr = e; }
  ok(!bootErr, 'PIN 전용 UI 부팅 ' + (bootErr && bootErr.message));
  const app = () => els.app.innerHTML, prefsNow = () => JSON.parse(store['hanjaWorld.prefs'] || '{}');
  function click(act, arg) { const el = { dataset: { act, arg }, disabled: false }; (listeners.click || []).forEach(fn => fn({ target: { closest: () => el } })); }
  const tick = (intervals.find(t => t.ms === 1000) || {}).fn;
  const OPEN = '읽기 전용';
  const noMath = () => !/\d+ × \d+[^<]*= \?/.test(app()) && !app().includes('계산') && !app().includes('확인 문제') && !app().includes('다른 문제');
  if (!bootErr && tick) {
    ok(app().includes('부모 보기 잠금') && app().includes('id="gateAns"') && !app().includes('id="setupPin"') && !app().includes(OPEN) && noMath(), '기존 PIN 기기: PIN 입력 화면 (정하기·계산 문제 아님)');
    const gate = () => document.querySelector('#gateAns');
    gate().value = '1234'; click('parent-unlock');
    ok(!app().includes(OPEN) && prefsNow().parentPin === legacyPin, '틀린 PIN → 잠김 유지 · 기존 PIN 그대로');
    gate().value = '4321'; click('parent-unlock');
    ok(app().includes(OPEN), '기존 PIN 그대로 해제');
    ok(app().includes('복구 코드: 없음') && app().includes('data-act="recovery-new"') && !app().includes('data-act="pin-clear"'), '기존 PIN 기기: 복구 코드 없음 안내 + 새로 만들기 · PIN 끄기 없음');
    eq(prefsNow().parentPin, legacyPin, '열어도 기존 PIN 해시 보존');
    /* 복구 코드가 없을 때 PIN 잊음 → 사이트 데이터 안내만 (PIN 지우는 길 없음) */
    click('parent-lock'); click('parent-forgot');
    ok(app().includes('이 기기에는 복구 코드가 없어요') && app().includes('사이트의 데이터를 지우면 PIN이 초기화') && app().includes('동기화를 다시 설정해 기록을 복원할 수 있어요'), '복구 코드 없음: 사이트 데이터 지우기 안내');
    ok(!app().includes('id="gateAns"') && !app().includes('data-act="parent-unlock"') && noMath(), '복구 코드 없음: 입력칸·확인·계산 문제 없음');
    click('parent-unlock');
    ok(prefsNow().parentPin === legacyPin && !app().includes(OPEN), '복구 코드 없음: 확인 동작을 보내도 PIN 유지 · 잠김');
    click('parent-gate-back');
    ok(app().includes('id="gateAns"') && app().includes('PIN (숫자 4~6자리)'), 'PIN 넣기로 돌아가기');
    /* 틀린 PIN 3번 → 1분 쉬기 (맞는 PIN 도 막힘) → 1분 뒤 다시 */
    for (let i = 0; i < 3; i++) { gate().value = '0000'; click('parent-unlock'); }
    ok(app().includes('잠깐 쉬어요') && /data-act="parent-unlock" disabled/.test(app()) && !app().includes('id="gateAns"'), '틀린 PIN 3번 → 1분 쉬기');
    gate().value = '4321'; click('parent-unlock');
    ok(!app().includes(OPEN), '쉬는 동안에는 맞는 PIN도 안 열림');
    T += 30000; tick(); ok(app().includes('잠깐 쉬어요'), '30초 뒤에도 아직 쉬는 중');
    T += 31000; tick();
    ok(!app().includes('잠깐 쉬어요') && app().includes('id="gateAns"'), '1분 뒤 저절로 PIN 입력칸 다시 표시');
    gate().value = '4321'; click('parent-unlock'); ok(app().includes(OPEN), '1분 뒤 맞는 PIN → 열림');
    /* 기존 PIN 기기에서 복구 코드 새로 만들기 → 그 코드로 PIN 초기화 가능 */
    click('recovery-new');
    const m = app().match(/PIN 복구 코드: <span[^>]*>(\d{4})-(\d{4})<\/span>/), code = m ? m[1] + m[2] : '';
    ok(/^\d{8}$/.test(code) && prefsNow().parentPinRecovery === HW.recoveryHash(code) && prefsNow().parentPin === legacyPin, '기존 PIN 기기: 복구 코드 새로 만들기 (PIN 유지)');
    click('parent-lock'); click('parent-forgot');
    for (let i = 0; i < 3; i++) { gate().value = '00000000'; click('parent-unlock'); }
    ok(app().includes('잠깐 쉬어요') && prefsNow().parentPin === legacyPin, '틀린 복구 코드 3번 → 1분 쉬기 · PIN 유지');
    T += 61000; tick();
    gate().value = code; click('parent-unlock');
    ok(!prefsNow().parentPin && app().includes('부모 PIN 정하기') && !app().includes(OPEN), '1분 뒤 맞는 복구 코드 → PIN 지우고 새 PIN 정하기 화면');
    const rec = els.recovery && els.recovery.hidden === false ? els.recoveryMsg.textContent : null;
    ok(!rec, '복구 화면이 뜨지 않음 (PIN 전용 흐름) ' + (rec || ''));
  }
}

section('36. 자동 동기화 — 2분 주기 pull · 불필요한 PATCH 생략 · 탭 락 · 60초 제한 · 403/429 백오프 · 홈 상태줄');
/* 가짜 DOM + 가짜 GitHub(fetch)로 UI를 따로 부팅해서, 화면을 켜 둔 채 형제 기록이 들어오는지 확인 */
const autoSyncTest = (function () {
  const els = {}, listeners = {}, winL = {}, intervals = [], made = [];
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', hidden: id === 'recovery', className: '', value: '', dataset: {}, style: {}, disabled: false,
    classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return null; }, clientWidth: 320 });
  const GID = 'abcdef0123456789fedcba', KEY = 'hanjaWorld.v1';
  const store = { 'hanjaWorld.current': 'hajun', 'hanjaWorld.sync': J({ token: 'tok', gistId: GID }) };
  const base = HW.createDefaultData();
  let remote = J(base), gets = 0, patches = 0, hold = null, failNext = null;
  const resp = (obj) => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: () => Promise.resolve(obj) });
  /* failNext = { status, headers } → 다음 GET 한 번을 GitHub 오류 응답으로 */
  const errResp = (f) => Promise.resolve({ ok: false, status: f.status, headers: { get: k => { const h = f.headers || {}; return k.toLowerCase() in h ? h[k.toLowerCase()] : null; } }, json: () => Promise.resolve({}) });
  function fetch(url, opt) {
    const m = (opt && opt.method) || 'GET';
    if (m === 'GET' && failNext) { gets++; const f = failNext; failNext = null; return errResp(f); }
    if (m === 'GET') { gets++; const r = resp({ id: GID, files: { 'hanja-world.json': { content: remote } } }); return hold ? hold.then(() => r) : r; }
    if (m === 'PATCH') { patches++; remote = JSON.parse(opt.body).files['hanja-world.json'].content; return resp({ id: GID }); }
    return Promise.reject(new Error('unexpected ' + m));
  }
  const document = {
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return els[id] || (els[id] = mkEl(id)); } return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    createElement() { const e = mkEl('tmp'); made.push(e); return e; },   /* 토스트 문구 확인용 */
    documentElement: {}, hidden: false, body: { appendChild() {} }
  };
  const ctx = {
    document, console: { log() {}, error() {} }, setTimeout, clearTimeout, Date, Math, JSON, Promise, fetch,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { hash: '', reload() {} }, history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), scrollTo() {}, confirm: () => true,
    addEventListener(type, fn) { (winL[type] = winL[type] || []).push(fn); }, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  let bootErr = null;
  try { vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); vm.runInContext(script('hw-ui'), ctx); } catch (e) { bootErr = e; }
  ok(!bootErr, '자동 동기화 UI 부팅 ' + (bootErr && bootErr.message));
  const app = () => els.app.innerHTML, sync = () => JSON.parse(store['hanjaWorld.sync']);
  const tick = intervals.find(t => t.ms === 120000);
  ok(!!tick, '화면이 켜져 있는 동안 2분(120000ms)마다 자동 동기화 타이머 등록');
  ok(!intervals.some(t => t.ms === 30000), '예전 30초 주기 타이머는 없음');
  ok((winL.focus || []).length >= 1, 'window focus 이벤트에 동기화 연결');
  const hagunLv = () => { const h = app().slice(app().indexOf('vs-col hagun')); return (h.match(/class="lv">Lv\.(\d+)/) || [])[1]; };
  const flush = () => await_(20);
  /* 자동 동기화는 마지막 시도 후 60초 안이면 건너뜀 → 다음 tick 전에 시도 시각을 과거로 돌림 */
  const rewind = () => { const s = sync(); if (s.lastAttempt) { s.lastAttempt -= 61000; store['hanjaWorld.sync'] = J(s); } };
  const focus = () => (winL.focus || []).forEach(f => f());
  function click(act, arg) { const el = { dataset: { act, arg }, disabled: false }; (listeners.click || []).forEach(fn => fn({ target: { closest: () => el } })); }
  const toastHas = (s) => made.some(e => String(e.textContent).includes(s));
  const LOCK = 'hanjaWorld.syncLock';
  let p0 = 0;   /* 시작 동기화 뒤 PATCH 수 (홈 화면이 오늘 미션을 만들어 로컬이 달라졌으면 1번 올라갈 수 있음) */
  return flush().then(() => {
    eq(gets, 1, '시작할 때 1번 동기화');
    p0 = patches;
    ok(p0 <= 1, '시작 동기화 PATCH는 많아야 1번');
    ok(sync().lastAttempt > 0, '동기화 시도 시각(lastAttempt) 기록');
    ok(!store[LOCK] || JSON.parse(store[LOCK]).until === 0, '동기화가 끝나면 탭 락 해제');
    tick.fn(); focus();
    return flush();
  }).then(() => {
    eq(gets, 1, '마지막 시도 후 60초 안에는 주기·focus 자동 동기화 건너뜀');
    ok(app().includes('id="homeSync"') && app().includes('…' + GID.slice(-6)), '동기화 켜짐: 홈 상태줄 + Gist 끝 6자리');
    ok(els.homeSync && els.homeSync.innerHTML.includes('마지막 동기화') && els.homeSync.innerHTML.includes('…' + GID.slice(-6)), '변경 없는 동기화 후에도 홈 상태줄 마지막 동기화 시각이 제자리에서 갱신');
    ok(!app().includes('형제 기록 동기화가 꺼져 있어요'), '동기화 켜짐: 꺼짐 안내(CTA)는 숨김');
    ok(!/class="sync-status[^"]*"[^>]*style="[^"]*animation/.test(app()), '홈 상태줄에 움직이는 애니메이션 없음');
    /* 다른 패드에서 하건이 공부함 → Gist에만 반영 (이 패드는 화면을 켜 둔 채) */
    const other = HW.normalizeData(remote); other.profiles.hagun.xp = 999; remote = J(other);
    const before = hagunLv();
    rewind(); tick.fn();
    return flush().then(() => {
      eq(gets, 2, '2분 주기 동기화 → Gist pull');
      eq(JSON.parse(store[KEY]).profiles.hagun.xp, 999, '형제(하건) XP가 이 패드에 병합 저장');
      ok(hagunLv() === String(HW.levelInfo(999).level) && hagunLv() !== before, '홈 형제 대결 보드: 하건 레벨이 화면에 바로 갱신 (Lv.' + before + ' → Lv.' + hagunLv() + ')');
      eq(patches, p0, '로컬 변경 없이 원격 변경만 받아 병합 결과가 원격과 같으면 PATCH 안 함');
      /* 이 패드에서 하준이 공부함 (다른 탭/저장 → storage 이벤트로 로컬 데이터 갱신) */
      const mine = JSON.parse(store[KEY]); mine.profiles.hajun.xp = 500; mine.profiles.hajun.updatedAt = Date.now(); mine.updatedAt = Date.now();
      store[KEY] = J(mine); (winL.storage || []).forEach(f => f({ key: KEY, newValue: store[KEY] }));
      rewind(); tick.fn();
      return flush();
    }).then(() => {
      eq(gets, 3, '로컬 변경 후 주기 동기화 → pull');
      eq(patches, p0 + 1, '로컬 변경이 병합되면 PATCH 함');
      eq(HW.normalizeData(remote).profiles.hajun.xp, 500, 'Gist에 하준 XP 업로드');
      eq(HW.normalizeData(remote).profiles.hagun.xp, 999, 'Gist의 하건 XP 유지');
      /* 화면이 숨겨져 있으면 건너뜀 */
      rewind(); document.hidden = true; tick.fn(); focus();
      return flush();
    }).then(() => {
      eq(gets, 3, '화면이 숨겨져 있으면 주기·focus 동기화 건너뜀');
      document.hidden = false;
      /* 동기화 중이면 건너뜀 */
      let release; hold = new Promise(r => { release = r; });
      rewind(); tick.fn(); rewind(); tick.fn(); focus();
      eq(gets, 4, '동기화 중(syncBusy)에는 겹쳐 실행하지 않음');
      hold = null; release();
      return flush();
    }).then(() => {
      rewind(); focus();
      return flush();
    }).then(() => {
      eq(gets, 5, 'window focus → 동기화');
      eq(patches, p0 + 1, '변경이 없으면 동기화해도 PATCH 안 함');
      focus(); focus();
      return flush();
    }).then(() => {
      eq(gets, 5, 'focus 연타는 60초 제한으로 건너뜀');
      /* 다른 탭이 락을 쥐고 있으면 */
      store[LOCK] = J({ id: 'other-tab', until: Date.now() + 30000 });
      rewind(); tick.fn(); focus();
      return flush();
    }).then(() => {
      eq(gets, 5, '다른 탭이 동기화 락을 쥐고 있으면 자동 동기화 조용히 건너뜀');
      click('sync-now');
      return flush();
    }).then(() => {
      eq(gets, 5, '다른 탭 락이 있으면 수동 동기화도 요청 안 함');
      ok(toastHas('다른 탭에서 동기화 중'), '수동 동기화: "다른 탭에서 동기화 중" 안내');
      store[LOCK] = J({ id: 'other-tab', until: Date.now() - 1 });   /* 락 만료 */
      /* 403 + retry-after → 요청 한도 백오프 */
      failNext = { status: 403, headers: { 'retry-after': '600', 'x-ratelimit-remaining': '0' } };
      rewind(); tick.fn();
      return flush();
    }).then(() => {
      eq(gets, 6, '락이 만료되면 다시 자동 동기화');
      const s = sync(), left = s.backoffUntil - Date.now();
      ok(left > 590000 && left <= 600000, 'rate limit 403: retry-after(600초)만큼 backoffUntil 저장 (' + Math.round(left / 1000) + '초)');
      eq(s.failCount, 1, 'failCount 기록');
      ok(/한도/.test(s.lastError) && /약 10분/.test(s.lastError) && /탭을 하나만/.test(s.lastError), '오류 문구: 요청 한도 · 약 10분 멈춤 · 탭 하나만 안내 (' + s.lastError + ')');
      ok(els.homeSync && els.homeSync.innerHTML.includes('자동 동기화 멈춤') && els.homeSync.innerHTML.includes('뒤 재시도'), '홈 상태줄: "자동 동기화 멈춤 · 약 N분 뒤 재시도"');
      ok(!store[LOCK] || JSON.parse(store[LOCK]).until <= Date.now(), '실패해도 탭 락 해제');
      rewind(); tick.fn(); focus();
      return flush();
    }).then(() => {
      eq(gets, 6, '백오프 중에는 다음 자동 tick·focus에서 GET 안 함');
      click('sync-now');   /* 수동 동기화는 백오프·60초 제한을 받지 않음 */
      return flush();
    }).then(() => {
      eq(gets, 7, '백오프 중에도 수동 동기화(지금 동기화)는 실행');
      const s = sync();
      ok(!s.backoffUntil && !s.failCount && !s.lastError, '성공하면 backoffUntil·failCount·lastError 제거');
      /* 권한 403 (rate limit 신호 없음) */
      failNext = { status: 403 };
      click('sync-now');
      return flush();
    }).then(() => {
      const s = sync();
      eq(gets, 8, '권한 403 수동 동기화 시도');
      ok(/이 토큰으로는 이 Gist를 수정할 수 없어요/.test(s.lastError) && /Gist를 만든 계정의 토큰/.test(s.lastError), '권한 403 안내 문구 (' + s.lastError + ')');
      ok(s.backoffUntil - Date.now() > 5 * 3600000, '권한 403: 자동 동기화 길게 멈춤 (6시간)');
      rewind(); tick.fn();
      return flush();
    }).then(() => {
      eq(gets, 8, '권한 403 뒤 자동 동기화 안 함');
      /* 설정 저장 → 백오프 초기화 후 수동 동기화 */
      document.querySelector('#ghToken').value = 'tok'; document.querySelector('#ghGist').value = GID;
      click('sync-save');
      return flush();
    }).then(() => {
      const s = sync();
      eq(gets, 9, '설정 저장(sync-save) → 바로 동기화');
      ok(!s.backoffUntil && !s.failCount && !s.lastError, '설정 저장 후 백오프 초기화');
      /* 429, 헤더 없음 → 지수 백오프 5분부터 */
      failNext = { status: 429 };
      click('sync-now');
      return flush();
    }).then(() => {
      const left = sync().backoffUntil - Date.now();
      ok(left > 290000 && left <= 300000, '429 + 헤더 없음: 5분 백오프 (' + Math.round(left / 1000) + '초)');
      failNext = { status: 429 };
      click('sync-now');
      return flush();
    }).then(() => {
      const s = sync(), left = s.backoffUntil - Date.now();
      ok(s.failCount === 2 && left > 590000 && left <= 600000, '연속 실패: 10분으로 늘어남 (' + Math.round(left / 1000) + '초)');
      /* x-ratelimit-reset 까지 대기 */
      failNext = { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800) } };
      click('sync-now');
      return flush();
    }).then(() => {
      const left = sync().backoffUntil - Date.now();
      ok(left > 1790000 && left <= 1800000, 'x-ratelimit-remaining=0: x-ratelimit-reset 시각까지 멈춤 (' + Math.round(left / 1000) + '초)');
      /* 그 밖의 오류 → 짧은 백오프 */
      click('sync-save');
      return flush();
    }).then(() => {
      failNext = { status: 500 };
      click('sync-now');
      return flush();
    }).then(() => {
      const s = sync(), left = s.backoffUntil - Date.now();
      ok(left > 50000 && left <= 60000 && /500/.test(s.lastError), '그 밖의 오류(500): 1분 짧은 백오프 (' + Math.round(left / 1000) + '초)');
      rewind(); tick.fn();
      return flush();
    }).then(() => {
      eq(gets, 14, '짧은 백오프 중에도 자동 재시도 안 함');
      click('sync-save');
      return flush();
    }).then(() => {
      /* 토큰이 없으면 자동 동기화 안 함 */
      const g0 = gets;
      store['hanjaWorld.sync'] = J({ gistId: GID }); tick.fn();
      return flush().then(() => {
        eq(gets, g0, '토큰이 없으면 주기 동기화 안 함');
        store['hanjaWorld.sync'] = J({ token: 'tok' }); tick.fn();
        return flush();
      }).then(() => {
        eq(gets, g0, 'Gist ID가 없으면 주기 동기화 안 함 (새 Gist 자동 생성 금지)');
      });
    });
  }).catch(e => ok(false, '자동 동기화 흐름 오류: ' + e.message));
})();

section('39. 공통 기반 — --dp-* 토큰 · 화면 숨김/pagehide 동기화 flush · keepalive(60KB 미만 PATCH만) · 백오프 중 flush 안 함');
const commonBaseTest = (function () {
  const root = (HTML.match(/:root\{([^}]*)\}/) || [])[1] || '';
  ['bg', 'surface', 'text', 'muted', 'line', 'accent', 'ok', 'bad'].forEach(k => ok(new RegExp('--dp-' + k + ':var\\(--[a-z-]+\\)').test(root), ':root --dp-' + k + ' = 기존 변수 참조'));
  ok(/--dp-radius:14px/.test(root) && /--dp-touch:40px/.test(root), ':root --dp-radius:14px · --dp-touch:40px');
  ok(/--dp-font:var\(--ui-font\)/.test(root) && /body\{font-family:var\(--ui-font\)/.test(HTML), '--dp-font = --ui-font (현재 기본 글꼴)');
  ok(/Daniel 플랫폼 공통 토큰: 값은 앱별, 이름은 공통\. 새 화면은 --dp-\* 사용/.test(root), '공통 토큰 주석');
  ok(/--bg:#fff6e5; --paper:#fffdf8; --ink:#2b2d42; --muted:#6b7280; --line:#eadfcb;/.test(root), '기존 변수 값 그대로');
  ok(/AUTO_SYNC_MS = 120000;/.test(HTML) && /SYNC_DEBOUNCE_MS = 15000;/.test(HTML) && /SYNC_LOCK_MS = 30000/.test(HTML), '2분 주기·15초 debounce·탭 락 규칙 그대로');

  const els = {}, listeners = {}, winL = {}, intervals = [], timers = new Map();
  let seq = 0;
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', hidden: id === 'recovery', className: '', value: '', dataset: {}, style: {}, disabled: false,
    classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return null; }, clientWidth: 320 });
  const GID = 'abcdef0123456789fedcba', KEY = 'hanjaWorld.v1', SYNCK = 'hanjaWorld.sync';
  const base = HW.createDefaultData(); base.profiles.hajun.xp = 5000;   /* 탐험가 모자(Lv.3)를 입을 수 있게 */
  const store = { 'hanjaWorld.current': 'hajun', [SYNCK]: J({ token: 'tok', gistId: GID }), [KEY]: J(base) };
  let remote = J(base), rateNext = null;
  const log = [];
  const resp = (obj) => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: () => Promise.resolve(obj) });
  function fetch(url, opt) {
    const m = (opt && opt.method) || 'GET';
    log.push({ m, keepalive: !!(opt && opt.keepalive), body: (opt && opt.body) || '' });
    if (m === 'GET' && rateNext) { const f = rateNext; rateNext = null; return Promise.resolve({ ok: false, status: f.status, headers: { get: k => (f.headers || {})[k.toLowerCase()] ?? null }, json: () => Promise.resolve({}) }); }
    if (m === 'GET') return resp({ id: GID, files: { 'hanja-world.json': { content: remote } } });
    if (m === 'PATCH') { remote = JSON.parse(opt.body).files['hanja-world.json'].content; return resp({ id: GID }); }
    return Promise.reject(new Error('unexpected ' + m));
  }
  const document = {
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return els[id] || (els[id] = mkEl(id)); } return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    createElement() { return mkEl('tmp'); },
    documentElement: {}, hidden: false, body: { appendChild() {} }
  };
  const ctx = {
    document, console: { log() {}, error() {} }, Date, Math, JSON, Promise, fetch, TextEncoder,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, ms }); return id; }, clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { hash: '', reload() {} }, history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), scrollTo() {}, confirm: () => true,
    addEventListener(type, fn) { (winL[type] = winL[type] || []).push(fn); }, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  let bootErr = null;
  try { vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); vm.runInContext(script('hw-ui'), ctx); } catch (e) { bootErr = e; }
  ok(!bootErr, '공통 기반 UI 부팅 ' + (bootErr && bootErr.message));
  if (bootErr) return Promise.resolve();
  const flush = () => await_(20);
  const sync = () => JSON.parse(store[SYNCK]);
  const pending = () => [...timers.values()].filter(t => t.ms >= 15000 && t.ms <= 61000);
  const hide = () => { document.hidden = true; (listeners.visibilitychange || []).forEach(f => f()); };
  const show = () => { document.hidden = false; };
  const pagehide = () => (winL.pagehide || []).forEach(f => f());
  let costume = 'explorer';
  function change() { const el = { dataset: { act: 'costume', arg: costume }, disabled: false }; costume = costume === 'explorer' ? 'basic' : 'explorer'; (listeners.click || []).forEach(fn => fn({ target: { closest: () => el } })); }
  const patches = () => log.filter(x => x.m === 'PATCH');
  ok((winL.pagehide || []).length === 1, 'pagehide 리스너 등록');
  ok(/if \(keepalive && opt\.method === 'PATCH' && opt\.body && bodyBytes\(opt\.body\) < 60000\) opt\.keepalive = true;/.test(HTML), 'keepalive: PATCH + 본문 UTF-8 60KB 미만일 때만');
  return flush().then(() => {
    ok(log.length >= 1 && log.every(x => !x.keepalive), '시작 동기화는 keepalive 없음');
    let n0 = log.length;
    pagehide(); hide(); show();
    return flush().then(() => {
      ok(log.slice(0, n0).some(x => x.m === 'PATCH') && !log.slice(n0).some(x => x.m === 'PATCH'), '벽시계 시작 시각은 시작 동기화로 업로드, hidden flush 중복 PATCH 없음');
      n0 = log.length; pagehide(); hide(); show();
      return flush();
    }).then(() => {
      ok(log.length === n0, '대기 중인 업로드가 없으면 hidden/pagehide flush 요청 안 함');
      change();
      const pd = pending();
      ok(pd.length === 1 && pd[0].ms >= 15000, '변경 → 15초 이상 debounce 타이머 (' + (pd[0] && pd[0].ms) + 'ms, 규칙 그대로)');
      n0 = log.length;
      hide(); pagehide();   /* 숨김 뒤 바로 닫힘: 중복 PATCH 없어야 함 */
      return flush();
    }).then(() => {
      show();
      const ph = log.slice(n0).filter(x => x.m === 'PATCH'), gs = log.slice(n0).filter(x => x.m === 'GET');
      ok(gs.length === 1 && ph.length === 1, 'hidden → 사용시간 저장 뒤 남은 동기화 flush (GET 1 + PATCH 1, pagehide 겹쳐도 중복 없음)');
      ok(ph[0] && ph[0].keepalive === (Buffer.byteLength(ph[0].body) < 60000) && gs.every(x => !x.keepalive), 'keepalive는 PATCH에만, 본문 60KB 미만일 때만 (' + (ph[0] && Buffer.byteLength(ph[0].body)) + 'B)');
      ok(pending().length === 0, 'flush 뒤 대기 타이머 비움');
      ok(JSON.parse(remote).profiles.hajun.costume === 'explorer', 'flush로 변경 내용이 Gist에 올라감');
      ok(!store['hanjaWorld.syncLock'] || JSON.parse(store['hanjaWorld.syncLock']).until === 0, 'flush 뒤 탭 락 해제');
      /* pagehide 단독 (60초 제한 안이어도 flush는 보냄) */
      change(); n0 = log.length;
      pagehide();
      return flush();
    }).then(() => {
      ok(log.slice(n0).filter(x => x.m === 'PATCH').length === 1, 'pagehide 단독 flush → PATCH 1번 (마지막 시도 60초 안이어도)');
      /* 다른 탭이 락을 쥐고 있으면 건너뛰고 타이머 유지 */
      change(); n0 = log.length;
      store['hanjaWorld.syncLock'] = J({ id: 'other-tab', until: Date.now() + 30000 });
      pagehide();
      return flush();
    }).then(() => {
      ok(log.length === n0 && pending().length === 1, '다른 탭이 락을 쥐면 flush 건너뜀 · 대기 타이머 유지');
      store['hanjaWorld.syncLock'] = J({ id: 'other-tab', until: 0 });
      /* 백오프 중이면 flush 안 함 */
      const s = sync(); s.backoffUntil = Date.now() + 600000; s.failCount = 1; store[SYNCK] = J(s);
      hide(); pagehide(); show();
      return flush();
    }).then(() => {
      ok(log.length === n0, '백오프 중이면 hidden/pagehide flush 안 함 (한도 악화 방지)');
      ok(pending().length === 1, '백오프 중 flush를 건너뛰어도 대기 타이머는 남김');
      const s = sync(); delete s.backoffUntil; delete s.failCount; store[SYNCK] = J(s);
      timers.clear();
    });
  }).catch(e => ok(false, '공통 기반 흐름 오류: ' + e.message));
})();

section('21. 화면 스모크 (가짜 DOM에서 UI 스크립트 실행)');
{
  const els = {}, listeners = {};
  function mkEl(id) {
    return { id, innerHTML: '', textContent: '', hidden: id === 'recovery', className: '', value: '', dataset: {}, style: {}, disabled: false,
      classList: { toggle() {}, add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {},
      querySelector() { return null; }, querySelectorAll() { return []; }, getContext() { return null; }, clientWidth: 320 };
  }
  const store = {}, KEY = 'hanjaWorld.v1';
  const document = {
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return els[id] || (els[id] = mkEl(id)); } return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    createElement() { return mkEl('tmp'); },
    documentElement: {}, hidden: false, body: { appendChild() {} }
  };
  const ctx = {
    document, console: { log() {}, error() {} }, setTimeout, clearTimeout, Date, Math, JSON, Promise,
    setInterval: () => 1, clearInterval() {},   /* 타이머는 테스트에서 돌리지 않음 */
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    location: { hash: '', reload() {} }, history: { replaceState() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), scrollTo() {}, confirm: () => true,
    addEventListener() {}, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  let bootErr = null;
  try { vm.runInContext(script('subject-hanja'), ctx); vm.runInContext(script('hw-core'), ctx); vm.runInContext(script('hw-ui'), ctx); } catch (e) { bootErr = e; }
  ok(!bootErr, 'UI 부팅 ' + (bootErr && bootErr.message));
  const rec = () => els.recovery && els.recovery.hidden === false ? (els.recoveryMsg.textContent || '오류') : null;
  function click(act, arg, extra) {
    const el = Object.assign({ dataset: Object.assign({ act, arg }, extra || {}), disabled: false }, {});
    (listeners.click || []).forEach(fn => fn({ target: { closest: () => el } }));
  }
  const app = () => els.app.innerHTML, ov = () => els.overlayRoot.innerHTML, saved = () => JSON.parse(store[KEY]);
  function playThrough(label) {
    let guard = 0, sawRead = false;
    while (!app().includes('문제 중') && guard++ < 60) {
      if (app().includes('소리 내어 또박또박')) sawRead = true;
      click('run-giveup'); click('run-next');
    }
    ok(app().includes('문제 중'), label + ' 한 판 완료 화면');
    return sawRead;
  }
  ok(ov().includes('누가 공부할까요?') && ov().includes('엄마로 보기'), '첫 화면 프로필 선택 (+ 부모 보기)');
  const avImg = (k) => '<image class="avatar-art" href="' + HW.AVATAR_ART[k].src + '"';
  ok(ov().includes(avImg('hajun')) && ov().includes(avImg('hagun')), '프로필 선택: 하준·하건 얼굴 그림 아바타');
  click('pick-profile', 'hajun');
  ok(app().includes('형제 대결 보드') && app().includes('협동 보스전'), '홈: 형제 대결 보드 + 보스전');
  {
    const board = app().slice(app().indexOf('형제 대결 보드'));
    ok(board.includes(avImg('hajun')) && board.includes(avImg('hagun')), '형제 대결 보드: 두 형제 얼굴 그림 아바타');
    const sw = els.whoSwitch.innerHTML, parentBtn = sw.slice(sw.indexOf('data-arg="parent"'));
    ok(sw.includes(avImg('hajun')) && sw.includes(avImg('hagun')) && !parentBtn.includes('<image'), '위쪽 프로필 바꾸기: 형제는 얼굴 그림, 부모는 SVG');
    ok(app().includes('class="big-av"') && app().slice(app().indexOf('class="big-av"')).startsWith('class="big-av"><svg') && app().includes(avImg('hajun')), '홈 인사 큰 아바타도 얼굴 그림');
  }
  ok(app().indexOf('home-hero') >= 0 && app().indexOf('home-hero') < app().indexOf('형제 대결 보드') && app().includes('href="' + HW.DESIGN_ART.duo.src + '"') && app().includes('data-act="binder-open" data-arg="space"'), '홈: 맨 위 우주 기사단 대표 그림 (듀오) + 도감 버튼');
  {
    const spaceOpen = HW.packOpen('space', HW.dayKey(new Date()));
    ok(app().includes('data-act="space-shop"') === spaceOpen, '홈 대표 그림: 시즌 중에만 우주 카드팩 버튼');
    click('binder-open', 'space'); ok(app().includes('카드 도감') && app().includes('우주 기사단 카드</span>'), '홈 → 우주 기사단 도감으로 이동');
    if (spaceOpen) { click('space-shop'); ok(app().includes('우주 기사단 카드팩') && app().includes('카드팩 상점'), '홈 → 우주 기사단 카드팩 상점으로 이동'); }
    click('binder-owner', 'hajun'); click('cards-tab', 'shop');   /* 뒤 테스트를 위해 기본 상태로 되돌림 */
    click('nav', 'home');
  }
  ok(app().includes('오늘 미션') && app().includes('카드 수집률') && app().includes('이번 주 리그'), '홈: 미션/수집률/주간 리그 비교');
  ok(app().includes('나의 모험 기록') && app().includes('0일</b> 연속 공부') && app().includes('보호권 0/2'), '홈: 🔥 연속 일수 + 🧊 보호권');
  ok(app().includes('새싹 견습생') && app().includes('다음 진화 「초록빛 수련생」까지 <b>2레벨</b>'), '홈: 진화 단계 + 다음 진화까지 남은 레벨');
  ok(app().includes('보물상자') && app().includes('다 끝내면 상자가 나타나요') && !app().includes('data-act="chest-open"'), '홈: 미션 전 보물상자 잠김');
  ok(app().includes('형제 협동 게이지') && app().includes('듀오 레전드 도전권 0장') && app().includes('role="progressbar" aria-label="형제 협동 게이지"'), '홈: 협동 게이지 + 도전권');
  ok(app().includes('data-arg="award"') && app().includes('시상식'), '홈: 주간 시상식 바로가기');
  click('nav', 'learn');
  ok(app().includes('오늘 미션') && app().includes('一') && app().includes('5분 학습'), '학습: 오늘 미션 + 5분 학습 탭');
  click('study', '一', { list: 'mission' });
  ok(ov().includes('낱말') && ov().includes('一月') && ov().includes('일월'), '한자 상세: 단어');
  ok(ov().includes('예문으로 만나요') && ov().includes('소리 내어 읽어') && ov().includes('그림·모양 연상'), '한자 상세: 예문 + 소리 내어 읽기 + 연상 힌트');
  ok(ov().includes('획순 보며 쓰기') && ov().includes('8급 1번째'), '한자 상세: 급수 순번 + 획순 쓰기');
  ['一', '二', '三', '四'].forEach(c => click('learn-mark', c));
  ok(saved().profiles.hajun.learned['四'], '학습 기록 localStorage 저장');
  click('modal-close');
  click('learn-tab', 'list'); ok(app().includes('8급 한자 50자') && app().includes('7급Ⅱ'), '학습: 급수별 목록 (8급 50자 + 7급Ⅱ 탭)');
  click('list-grade', 'g7_2'); ok(app().includes('잠겨 있어요'), '7급Ⅱ는 8급 80% 전까지 잠김');
  click('list-grade', 'g8');
  click('learn-tab', 'quiz'); ok(app().includes('퀴즈 시작'), '퀴즈 시작 화면 (4자 학습 후 열림)');
  click('quiz-start');
  ok(app().includes('모르겠어요'), '퀴즈 풀이 화면');
  playThrough('퀴즈');
  ok(app().includes('다시 볼 한자'), '틀린 한자 다시 보기 (오늘 다시 나와요)');
  ok(Object.values(saved().profiles.hajun.srs).some(s => s.bad > 0), '틀린 답이 SRS에 기록');
  click('run-exit');
  click('learn-tab', 'session'); ok(app().includes('5분 학습 시작'), '5분 학습 시작 화면');
  click('mode', 'session');
  ok(playThrough('5분 학습'), '5분 학습에 소리 내어 읽기 단계');
  click('run-exit');
  click('learn-tab', 'write');
  ok(app().includes('쓰기 연습') && app().includes('padInk') && app().includes('획순 보기'), '쓰기 화면 + 획순 보기');
  click('stroke-mode'); ok(app().includes('획순 연습 중'), '획순 연습 모드 (한 획마다 채점)');
  click('nav', 'map'); ok(app().includes('급수 지도') && app().includes('1급') && app().includes('로드맵') && app().includes('7급Ⅱ') && app().includes('국어'), '급수 지도 + 과목 모듈');
  ok(app().includes('class="adv-map"') && app().includes('class="map-art"') && (app().match(/class="mstop /g) || []).length === 13, '모험 지도: SVG 길 + 급수 노드 13개');
  ok(app().includes('완료 급수 0/3') && app().includes('aria-valuenow="3"') && app().includes('4/150자'), '모험 지도: 상단 전체 진행률 (4/150자 = 3%)');
  ok(app().includes('mstop current here') && app().includes('aria-current="step"') && app().includes('class="map-me"'), '모험 지도: 현재 위치 강조 + 캐릭터');
  ok(app().slice(app().indexOf('class="map-me"')).slice(0, 400).includes('<svg') && app().slice(app().indexOf('class="map-me"')).includes(avImg('hajun')), '모험 지도 \'나\' 표시: 얼굴 그림 아바타');
  ok(/class="mstop locked"[^>]*data-arg="g7_2"[^>]*aria-label="7급Ⅱ · 잠김 · 0\/50자 · 8급 40자 배우면 열림"/.test(app()), '잠긴 급수: 흐림 클래스 + 잠김 aria-label');
  ok(app().includes('class="tent"') && app().includes('class="flag done"') === false && app().includes('class="flag current"'), '모험 지도: 깃발 + 텐트 쉼터');
  click('map-node', 'g7_2'); ok(app().includes('class="adv-map"'), '잠긴 급수 클릭 → 지도에 머무름 (안내만)');
  click('map-node', 'g5'); ok(app().includes('class="adv-map"'), '로드맵 급수 클릭 → 지도에 머무름');
  click('map-node', 'g8'); ok(app().includes('8급 한자 50자'), '열린 급수 클릭 → 급수별 한자로 이동');
  click('nav', 'map');
  click('nav', 'cards'); ok(app().includes('카드팩 상점'), '카드북: 상점');
  const sd = saved(); sd.profiles.hajun.coins = 500; store[KEY] = JSON.stringify(sd);
  click('recovery-retry'); click('nav', 'cards');
  click('pack', '11');
  ok(ov().includes('카드팩 11개'), '팩 열기 연출: 봉인 화면');
  click('pack-tear');
  await_(700).then(() => {
    ok(ov().includes('카드를 눌러 뒤집어요'), '팩 열기 연출: 카드 뒤집기 화면');
    for (let i = 0; i < 11; i++) click('pack-flip', String(i));
    return await_(800);
  }).then(() => {
    ok(ov().includes('짜잔') && ov().includes('새 카드'), '팩 열기 결과 요약');
    click('pack-binder');
    ok(app().includes('카드 도감') && app().includes('No.'), '도감: 바인더');
    const slots = (app().match(/class="slot-btn"|class="slot"/g) || []).length;
    eq(slots, 8, '도감 한 페이지 8칸');
    ok(/No\.\d{3}/.test(app()), '빈칸 No.번호 표시');
    ok(app().includes('NEW'), 'NEW 배지');
    click('binder-owner', 'duo'); ok(app().includes('듀오 카드'), '캐릭터별 탭(듀오)');
    ok(['일반', '레어', '에픽', '레전드'].every(n => app().includes(n)), '등급 필터 이름(일반·레어·에픽·레전드)');
    click('binder-rarity', 'legend'); ok(app().includes('1 / 1'), '등급 필터(레전드 2장 → 1페이지)');
    click('binder-rarity', 'all'); ok(app().includes('1 / 5'), '34장 → 5페이지');
    click('binder-next');
    return await_(300);
  }).then(() => {
    ok(els.pageNo && els.pageNo.textContent === '2 / 5' && els.binderPage.innerHTML.includes('2쪽'), '페이지 넘기기 (2/5쪽)');
    click('binder-owner', 'season'); ok(app().includes('시즌'), '도감: 시즌 카드 탭');
    ok(app().includes('data-arg="space"') && app().includes('우주 기사단 <small>'), '도감: 우주 기사단 탭');
    click('binder-owner', 'space');
    ok(app().includes('우주 기사단 카드') && app().includes('data-act="binder-sub"') && app().includes('1 / 2'), '도감: 우주 기사단 16장 → 2페이지 + 주인 필터');
    click('binder-sub', 'duo'); ok(app().includes('1 / 1') && app().includes('0 / 6장'), '우주 기사단: 듀오 필터 6칸');
    click('binder-rarity', 'legend'); ok(app().includes('0 / 3장'), '우주 기사단: 등급 + 주인 필터 함께 (듀오 레전드 3장)');
    click('binder-owner', 'hajun'); ok(!app().includes('data-act="binder-sub"') && app().includes('1 / 1'), '캐릭터 탭에서는 주인 필터 숨김, 등급 필터 유지');
    click('binder-rarity', 'all');
    click('cards-tab', 'shop');
    if (HW.packOpen('space', HW.dayKey(new Date()))) {
      ok(app().includes('우주 기사단 카드팩') && app().includes('data-arg="space-11"') && app().includes('우주 기사단 카드팩</text>'), '상점: 우주 기사단 카드팩 (시즌 중)');
      click('pack', 'space-1');
      ok(ov().includes('우주 기사단 카드팩 1개!'), '우주 기사단 팩 열기 연출');
      click('pack-tear');
      return await_(700).then(() => {
        click('pack-flip', '0');
        return await_(800);
      }).then(() => {
        ok(ov().includes('우주 기사단') && ov().includes('짜잔'), '우주 기사단 카드 뒤집기');
        ok(/class="card (common|rare|epic|legend) tall"/.test(ov()) && ov().includes('<svg viewBox="0 0 120 160"') && ov().includes('preserveAspectRatio="xMidYMid meet"'), '카드팩 개봉: 우주 기사단 카드는 세로 틀 + 그림 전체 표시');
        click('pack-binder');
        ok(app().includes('우주 기사단 카드') && app().includes('slot-btn'), '팩 → 우주 기사단 도감으로 이동');
        ok(/class="card (common|rare|epic|legend) tall"/.test(app()) && app().includes('<svg viewBox="0 0 120 160"'), '도감: 우주 기사단 카드는 세로 틀 (그림 전체 표시)');
        const viewId = (app().match(/data-act="card-view" data-arg="(s\d+)"/) || [])[1];
        if (viewId) {
          click('card-view', viewId);
          ok(/class="card (common|rare|epic|legend) tall"/.test(ov()) && ov().includes('preserveAspectRatio="xMidYMid meet"'), '상세 보기: 우주 기사단 카드 세로 틀 + 그림 전체 표시');
          click('modal-close');
        }
      });
    }
    ok(!app().includes('data-arg="space-11"'), '상점: 시즌 밖에서는 우주 기사단 팩 숨김');
  }).then(() => {
    click('nav', 'home');
    ok(app().includes('설정·동기화 열기') && app().includes('동기화가 꺼져 있어요'), '홈: 동기화 꺼짐 안내 + 설정 바로가기');
    click('nav', 'settings');
    ok(app().includes('Gist') && app().includes('토큰'), '설정: Gist 동기화');
    ok(app().indexOf('GitHub 토큰 · 동기화 설정') >= 0 && app().indexOf('id="sync"') < app().indexOf('👤 프로필') && app().indexOf('id="ghToken"') < app().indexOf('캐릭터 의상'), '설정: 토큰 입력이 맨 위');
    ok(app().includes('캐릭터 의상') && app().includes('내 그림 카드') && app().includes('artFile'), '설정: 의상 + 내 그림 카드');
    click('profile', 'hagun');
    ok(app().includes('하건'), '프로필 전환');
    click('nav', 'home');
    ok(!rec(), '복구 화면이 뜨지 않음 ' + (rec() || ''));

    /* ---- 형제 대결·놀이: 둘 다 예전에 12자 배운 상태로 준비 ---- */
    const s2 = saved();
    HW.HANJA_ORDER.slice(0, 12).forEach(c => ['hajun', 'hagun'].forEach(pid => { s2.profiles[pid].learned[c] = '2026-01-01'; }));
    store[KEY] = JSON.stringify(s2);
    click('recovery-retry');
    click('profile', 'hajun');
    const today = HW.dayKey(new Date());
    click('nav', 'arena');
    ok(app().includes('오늘의 대결') && app().includes('대결 시작'), '대결·놀이: 오늘의 대결');
    click('mode', 'duel'); ok(app().includes('여기까지 제출') && !app().includes('모르겠어요'), '대결 풀이 (3분, 바로 다음 문제)');
    click('run-answer', '0'); click('run-exit');
    ok(app().includes('문제 중') && app().includes('형제를 기다려요'), '대결 제출 → 형제 기다림');
    ok(saved().profiles.hajun.duels[today], '하준 대결 기록 저장');
    click('run-exit');
    click('arena-tab', 'contest'); ok(app().includes('형제 경시대회') && app().includes('경시대회 시작'), '경시대회 탭');
    click('mode', 'contest'); click('run-answer', '0'); click('run-exit');
    ok(app().includes('참가 포인트'), '경시대회 제출 → 참가 포인트');
    click('run-exit');
    click('profile', 'hagun');
    click('arena-tab', 'duel'); click('mode', 'duel'); click('run-answer', '1'); click('run-exit');
    ok(app().includes('승리') || app().includes('무승부'), '둘 다 하면 대결 결과 (같은 문제)');
    click('duel-claim');
    const m1 = saved().profiles.hagun.medals;
    ok(m1.pieces + m1.trophies * 10 > 0, '메달 조각 받기');
    click('run-exit');
    click('arena-tab', 'contest'); click('mode', 'contest'); click('run-answer', '1'); click('run-exit');
    ok(app().includes('금메달') || app().includes('은메달'), '경시대회 메달 결과');
    click('contest-claim');
    const m2 = saved().profiles.hagun.medals;
    eq(m2.contestGold + m2.contestSilver, 1, '경시대회 메달 수령');
    click('run-exit');
    click('arena-tab', 'contest'); ok(app().includes('경시대회 기록') && app().includes('<table'), '경시대회 히스토리 표');
    click('arena-tab', 'league'); ok(app().includes('이번 주 형제 리그') && app().includes('함께상'), '주간 리그 탭');
    click('arena-tab', 'speed'); ok(app().includes('6자 단원 스피드런') && app().includes('도전!'), '스피드런 탭');
    click('speed-start', 'g8-u1'); ok(app().includes('스피드런') && app().includes('그만하기'), '스피드런 시작');
    click('run-exit');
    click('arena-tab', 'coop'); ok(app().includes('둘이 함께 시작'), '협동 퀴즈 탭');
    click('mode', 'coop'); ok(app().includes('하준 차례'), '협동: 하준부터 차례');
    click('run-giveup'); click('run-next'); ok(app().includes('하건 차례'), '협동: 다음은 하건 차례');
    playThrough('협동 퀴즈');
    click('run-exit');
    click('arena-tab', 'games'); ok(app().includes('한자 낚시') && app().includes('카드 뒤집기') && app().includes('시간 도전'), '미니게임 3종');
    click('game-start', 'fishing'); ok(app().includes('물고기를 낚아요'), '한자 낚시 화면');
    click('fish-hint'); ok(app().includes('그림·모양 연상'), '낚시 힌트');
    click('game-exit');
    click('game-start', 'memory'); ok(app().includes('mem-grid'), '카드 뒤집기 화면');
    click('game-exit');
    click('game-start', 'timeattack'); ok(app().includes('시간 도전'), '시간 도전 화면');
    click('run-exit');
    click('profile', 'hajun'); click('nav', 'home');
    ok(!app().includes('자주 틀린') && !app().includes('틀림 '), '아이 홈에는 약한 한자를 보여주지 않음');

    /* ---- 부모 보기 ---- */
    click('profile', 'parent');
    /* 부모 잠금: PIN 이 없는 기기 → 'PIN 정하기' 화면 (계산 문제 없음) → 정하면 바로 열림 */
    const noMath = () => !/\d+ × \d+[^<]*= \?/.test(app()) && !app().includes('확인 문제') && !app().includes('다른 문제') && !app().includes('parent-gate-new');
    const prefsNow = () => JSON.parse(store['hanjaWorld.prefs'] || '{}');
    const shownCode = () => { const m = app().match(/PIN 복구 코드: <span[^>]*>(\d{4})-(\d{4})<\/span>/); return m ? m[1] + m[2] : null; };
    ok(app().includes('부모 PIN 정하기') && app().includes('id="setupPin"') && !app().includes('자주 틀린 한자') && noMath(), 'PIN 없음 → 부모 PIN 정하기 화면 (계산 문제 없음)');
    ok(!app().includes('data-act="cheer-send"') && !app().includes('PIN을 잊었어요'), '정하기 화면: 응원 버튼·PIN 잊음 없음');
    els.setupPin = mkEl('setupPin'); els.setupPin2 = mkEl('setupPin2');
    els.setupPin.value = '12'; els.setupPin2.value = '12'; click('parent-pin-setup');
    ok(!prefsNow().parentPin && !app().includes('자주 틀린 한자'), 'PIN 정하기: 4자리 미만 거부 · 계속 잠김');
    els.setupPin.value = '2468'; els.setupPin2.value = '1357'; click('parent-pin-setup');
    ok(!prefsNow().parentPin && !app().includes('자주 틀린 한자'), 'PIN 정하기: 두 번이 다르면 거부 · 계속 잠김');
    click('parent-unlock'); ok(!app().includes('자주 틀린 한자'), 'PIN 없음: 확인 버튼 동작으로는 열리지 않음');
    const c0 = saved().profiles.hajun.coins; click('cheer-coins', '10'); click('cheer-send');
    eq(saved().profiles.hajun.coins, c0, '잠금 중 응원 보내기 동작 무시');
    els.setupPin2.value = '2468'; click('parent-pin-setup');
    ok(app().includes('부모 보기') && app().includes('하준') && app().includes('하건') && app().includes('읽기 전용'), 'PIN 정하면 바로 부모 보기 열림: 두 아이 한 화면');
    eq(prefsNow().parentPin, HW.pinHash('2468'), 'PIN 정하기: 해시로 저장');
    const code1 = shownCode();
    ok(!!code1 && /^r[0-9a-z]{1,10}$/.test(prefsNow().parentPinRecovery || '') && prefsNow().parentPinRecovery === HW.recoveryHash(code1), 'PIN 정할 때 8자리 복구 코드 표시 + 해시만 저장');
    ok(!String(store['hanjaWorld.prefs']).includes(code1) && app().includes('다시 볼 수 없어요'), '복구 코드 원문은 저장 안 함 + 다시 볼 수 없음 안내');
    ok(app().includes('부모 PIN <span class="sub">PIN 사용 중'), '부모 보기 안에 PIN 패널 (PIN 사용 중)');
    ok(!app().includes('data-act="pin-clear"') && !app().includes('PIN 끄기') && !app().includes('계산 문제'), 'PIN 끄기 버튼·계산 문제 문구 없음');
    {
      /* PIN 패널은 부모 보기 맨 위 (제목 패널 바로 다음 패널) — 아이 기록·응원보다 먼저 */
      const h = app(), iPin = h.indexOf('id="parentLockPanel"');
      const panels = h.match(/<section class="panel[^"]*"[^>]*>/g) || [];
      ok(iPin > 0 && h.indexOf('👪 부모 보기') < iPin, 'PIN 패널: 부모 보기 제목 아래');
      ok(panels.length > 2 && panels[1].includes('id="parentLockPanel"'), 'PIN 패널: 두 번째 패널(제목 바로 아래) ' + (panels[1] || ''));
      ok(iPin < h.indexOf('class="parent-grid"') && iPin < h.indexOf('💌 응원 보내기'), 'PIN 패널: 아이 기록·응원보다 위');
      ok(h.includes('PIN 사용 중 — 바꾸려면 새 PIN을 넣으세요') && h.includes('복구 코드: 있음'), 'PIN 사용 중 안내 + 복구 코드 있음');
      ok(h.includes('id="pinNew"') && h.includes('id="pinNew2"') && h.includes('data-act="pin-set"') && h.includes('data-act="recovery-new"'), 'PIN 패널: 입력 두 칸 + 저장 + 복구 코드 새로 만들기');
    }
    click('recovery-dismiss');
    ok(shownCode() === null && !app().includes(code1.slice(0, 4) + '-' + code1.slice(4)), '적어 두었어요 → 복구 코드 다시 안 보임');
    ok(app().includes('자주 틀린 한자') && /틀림 \d/.test(app()), '부모 보기에서만 약한 한자');
    ok(app().includes('설정·동기화 (GitHub 토큰)'), '부모 보기: 설정·동기화 버튼');
    click('nav', 'settings');
    ok(app().includes('id="ghToken"') && app().includes('GitHub 토큰 · 동기화 설정') && app().includes('부모 보기로 돌아가기') && !app().includes('캐릭터 의상'), '부모 보기에서도 동기화 설정 열림');
    ok(app().includes('id="parentLockPanel"') && app().includes('부모 PIN') && app().indexOf('id="parentLockPanel"') < app().indexOf('id="ghToken"'), '부모 설정에도 PIN 패널 (동기화 위)');
    click('nav', 'home');
    ok(app().includes('자주 틀린 한자'), '부모 설정 → 부모 보기로 돌아가기');
    const coins0 = saved().profiles.hajun.coins;
    click('cheer-to', 'hajun'); click('cheer-preset', '오늘도 멋지게 공부했구나! 👏'); click('cheer-coins', '10'); click('cheer-send');
    const hj = saved().profiles.hajun;
    ok(hj.inbox.length === 1 && hj.inbox[0].msg.includes('멋지게') && hj.inbox[0].from === '엄마', '응원 메시지 전송');
    eq(hj.coins, coins0 + 10, '보너스 코인 +10');
    ok(app().includes('최근 보낸 응원'), '보낸 응원 목록');
    ok(app().includes('오늘 응원 코인을 이미 받았어요: 하준') && /data-act="cheer-coins" data-arg="10" disabled/.test(app()), '같은 날 두 번째 응원 코인 버튼 잠김');
    click('cheer-coins', '10'); els.cheerMsg.value = '또 응원!'; click('cheer-send');
    const hjb = saved().profiles.hajun;
    ok(hjb.coins === coins0 + 10 && hjb.inbox.length === 2 && hjb.inbox[1].coins === 0, '응원 코인은 하루 1번 (메시지는 전송, 코인은 0)');
    /* PIN 바꾸기 (새 복구 코드) → 다시 들어오면 PIN 으로 확인 */
    els.pinNew = mkEl('pinNew'); els.pinNew2 = mkEl('pinNew2'); els.pinNew.value = '1357'; els.pinNew2.value = '9999'; click('pin-set');
    eq(prefsNow().parentPin, HW.pinHash('2468'), 'PIN 바꾸기: 두 번이 다르면 그대로');
    els.pinNew2.value = '1357'; click('pin-set');
    const savedPin = prefsNow().parentPin, code2 = shownCode();
    ok(savedPin && savedPin !== '1357' && savedPin === HW.pinHash('1357'), 'PIN 바꾸기 저장 (원문이 아닌 해시)');
    ok(!!code2 && prefsNow().parentPinRecovery === HW.recoveryHash(code2) && HW.recoveryHash(code1) !== prefsNow().parentPinRecovery, 'PIN 바꾸면 새 복구 코드 (예전 코드 무효)');
    ok(app().includes('PIN 사용 중 — 바꾸려면 새 PIN을 넣으세요') && !app().includes('아직 PIN이 없어요') && app().indexOf('id="parentLockPanel"') < app().indexOf('class="parent-grid"'), 'PIN 설정 후 안내 문구 · 여전히 맨 위');
    click('nav', 'settings'); ok(app().includes('PIN 사용 중 — 바꾸려면 새 PIN을 넣으세요'), '부모 설정에서도 PIN 사용 중 안내'); click('nav', 'home');
    click('parent-lock'); ok(app().includes('PIN (숫자 4~6자리)') && !app().includes('자주 틀린 한자') && app().includes('data-act="parent-forgot"') && noMath(), '지금 잠그기 → PIN 물음 (계산 문제 없음)');
    els.gateAns = mkEl('gateAns');
    els.gateAns.value = '2468'; click('parent-unlock'); ok(!app().includes('자주 틀린 한자'), '예전 PIN → 잠김 유지');
    els.gateAns.value = '1357'; click('parent-unlock'); ok(app().includes('자주 틀린 한자'), '맞는 PIN → 열림');
    click('pin-clear'); eq(prefsNow().parentPin, HW.pinHash('1357'), 'PIN 끄기 동작 없음 (PIN 유지)');
    /* PIN 잊음: 복구 코드로만 초기화 */
    click('parent-lock'); click('parent-forgot');
    ok(app().includes('복구 코드') && app().includes('id="gateAns"') && noMath() && !app().includes('자주 틀린 한자'), 'PIN 잊음 → 복구 코드 입력 (계산 문제 없음)');
    els.gateAns.value = code1; click('parent-unlock');
    ok(prefsNow().parentPin === HW.pinHash('1357') && !app().includes('자주 틀린 한자') && app().includes('id="gateAns"'), '틀린(예전) 복구 코드 → PIN 유지 · 잠김');
    els.gateAns.value = code2.slice(0, 4) + '-' + code2.slice(4); click('parent-unlock');
    ok(!prefsNow().parentPin && !prefsNow().parentPinRecovery, '맞는 복구 코드 → PIN·복구 코드 지워짐');
    ok(app().includes('부모 PIN 정하기') && app().includes('id="setupPin"') && !app().includes('자주 틀린 한자'), '복구 후 새 PIN 정하기 화면 (바로 열리지 않음)');
    els.setupPin.value = '2468'; els.setupPin2.value = '2468'; click('parent-pin-setup');
    ok(app().includes('자주 틀린 한자') && prefsNow().parentPin === HW.pinHash('2468') && !!shownCode(), '새 PIN 정하기 → 열림 + 새 복구 코드');
    /* 복구 코드 새로 만들기 */
    click('recovery-dismiss'); const rOld = prefsNow().parentPinRecovery; click('recovery-new');
    const code3 = shownCode();
    ok(!!code3 && prefsNow().parentPinRecovery === HW.recoveryHash(code3) && prefsNow().parentPinRecovery !== rOld && prefsNow().parentPin === HW.pinHash('2468'), '복구 코드 새로 만들기 (PIN 유지 · 새 코드 한 번 표시)');
    click('recovery-dismiss');
    ok(/^[a-z0-9]{1,16}$/.test(store['hanjaWorld.device'] || '') && hjb.coinLog[store['hanjaWorld.device']] && hjb.coinLog[store['hanjaWorld.device']].e >= 10, '코인 장부: 이 기기 ID 칸에 응원 코인 기록');
    click('profile', 'hajun'); click('nav', 'home');
    ok(app().includes('응원 메시지가 왔어요') && app().includes('멋지게'), '아이 홈에 응원 메시지');
    ok(app().includes('class="stamp mom"') && app().includes('참 잘했어요') && app().includes('👩 엄마') && app().includes('+10코인'), '응원 = 큰 도장 (엄마 분홍 도장 + 보너스 코인)');
    click('inbox-read');
    ok(!app().includes('응원 메시지가 왔어요') && saved().profiles.hajun.inbox[0].read, '응원 읽음 처리');
    ok(!app().includes('class="stamp '), '읽은 뒤 도장 사라짐');
    ok(!rec(), '복구 화면이 뜨지 않음 (대결·부모 흐름) ' + (rec() || ''));

    /* ---- 동기부여: 아빠 도장 · 보물상자 · 협동 게이지 · 레전드 도전 · 시상식 · 칭호/진화 ---- */
    const s3 = saved(), wk = HW.weekKey(new Date()), hj3 = s3.profiles.hajun;
    hj3.daily.day = today; hj3.daily.missionClaimed = true;
    ['hajun', 'hagun'].forEach(pid => { s3.profiles[pid].weeks[wk] = { xp: 340, missions: 3, qc: 8, qt: 10 }; });   /* (340 + 3×20) × 2 = 800 */
    hj3.bestStreak = 7; hj3.freezes = 1;
    hj3.inbox.push({ id: 'mdad', from: '아빠', msg: '아빠도 응원해!', coins: 0, at: Date.now(), read: false });
    store[KEY] = JSON.stringify(s3);
    click('recovery-retry'); click('profile', 'hagun'); click('profile', 'hajun'); click('nav', 'home');
    ok(app().includes('class="stamp dad"') && app().includes('👨 아빠'), '아빠 응원은 파란 도장');
    ok(app().includes('data-act="chest-open"') && app().includes('보물상자가 나타났어요'), '미션 완료 → 보물상자 등장');
    const coinsB = saved().profiles.hajun.coins;
    click('chest-open');
    const ch = saved().profiles.hajun.chests[today];
    ok(ch && HW.CHEST_ORDER.includes(ch.r) && app().includes('오늘 보물상자') && !app().includes('data-act="chest-open"'), '보물상자 열기 → 오늘 기록 + 다시 열기 버튼 없음');
    click('chest-open');
    ok(J(saved().profiles.hajun.chests[today]) === J(ch) && saved().profiles.hajun.coins >= coinsB, '같은 날 두 번 열어도 보상 한 번');
    ok(app().includes('800 / 600 (100%)') && app().includes('data-act="duo-claim"'), '협동 게이지 100% → 도전권 받기 버튼');
    click('duo-claim');
    ok(saved().profiles.hajun.duo.tickets === 1 && app().includes('듀오 레전드 도전권 1장') && app().includes('data-act="legend-start"'), '도전권 받기 → 1장 보관');
    click('duo-claim'); eq(saved().profiles.hajun.duo.tickets, 1, '도전권 중복 수령 없음');
    ok(app().includes('꾸준왕') && app().includes('title-chip'), '홈: 대표 칭호 표시 (최고 연속 7일 → 꾸준왕)');
    click('legend-start');
    ok(app().includes('듀오 레전드 도전') && app().includes('모르겠어요'), '레전드 도전 풀이 화면');
    playThrough('레전드 도전');
    const dj = saved().profiles.hajun.duo;
    ok(dj.tickets === 0 && dj.used === 1 && app().includes('남은 도전권 0장'), '레전드 도전 끝 → 도전권 1장 사용');
    click('run-exit');
    click('arena-tab', 'coop'); ok(app().includes('형제 협동 게이지') && app().includes('레전드 도전 시작') && /data-act="legend-start" disabled/.test(app()), '협동 탭: 게이지 + 도전권 없으면 도전 버튼 잠김');
    click('arena-tab', 'award');
    ok(app().includes('podium') && app().includes('시상식') && app().includes('형제 협동 게이지') && app().includes('함께상'), '주간 시상식 화면 (메달·게이지·함께상)');
    ok(app().slice(app().indexOf('podium')).includes(avImg('hajun')) && app().slice(app().indexOf('podium')).includes(avImg('hagun')), '시상식 단상: 형제 얼굴 그림 아바타');
    ok(app().includes(HW.isSunday(new Date()) ? '일요일 주간 시상식' : '지난주 시상식'), '오늘 요일에 맞는 시상식 (일요일=이번 주, 평일=지난주)');
    click('award-week', 'this'); ok(app().includes(wk) && app().includes('800 / 600'), '시상식: 이번 주 보기 (게이지 결과)');
    click('award-week', 'last'); ok(app().includes('📜 지난주 시상식'), '시상식: 지난주 다시 보기');
    click('award-week', 'auto');
    click('nav', 'settings');
    ok(app().includes('🏷️ 칭호') && app().includes('자동 (처음 얻은 칭호)') && app().includes('data-act="title-set" data-arg="speed" disabled'), '설정: 칭호 목록 (안 얻은 칭호 잠김)');
    click('title-set', 'steady'); eq(saved().profiles.hajun.title, 'steady', '대표 칭호 선택 저장');
    ok(app().includes('레벨업 진화') && (app().match(/class="evo-step/g) || []).length === HW.EVOLUTIONS.length, '설정: 진화 단계 5개');
    click('nav', 'map'); ok(app().includes('class="adv-map"'), '지도 다시 열기');
    /* 카드 전투 게임은 만들지 않음: 대결 탭에 없고, 없는 탭 이름을 주면 오늘의 대결로 */
    click('nav', 'arena');
    ok(!app().includes('data-arg="battle"') && !app().includes('카드 전투'), '대결·놀이: 카드 전투 탭 없음');
    click('arena-tab', 'battle'); ok(app().includes('오늘의 대결') && !app().includes('data-act="battle-'), '없는 탭(battle) → 오늘의 대결 화면');
    click('nav', 'map');
    click('profile', 'parent');
    ok(app().includes('부모 보기 잠금') && !app().includes('진화 단계'), '아이 화면에서 다시 부모로 → 다시 잠김');
    els.gateAns.value = '2468'; click('parent-unlock');
    ok(app().includes('보호권') && app().includes('진화 단계') && app().includes('칭호'), '부모 보기: 보호권·칭호·진화');
    ok(app().includes(avImg('hajun')) && app().includes(avImg('hagun')), '부모 보기: 형제 얼굴 그림 아바타');
    click('profile', 'hajun');
    ok(!rec(), '복구 화면이 뜨지 않음 (동기부여 흐름) ' + (rec() || ''));
    finish();
  }).catch(e => { ok(false, 'UI 흐름 오류: ' + e.message); finish(); });
}
function await_(ms) { return new Promise(r => setTimeout(r, ms)); }
function finish() { Promise.all([autoSyncTest, commonBaseTest]).then(report); }
function report() {
  console.log('\n결과: ' + pass + '개 통과, ' + fail + '개 실패');
  if (fail) { console.log('실패 목록:\n - ' + fails.join('\n - ')); process.exitCode = 1; }
}
