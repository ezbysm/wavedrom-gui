// 실제 마우스/키보드 이벤트로 모든 편집 기능을 검증하는 E2E 테스트 (Chromium)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const JSON5 = require('json5');
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const target = process.env.WDG_TARGET || 'index.html';
const url = pathToFileURL(join(here, '../../dist', target)).href;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); } });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__app && window.__app.S.G);

const doc = () => page.evaluate(() => window.__app.getDoc());
const load = (d) => page.evaluate((x) => window.__app.load(x), d);
const pt = (fn, ...a) => page.evaluate(([f, args]) => window.__app[f](...args), [fn, a]);
const cell = (l, c, fy) => pt('cellPoint', l, c, fy);
const clickAt = async (p, opts = {}) => {
    const mods = opts.modifiers || [];
    for (const m of mods) { await page.keyboard.down(m); }
    await page.mouse.click(p.x, p.y, { button: opts.button });
    for (const m of mods) { await page.keyboard.up(m); }
    await page.waitForTimeout(opts.button === 'right' ? 0 : 0);
};
// 연속된 두 번의 단일 클릭이 더블클릭으로 인식되지 않도록
const settle = () => page.waitForTimeout(480);
const drag = async (a, b, steps = 6) => {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps });
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
};
const key = (k) => page.keyboard.press(k);
const tool = (t) => page.click(`#tools [data-tool=${t}]`);
const brush = (ch) => page.click(`#brushes [data-brush="${ch}"]`);
const menu = (label) => page.click(`#menu .mi:has-text("${label}")`);
const shot = (n) => page.screenshot({ path: join(out, n + '.png') });
const field = (f) => page.locator(`#propBody [data-f=${f}]`);

let passed = 0;
const results = [];
async function step(name, fn) {
    try { await fn(); passed++; results.push('  ✔ ' + name); }
    catch (e) { results.push('  ✖ ' + name + '\n      ' + String(e.message).split('\n').slice(0, 6).join('\n      ')); await shot('FAIL-' + passed).catch(() => {}); }
}

const BASE = { signal: [
    { name: 'clk', wave: 'p.......' },
    { name: 'dat', wave: 'x.=.=.x.', data: ['A', 'B'] },
    { name: 'req', wave: '0.......' },
    { name: 'ack', wave: '1.......' }
] };

await step('초기 화면: 오류 없이 렌더링', async () => {
    assert.equal(await page.locator('#render svg').count(), 1);
    assert.ok((await doc()).signal.length > 0);
});

