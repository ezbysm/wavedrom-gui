// pw(구간별) 파형 그리기 창: 마우스로 점을 찍어 직선 / 계단 / 곡선 구간을 만든다.
import * as P from './pw.js';

const X0 = 44, CW = 100;          // 왼쪽 여백, 사이클당 픽셀
const Y1 = 60, Y0 = 220, H = 280; // y=1, y=0 의 화면 좌표와 전체 높이
const YMIN = -0.25, YMAX = 1.25;
const fx = (x) => P.round(X0 + x * CW);
const fy = (y) => P.round(Y0 - y * (Y0 - Y1));
const NS = 'http://www.w3.org/2000/svg';
const SNAP_X = [['1', '1 사이클'], ['0.5', '1/2 사이클'], ['0.25', '1/4 사이클'], ['0.125', '1/8 사이클'], ['0', '없음']];
const SNAP_Y = [['0.5', '0 · ½ · 1'], ['0.25', '0.25 단위'], ['0.1', '0.1 단위'], ['0', '없음']];
const KINDS = [['L', '직선', '╱'], ['S', '계단', '┘'], ['Q', '곡선', '⌒']];

let active = null;
export const pwEditorOpen = () => !!active;

// opts: { h, name, d, minCycles, renderPreview(d) → svg 문자열, showMenu, hideMenu, onApply(d) }
export function openPwEditor(opts) {
    if (active) { return active; }
    const { h } = opts;
    const U = opts.unitsPerCycle > 0 ? opts.unitsPerCycle : 1; // 경로의 x 1 = 40px 고정이라 hscale 이 n 이면 한 사이클 = x n
    const original = P.pwText(opts.d);
    const first = P.parsePw(original);
    const st = {
        paths: first.ok ? first.paths : [],
        raw: first.ok ? null : original,   // 그림으로 편집할 수 없는 경로면 텍스트 그대로 보관
        reason: first.ok ? '' : first.reason,
        tool: 'pen', kind: 'L', snapX: 0.25, snapY: 0.5,
        open: null,                        // 펜으로 이어 그리는 중인 선의 번호
        sel: null,                         // { p, i }
        hover: null, drag: null,
        undo: [], redo: [], changed: false,
        lastDown: { t: 0, x: 0, y: 0 }
    };
    const sv = (tag, attrs, ...kids) => {
        const el = document.createElementNS(NS, tag);
        for (const k in (attrs || {})) { if (attrs[k] !== undefined && attrs[k] !== null) { el.setAttribute(k, attrs[k]); } }
        el.append(...kids.filter(Boolean));
        return el;
    };

    // ── 화면 구성 ──
    const svg = sv('svg', { class: 'pw-svg', height: H });
    const toolBtns = {}, kindBtns = {};
    const mkTool = (id, label, key) => (toolBtns[id] = h('button', { 'data-tool': id, title: label + ' (' + key + ')', onclick: () => setTool(id) }, label, h('kbd', null, key)));
    const mkKind = ([id, label, icon], n) => (kindBtns[id] = h('button', { 'data-kind': id, title: '다음 점까지를 ' + label + '으로 잇습니다 (' + (n + 1) + ')', onclick: () => setKind(id) }, icon + ' ' + label, h('kbd', null, String(n + 1))));
    const sel = (cls, list, value, on) => h('select', { class: cls, onchange: (e) => on(Number(e.target.value)) },
        list.map(([v, t]) => h('option', { value: v, selected: Number(v) === value }, t)));
    const undoBtn = h('button', { 'data-act': 'undo', title: '실행 취소 (Ctrl+Z)', onclick: () => undo() }, '↶');
    const redoBtn = h('button', { 'data-act': 'redo', title: '다시 실행 (Ctrl+Y)', onclick: () => redo() }, '↷');
    const bar = h('div', { class: 'pw-bar' },
        h('span', { class: 'pw-lbl' }, '도구'), mkTool('select', '선택·이동', 'V'), mkTool('pen', '펜 (점 찍기)', 'P'), mkTool('erase', '지우개', 'E'),
        h('span', { class: 'pw-sep' }), h('span', { class: 'pw-lbl' }, '구간 모양'), KINDS.map(mkKind),
        h('span', { class: 'pw-sep' }), h('span', { class: 'pw-lbl' }, '스냅 X'), sel('pw-snapx', SNAP_X, st.snapX, (v) => { st.snapX = v; draw(); }),
        h('span', { class: 'pw-lbl' }, 'Y'), sel('pw-snapy', SNAP_Y, st.snapY, (v) => { st.snapY = v; draw(); }),
        h('span', { class: 'pw-sep' }), undoBtn, redoBtn,
        h('button', { 'data-act': 'newLine', title: '지금 그리던 선을 끝내고 다음 클릭부터 새 선을 시작합니다 (Enter)', onclick: () => endLine() }, '새 선 시작'),
        h('button', { 'data-act': 'clear', onclick: () => edit(() => { st.paths = []; st.open = null; st.sel = null; }) }, '모두 지우기'));
    const warn = h('div', { class: 'pw-warn', hidden: true });
    const canvas = h('div', { class: 'pw-canvas' }, svg);
    const side = h('div', { class: 'pw-side' });
    const preview = h('div', { class: 'pw-preview' });
    const text = h('textarea', { class: 'pw-text', rows: 2, spellcheck: 'false', oninput: () => onText() });
    const periodIn = h('input', { type: 'number', class: 'pw-period', min: 0.25, step: 0.25, value: 2, title: '한 주기의 길이 (사이클)' });
    const repeatIn = h('input', { type: 'number', class: 'pw-repeat', min: 1, step: 1, value: 4, title: '반복 횟수' });
    const box = h('div', { class: 'pw-box' },
        h('div', { class: 'pw-head' }, h('b', null, 'pw 파형 그리기'), h('span', null, opts.name ? '신호: ' + opts.name : '')),
        bar, warn,
        h('div', { class: 'pw-main' }, canvas, side),
        h('div', { class: 'pw-sec' }, h('div', { class: 'pw-t' }, '미리보기 (실제 WaveDrom 렌더링)'), preview),
        h('div', { class: 'pw-sec' }, h('div', { class: 'pw-t' }, '경로 텍스트 (직접 고치면 그림에 바로 반영됩니다)'), text),
        h('div', { class: 'pw-foot' },
            h('span', { class: 'pw-hint' }, '클릭: 점 추가 · 드래그: 점 이동 · 선 위 더블클릭: 점 끼워넣기 · 우클릭: 구간 모양/삭제 · Shift: 수평/수직 고정 · Alt: 스냅 끄기 · Enter/Esc: 선 끝내기'),
            h('button', { 'data-act': 'cancel', onclick: () => close(false) }, '취소'),
            h('button', { 'data-act': 'apply', class: 'primary', onclick: () => close(true) }, '적용')));
    const root = h('div', { id: 'pwModal' }, box);

    // ── 상태 변경 ──
    const snapshot = () => JSON.stringify({ paths: st.paths, raw: st.raw, reason: st.reason });
    const restore = (s) => { Object.assign(st, JSON.parse(s)); st.open = null; st.sel = null; st.drag = null; };
    const initial = snapshot();
    // 그림이 처음 그대로면 원래 텍스트(상대 좌표 등 사용자가 쓴 표기)를 유지한다
    const currentText = () => (st.raw !== null ? st.raw : snapshot() === initial ? original : P.serializePw(st.paths));
    function pushUndo(before) { st.undo.push(before); if (st.undo.length > 200) { st.undo.shift(); } st.redo = []; st.changed = true; }
    function edit(fn) { const before = snapshot(); fn(); if (snapshot() !== before) { pushUndo(before); } sync(); }
    function undo() { if (!st.undo.length) { return; } st.redo.push(snapshot()); restore(st.undo.pop()); st.changed = true; sync(); }
    function redo() { if (!st.redo.length) { return; } st.undo.push(snapshot()); restore(st.redo.pop()); st.changed = true; sync(); }
    function setTool(t) { st.tool = t; if (t !== 'pen') { st.open = null; } st.hover = null; draw(); }
    function setKind(k) {
        st.kind = k;
        if (st.tool === 'select' && st.sel && st.sel.i > 0) { edit(() => P.setKind(st.paths[st.sel.p], st.sel.i, k)); } else { draw(); }
    }
    function endLine() {
        const before = snapshot();
        if (st.open !== null && st.paths[st.open] && st.paths[st.open].length < 2) { st.paths.splice(st.open, 1); st.sel = null; }
        st.open = null;
        if (snapshot() !== before) { pushUndo(before); }
        sync();
    }
    function deletePoint(p, i) {
        edit(() => {
            const path = st.paths[p];
            path.splice(i, 1);
            if (i === 0 && path.length) { delete path[0].k; delete path[0].cx; delete path[0].cy; }
            if (path.length < 2 && st.open !== p) { st.paths.splice(p, 1); if (st.open !== null && st.open > p) { st.open--; } }
            else if (!path.length) { st.paths.splice(p, 1); st.open = null; }
            st.sel = null;
        });
    }
    function cutSegment(p, i) { // 구간 하나를 지워 선을 둘로 나눈다
        edit(() => {
            const path = st.paths[p];
            const tail = path.splice(i);
            delete tail[0].k; delete tail[0].cx; delete tail[0].cy;
            const parts = [path, tail].filter((q) => q.length >= 2);
            st.paths.splice(p, 1, ...parts);
            st.open = null; st.sel = null;
        });
    }
    function insertPoint(p, i, pos) { // 구간 i-1 → i 사이에 점을 끼운다
        edit(() => {
            const path = st.paths[p];
            const next = path[i];
            const pt = { x: pos.x, y: pos.y, k: next.k };
            if (next.k === 'Q') { Object.assign(pt, P.defaultControl(path[i - 1], pt)); }
            path.splice(i, 0, pt);
            if (next.k === 'Q') { Object.assign(next, P.defaultControl(pt, next)); }
            st.sel = { p, i };
        });
    }
    function onText() {
        const before = snapshot();
        const r = P.parsePw(text.value);
        if (r.ok) { st.paths = r.paths; st.raw = null; st.reason = ''; }
        else { st.paths = []; st.raw = text.value; st.reason = r.reason; }
        st.open = null; st.sel = null;
        if (snapshot() !== before) { pushUndo(before); }
        sync(true);
    }
    function applyPreset(kind) {
        edit(() => {
            st.paths = P.preset(kind, Number(periodIn.value) * U, Number(repeatIn.value));
            st.raw = null; st.reason = ''; st.open = null; st.sel = null;
        });
    }

    // ── 그리기 ──
    const cycles = () => Math.max(8, (opts.minCycles || 0) * U, Math.ceil((P.maxX(st.paths) + 2) / U) * U); // 그리기 영역의 폭 (x 단위)
    function snapPos(m, e, from) {
        const sx = e && e.altKey ? 0 : st.snapX * U, sy = e && e.altKey ? 0 : st.snapY;
        let x = sx ? Math.round(m.x / sx) * sx : Math.round(m.x * 100) / 100;
        let y = sy ? Math.round(m.y / sy) * sy : Math.round(m.y * 100) / 100;
        if (e && e.shiftKey && from) { if (Math.abs(m.x - from.x) * CW >= Math.abs(m.y - from.y) * (Y0 - Y1)) { y = from.y; } else { x = from.x; } }
        return { x: P.round(Math.max(0, Math.min(cycles(), x))), y: P.round(Math.max(YMIN, Math.min(YMAX, y))) };
    }
    function draw() {
        const n = cycles();
        const w = X0 + n * CW + 24;
        svg.setAttribute('width', w);
        svg.setAttribute('class', 'pw-svg tool-' + st.tool);
        svg.replaceChildren();
        const grid = sv('g', { class: 'pw-grid' });
        const sub = st.snapX && st.snapX < 1 ? st.snapX : 0.5;
        for (let c = 0; c * U <= n + 1e-9; c += sub) { if (Math.abs(c - Math.round(c)) > 1e-9) { grid.append(sv('path', { class: 'minor', d: 'M' + fx(c * U) + ' 20V' + (H - 24) })); } }
        for (let c = 0; c * U <= n + 1e-9; c++) {
            grid.append(sv('path', { class: 'major', d: 'M' + fx(c * U) + ' 20V' + (H - 24) }));
            const t = sv('text', { x: fx(c * U), y: H - 8, 'text-anchor': 'middle' }); t.textContent = c; grid.append(t);
        }
        const ystep = st.snapY && st.snapY < 0.5 ? st.snapY : 0.5;
        for (let k = Math.ceil(YMIN / ystep); k * ystep <= YMAX + 1e-9; k++) {
            const y = P.round(k * ystep);
            if (y !== 0 && y !== 1) { grid.append(sv('path', { class: 'minor', d: 'M' + X0 + ' ' + fy(y) + 'H' + fx(n) })); }
        }
        for (const [y, label] of [[1, '1'], [0.5, '½'], [0, '0']]) {
            if (y !== 0.5) { grid.append(sv('path', { class: 'level', d: 'M' + X0 + ' ' + fy(y) + 'H' + fx(n) })); }
            const t = sv('text', { x: X0 - 8, y: fy(y) + 4, 'text-anchor': 'end' }); t.textContent = label; grid.append(t);
        }
        svg.append(grid);
        if (st.raw !== null) { return; }
        const lines = sv('g'), hits = sv('g'), dots = sv('g');
        st.paths.forEach((path, p) => {
            for (let i = 1; i < path.length; i++) {
                const d = P.segPath(path[i - 1], path[i], fx, fy);
                lines.append(sv('path', { class: 'pw-line' + (st.sel && st.sel.p === p && st.sel.i === i ? ' sel' : ''), d }));
                hits.append(sv('path', { class: 'pw-hit', d, 'data-seg': p + ',' + i }));
            }
            path.forEach((pt, i) => {
                const on = st.sel && st.sel.p === p && st.sel.i === i;
                if (pt.k === 'Q' && (on || st.tool === 'select')) {
                    const a = path[i - 1];
                    lines.append(sv('path', { class: 'pw-ctl-line', d: 'M' + fx(a.x) + ' ' + fy(a.y) + 'L' + fx(pt.cx) + ' ' + fy(pt.cy) + 'L' + fx(pt.x) + ' ' + fy(pt.y) }));
                    dots.append(sv('rect', { class: 'pw-ctl', x: fx(pt.cx) - 5, y: fy(pt.cy) - 5, width: 10, height: 10, transform: 'rotate(45 ' + fx(pt.cx) + ' ' + fy(pt.cy) + ')', 'data-ctl': p + ',' + i }));
                }
                dots.append(sv('circle', { class: 'pw-pt' + (on ? ' sel' : '') + (st.open === p && i === path.length - 1 ? ' tip' : ''), cx: fx(pt.x), cy: fy(pt.y), r: on ? 5.5 : 4.5, 'data-pt': p + ',' + i }));
            });
        });
        svg.append(lines, hits);
        if (st.tool === 'pen' && st.hover && !st.drag) {
            const g = sv('g', { class: 'pw-ghost' });
            const last = st.open !== null && st.paths[st.open] ? st.paths[st.open][st.paths[st.open].length - 1] : null;
            if (last) {
                const b = Object.assign({ k: st.kind }, st.hover);
                if (st.kind === 'Q') { Object.assign(b, P.defaultControl(last, b)); }
                g.append(sv('path', { d: P.segPath(last, b, fx, fy) }));
            }
            g.append(sv('circle', { cx: fx(st.hover.x), cy: fy(st.hover.y), r: 4.5 }));
            const tx = Math.min(fx(st.hover.x) + 12, w - 104), ty = fy(st.hover.y) - 26 < 4 ? fy(st.hover.y) + 12 : fy(st.hover.y) - 26;
            const label = sv('text', { x: tx + 46, y: ty + 13, 'text-anchor': 'middle' });
            label.textContent = 'x ' + st.hover.x + '  y ' + st.hover.y;
            g.append(sv('rect', { class: 'tip', x: tx, y: ty, width: 92, height: 19, rx: 3 }), label);
            svg.append(g);
        }
        svg.append(dots);
        for (const id in toolBtns) { toolBtns[id].classList.toggle('on', st.tool === id); }
        const selKind = st.tool === 'select' && st.sel && st.sel.i > 0 ? st.paths[st.sel.p][st.sel.i].k : st.kind;
        for (const id in kindBtns) { kindBtns[id].classList.toggle('on', selKind === id); }
        undoBtn.disabled = !st.undo.length;
        redoBtn.disabled = !st.redo.length;
    }
    function drawSide() {
        side.replaceChildren();
        const pt = st.sel && st.paths[st.sel.p] ? st.paths[st.sel.p][st.sel.i] : null;
        side.append(h('h4', null, '선택한 점'));
        if (!pt) { side.append(h('div', { class: 'pw-none' }, '선택·이동 도구로 점을 클릭하면 좌표를 숫자로 고칠 수 있습니다.')); }
        else {
            const { p, i } = st.sel;
            const num = (key, label, step) => h('label', { class: 'pw-row' }, label, h('input', {
                type: 'number', step, value: pt[key], 'data-f': key,
                onchange: (e) => { const v = Number(e.target.value); if (isFinite(v)) { edit(() => { st.paths[p][i][key] = P.round(v); }); } }
            }));
            side.append(num('x', U === 1 ? 'X (사이클)' : 'X (1/' + U + ' 사이클)', st.snapX * U || 0.05), num('y', 'Y (0~1)', st.snapY || 0.05));
            if (i > 0) {
                side.append(h('label', { class: 'pw-row' }, '들어오는 구간', h('select', { 'data-f': 'kind', onchange: (e) => edit(() => P.setKind(st.paths[p], i, e.target.value)) },
                    KINDS.map(([v, t]) => h('option', { value: v, selected: pt.k === v }, t)))));
                if (pt.k === 'Q') { side.append(num('cx', '조절점 X', st.snapX * U || 0.05), num('cy', '조절점 Y', st.snapY || 0.05)); }
            }
            side.append(h('div', { class: 'pw-row' }, h('span'), h('button', { 'data-act': 'delPoint', onclick: () => deletePoint(p, i) }, '점 삭제', h('kbd', null, 'Del'))));
        }
        side.append(h('h4', { class: 'pw-h2' }, '프리셋으로 채우기'),
            h('div', { class: 'pw-presets' }, P.PRESETS.map(([id, label]) => h('button', { 'data-preset': id, title: '현재 그림을 지우고 ' + label + '로 채웁니다', onclick: () => applyPreset(id) }, label))),
            h('label', { class: 'pw-row' }, '주기 (사이클)', periodIn), h('label', { class: 'pw-row' }, '반복 횟수', repeatIn));
    }
    function sync(fromText) {
        if (!fromText) { text.value = currentText(); }
        warn.hidden = st.raw === null;
        warn.textContent = st.raw === null ? '' : '⚠ ' + st.reason + '. 이 경로는 아래 텍스트로만 고칠 수 있습니다. 그림으로 그리려면 "모두 지우기"나 프리셋으로 새로 시작하세요.';
        canvas.classList.toggle('off', st.raw !== null);
        draw();
        drawSide();
        try { preview.innerHTML = opts.renderPreview(currentText()); preview.classList.remove('err'); }
        catch (e) { preview.textContent = '렌더링 오류: ' + e.message; preview.classList.add('err'); }
    }

    // ── 마우스 ──
    const model = (e) => { const r = svg.getBoundingClientRect(); return { x: (e.clientX - r.left - X0) / CW, y: (Y0 - (e.clientY - r.top)) / (Y0 - Y1) }; };
    const target = (e) => {
        const d = e.target && e.target.dataset ? e.target.dataset : {};
        const two = (s) => { const [p, i] = s.split(',').map(Number); return { p, i }; };
        if (d.pt) { return Object.assign({ type: 'pt' }, two(d.pt)); }
        if (d.ctl) { return Object.assign({ type: 'ctl' }, two(d.ctl)); }
        if (d.seg) { return Object.assign({ type: 'seg' }, two(d.seg)); }
        return { type: 'none' };
    };
    function onDown(e) {
        if (e.button !== 0 || st.raw !== null) { return; }
        e.preventDefault();
        if (document.activeElement && document.activeElement !== document.body) { document.activeElement.blur(); }
        opts.hideMenu();
        const tg = target(e);
        const now = Date.now();
        const dbl = now - st.lastDown.t < 400 && Math.abs(e.clientX - st.lastDown.x) < 5 && Math.abs(e.clientY - st.lastDown.y) < 5;
        st.lastDown = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
        const m = model(e);
        if (st.tool === 'erase') {
            if (tg.type === 'pt') { deletePoint(tg.p, tg.i); } else if (tg.type === 'seg') { cutSegment(tg.p, tg.i); }
            return;
        }
        if (st.tool === 'pen') {
            if (dbl) { // 더블클릭: 방금 찍은 점에서 선을 끝낸다
                if (st.open !== null) { endLine(); }
                return;
            }
            const openPath = st.open !== null ? st.paths[st.open] : null;
            if (!openPath && tg.type === 'pt' && tg.i === st.paths[tg.p].length - 1) { // 끝점을 클릭하면 그 선을 이어 그린다
                st.open = tg.p; st.sel = { p: tg.p, i: tg.i }; sync();
                return;
            }
            const last = openPath ? openPath[openPath.length - 1] : null;
            const pos = snapPos(m, e, last);
            if (last && last.x === pos.x && last.y === pos.y) { return; }
            edit(() => {
                if (!openPath) { st.paths.push([pos]); st.open = st.paths.length - 1; st.sel = { p: st.open, i: 0 }; }
                else {
                    const pt = Object.assign({ k: st.kind }, pos);
                    if (st.kind === 'Q') { Object.assign(pt, P.defaultControl(last, pt)); }
                    openPath.push(pt);
                    st.sel = { p: st.open, i: openPath.length - 1 };
                }
            });
            return;
        }
        // 선택·이동
        if (tg.type === 'seg' && dbl) { insertPoint(tg.p, tg.i, snapPos(m, e)); return; }
        if (tg.type === 'none') { st.sel = null; draw(); drawSide(); return; }
        st.sel = { p: tg.p, i: tg.i };
        st.drag = { type: tg.type, p: tg.p, i: tg.i, start: m, base: snapshot(), orig: JSON.parse(JSON.stringify(st.paths[tg.p])), moved: false };
        svg.setPointerCapture(e.pointerId);
        draw(); drawSide();
    }
    function onMove(e) {
        if (st.raw !== null) { return; }
        const m = model(e);
        if (st.drag) {
            const g = st.drag;
            const path = st.paths[g.p];
            const o = g.orig[g.i];
            if (g.type === 'pt') {
                const pos = snapPos(m, e, o);
                const dxm = pos.x - o.x, dym = pos.y - o.y;
                Object.assign(path[g.i], pos);
                if (o.k === 'Q') { path[g.i].cx = P.round(o.cx + dxm / 2); path[g.i].cy = P.round(o.cy + dym / 2); } // 조절점도 따라오게
                const nx = g.orig[g.i + 1];
                if (nx && nx.k === 'Q') { path[g.i + 1].cx = P.round(nx.cx + dxm / 2); path[g.i + 1].cy = P.round(nx.cy + dym / 2); }
            } else if (g.type === 'ctl') {
                const pos = snapPos(m, e, { x: o.cx, y: o.cy });
                path[g.i].cx = pos.x; path[g.i].cy = pos.y;
            } else { // 구간 전체를 평행 이동
                const a = g.orig[g.i - 1];
                const pos = snapPos({ x: a.x + m.x - g.start.x, y: a.y + m.y - g.start.y }, e, a);
                const dxm = pos.x - a.x, dym = pos.y - a.y;
                for (const k of [g.i - 1, g.i]) {
                    path[k].x = P.round(g.orig[k].x + dxm); path[k].y = P.round(g.orig[k].y + dym);
                    if (g.orig[k].k === 'Q') { path[k].cx = P.round(g.orig[k].cx + (k === g.i ? dxm : dxm / 2)); path[k].cy = P.round(g.orig[k].cy + (k === g.i ? dym : dym / 2)); }
                }
                const nx = g.orig[g.i + 1];
                if (nx && nx.k === 'Q') { path[g.i + 1].cx = P.round(nx.cx + dxm / 2); path[g.i + 1].cy = P.round(nx.cy + dym / 2); }
            }
            g.moved = true;
            text.value = currentText();
            draw();
            return;
        }
        if (st.tool === 'pen') {
            const openPath = st.open !== null ? st.paths[st.open] : null;
            st.hover = e.target === svg || svg.contains(e.target) ? snapPos(m, e, openPath ? openPath[openPath.length - 1] : null) : null;
            draw();
        }
    }
    function onUp() {
        if (!st.drag) { return; }
        const g = st.drag;
        st.drag = null;
        if (g.moved && snapshot() !== g.base) { pushUndo(g.base); }
        sync();
    }
    function onContext(e) {
        e.preventDefault();
        if (st.raw !== null) { return; }
        const tg = target(e);
        if (tg.type === 'none') { return; }
        st.sel = { p: tg.p, i: tg.i };
        draw(); drawSide();
        const items = [];
        if (tg.i > 0) {
            const cur = st.paths[tg.p][tg.i].k;
            for (const [k, label, icon] of KINDS) { items.push({ label: (cur === k ? '● ' : '○ ') + icon + ' ' + label + ' 구간으로', act: () => edit(() => P.setKind(st.paths[tg.p], tg.i, k)) }); }
            items.push('-');
        }
        if (tg.type === 'seg') {
            items.push({ label: '여기에 점 끼워넣기', act: () => insertPoint(tg.p, tg.i, snapPos(model(e), e)) }, { label: '이 구간 지우기 (선 나누기)', act: () => cutSegment(tg.p, tg.i) });
        } else {
            items.push({ label: '점 삭제', key: 'Del', act: () => deletePoint(tg.p, tg.i) });
            if (tg.i === st.paths[tg.p].length - 1) { items.push({ label: '이 점에서 이어 그리기', act: () => { st.tool = 'pen'; st.open = tg.p; sync(); } }); }
        }
        opts.showMenu(e.clientX, e.clientY, items);
    }

    // ── 키보드 ──
    function onKey(e) {
        e.stopPropagation(); // 뒤쪽 편집기의 단축키가 동작하지 않게
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '');
        if (e.key === 'Escape') {
            e.preventDefault();
            opts.hideMenu();
            if (typing) { e.target.blur(); }
            else if (st.open !== null) { endLine(); }
            else if (st.sel) { st.sel = null; draw(); drawSide(); }
            else { close(false); }
            return;
        }
        if (typing) { return; } // 입력란에서는 기본 동작(글자 입력, 입력란 자체의 실행 취소)을 그대로 둔다
        if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) { redo(); } else { undo(); } return; }
        if (mod && k === 'y') { e.preventDefault(); redo(); return; }
        if (mod && e.key === 'Enter') { e.preventDefault(); close(true); return; }
        if (mod || e.altKey) { return; }
        if (e.key === 'Enter') { e.preventDefault(); endLine(); }
        else if (k === 'v') { setTool('select'); }
        else if (k === 'p') { setTool('pen'); }
        else if (k === 'e') { setTool('erase'); }
        else if (k === '1' || k === '2' || k === '3') { setKind(KINDS[Number(k) - 1][0]); }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && st.sel) { e.preventDefault(); deletePoint(st.sel.p, st.sel.i); }
        else if (e.key.startsWith('Arrow') && st.sel) {
            e.preventDefault();
            const sx = st.snapX * U || 0.05, sy = st.snapY || 0.05;
            const dxm = e.key === 'ArrowLeft' ? -sx : e.key === 'ArrowRight' ? sx : 0, dym = e.key === 'ArrowUp' ? sy : e.key === 'ArrowDown' ? -sy : 0;
            edit(() => { const pt = st.paths[st.sel.p][st.sel.i]; pt.x = P.round(Math.max(0, pt.x + dxm)); pt.y = P.round(Math.max(YMIN, Math.min(YMAX, pt.y + dym))); });
        }
    }

    function close(apply) {
        if (st.open !== null) { endLine(); }
        opts.hideMenu();
        document.removeEventListener('keydown', onKey, true);
        root.remove();
        active = null;
        // 아무것도 바꾸지 않았으면 원래 텍스트(상대 좌표 등)를 그대로 둔다
        if (apply && st.changed && currentText() !== original) { opts.onApply(currentText()); }
        if (opts.onClose) { opts.onClose(apply); }
    }

    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    svg.addEventListener('pointerleave', () => { if (st.hover) { st.hover = null; draw(); } });
    svg.addEventListener('contextmenu', onContext);
    root.addEventListener('contextmenu', (e) => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); } });
    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    if (st.paths.length) { st.tool = 'select'; }
    sync();

    active = {
        st, close,
        text: () => currentText(),
        // 테스트용: 모델 좌표 → 화면 좌표
        px(x, y) { const r = svg.getBoundingClientRect(); return { x: r.left + X0 + x * CW, y: r.top + Y0 - y * (Y0 - Y1) }; }
    };
    return active;
}
export const pwEditor = () => active;
