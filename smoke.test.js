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
function seq(values) { let i = 0; return () => values[i++ % values.length]; }
const J = (x) => JSON.stringify(x);

/* ------------------------------------------------------------------ */
section('1. 정적 파일 점검');
ok(/<html lang="ko">/.test(HTML), 'html lang=ko');
ok(/name="viewport"/.test(HTML), 'viewport 메타(반응형)');
ok(/@media \(min-width:/.test(HTML) && /@media \(max-width:/.test(HTML), '반응형 미디어쿼리');
ok(HTML.includes('글코 제작'), '"글코 제작" 표기');
ok(!/ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(HTML), '코드에 GitHub 토큰 없음');
ok(!/<img\b/i.test(HTML) && !/\.(jpe?g|png|webp)["')]/i.test(HTML), '실사진/외부 이미지 없음');
ok(!/매일국어/.test(HTML), '타사 캐릭터/브랜드 이름 없음');
ok(!/<script[^>]+src=/i.test(HTML), '외부 스크립트 의존 없음 (단일 파일)');
{
  const sheets = HTML.match(/<link[^>]+rel="stylesheet"[^>]*>/gi) || [];
  ok(sheets.length === 2 && sheets.every(l => /href="https:\/\/(cdn\.jsdelivr\.net\/gh\/orioncactus\/pretendard@|fonts\.googleapis\.com\/css2\?family=Noto\+Serif\+KR)/.test(l)), '외부 스타일은 웹폰트 2개(Pretendard·Noto Serif KR)만');
  const csp = (HTML.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  ok(/style-src 'unsafe-inline' https:\/\/cdn\.jsdelivr\.net https:\/\/fonts\.googleapis\.com;/.test(csp) && /font-src https:\/\/cdn\.jsdelivr\.net https:\/\/fonts\.gstatic\.com;/.test(csp), 'CSP가 웹폰트 CDN만 허용');
  ok(/script-src 'unsafe-inline';/.test(csp) && !/script-src[^;]*https:/.test(csp), 'CSP 스크립트는 외부 허용 안 함');
  const ui = (HTML.match(/--ui-font:([^;]+);/) || [])[1] || '';
  ok(/^"Pretendard Variable","Pretendard"/.test(ui) && /"Noto Sans KR"/.test(ui) && /"Apple SD Gothic Neo"/.test(ui) && /"Malgun Gothic"/.test(ui) && /sans-serif$/.test(ui), '본문 글꼴: Pretendard → 시스템 한글 글꼴 대체');
  ok(/--hanja-font:"Noto Serif KR"[^;]*serif;/.test(HTML), '한자 글꼴: Noto Serif KR 우선');
  ok(/body\{font-family:var\(--ui-font\)[^}]*line-height:1\.[6-9][^}]*letter-spacing:\.0\d+em[^}]*word-break:keep-all/.test(HTML), '본문 줄 간격·자간·단어 단위 줄바꿈');
  ok(/html\{font-size:10[6-9]/.test(HTML) && /html\{font-size:11\d/.test(HTML), '기본 글자 크기 확대 (17px / 태블릿 18px)');
  ok(!/font-family:system-ui,sans-serif\}/.test(HTML), '작은 글씨도 본문 글꼴 사용');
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
  if (!s.startsWith('<svg') || !s.endsWith('</svg>') || !/linearGradient/.test(s) || opens !== closes || /NaN|undefined/.test(s)) { artOK = false; artErr = c.id; }
  if (c.owner === 'duo' && (s.match(/translate\(\d+ \d+\) scale/g) || []).length < 2) { artOK = false; artErr = c.id + ' 듀오 캐릭터 2명'; }
});
ok(artOK, '모든 카드(시즌 포함) SVG 일러스트 정상 ' + artErr);
const a1 = HW.cardArt(C[0]), a2 = HW.cardArt(C[0]);
ok(a1.match(/id="([^"]+)"/)[1] !== a2.match(/id="([^"]+)"/)[1], '같은 카드를 두 번 그려도 그라데이션 id 고유');
ok(HW.avatarSVG('hajun').includes('<svg') && HW.avatarSVG('hagun').includes('stroke="#1f2937" stroke-width="2"'), '하건 아바타 안경');
eq(HW.SEASON_CARDS.length, 18, '시즌 카드 18장 (겨울 6 + 우주 기사단 12)');
eq(HW.SEASON_CARDS.slice(0, 6).map(c => c.id).join(), 's103,s104,s105,s106,s107,s108', '시즌 카드 번호는 102 뒤로 이어짐');
eq(new Set(HW.ALL_CARDS.map(c => c.id)).size, 120, '전체 카드 id 고유 120');
ok(HW.SEASON_CARDS.every(c => HW.RARITY_MAP[c.rarity] && HW.SEASONS.some(s => s.id === c.season)), '시즌 카드 등급/시즌 유효');
ok(HW.SEASON_CARDS.filter(c => c.season === '2026-winter').length === 6 && HW.SEASON_CARDS.filter(c => c.season === '2026-winter').every(c => c.theme === 'season'), '겨울 시즌 6장은 그대로');
eq(HW.collection(HW.createDefaultData().profiles.hajun, 'season').total, 6, '시즌 도감 6칸 (겨울)');
eq(HW.collection(HW.createDefaultData().profiles.hajun).total, 102, '기본 도감은 102장 그대로');

/* 우주 기사단 테마 */
{
  const S = HW.SPACE_CARDS;
  eq(S.length, 12, '우주 기사단 12장');
  eq(S.map(c => c.id).join(), Array.from({ length: 12 }, (_, i) => 's' + (109 + i)).join(), '우주 기사단 번호 s109~s120 (겨울 시즌 뒤)');
  ok(S.every(c => c.theme === 'space' && c.season === '2027-space'), '우주 기사단 카드 테마/시즌');
  ['hajun', 'hagun', 'duo'].forEach(o => eq(S.filter(c => c.owner === o).length, 4, '우주 기사단 ' + o + ' 4장'));
  ok(HW.RARITIES.every(r => S.some(c => c.rarity === r.id)), '우주 기사단에 모든 등급');
  ok(['saber', 'ship', 'robot', 'planet', 'battle', 'robe'].every(sc => S.some(c => c.scene === sc)) && S.every(c => HW.SPACE_SCENES.includes(c.scene)), '장면 6종 (빛검·우주선·로봇·행성·대전투·망토) 모두 사용');
  const banned = /제다이|jedi|스타\s*워즈|star\s*wars|다스\s*베이더|darth|베이더|vader|요다|yoda|루크|luke|스카이워커|skywalker|R2-?D2|C-?3PO|츄바카|chewbacca|한\s*솔로|han\s*solo|레아|leia|광선검|lightsaber|라이트세이버|데스\s*스타|death\s*star|X-?wing|TIE\s*파이터|tie\s*fighter|밀레니엄|millennium|포스(?!터)|the\s*force|디즈니|disney|루카스|lucas|그로구|grogu|만달로리안|mandalorian|\bBB-8\b|스톰\s*트루퍼|stormtrooper/i;
  ok(!banned.test(HTML), '스타워즈/디즈니 캐릭터·용어·로고 이름 없음');
  ok(S.every(c => !banned.test(c.name)), '우주 기사단 카드 이름은 오리지널');
  const scenes = S.map(c => HW.cardArt(c));
  ok(scenes.every(s => s.startsWith('<svg') && s.endsWith('</svg>') && !/NaN|undefined|<image|<text/.test(s)), '우주 기사단 SVG 정상 (외부 그림·글자 없음)');
  const byScene = sc => HW.cardArt(S.find(c => c.scene === sc));
  ok(/stroke="#38bdf8" stroke-width="3\.6"/.test(byScene('saber')), '빛검 장면에 빛나는 날');
  ok(byScene('ship').includes('fill="#7dd3fc" stroke="#0369a1"'), '우주선 장면에 조종석');
  ok(byScene('robot').includes('fill="#67e8f9"'), '로봇 친구 장면에 화면 얼굴');
  ok(byScene('planet').includes('stroke="#fde68a" stroke-width="2.4"'), '행성 장면에 고리');
  ok(byScene('battle').includes('fill="#a855f7"') && byScene('battle').includes('stroke-dasharray="6 5"'), '대전투 장면에 괴물·레이저');
  ok(byScene('robe').includes('fill="#fbbf24"') && byScene('robe').includes(HW.robeSVG('#2563eb').slice(0, 40)), '망토 장면에 오리지널 기사 망토');
  const duoSaber = HW.cardArt(S.find(c => c.owner === 'duo' && c.scene === 'saber'));
  ok(duoSaber.includes('#38bdf8') && duoSaber.includes('#facc15') && duoSaber.includes('#ea580c'), '쌍빛검: 하준 파랑·하건 노랑 빛검 + 각자 망토');
  eq(HW.collection(HW.createDefaultData().profiles.hajun, 'space').total, 12, '우주 기사단 도감 12칸');
  eq(HW.setCards('space', 'all', 'hagun').length, 4, '우주 기사단 도감: 하건 필터 4장');
  eq(HW.setCards('space', 'legend').map(c => c.name).join(), '별빛 대전투', '우주 기사단 레전드 = 별빛 대전투 (듀오)');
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
  eq(HW.collection(q, 'space').owned, 12, '우주 기사단 12장 모두 수집 가능');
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
  ok(M.profiles.hajun.learned['一'] && !M.profiles.hajun.learned['二'], '병합: 하준은 최근 수정(A) 우선');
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
  click('pick-profile', 'hajun');
  ok(app().includes('형제 대결 보드') && app().includes('협동 보스전'), '홈: 형제 대결 보드 + 보스전');
  ok(app().includes('오늘 미션') && app().includes('카드 수집률') && app().includes('이번 주 리그'), '홈: 미션/수집률/주간 리그 비교');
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
    ok(app().includes('우주 기사단 카드') && app().includes('data-act="binder-sub"') && app().includes('1 / 2'), '도감: 우주 기사단 12장 → 2페이지 + 주인 필터');
    click('binder-sub', 'duo'); ok(app().includes('1 / 1') && app().includes('0 / 4장'), '우주 기사단: 듀오 필터 4칸');
    click('binder-rarity', 'legend'); ok(app().includes('0 / 1장'), '우주 기사단: 등급 + 주인 필터 함께');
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
        click('pack-binder');
        ok(app().includes('우주 기사단 카드') && app().includes('slot-btn'), '팩 → 우주 기사단 도감으로 이동');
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
    ok(app().includes('부모 보기') && app().includes('하준') && app().includes('하건') && app().includes('읽기 전용'), '부모 보기: 두 아이 한 화면');
    ok(app().includes('자주 틀린 한자') && /틀림 \d/.test(app()), '부모 보기에서만 약한 한자');
    ok(app().includes('설정·동기화 (GitHub 토큰)'), '부모 보기: 설정·동기화 버튼');
    click('nav', 'settings');
    ok(app().includes('id="ghToken"') && app().includes('GitHub 토큰 · 동기화 설정') && app().includes('부모 보기로 돌아가기') && !app().includes('캐릭터 의상'), '부모 보기에서도 동기화 설정 열림');
    click('nav', 'home');
    ok(app().includes('자주 틀린 한자'), '부모 설정 → 부모 보기로 돌아가기');
    const coins0 = saved().profiles.hajun.coins;
    click('cheer-to', 'hajun'); click('cheer-preset', '오늘도 멋지게 공부했구나! 👏'); click('cheer-coins', '10'); click('cheer-send');
    const hj = saved().profiles.hajun;
    ok(hj.inbox.length === 1 && hj.inbox[0].msg.includes('멋지게') && hj.inbox[0].from === '엄마', '응원 메시지 전송');
    eq(hj.coins, coins0 + 10, '보너스 코인 +10');
    ok(app().includes('최근 보낸 응원'), '보낸 응원 목록');
    click('profile', 'hajun'); click('nav', 'home');
    ok(app().includes('응원 메시지가 왔어요') && app().includes('멋지게'), '아이 홈에 응원 메시지');
    click('inbox-read');
    ok(!app().includes('응원 메시지가 왔어요') && saved().profiles.hajun.inbox[0].read, '응원 읽음 처리');
    ok(!rec(), '복구 화면이 뜨지 않음 (대결·부모 흐름) ' + (rec() || ''));
    finish();
  }).catch(e => { ok(false, 'UI 흐름 오류: ' + e.message); finish(); });
}
function await_(ms) { return new Promise(r => setTimeout(r, ms)); }
function finish() {
  console.log('\n결과: ' + pass + '개 통과, ' + fail + '개 실패');
  if (fail) { console.log('실패 목록:\n - ' + fails.join('\n - ')); process.exitCode = 1; }
}