await step('지오메트리: 오버레이 좌표가 WaveDrom 브릭 위치와 일치 (모든 예제/스킨/hscale/phase/hbounds)', async () => {
    const n = await page.locator('#exampleSel option').count();
    const extra = [
        { signal: [{ name: 'a', wave: '01.zx=ud', period: 2, phase: 0.5 }, { name: 'b', wave: 'p.<2.3>1.', phase: -1 }], config: { hscale: 2, skin: 'narrow' } },
        { signal: [{ name: 'a', wave: 'p...........' }, { name: 'bb', wave: 'x.2.3.4.5.x.', phase: 0.3 }], config: { hbounds: [2, 8] }, head: { text: 'T', tick: 0 } }
    ];
    for (let i = 0; i < n - 1 + extra.length; i++) {
        if (i < n - 1) { await page.selectOption('#exampleSel', String(i)); } else { await load(extra[i - (n - 1)]); }
        const bad = await page.evaluate(() => {
            const A = window.__app; const G = A.S.G; const res = [];
            G.lanes.forEach((lane, j) => {
                const g = document.querySelector('#wavelane_draw_' + j + '_0');
                if (!g || !lane.editable) { return; }
                const tx = (el) => { const m = /translate\(([-\d.]+)/.exec(el.getAttribute('transform') || ''); return m ? parseFloat(m[1]) : 0; };
                const uses = [...g.querySelectorAll('use')];
                // DOM 의 k 번째 브릭은 phase 로 잘려 나간 만큼 뒤의 원본 브릭이다
                const cut = Math.max(0, Math.ceil(lane.P));
                uses.forEach((u, k) => {
                    const dom = G.xg + tx(g) + tx(u);
                    const mine = A.brickX(j, k + cut);
                    if (Math.abs(dom - mine) > 0.01) { res.push([j, k, dom, mine]); }
                });
                if (uses.length + cut !== lane.lay.total && !(G.xmin || lane.P > 0)) { res.push([j, 'count', uses.length, lane.lay.total]); }
            });
            return res;
        });
        assert.deepEqual(bad.slice(0, 3), [], 'example ' + i);
    }
});

await step('그리기 도구: 드래그로 칠하기 + 뒤 구간 보존', async () => {
    await load(BASE);
    await brush('1');
    assert.equal(await page.evaluate(() => window.__app.S.tool), 'draw');
    await drag(await cell(2, 2), await cell(2, 4));
    assert.equal((await doc()).signal[2].wave, '0.1..0..');
    await brush('x');
    await clickAt(await cell(2, 3));
    assert.equal((await doc()).signal[2].wave, '0.1x10..');
});

await step('그리기 도구: 빈 영역으로 드래그하면 파형 확장, 여러 신호 동시 칠하기', async () => {
    await load(BASE);
    await brush('0');
    await drag(await cell(3, 6), await cell(3, 10));
    assert.equal((await doc()).signal[3].wave, '1.....0....');
    await brush('z');
    await drag(await cell(2, 1), await cell(3, 2));
    const d = await doc();
    assert.equal(d.signal[2].wave, '0z.0....');
    assert.equal(d.signal[3].wave, '1z.1..0....');
});

await step('그리기 도구: 모든 상태 문자를 팔레트로 그릴 수 있다', async () => {
    await load({ signal: [{ name: 's', wave: 'x' }] });
    await page.evaluate(() => { window.__app.S.zoom = 0.9; window.__app.refresh(); });
    const chars = 'pnPNhlHL01xzud=23456789';
    for (let i = 0; i < chars.length; i++) {
        await brush(chars[i]);
        await clickAt(await cell(0, i));
    }
    assert.equal((await doc()).signal[0].wave, chars);
    await brush('.');
    await clickAt(await cell(0, 10));
    await brush('|');
    await clickAt(await cell(0, 10));
    assert.equal((await doc()).signal[0].wave, 'pnPNhlHL01|zud=23456789');
    await settle();
    await clickAt(await cell(0, 10));
    assert.equal((await doc()).signal[0].wave, 'pnPNhlHL01.zud=23456789');
    await page.evaluate(() => { window.__app.S.zoom = 1.5; window.__app.refresh(); });
});

await step('선택 도구 + 키보드: 문자 입력, 연속 입력, Shift 범위, 방향키', async () => {
    await load(BASE);
    await tool('select');
    await clickAt(await cell(2, 1));
    await page.keyboard.type('10');
    assert.equal((await doc()).signal[2].wave, '010.....');
    await clickAt(await cell(2, 4));
    await clickAt(await cell(2, 6), { modifiers: ['Shift'] });
    await page.keyboard.type('h');
    assert.equal((await doc()).signal[2].wave, '010.h..0');
    await key('ArrowDown');
    await key('Shift+ArrowRight');
    await page.keyboard.type('z');
    assert.equal((await doc()).signal[3].wave, '1.....z.');
    // 드래그로 여러 신호 범위 선택
    await drag(await cell(2, 0), await cell(3, 1));
    await page.keyboard.type('x');
    const d = await doc();
    assert.equal(d.signal[2].wave, 'x.0.h..0');
    assert.equal(d.signal[3].wave, 'x.1...z.');
});

await step('더블클릭: 0↔1 전환 / 데이터 라벨 인라인 편집 (Tab 으로 다음 라벨)', async () => {
    await load(BASE);
    await tool('select');
    const p = await cell(2, 3);
    await page.mouse.dblclick(p.x, p.y);
    assert.equal((await doc()).signal[2].wave, '0..10...');
    const q = await cell(1, 3);
    await page.mouse.dblclick(q.x, q.y);
    await page.keyboard.type('hello world');
    await key('Tab');
    await page.keyboard.type('second');
    await key('Enter');
    assert.deepEqual((await doc()).signal[1].data, ['hello world', 'second']);
    await clickAt(await cell(1, 2));
    await key('Enter');
    await page.keyboard.type('ZZ');
    await key('Enter');
    assert.deepEqual((await doc()).signal[1].data, ['ZZ', 'second']);
});

await step('신호 이름: 더블클릭 이름 변경, ＋신호 추가, 빈 줄', async () => {
    await load(BASE);
    const p = await pt('namePoint', 2);
    await page.mouse.dblclick(p.x, p.y);
    await page.keyboard.type('request');
    await key('Enter');
    assert.equal((await doc()).signal[2].name, 'request');
    await page.click('#overlay [data-act=add]');
    await page.keyboard.type('new_sig');
    await key('Enter');
    let d = await doc();
    assert.equal(d.signal.length, 5);
    assert.equal(d.signal[3].name, 'new_sig');
    assert.equal(d.signal[3].wave, 'x.......');
    await page.click('[data-cmd=addSpacer]');
    d = await doc();
    assert.deepEqual(d.signal[4], {});
});

await step('신호 순서: 이름 드래그로 이동, Alt+방향키, 복제, 삭제', async () => {
    await load(BASE);
    await drag(await pt('namePoint', 0), await (async () => { const p = await pt('namePoint', 2); return { x: p.x, y: p.y + 8 }; })(), 8);
    assert.deepEqual((await doc()).signal.map((s) => s.name), ['dat', 'req', 'clk', 'ack']);
    await key('Alt+ArrowUp');
    assert.deepEqual((await doc()).signal.map((s) => s.name), ['dat', 'clk', 'req', 'ack']);
    await key('Control+d');
    assert.deepEqual((await doc()).signal.map((s) => s.name), ['dat', 'clk', 'clk', 'req', 'ack']);
    await key('Delete');
    assert.deepEqual((await doc()).signal.map((s) => s.name), ['dat', 'clk', 'req', 'ack']);
});

await step('그룹: Ctrl+클릭 다중 선택 → Ctrl+G, 그룹 이름, 그룹 안으로 드래그, 해제', async () => {
    await load(BASE);
    await clickAt(await pt('namePoint', 1));
    await clickAt(await pt('namePoint', 2), { modifiers: ['Control'] });
    await key('Control+g');
    await page.keyboard.type('Bus');
    await key('Enter');
    let d = await doc();
    assert.deepEqual(d.signal[1][0], 'Bus');
    assert.deepEqual(d.signal[1].slice(1).map((s) => s.name), ['dat', 'req']);
    // ack 를 그룹 안(dat 아래)으로 드래그
    const a = await pt('namePoint', 3);
    const b = await pt('namePoint', 1);
    await drag(a, { x: b.x, y: b.y + 8 }, 8);
    d = await doc();
    assert.deepEqual(d.signal[1].slice(1).map((s) => s.name), ['dat', 'ack', 'req']);
    // 그룹 괄호 클릭 → 속성 패널에서 이름 변경
    await page.locator('#overlay [data-group="0"]').click({ force: true });
    await field('gname').fill('Master');
    assert.equal((await doc()).signal[1][0], 'Master');
    await key('Escape');
    await clickAt(await pt('namePoint', 2));
    await key('Control+Shift+G');
    d = await doc();
    assert.deepEqual(d.signal.map((s) => s.name), ['clk', 'dat', 'ack', 'req']);
});

await step('화살표 도구: 드래그로 화살표 + 노드 자동 생성, 라벨/모양 편집, 삭제', async () => {
    await load(BASE);
    await tool('edge');
    await page.click('#toolOptions [data-shape="-|>"]');
    await drag(await pt('nodePoint', 2, 2), await pt('nodePoint', 3, 5), 8);
    await page.keyboard.type('t setup');
    let d = await doc();
    assert.equal(d.signal[2].node, '..a');
    assert.equal(d.signal[3].node, '.....b');
    assert.deepEqual(d.edge, ['a-|>b t setup']);
    // 기존 노드 재사용 + 숨김(대문자) 노드
    await page.locator('#toolOptions input[type=checkbox]').uncheck();
    await page.click('#toolOptions [data-shape="<->"]');
    await drag(await pt('nodePoint', 3, 5), await pt('nodePoint', 0, 7), 8);
    d = await doc();
    assert.equal(d.signal[0].node, '.......A');
    assert.equal(d.edge[1], 'b<->A');
    // 속성 패널에서 모양 변경
    await page.locator('#propBody .edge-row').nth(0).locator('select.shape').selectOption('~>');
    assert.equal((await doc()).edge[0], 'a~>b t setup');
    // 클릭으로 노드만 추가
    await clickAt(await pt('nodePoint', 1, 4));
    assert.equal((await doc()).signal[1].node, '....B');
    await key('Delete');
    assert.equal((await doc()).signal[1].node, undefined);
    // 캔버스에서 화살표 클릭 후 삭제
    await tool('select');
    await page.locator('#overlay [data-edge="1"]').click({ force: true });
    await key('Delete');
    d = await doc();
    assert.deepEqual(d.edge, ['a~>b t setup']);
    await shot('edge');
});

await step('모든 화살표 모양을 만들 수 있다', async () => {
    await load({ signal: [{ name: 'a', wave: '0.......' }, { name: 'b', wave: '1.......' }] });
    await tool('edge');
    await page.locator('#toolOptions input[type=checkbox]').check();
    const shapes = await page.evaluate(() => window.__app.M.EDGE_SHAPES);
    await drag(await pt('nodePoint', 0, 1), await pt('nodePoint', 1, 6), 8);
    for (const sh of shapes) {
        await page.locator('#propBody .edge-row').nth(0).locator('select.shape').selectOption(sh);
        assert.equal((await doc()).edge[0], 'a' + sh + 'b');
        assert.equal(await page.locator('#render #wavearcs_0 > path').count(), 1);
    }
});

await step('위/아래 선 도구: over/under 드래그, 색, 지우기', async () => {
    await load(BASE);
    await tool('over');
    await page.click('#toolOptions [data-color="2"]');
    await drag(await pt('ouPoint', 1, 2, 'over'), await pt('ouPoint', 1, 6, 'over'));
    await page.click('#toolOptions [data-color="4"]');
    await drag(await pt('ouPoint', 1, 1, 'under'), await pt('ouPoint', 1, 3, 'under'));
    let d = await doc();
    assert.equal(d.signal[1].over, '..2...0');
    assert.equal(d.signal[1].under, '.4.0');
    await page.click('#toolOptions [data-color="erase"]');
    await drag(await pt('ouPoint', 1, 4, 'over'), await pt('ouPoint', 1, 7, 'over'));
    d = await doc();
    assert.equal(d.signal[1].over, '..2.0');
    await shot('over');
});

await step('세로 마커 도구: gaps 놓기/지우기 (모든 종류)', async () => {
    await load(BASE);
    await tool('gap');
    const marks = await page.evaluate(() => window.__app.M.GAP_MARKS);
    for (const mk of marks) {
        await page.click(`#toolOptions [data-mark="${mk}"]`);
        await clickAt(await pt('gapPoint', 3));
        assert.equal((await doc()).gaps, '. . . ' + mk);
    }
    await clickAt(await pt('gapPoint', 3));
    assert.equal((await doc()).gaps, undefined);
    await page.click('#toolOptions [data-mark="2"]');
    await clickAt(await pt('gapPoint', 5));
    assert.equal((await doc()).gaps, '. . . . . 2');
});

await step('우클릭 메뉴: 상태 지정, 사이클 삽입/삭제(선택·전체), gap, 서브사이클, 노드', async () => {
    await load(BASE);
    await tool('select');
    await clickAt(await cell(2, 2), { button: 'right' });
    await page.click('#menu .states button:has-text("1")');
    assert.equal((await doc()).signal[2].wave, '0.10....');
    await clickAt(await cell(2, 2), { button: 'right' });
    await menu('사이클 삽입 (모든 신호)');
    let d = await doc();
    assert.deepEqual(d.signal.map((s) => s.wave), ['p........', 'x..=.=.x.', '0..10....', '1........']);
    assert.deepEqual(d.signal[1].data, ['A', 'B']);
    await clickAt(await cell(2, 2), { button: 'right' });
    await menu('사이클 삭제 (선택한 신호)');
    assert.equal((await doc()).signal[2].wave, '0.10....');
    await clickAt(await cell(0, 0), { button: 'right' });
    await menu('사이클 삭제 (모든 신호)');
    d = await doc();
    assert.deepEqual(d.signal.map((s) => s.wave), ['p.......', 'x.=.=.x.', '010....', '1.......']);
    await clickAt(await cell(0, 4), { button: 'right' });
    await menu('gap(|) 켜기/끄기');
    assert.equal((await doc()).signal[0].wave, 'p...|...');
    await drag(await cell(2, 3), await cell(2, 4));
    await clickAt(await cell(2, 4), { button: 'right' });
    await menu('서브사이클(< >)로 전환');
    assert.equal((await doc()).signal[2].wave, '010<0.>0.');
    await clickAt(await cell(2, 3), { button: 'right' });
    await menu('서브사이클 해제');
    assert.equal((await doc()).signal[2].wave, '0100.0.');
    await clickAt(await cell(3, 2), { button: 'right' });
    await menu('여기에 노드 추가');
    assert.equal((await doc()).signal[3].node.replace(/\./g, '').length, 1);
    // 이름 우클릭 메뉴
    await clickAt(await pt('namePoint', 1), { button: 'right' });
    await menu('위에 신호 추가');
    await key('Escape');
    assert.equal((await doc()).signal.length, 5);
    assert.equal((await doc()).signal[1].name, 'sig');
});

await step('키보드: Insert / Delete / Shift 조합, 복사·잘라내기·붙여넣기 (셀/신호)', async () => {
    await load(BASE);
    await tool('select');
    await clickAt(await cell(1, 2));
    await key('Insert');
    assert.equal((await doc()).signal[1].wave, 'x..=.=.x.');
    await key('Shift+Insert');
    assert.deepEqual((await doc()).signal.map((s) => s.wave.length), [9, 10, 9, 9]);
    await key('Shift+Delete');
    await key('Delete');
    assert.deepEqual((await doc()).signal.map((s) => s.wave), BASE.signal.map((s) => s.wave));
    // 셀 복사/붙여넣기
    await settle();
    await drag(await cell(1, 2), await cell(1, 3));
    await key('Control+c');
    await clickAt(await cell(2, 4));
    await key('Control+v');
    let d = await doc();
    assert.equal(d.signal[2].wave, '0...=.0.');
    assert.deepEqual(d.signal[2].data, ['A']);
    // 신호 복사/붙여넣기
    await clickAt(await pt('namePoint', 0));
    await key('Control+c');
    await clickAt(await pt('namePoint', 3));
    await key('Control+v');
    d = await doc();
    assert.deepEqual(d.signal.map((s) => s.name), ['clk', 'dat', 'req', 'ack', 'clk']);
    await key('Control+a');
    assert.equal(await page.evaluate(() => window.__app.S.sel.lanes.size), 5);
});

await step('속성 패널(신호): name/wave/data/node/period/phase/over/under', async () => {
    await load(BASE);
    await tool('select');
    await clickAt(await pt('namePoint', 1));
    await field('name').fill('<b>D</b><sub>in</sub>');
    await field('wave').fill('x=.3.<4.5>x|');
    await field('data').fill('one\ntwo words\n\nfour');
    await field('node').fill('.a.B');
    await field('period').fill('2');
    await field('phase').fill('0.5');
    await field('over').fill('.1.0');
    await field('under').fill('3..0');
    const s = (await doc()).signal[1];
    assert.deepEqual(s, { name: '<b>D</b><sub>in</sub>', wave: 'x=.3.<4.5>x|', data: ['one', 'two words', '', 'four'], node: '.a.B', period: 2, phase: 0.5, over: '.1.0', under: '3..0' });
    await field('period').fill('');
    await field('phase').fill('');
    assert.equal((await doc()).signal[1].period, undefined);
    await page.locator('#propBody button', { hasText: /^P$/ }).click();
    assert.equal((await doc()).signal[1].wave, 'P.........');
    await shot('props-signal');
});

await step('속성 패널(다이어그램): config / head / foot / gaps', async () => {
    await load(BASE);
    await page.click('#propTabs [data-tab=diagram]');
    await field('skin').selectOption('narrow');
    await field('hscale').fill('2');
    await field('hb0').fill('1');
    await field('hb1').fill('6');
    await field('marks').uncheck();
    await field('arcFontSize').fill('14');
    await field('headtext').fill('Title');
    await field('headsize').selectOption('h3');
    await field('headcolor').selectOption('error');
    await field('headtick').fill('0');
    await field('headtock').fill('a b c');
    await field('headevery').fill('2');
    await field('foottext').fill('Figure 1');
    await field('foottick').fill('-3');
    await field('foottock').fill('0 0.5');
    await field('gaps').fill('. 1 . s');
    const d = await doc();
    assert.deepEqual(d.config, { skin: 'narrow', hscale: 2, hbounds: [1, 6], marks: false, arcFontSize: 14 });
    assert.deepEqual(d.head, { text: ['tspan', { class: 'error h3' }, 'Title'], tick: 0, tock: 'a b c', every: 2 });
    assert.deepEqual(d.foot, { text: 'Figure 1', tick: -3, tock: '0 0.5' });
    assert.equal(d.gaps, '. 1 . s');
    await shot('props-diagram');
    for (const sk of ['narrower', 'narrowerer', 'lowkey', 'dark', 'default']) {
        await field('skin').selectOption(sk);
        assert.equal(await page.locator('#render svg').count(), 1);
    }
    assert.equal((await doc()).config.skin, undefined);
    await field('hscale').fill('');
    await field('hb0').fill('');
    await field('marks').check();
    await field('arcFontSize').fill('');
    assert.equal((await doc()).config, undefined);
});

await step('코드 패널: 직접 편집 → 그림 반영, 오류 표시, 실행 취소', async () => {
    await load(BASE);
    await page.fill('#code', '{ signal: [ { name: "typed", wave: "01.x" }, ["G", { name: \'g1\', wave: \'p..\' }] ], edge: [] ,}');
    await page.waitForTimeout(350);
    let d = await doc();
    assert.equal(d.signal[0].name, 'typed');
    assert.equal(await page.locator('#render #wavelane_1_0').count(), 1);
    assert.ok((await page.textContent('#codeStatus')).includes('✓'));
    await page.fill('#code', '{ signal: [ { name: "broken", ');
    await page.waitForTimeout(350);
    assert.ok((await page.textContent('#codeStatus')).includes('✗'));
    assert.equal((await doc()).signal[0].name, 'typed');
    await page.fill('#code', '{ "signal": 5 }');
    await page.waitForTimeout(350);
    assert.ok((await page.textContent('#codeStatus')).includes('signal'));
    await page.fill('#code', '{signal:[{name:"ok",wave:"1"}]}');
    await page.click('#btnFormat');
    assert.equal(await page.inputValue('#code'), '{\n  signal: [\n    { name: \'ok\', wave: \'1\' }\n  ]\n}');
    await page.click('#canvasWrap', { position: { x: 5, y: 5 } });
    await key('Control+z');
    await key('Control+z');
    assert.deepEqual(await doc(), BASE);
});

await step('코드 스타일: 모든 조합이 유효하고 문서와 일치', async () => {
    await load({ signal: [{ name: 'it\'s "x"', wave: '01', data: ['a b'] }, ['Grp', { name: 'q', wave: '=.', data: 'v', period: 2 }], {}],
        edge: ['a~>b hi'], head: { text: 'H', tick: 0 }, config: { hscale: 2 } });
    const ref = await doc();
    for (const format of ['wavejson', 'json']) for (const quote of ['single', 'double']) for (const indent of ['2', '4', 'tab'])
        for (const layout of ['compact', 'expanded', 'minified']) {
            await page.selectOption('#stFormat', format);
            if (format !== 'json') { await page.selectOption('#stQuote', quote); }
            await page.selectOption('#stLayout', layout);
            if (layout !== 'minified') { await page.selectOption('#stIndent', indent); }
            const code = await page.inputValue('#code');
            assert.deepEqual(JSON5.parse(code), ref, code);
            if (format === 'json') { assert.deepEqual(JSON.parse(code), ref); assert.ok(!code.includes('\'s') || code.includes('"it\'s')); }
            if (layout === 'minified') { assert.ok(!code.includes('\n')); }
            if (layout === 'expanded' && indent === 'tab') { assert.ok(code.includes('\n\t')); }
            assert.equal(await page.evaluate(() => document.getElementById('codeHl').textContent.trimEnd()), code.trimEnd());
        }
    await page.selectOption('#stFormat', 'wavejson'); await page.selectOption('#stQuote', 'single');
    await page.selectOption('#stLayout', 'compact'); await page.selectOption('#stIndent', '2');
    await page.uncheck('#stAlign');
    assert.ok((await page.inputValue('#code')).includes('{ name: \'q\', wave: \'=.\', data: \'v\', period: 2 }'));
    await page.check('#stAlign');
    await shot('code-style');
});

await step('실행 취소 / 다시 실행', async () => {
    await load(BASE);
    await brush('1');
    await clickAt(await cell(2, 1));
    await clickAt(await cell(2, 3));
    const after = await doc();
    await page.click('[data-cmd=undo]');
    assert.equal((await doc()).signal[2].wave, '010.....');
    await key('Control+z');
    assert.deepEqual(await doc(), BASE);
    assert.ok(await page.isDisabled('#btnUndo'));
    await key('Control+y');
    await key('Control+Shift+Z');
    assert.deepEqual(await doc(), after);
    assert.ok(await page.isDisabled('#btnRedo'));
});

await step('저장 / 열기 / SVG·PNG 내보내기', async () => {
    await load({ signal: [{ name: 'save me', wave: 'p.=.', data: ['d'] }], head: { text: 'T' } });
    const ref = await doc();
    await brush('1');
    await clickAt(await cell(0, 4));
    assert.ok((await page.title()).startsWith('●'));
    const [dl] = await Promise.all([page.waitForEvent('download'), key('Control+s')]);
    const f = join(out, 'saved.json5');
    await dl.saveAs(f);
    const text = readFileSync(f, 'utf8');
    assert.equal(text.trimEnd(), await page.inputValue('#code'));
    assert.ok(!(await page.title()).startsWith('●'));
    ref.signal[0].wave = 'p.=.1';
    assert.deepEqual(JSON5.parse(text), ref);
    // 열기 (WaveDrom 편집기 스타일 소스)
    const src = join(out, 'input.drom');
    writeFileSync(src, '{ signal : [\n  { name: "clk",  wave: "p......" },\n  { name: "bus",  wave: "x.34.5x",   data: "head body tail" }, // comment\n  { name: "wire", wave: "0.1..0." },\n]}\n');
    await page.setInputFiles('#fileInput', src);
    await page.waitForFunction(() => window.__app.S.fileName === 'input.drom');
    const d = await doc();
    assert.equal(d.signal[1].data, 'head body tail');
    const [svgDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cmd=exportSVG]')]);
    await svgDl.saveAs(join(out, 'export.svg'));
    const svg = readFileSync(join(out, 'export.svg'), 'utf8');
    assert.ok(svg.startsWith('<?xml') && svg.includes('<svg') && svg.includes('head'));
    const [pngDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cmd=exportPNG]')]);
    await pngDl.saveAs(join(out, 'export.png'));
    const png = readFileSync(join(out, 'export.png'));
    assert.equal(png.slice(1, 4).toString(), 'PNG');
    assert.ok(png.length > 2000);
    // 잘못된 파일
    writeFileSync(join(out, 'bad.json'), '{ nope ');
    await page.setInputFiles('#fileInput', join(out, 'bad.json'));
    await page.waitForSelector('#modal:not([hidden])');
    await page.click('#modalBox button');
    assert.equal((await doc()).signal.length, 3);
});

await step('새 파일: 저장 확인 대화상자, 예제 불러오기, 확대/축소, 도움말', async () => {
    await brush('1');
    await clickAt(await cell(2, 1));
    await page.click('[data-cmd=new]');
    await page.waitForSelector('#modal:not([hidden])');
    await page.click('#modalBox button:has-text("취소")');
    assert.equal((await doc()).signal.length, 3);
    await page.click('[data-cmd=new]');
    await page.click('#modalBox button:has-text("저장 안 함")');
    assert.equal((await doc()).signal.length, 2);
    const z0 = await page.evaluate(() => window.__app.S.zoom);
    await page.click('[data-cmd=zoomIn]');
    assert.ok((await page.evaluate(() => window.__app.S.zoom)) > z0);
    // 확대 상태에서도 좌표가 맞는지
    await tool('draw'); await brush('0');
    await clickAt(await cell(1, 5));
    assert.equal((await doc()).signal[1].wave, 'x....0x.');
    await key('Control+0');
    await key('F1');
    await page.waitForSelector('#modal:not([hidden])');
    await shot('help');
    await key('Escape');
    assert.ok(await page.isHidden('#modal'));
});

await step('piece-wise 파형 / 서식 있는 이름 등 특수 문서도 안전하게 편집', async () => {
    await load({ signal: [{ name: ['tspan', { class: 'h4' }, 'rich'], wave: ['pw', { d: 'm 0 0 l 1 1 h 2' }] }, { name: 'n', wave: '0.<1010>0.' }, { node: '..x' }, {}] });
    await tool('draw'); await brush('1');
    await clickAt(await cell(0, 2));
    await clickAt(await cell(1, 3));
    await clickAt(await cell(3, 1));
    const d = await doc();
    assert.deepEqual(d.signal[0].wave, ['pw', { d: 'm 0 0 l 1 1 h 2' }]);
    assert.equal(d.signal[1].wave, '0.<1110>0.');
    assert.equal(d.signal[3].wave, 'x1');
    await tool('select');
    await clickAt(await pt('namePoint', 0));
    await field('pw').fill('m 0 0 h 3');
    assert.deepEqual((await doc()).signal[0].wave, ['pw', { d: 'm 0 0 h 3' }]);
    assert.equal(await field('name').inputValue(), '["tspan",{"class":"h4"},"rich"]');
    await page.click('#propBody [data-act=toWave]');
    assert.match((await doc()).signal[0].wave, /^x\.+$/);
    await page.click('#propBody [data-act=toPw]');
    assert.equal((await doc()).signal[0].wave[0], 'pw');
    assert.equal(await page.locator('#render svg').count(), 1);
});

await step('최종: 모든 예제에서 코드 ↔ 문서 ↔ 렌더 일치', async () => {
    const n = await page.locator('#exampleSel option').count();
    for (let i = 0; i < n - 1; i++) {
        await page.selectOption('#exampleSel', String(i));
        if (await page.isVisible('#modal')) { await page.click('#modalBox button:has-text("저장 안 함")'); }
        const code = await page.inputValue('#code');
        assert.deepEqual(JSON5.parse(code), await doc());
        assert.equal(await page.locator('#render svg').count(), 1);
        assert.ok(await page.isHidden('#renderError'));
        await shot('example-' + i);
    }
});

// ───────── pw 파형 그리기 창 ─────────
const PWDOC = { signal: [{ name: 'clk', wave: 'p.......' }, { name: 'vout', wave: ['pw', { d: 'm 0 0 h 1 l 1 1' }] }] };
const pwPoint = () => page.evaluate(() => { const a = window.__app; return a.pt(a.S.G.xg + 30, a.S.G.lanes[1].y + 15); });
const px = (x, y) => page.evaluate(([a, b]) => window.__app.pwEditor().px(a, b), [x, y]);
const pwText = () => page.evaluate(() => window.__app.pwEditor().text());
const pwPaths = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.pwEditor().st.paths)));
const pwClick = async (x, y, opts) => clickAt(await px(x, y), opts);
const pwOpen = async () => { await settle(); await clickAt(await pt('namePoint', 1)); await page.click('#propBody [data-act=pwDraw]'); await page.waitForSelector('#pwModal'); };
const pwAct = (a) => page.click(`#pwModal [data-act=${a}]`);

