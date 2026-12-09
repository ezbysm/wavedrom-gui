import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as M from '../../src/js/model.js';
import { stringify } from '../../src/js/stringify.js';
import { corpus } from './corpus.mjs';

const require = createRequire(import.meta.url);
const JSON5 = require('json5');
const wavedrom = require('wavedrom');
const skins = Object.assign({}, ...M.SKINS.map((s) => require('wavedrom/skins/' + s + '.js')));
const render = (doc) => wavedrom.onml.stringify(wavedrom.renderAny(0, M.clone(doc), skins));

const styles = [];
for (const format of ['wavejson', 'json']) for (const quote of ['single', 'double'])
  for (const indent of [2, 4, 'tab']) for (const layout of ['compact', 'expanded', 'minified'])
    for (const align of [true, false]) for (const sortKeys of [true, false])
      styles.push({ format, quote, indent, layout, align, sortKeys });

test('모든 코드 스타일이 왕복(round-trip) 가능하고 렌더 결과가 동일하다', () => {
  for (const doc of corpus) {
    const ref = render(doc);
    for (const st of styles) {
      const code = stringify(doc, st);
      const back = JSON5.parse(code);
      if (!st.sortKeys) assert.deepEqual(back, doc, JSON.stringify(st));
      assert.equal(render(back), ref, JSON.stringify(st) + '\n' + code);
      if (st.format === 'json') assert.deepEqual(JSON.parse(code), back);
    }
  }
});

test('wave 파싱/직렬화 왕복', () => {
  for (const w of ['p.....|...', '0.<1010>.x<2.3.>4', 'x', '', '=.=|.2', '01.zx=ud.23.456789']) {
    assert.equal(M.serializeWave(M.parseWave(w)), w);
  }
  assert.equal(M.serializeWave(M.parseWave('01<23>')), '01<23');
});

// 레이아웃이 실제 WaveDrom 브릭 수와 일치하는지 (use 요소 개수와 비교)
test('브릭 레이아웃이 WaveDrom 과 일치', () => {
  const cases = [['p.....|...', 1, 1], ['0.<1010>.x<2.3.>4', 1, 1], ['01.zx=ud', 2, 1], ['x.=x..=x', 1, 3], ['0<1..2...3>0', 1, 1],
    ['p<p..n.>0', 1, 1], ['0<1..2....>0', 2, 1], ['01<0.1.0>1.', 1, 2], ['=.<=.=>2|', 3, 2]];
  for (const [wave, period, hscale] of cases) {
    const svg = render({ signal: [{ name: 'a', wave, period }], config: { hscale } });
    const g = svg.slice(svg.indexOf('id="wavelane_draw_0_0"'));
    const n = (g.slice(0, g.indexOf('</g>')).match(/<use /g) || []).length;
    assert.equal(M.layoutCells(M.parseWave(wave), period, hscale).total, n, wave);
  }
});

test('칠하기: 뒤따르는 구간을 보존한다', () => {
  const s = { wave: '0.......' };
  M.paintCells(s, 2, 4, '1');
  assert.equal(s.wave, '0.1..0..');
  M.paintCells(s, 3, 3, 'x');
  assert.equal(s.wave, '0.1x10..');
  const h = { wave: 'h...' };
  M.paintCells(h, 1, 1, '0');
  assert.equal(h.wave, 'h01.');
  const c = { wave: 'p...' };
  M.paintCells(c, 1, 2, 'p');
  assert.equal(c.wave, 'pp..');
  const e = {};
  M.paintCells(e, 2, 3, '1');
  assert.equal(e.wave, 'x.1.');
  M.paintCells(e, 6, 7, '0');
  assert.equal(e.wave, 'x.1...0.');
  M.paintCells(e, 1, 4, '.');
  assert.equal(e.wave, 'x....10.');
});

test('칠하기: data 라벨 정렬 유지', () => {
  const s = { wave: 'x=..=.x', data: ['A', 'B'] };
  M.paintCells(s, 2, 2, '3');
  assert.equal(s.wave, 'x=3==.x');
  assert.deepEqual(s.data, ['A', '', 'A', 'B']);
  M.paintCells(s, 1, 3, 'x');
  assert.equal(s.wave, 'xx..=.x');
  assert.deepEqual(s.data, ['B']);
  const t = { wave: '=.=', data: 'a b' };
  M.paintCells(t, 0, 0, '0');
  assert.equal(t.wave, '0==');
  assert.equal(t.data, 'a b');
  M.setDataAt(t, 0, 'hello world');
  assert.deepEqual(t.data, ['hello world', 'b']);
  M.paintCells(t, 0, 2, '1');
  assert.equal(t.data, undefined);
});

test('gap 토글', () => {
  const s = { wave: '0...1.' };
  assert.equal(M.toggleGap(s, 2, 2), 0);
  assert.equal(s.wave, '0.|.1.');
  M.toggleGap(s, 2, 2);
  assert.equal(s.wave, '0...1.');
  assert.equal(M.toggleGap(s, 4, 4), 1);
  assert.equal(s.wave, '0...1.');
});

