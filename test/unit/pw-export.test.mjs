import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as P from '../../src/js/pw.js';

const require = createRequire(import.meta.url);
const wavedrom = require('wavedrom');
const skin = require('wavedrom/skins/default.js');
// WaveDrom 이 실제로 그리는 경로(d)를 꺼낸다
const rendered = (d) => {
  const svg = wavedrom.onml.stringify(wavedrom.renderAny(0, { signal: [{ name: 'a', wave: ['pw', { d }] }] }, skin));
  return svg.match(/stroke-width:1px;" d="([^"]*)"/)[1];
};
// 경로를 따라가며 절대 좌표 점 목록으로 만든다 (렌더 결과 비교용)
const trace = (d) => {
  const t = d.trim().split(/[\s,]+/);
  const out = [];
  let x = 0, y = 0, i = 0, c = '';
  const num = () => Number(t[i++]);
  while (i < t.length) {
    if (isNaN(t[i])) { c = t[i++]; }
    const r = c === c.toLowerCase();
    switch (c.toLowerCase()) {
      case 'm': case 'l': { const a = num(), b = num(); x = r ? x + a : a; y = r ? y + b : b; out.push([c.toLowerCase() === 'm' ? 'M' : 'L', x, y]); if (c === 'm') { c = 'l'; } else if (c === 'M') { c = 'L'; } break; }
      case 'h': { const a = num(); x = r ? x + a : a; out.push(['L', x, y]); break; }
      case 'v': { const a = num(); y = r ? y + a : a; out.push(['L', x, y]); break; }
      case 'q': { const a = num(), b = num(), e = num(), f = num(); out.push(['Q', r ? x + a : a, r ? y + b : b, r ? x + e : e, r ? y + f : f]); x = r ? x + e : e; y = r ? y + f : f; break; }
      default: throw new Error('trace: ' + c);
    }
  }
  return out.map((s) => s.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v)));
};

test('pw: 상대/절대 좌표 경로를 모델로 읽고 같은 모양으로 다시 쓴다', () => {
  const cases = [
    'm 0 0 h 1 l 1 1 h 2 l 1 -1 h 1',
    'M 0 0 H 1 L 1.5 1 H 3 Q 3.5 1 4 0 H 5 V 1 H 6',
    'm 0,0 l 1,1 2,-1 h 1 v 1 h -0.5',
    'M 0 0.5 q .25 .5 .5 0 M 3 1 h 1 v -1 h 1 v 1',
    'm 1 0 2 1 1 -1',
    'M 0 0 V 1 H 2 V 0 H 3',
    'm 0 0 v 0.5 v 0.5 h 1 h 1'
  ];
  for (const d of cases) {
    const r = P.parsePw(d);
    assert.ok(r.ok, d);
    const back = P.serializePw(r.paths);
    assert.deepEqual(trace(rendered(back)), trace(rendered(d)), d + '  →  ' + back);
    assert.equal(P.serializePw(P.parsePw(back).paths), back); // 한 번 정규화하면 고정점
  }
});

test('pw: 수평→수직은 계단으로, t 는 이어지는 곡선으로 읽는다', () => {
  const r = P.parsePw('M 0 0 H 2 V 1 Q 3 1 4 0 T 6 0 L 7 1');
  assert.deepEqual(r.paths, [[{ x: 0, y: 0 }, { x: 2, y: 1, k: 'S' }, { x: 4, y: 0, k: 'Q', cx: 3, cy: 1 }, { x: 6, y: 0, k: 'Q', cx: 5, cy: -1 }, { x: 7, y: 1, k: 'L' }]]);
  assert.equal(P.serializePw(r.paths), 'M 0 0 H 2 V 1 Q 3 1 4 0 Q 5 -1 6 0 L 7 1');
  assert.deepEqual(P.parsePw(['m', 0, 0, 'h', 1, 'v', 1]).paths, [[{ x: 0, y: 0 }, { x: 1, y: 1, k: 'S' }]]); // 배열 형식의 d
  assert.deepEqual(P.parsePw('').paths, []);
});

test('pw: 그림으로 표현할 수 없는 경로는 거절한다', () => {
  for (const d of ['M 0 0 A 1 1 0 0 1 2 0', 'M 0 0 C 1 1 2 1 3 0', 'M 0 0 H 1 Z', 'M 0 0 L 1', '1 2 3', 'M 0 0 L 1 x']) {
    const r = P.parsePw(d);
    assert.equal(r.ok, false, d);
    assert.ok(r.reason);
  }
});

test('pw: 구간 모양 변경과 직렬화 규칙', () => {
  const paths = P.parsePw('M 0 0 L 2 1 L 4 0').paths;
  P.setKind(paths[0], 1, 'S');
  assert.equal(P.serializePw(paths), 'M 0 0 H 2 V 1 L 4 0');
  P.setKind(paths[0], 1, 'Q');
  assert.equal(P.serializePw(paths), 'M 0 0 Q 1 0 2 1 L 4 0');
  P.setKind(paths[0], 1, 'L');
  assert.equal(P.serializePw(paths), 'M 0 0 L 2 1 L 4 0');
  P.setKind(paths[0], 0, 'Q'); // 시작점은 구간이 없다
  assert.equal(paths[0][0].k, undefined);
  assert.equal(P.serializePw([[{ x: 1, y: 1 }]]), ''); // 점 하나짜리 선은 내보내지 않는다
  assert.equal(P.serializePw([[{ x: 0, y: 0 }, { x: 0, y: 0, k: 'L' }, { x: 0.1 + 0.2, y: 0, k: 'S' }]]), 'M 0 0 H 0.3');
  assert.equal(P.maxX(paths), 4);
});