await step('pw 그리기: 더블클릭으로 열고 펜으로 직선·계단·곡선을 찍어 적용', async () => {
    await load(PWDOC);
    await tool('draw'); // 어떤 도구에서도 pw 줄 더블클릭으로 열린다
    const p = await pwPoint();
    await page.mouse.dblclick(p.x, p.y);
    await page.waitForSelector('#pwModal');
    assert.equal(await pwText(), 'm 0 0 h 1 l 1 1'); // 고치기 전에는 원래 텍스트 그대로
    assert.equal((await pwPaths())[0].length, 3);
    await pwAct('clear');
    assert.equal(await pwText(), '');
    await key('p');
    await pwClick(0, 0); await settle();
    await pwClick(1, 0); await settle();
    await key('2');
    await pwClick(2, 1); await settle();
    await key('3');
    await pwClick(4, 0); await settle();
    await key('1');
    await pwClick(5.02, 0.48); await settle(); // 스냅: 1/4 사이클, 0·½·1
    await page.mouse.move((await px(6, 1)).x, (await px(6, 1)).y);
    assert.equal(await page.locator('#pwModal .pw-ghost path').count(), 1); // 다음 구간 미리보기
    await shot('pw-pen');
    await key('Enter');
    assert.equal(await pwText(), 'M 0 0 H 1 H 2 V 1 Q 3 1 4 0 L 5 0.5');
    assert.equal(await page.locator('#pwModal .pw-text').inputValue(), 'M 0 0 H 1 H 2 V 1 Q 3 1 4 0 L 5 0.5');
    assert.equal(await page.locator('#pwModal .pw-preview svg').count(), 1);
    // 새 선: Enter 로 끊은 뒤 다시 찍으면 별도의 선
    await pwClick(6, 1); await settle(); await pwClick(7, 1); await settle();
    await page.mouse.dblclick((await px(7.5, 0)).x, (await px(7.5, 0)).y); // 더블클릭 = 점을 찍고 선 끝내기
    assert.equal(await pwText(), 'M 0 0 H 1 H 2 V 1 Q 3 1 4 0 L 5 0.5 M 6 1 H 7 L 7.5 0');
    assert.equal((await doc()).signal[1].wave[1].d, 'm 0 0 h 1 l 1 1'); // 적용 전에는 문서가 그대로
    await pwAct('apply');
    assert.equal(await page.locator('#pwModal').count(), 0);
    assert.deepEqual((await doc()).signal[1].wave, ['pw', { d: 'M 0 0 H 1 H 2 V 1 Q 3 1 4 0 L 5 0.5 M 6 1 H 7 L 7.5 0' }]);
    assert.ok(await page.isHidden('#renderError'));
    await key('Control+z'); // 메인 편집기에서 한 번에 되돌아간다
    assert.deepEqual((await doc()).signal[1].wave, ['pw', { d: 'm 0 0 h 1 l 1 1' }]);
    await tool('select');
});