test('사이클 삽입/삭제 + node/over 동기화', () => {
  const s = { wave: '01.=.x', data: ['D'], node: '.a..b', over: '.1..0' };
  M.insertCells(s, 2, 2);
  assert.equal(s.wave, '01...=.x');
  assert.equal(s.node, '.a....b');
  assert.equal(s.over, '.1....0');
  M.deleteCells(s, 1, 1);
  assert.equal(s.wave, '01..=.x');
  assert.equal(s.node, '.....b');
  M.deleteCells(s, 4, 4);
  assert.equal(s.wave, '01..=x');
  assert.deepEqual(s.data, ['D']);
  M.insertCells(s, 0, 1);
  assert.equal(s.wave, '0.1..=x');
  const e = { wave: 'x..=' };
  M.deleteCells(e, 0, 0);
  assert.equal(e.wave, 'x.=');
  const d = { wave: '=..x', data: ['A'] };
  M.deleteCells(d, 0, 0);
  assert.equal(d.wave, '=.x');
  assert.deepEqual(d.data, ['A']);
});

test('서브사이클 전환', () => {
  const s = { wave: '0.1.0.' };
  M.setSubCycle(s, 2, 3, true);
  assert.equal(s.wave, '0.<1.>0.');
  M.setSubCycle(s, 3, 3, false);
  assert.equal(s.wave, '0.<1>10.');
});

test('복사/붙여넣기', () => {
  const s = { wave: 'x=.0', data: ['A'] };
  const clip = M.copyCells(s, 2, 3);
  assert.deepEqual(clip.map((c) => c.ch), ['=', '0']);
  const t = { wave: '1.....' };
  M.pasteCells(t, 1, clip);
  assert.equal(t.wave, '1=01..');
  assert.deepEqual(t.data, ['A']);
});

test('over/under 런', () => {
  assert.deepEqual(M.parseRuns('.1..0.2.'), [{ start: 1, end: 4, color: '1' }, { start: 6, end: 8, color: '2', open: true }]);
  const s = {};
  M.paintRun(s, 'over', 1, 4, 1);
  assert.equal(s.over, '.1..0');
  M.paintRun(s, 'over', 2, 3, 2);
  assert.equal(s.over, '.1210');
  M.paintRun(s, 'over', 0, 9, null);
  assert.equal(s.over, undefined);
  for (const o of ['.1..0.2.', '3...0', '12.3']) {
    const a = render({ signal: [{ wave: '0.......', over: o }] });
    const b = render({ signal: [{ wave: '0.......', over: M.serializeRuns(M.parseRuns(o)) }] });
    assert.equal(a, b, o);
  }
});

test('node / edge', () => {
  const doc = { signal: [{ wave: '01', node: '.a' }, { wave: '10' }], edge: ['a~>b hello world'] };
  M.setNode(doc.signal[1], 3, 'b');
  assert.equal(doc.signal[1].node, '...b');
  assert.equal(M.freeNodeName(doc, true), 'c');
  assert.equal(M.freeNodeName(doc, false), 'A');
  assert.deepEqual(M.parseEdge('a~>b hello world'), { from: 'a', to: 'b', shape: '~>', label: 'hello world' });
  for (const sh of M.EDGE_SHAPES) assert.equal(M.parseEdge(M.formatEdge({ from: 'a', to: 'b', shape: sh, label: 'x y' })).shape, sh);
  M.renameNode(doc, 'b', 'Z');
  assert.equal(doc.edge[0], 'a~>Z hello world');
  M.removeNodeEverywhere(doc, 'a');
  assert.equal(doc.edge, undefined);
  assert.equal(doc.signal[0].node, undefined);
});

test('gaps 토큰', () => {
  const d = {};
  M.setGapToken(d, 3, ')(');
  assert.equal(d.gaps, '. . . )(');
  M.setGapToken(d, 3, null);
  assert.equal(d.gaps, undefined);
});

test('그룹/이동/삭제', () => {
  const a = { name: 'a' }, b = { name: 'b' }, c = { name: 'c' }, d = { name: 'd' };
  const doc = { signal: [a, b, c, d] };
  const g = M.groupLanes(doc, [b, c], 'G');
  assert.deepEqual(doc.signal, [a, ['G', b, c], d]);
  let f = M.flatten(doc);
  assert.equal(f.lanes.length, 4);
  assert.deepEqual([f.groups[0].first, f.groups[0].count, f.groups[0].x, f.groups[0].name], [1, 2, 35, 'G']);
  M.moveLanes(doc, [d], b, 'after');
  assert.deepEqual(doc.signal, [a, ['G', b, d, c]]);
  M.moveLanes(doc, [b, d], a, 'before');
  assert.deepEqual(doc.signal, [b, d, a, ['G', c]]);
  M.groupLanes(doc, [d, c], 'Outer');
  assert.deepEqual(doc.signal, [b, ['Outer', d, ['G', c]], a]);
  M.setGroupName(g, '');
  assert.deepEqual(doc.signal[1][2], [c]);
  M.ungroup(doc, doc.signal[1]);
  assert.deepEqual(doc.signal, [b, d, [c], a]);
  M.removeLanes(doc, [c, b]);
  assert.deepEqual(doc.signal, [d, a]);
  M.moveLanes(doc, [d], d, 'after');
  assert.deepEqual(doc.signal, [d, a]);
  M.moveLanes(doc, [d], a, 'after');
  assert.deepEqual(doc.signal, [a, d]);
});

test('flatten 의 x 좌표가 WaveDrom 그룹 경로와 일치', () => {
  const doc = corpus[4];
  const svg = render(doc);
  const f = M.flatten(doc);
  // rec() 은 후위 순서로 groups 를 쌓는다 — flatten 도 같은 순서
  f.groups.forEach((g, i) => {
    const m = svg.match(new RegExp('id="group_' + i + '_0" d="m ([\\d.]+),([\\d.]+)'));
    assert.equal(Number(m[1]), g.x + 0.5);
    assert.equal(Number(m[2]), g.first * 30 + 3.5);
  });
});