test('pw: 프리셋은 0~1 범위의 연속된 선 하나이고 WaveDrom 으로 렌더된다', () => {
  for (const [kind] of P.PRESETS) {
    for (const [period, repeat] of [[2, 4], [1, 1], [0.5, 3]]) {
      const paths = P.preset(kind, period, repeat);
      assert.equal(paths.length, 1);
      const pts = paths[0];
      assert.equal(pts[0].x, 0);
      assert.equal(pts[pts.length - 1].x, period * repeat, kind);
      for (let i = 1; i < pts.length; i++) { assert.ok(pts[i].x >= pts[i - 1].x, kind + ' x 는 뒤로 가지 않는다'); }
      for (const p of pts) { for (const v of [p.y, p.cy === undefined ? 0 : p.cy]) { assert.ok(v >= 0 && v <= 1, kind); } }
      const d = P.serializePw(paths);
      assert.deepEqual(P.parsePw(d).paths, paths, kind);
      assert.ok(rendered(d).startsWith('M'));
    }
  }
  assert.equal(P.serializePw(P.preset('pulse', 2, 2)), 'M 0 0 H 1 V 1 H 2 V 0 H 3 V 1 H 4 V 0');
  assert.equal(P.serializePw(P.preset('saw', 2, 2)), 'M 0 0 L 2 1 V 0 L 4 1 V 0');
});

// ───────── 내보내기 옵션 ─────────
import * as X from '../../src/js/export.js';

test('내보내기: 옵션 정규화, 배경색, 출력 크기 제한, SVG 배경·여백', () => {
  assert.deepEqual(X.normalizeExport(undefined), X.EXPORT_DEFAULTS);
  const o = X.normalizeExport({ scale: 30, bg: 'nope', bgColor: 'red', padding: -4, quality: 500, format: 'gif' });
  assert.deepEqual([o.scale, o.bg, o.bgColor, o.padding, o.quality, o.format], [100, 'auto', '#ffffff', 0, 100, 'png']);
  assert.equal(X.normalizeExport({ scale: 333.4 }).scale, 333);
  const bg = (b, dark, f) => X.backgroundOf(X.normalizeExport({ bg: b, bgColor: '#123456' }), dark ? '#1f1f1f' : null, f);
  assert.equal(bg('auto', false, 'png'), '#ffffff');
  assert.equal(bg('auto', true, 'png'), '#1f1f1f');
  assert.equal(bg('transparent', false, 'png'), null);
  assert.equal(bg('transparent', true, 'jpeg'), '#1f1f1f');
  assert.equal(bg('white', true, 'png'), '#ffffff');
  assert.equal(bg('custom', false, 'jpeg'), '#123456');
  assert.deepEqual(X.outputSize(200, 100, X.normalizeExport({ scale: 250, padding: 10 })), { scale: 250, w: 550, h: 300, baseW: 220, baseH: 120, limited: false });
  const big = X.outputSize(2000, 500, X.normalizeExport({ scale: 5000 }));
  assert.ok(big.limited && big.w <= X.MAX_SIDE && big.w * big.h <= X.MAX_AREA && big.scale >= 100);
  const svg = '<svg id="svgcontent_0" xmlns="http://www.w3.org/2000/svg" height="90" viewBox="0 0 200 90" width="200" class="WaveDrom"><g/></svg>';
  assert.equal(X.styleSVG(svg, 200, 90, 0, null), svg);
  assert.equal(X.styleSVG(svg, 200, 90, 5, '#fff'),
    '<svg id="svgcontent_0" xmlns="http://www.w3.org/2000/svg" height="100" viewBox="-5 -5 210 100" width="210" class="WaveDrom"><rect x="-5" y="-5" width="210" height="100" fill="#fff"/><g/></svg>');
  assert.ok(X.styleSVG(svg, 200, 90, 0, '#000').includes('<rect x="0" y="0" width="200" height="90" fill="#000"/><g/>'));
  // WaveDrom 이 실제로 넣는 배경 사각형을 찾아 떼어 낸다 (모든 스킨)
  for (const s of ['default', 'narrow', 'narrower', 'narrowerer', 'lowkey', 'dark']) {
    const sk = require('wavedrom/skins/' + s + '.js');
    const out = wavedrom.onml.stringify(wavedrom.renderAny(0, { signal: [{ name: 'a', wave: '01=.', data: ['x'], over: '.1.0' }], config: { skin: s } }, sk));
    assert.equal(X.skinBackground(out), s === 'dark' ? '#1f1f1f' : 'white', s);
    const stripped = X.stripBackground(out);
    assert.equal(X.skinBackground(stripped), null, s);
    assert.ok(out.length - stripped.length > 40 && stripped.includes('stroke:none;fill:'), s); // over/under 의 색 사각형은 남는다
    assert.equal(X.styleSVG(out, 100, 50, 0, null), stripped, s);
  }
});