await step('pw 그리기: 점·조절점·구간 이동, 끼워넣기, 모양 변경, 삭제, 실행 취소', async () => {
    await load({ signal: [{ name: 'clk', wave: 'p.......' }, { name: 'vout', wave: ['pw', { d: 'M 0 0 H 2 Q 3 0 4 1 H 6' }] }] });
    await pwOpen();
    assert.ok(await page.locator('#pwModal [data-tool=select].on').count()); // 기존 경로는 선택 도구로 시작
    await drag(await px(2, 0), await px(2, 0.5)); // 점 이동
    assert.equal(await pwText(), 'M 0 0 L 2 0.5 Q 3 0.25 4 1 H 6');
    await key('Control+z');
    assert.equal(await pwText(), 'M 0 0 H 2 Q 3 0 4 1 H 6');
    await key('Control+y');
    assert.equal(await pwText(), 'M 0 0 L 2 0.5 Q 3 0.25 4 1 H 6');
    await key('Control+z');
    await drag(await px(3, 0), await px(2.5, 1)); // 곡선 조절점
    assert.equal(await pwText(), 'M 0 0 H 2 Q 2.5 1 4 1 H 6');
    await drag(await px(5, 1), await px(5, 0.5)); // 구간(4,1)-(6,1) 을 아래로
    assert.equal(await pwText(), 'M 0 0 H 2 Q 2.5 0.75 4 0.5 H 6');
    await settle();
    const mid = await px(1, 0);
    await page.mouse.dblclick(mid.x, mid.y); // 선 위 더블클릭: 점 끼워넣기
    assert.equal((await pwPaths())[0].length, 5);
    // 숫자 입력으로 정밀 이동
    await page.locator('#pwModal .pw-side [data-f=y]').fill('1');
    await page.locator('#pwModal .pw-side [data-f=y]').press('Tab');
    assert.equal(await pwText(), 'M 0 0 L 1 1 L 2 0 Q 2.5 0.75 4 0.5 H 6');
    // 화살표 키로 한 칸 이동
    await page.locator('#pwModal .pw-svg').click({ position: { x: 5, y: 5 } }); // 빈 곳: 선택 해제
    await settle();
    await pwClick(1, 1);
    await key('ArrowRight');
    assert.equal(await pwText(), 'M 0 0 L 1.25 1 L 2 0 Q 2.5 0.75 4 0.5 H 6');
    // 우클릭 메뉴로 구간 모양 변경
    await pwClick(2, 0, { button: 'right' });
    await menu('계단 구간으로');
    assert.equal(await pwText(), 'M 0 0 L 1.25 1 H 2 V 0 Q 2.5 0.75 4 0.5 H 6');
    // 선택한 점의 구간 모양을 툴바/패널에서 변경
    await key('1');
    assert.equal(await pwText(), 'M 0 0 L 1.25 1 L 2 0 Q 2.5 0.75 4 0.5 H 6');
    await page.locator('#pwModal .pw-side [data-f=kind]').selectOption('Q');
    assert.match(await pwText(), /^M 0 0 L 1\.25 1 Q 1\.625 1 2 0 Q/);
    await shot('pw-select');
    await key('Delete');
    assert.equal(await pwText(), 'M 0 0 L 1.25 1 Q 2.5 0.75 4 0.5 H 6');
    // 지우개: 구간을 지우면 선이 둘로 나뉘고, 점을 지우면 점만 빠진다
    await key('e');
    await pwClick(0.625, 0.5);
    assert.equal(await pwText(), 'M 1.25 1 Q 2.5 0.75 4 0.5 H 6');
    await pwClick(6, 0.5);
    assert.equal(await pwText(), 'M 1.25 1 Q 2.5 0.75 4 0.5');
    // Shift: 수평 고정, Alt: 스냅 해제
    await key('p');
    await pwClick(4, 0.5); // 끝점 클릭 → 이어 그리기
    await settle();
    await pwClick(6, 0.9, { modifiers: ['Shift'] });
    assert.equal(await pwText(), 'M 1.25 1 Q 2.5 0.75 4 0.5 H 6');
    await settle();
    await pwClick(6.6, 0.3, { modifiers: ['Alt'] });
    await key('Escape'); // 선 끝내기 (창은 닫히지 않음)
    assert.equal(await page.locator('#pwModal').count(), 1);
    assert.equal(await pwText(), 'M 1.25 1 Q 2.5 0.75 4 0.5 H 6 L 6.6 0.3');
    await pwAct('cancel');
    assert.equal(await page.locator('#pwModal').count(), 0);
    assert.equal((await doc()).signal[1].wave[1].d, 'M 0 0 H 2 Q 3 0 4 1 H 6'); // 취소: 문서 그대로
});

await step('pw 그리기: 경로 텍스트 동기화, 프리셋, 편집 불가 경로, 우클릭 메뉴, hscale', async () => {
    await load(PWDOC);
    await clickAt(await pwPoint(), { button: 'right' });
    await menu('pw 그리기');
    await page.waitForSelector('#pwModal');
    await pwAct('apply'); // 아무것도 안 바꾸고 적용: 원래 텍스트 유지, 실행 취소 기록도 없음
    assert.deepEqual((await doc()).signal[1].wave, ['pw', { d: 'm 0 0 h 1 l 1 1' }]);
    await pwOpen();
    const ta = page.locator('#pwModal .pw-text');
    await ta.fill('m 0,0 l 1 1 h 1 v -1 t 1 0');
    assert.deepEqual((await pwPaths())[0].map((q) => [q.x, q.y, q.k || '']), [[0, 0, ''], [1, 1, 'L'], [2, 0, 'S'], [3, 0, 'Q']]);
    assert.ok(await page.isHidden('#pwModal .pw-warn'));
    await ta.fill('M 0 0 A 1 1 0 0 1 2 0');
    assert.ok(await page.isVisible('#pwModal .pw-warn'));
    assert.equal(await page.locator('#pwModal .pw-pt').count(), 0);
    assert.equal(await page.locator('#pwModal .pw-preview svg').count(), 1); // 텍스트 그대로 미리보기는 됨
    await pwAct('apply');
    assert.equal((await doc()).signal[1].wave[1].d, 'M 0 0 A 1 1 0 0 1 2 0'); // 텍스트는 그대로 저장
    await pwOpen();
    assert.ok(await page.isVisible('#pwModal .pw-warn'));
    for (const id of ['sine', 'triangle', 'saw', 'pulse', 'rcUp', 'rcDown']) {
        await page.click(`#pwModal [data-preset=${id}]`);
        assert.ok(await page.isHidden('#pwModal .pw-warn'));
        assert.equal(await page.locator('#pwModal .pw-preview svg').count(), 1);
    }
    await page.locator('#pwModal .pw-period').fill('1');
    await page.locator('#pwModal .pw-repeat').fill('3');
    await page.click('#pwModal [data-preset=pulse]');
    assert.equal(await pwText(), 'M 0 0 H 0.5 V 1 H 1 V 0 H 1.5 V 1 H 2 V 0 H 2.5 V 1 H 3 V 0');
    await page.click('#pwModal [data-preset=sine]');
    await shot('pw-preset');
    await key('Control+Enter'); // 적용 단축키
    assert.match((await doc()).signal[1].wave[1].d, /^M 0 0\.5 Q 0\.1592 1 0\.25 1 Q/);
    assert.ok(await page.isHidden('#renderError'));
    // hscale 2: 경로의 x 2 가 한 사이클이므로 눈금·스냅·프리셋이 그에 맞춰진다
    await load({ signal: [{ name: 'clk', wave: 'p...' }, { name: 'v', wave: ['pw', { d: 'M 0 0 H 2' }] }], config: { hscale: 2 } });
    await pwOpen();
    await key('p');
    await pwClick(2, 0); await settle(); // 끝점에서 이어 그리기
    await pwClick(2.6, 1); await settle(); // 1/4 사이클 = x 0.5 단위로 스냅
    await key('Enter');
    assert.equal(await pwText(), 'M 0 0 H 2 L 2.5 1');
    await page.locator('#pwModal .pw-period').fill('1');
    await page.locator('#pwModal .pw-repeat').fill('1');
    await page.click('#pwModal [data-preset=triangle]');
    assert.equal(await pwText(), 'M 0 0 L 1 1 L 2 0');
    await key('Escape'); // 그리는 선/선택이 없으면 Esc 로 닫힌다
    assert.equal(await page.locator('#pwModal').count(), 0);
    assert.equal((await doc()).signal[1].wave[1].d, 'M 0 0 H 2');
    // 창이 열려 있는 동안 뒤쪽 편집기 단축키는 동작하지 않는다
    await pwOpen();
    await key('Delete'); await key('Control+a'); await key('x');
    await pwAct('cancel');
    assert.equal((await doc()).signal.length, 2);
    assert.equal((await doc()).signal[0].wave, 'p...');
});

await step('내보내기 설정: 크기(배율·픽셀), 배경(자동/투명/흰색/색), 여백, JPEG, SVG, 설정 유지', async () => {
    await load({ signal: [{ name: 'clk', wave: 'p...' }, { name: 'd', wave: 'x=.x', data: ['A'] }] });
    const size = await page.evaluate(() => { const e = document.querySelector('#render svg'); return { w: +e.getAttribute('width'), h: +e.getAttribute('height') }; });
    const dims = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: buf[25] });
    const grab = async (action, name) => { const [dl] = await Promise.all([page.waitForEvent('download'), action()]); const f = join(out, name); await dl.saveAs(f); return { buf: readFileSync(f), name: dl.suggestedFilename() }; };
    const ex = (id) => page.locator('#modalBox #' + id);
    const info = () => page.evaluate(() => Object.assign({ text: document.getElementById('exInfo').textContent }, document.getElementById('exInfo').dataset));
    const modalBtn = (label) => page.click(`#modalBox .m-btns button:has-text("${label}")`);
    await page.evaluate(() => { window.__app.S.fileName = 'diagram.json5'; }); // (이 환경의 헤드리스 Chromium 은 한글 다운로드 이름을 'download' 로 바꾼다)
    // 기본값: 200%, 배경 자동(흰색)
    let p = await grab(() => page.click('[data-cmd=exportPNG]'), 'ex-default.png');
    assert.deepEqual(dims(p.buf), { w: size.w * 2, h: size.h * 2, type: 6 });
    assert.deepEqual((await page.evaluate(() => window.__app.exportProbe())).px, [255, 255, 255, 255]);
    // 설정 창
    await key('Control+Shift+E');
    await page.waitForSelector('#modal:not([hidden])');
    assert.equal(await ex('exScale').inputValue(), '200');
    assert.equal(await ex('exW').inputValue(), String(size.w * 2));
    await page.click('#modalBox [data-scale="100"]');
    assert.equal(await ex('exW').inputValue(), String(size.w));
    assert.equal(await ex('exH').inputValue(), String(size.h));
    await ex('exScale').fill('350'); // 직접 입력
    assert.equal(await ex('exW').inputValue(), String(Math.ceil(size.w * 3.5)));
    await ex('exScale').fill('50'); await ex('exScale').press('Tab'); // 100% 미만은 100% 로
    assert.equal(await ex('exScale').inputValue(), '100');
    await ex('exW').fill(String(size.w * 3)); // 가로 픽셀로 지정 → 배율·세로가 따라옴
    assert.equal(await ex('exScale').inputValue(), '300');
    assert.equal(await ex('exH').inputValue(), String(size.h * 3));
    await ex('exScale').fill('999999');
    assert.match((await info()).text, /너무 커서/);
    await ex('exScale').fill('350');
    await ex('exBg').selectOption('transparent');
    await ex('exPad').fill('10');
    let i = await info();
    assert.equal(i.bg, 'transparent');
    assert.equal(Number(i.w), Math.ceil((size.w + 20) * 3.5));
    await page.waitForSelector('#exPreview img');
    await shot('export-dialog');
    p = await grab(() => modalBtn('내보내기'), 'ex-transparent.png');
    assert.ok(await page.isHidden('#modal'));
    assert.equal(p.name, 'diagram.png');
    assert.deepEqual(dims(p.buf), { w: Math.ceil((size.w + 20) * 3.5), h: Math.ceil((size.h + 20) * 3.5), type: 6 });
    assert.equal((await page.evaluate(() => window.__app.exportProbe())).px[3], 0); // 투명
    // 여백을 없애도 파형 밖은 전부 투명해야 한다 (WaveDrom 이 넣는 배경 사각형까지 제거)
    await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('wdg.export')); o.padding = 0; localStorage.setItem('wdg.export', JSON.stringify(o)); });
    let pr = await page.evaluate(() => window.__app.exportProbe());
    assert.equal(pr.px[3], 0);
    assert.ok(pr.clear > 0.5 && pr.clear < 0.98, '투명 픽셀 비율 ' + pr.clear);
    await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('wdg.export')); o.padding = 10; localStorage.setItem('wdg.export', JSON.stringify(o)); });
    // 설정이 저장되어 툴바 PNG 버튼과 새로 고침 뒤에도 유지된다
    p = await grab(() => page.click('[data-cmd=exportPNG]'), 'ex-quick.png');
    assert.equal(dims(p.buf).w, Math.ceil((size.w + 20) * 3.5));
    assert.deepEqual(await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('wdg.export')); return [o.scale, o.bg, o.padding]; }), [350, 'transparent', 10]);
    // 흰색 / 색 지정
    await page.click('[data-cmd=exportDialog]');
    assert.equal(await ex('exScale').inputValue(), '350');
    assert.equal(await ex('exBg').inputValue(), 'transparent');
    await ex('exBg').selectOption('white');
    assert.deepEqual((await page.evaluate(() => window.__app.exportProbe())).px, [255, 255, 255, 255]);
    assert.ok(await ex('exBgColor').isHidden());
    await ex('exBg').selectOption('custom');
    await ex('exBgColor').fill('#102030');
    assert.deepEqual((await page.evaluate(() => window.__app.exportProbe())).px, [16, 32, 48, 255]);
    // JPEG: 투명 불가 → 배경색으로 채움
    await ex('exFormat').selectOption('jpeg');
    await ex('exBg').selectOption('transparent');
    assert.match((await info()).text, /JPEG 는 투명을 지원하지/);
    assert.ok(await ex('exQuality').isVisible());
    p = await grab(() => modalBtn('내보내기'), 'ex.jpg');
    assert.equal(p.name, 'diagram.jpg');
    assert.equal(p.buf.readUInt16BE(0), 0xffd8);
    // SVG: 기본은 원본 그대로, 옵션을 켜면 배경·여백이 들어간다
    await page.click('[data-cmd=exportDialog]');
    await ex('exFormat').selectOption('svg');
    assert.ok(await ex('exScale').isHidden());
    assert.ok(await ex('exBg').isHidden());
    p = await grab(() => modalBtn('내보내기'), 'ex-plain.svg');
    assert.ok(!p.buf.toString().includes('<rect x="-10"'));
    assert.ok(p.buf.toString().includes(`width="${size.w}"`));
    await page.click('[data-cmd=exportDialog]');
    await ex('exSvgStyled').check();
    await ex('exBg').selectOption('white');
    p = await grab(() => page.click('#modalBox .m-btns button.primary'), 'ex-styled.svg');
    const svgText = p.buf.toString();
    assert.ok(svgText.includes(`width="${size.w + 20}"`) && svgText.includes(`viewBox="-10 -10 ${size.w + 20} ${size.h + 20}"`));
    assert.ok(svgText.includes(`<rect x="-10" y="-10" width="${size.w + 20}" height="${size.h + 20}" fill="#ffffff"/>`));
    p = await grab(() => page.click('[data-cmd=exportSVG]'), 'ex-quick.svg'); // 툴바 SVG 버튼도 같은 설정
    assert.equal(p.buf.toString(), svgText);
    // 어두운 스킨: 자동 배경은 어두운 색
    await page.evaluate(() => { localStorage.removeItem('wdg.export'); });
    await load({ signal: [{ name: 'clk', wave: 'p...' }], config: { skin: 'dark' } });
    assert.deepEqual((await page.evaluate(() => window.__app.exportProbe())).px, [31, 31, 31, 255]);
    await page.evaluate(() => { localStorage.setItem('wdg.export', JSON.stringify({ bg: 'transparent' })); });
    pr = await page.evaluate(() => window.__app.exportProbe());
    assert.ok(pr.px[3] === 0 && pr.clear > 0.5, '어두운 스킨 투명 ' + pr.clear);
    await page.evaluate(() => { localStorage.setItem('wdg.export', JSON.stringify({ bg: 'white' })); });
    pr = await page.evaluate(() => window.__app.exportProbe());
    assert.deepEqual([pr.px, pr.clear], [[255, 255, 255, 255], 0]);
    await page.evaluate(() => { localStorage.removeItem('wdg.export'); });
    // 닫기(Esc)는 아무것도 내보내지 않는다
    await page.click('[data-cmd=exportDialog]');
    await key('Escape');
    assert.ok(await page.isHidden('#modal'));
});

await step('버전 표기: 창 제목과 상태 표시줄에 package.json 의 버전', async () => {
    const v = JSON.parse(readFileSync(join(here, '../../package.json'), 'utf8')).version;
    assert.match(v, /^\d+\.\d+\.\d+$/);
    assert.ok((await page.title()).endsWith(' — WaveDrom GUI v' + v), await page.title());
    assert.ok((await page.textContent('#status')).includes('WaveDrom GUI v' + v));
    assert.ok(readFileSync(join(here, '../../dist', target), 'utf8').includes('<title>WaveDrom GUI v' + v + '</title>'));
});

await step('이스터 에그: 도움말 옆의 보이지 않는 버튼', async () => {
    const box = await page.locator('#egg').boundingBox();
    const helpBox = await page.locator('[data-cmd=help]').boundingBox();
    assert.ok(box.width > 10 && box.x >= helpBox.x + helpBox.width); // 도움말 바로 오른쪽
    assert.equal(await page.locator('#egg').evaluate((e) => getComputedStyle(e).opacity), '0');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('#modal:not([hidden])');
    assert.ok((await page.textContent('#modalBox')).includes('이 창을 캡쳐하여 제작자에게 보여주세요☕️'));
    await shot('easter-egg');
    await page.click('#modalBox .m-btns button:has-text("확인")');
    assert.ok(await page.isHidden('#modal'));
});

await step('콘솔 오류 없음', async () => { assert.deepEqual(errors, []); });

await browser.close();
console.log(results.join('\n'));
console.log(`\nE2E (${target}): ${passed}/${results.length} 통과`);
process.exit(passed === results.length ? 0 : 1);
