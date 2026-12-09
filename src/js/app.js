import wavedrom from 'wavedrom';
import JSON5 from 'json5';
import skDefault from 'wavedrom/skins/default.js';
import skNarrow from 'wavedrom/skins/narrow.js';
import skNarrower from 'wavedrom/skins/narrower.js';
import skNarrowerer from 'wavedrom/skins/narrowerer.js';
import skLowkey from 'wavedrom/skins/lowkey.js';
import skDark from 'wavedrom/skins/dark.js';
import * as M from './model.js';
import { stringify, highlight, DEFAULT_STYLE } from './stringify.js';
import { EXAMPLES } from './examples.js';
import { helpHTML } from './help.js';
import { createNeuDesktop, runSelfTest } from './desktop-neu.js';
import { openPwEditor, pwEditor } from './pwedit.js';
import { pwText } from './pw.js';
import { normalizeExport, backgroundOf, outputSize, styleSVG, skinBackground, rasterize } from './export.js';

/* global __APP_VERSION__ */
const APP_NAME = 'WaveDrom GUI v' + (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev');
const SKINS = Object.assign({}, skDefault, skNarrow, skNarrower, skNarrowerer, skLowkey, skDark);
const YO = 30;
const Y0 = 5;
const GHOST_CYCLES = 4;
let desktop = window.desktop || null;
const $ = (id) => document.getElementById(id);
// 설정 저장소: 기본은 localStorage, Neutralino 에서는 사용자 데이터 폴더의 settings.json
const LS = {
    mem: null, flush: null,
    get(k, d) {
        if (LS.mem) { return k in LS.mem ? LS.mem[k] : d; }
        try { const v = localStorage.getItem('wdg.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) {
        if (LS.mem) { LS.mem[k] = v; LS.flush(); return; }
        try { localStorage.setItem('wdg.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
    }
};

const S = {
    doc: M.newDoc(), snap: '', clean: '', undo: [], redo: [], lastKey: null,
    filePath: null, fileName: '제목 없음',
    tool: 'select', brush: '1', edgeShape: '~>', nodeVisible: true, ouColor: '1', gapMark: '1',
    sel: { lanes: new Set(), primary: null, cells: null, edge: null, node: null, group: null },
    zoom: LS.get('zoom', 1.5), style: Object.assign({}, DEFAULT_STYLE, LS.get('style', {})),
    tab: 'signal', G: null, hover: null, drag: null, clip: null, dragBase: null, codeValid: true
};

// ───────────────────────── 유틸 ─────────────────────────

function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in (attrs || {})) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) { continue; }
        if (k === 'class') { el.className = v; }
        else if (k === 'html') { el.innerHTML = v; }
        else if (k.startsWith('on')) { el.addEventListener(k.slice(2), v); }
        else if (k === 'value') { el.value = v; }
        else if (k === 'checked') { el.checked = !!v; }
        else { el.setAttribute(k, v === true ? '' : v); }
    }
    for (const kid of kids.flat()) {
        if (kid === null || kid === undefined || kid === false) { continue; }
        el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let toastTimer = null;
function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function modal(html, buttons) {
    return new Promise((resolve) => {
        const box = $('modalBox');
        box.innerHTML = html;
        const row = h('div', { class: 'm-btns' });
        const done = (v) => { $('modal').hidden = true; document.removeEventListener('keydown', onKey, true); resolve(v); $('canvasWrap').focus(); };
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(buttons[buttons.length - 1].value); } };
        buttons.forEach((b) => row.append(h('button', { class: b.primary ? 'primary' : '', onclick: () => done(b.value) }, b.label)));
        box.append(row);
        $('modal').hidden = false;
        document.addEventListener('keydown', onKey, true);
        const p = row.querySelector('.primary') || row.querySelector('button');
        p.focus({ preventScroll: true });
        box.scrollTop = 0;
    });
}

// ───────────────────────── 문서 변경 / 실행 취소 ─────────────────────────

function setDoc(doc, opts) {
    S.doc = doc;
    S.snap = JSON.stringify(doc);
    if (!opts || !opts.keepHistory) { S.undo = []; S.redo = []; S.clean = S.snap; }
    S.lastKey = null;
    clearSel();
    refresh();
}

function pushUndo(snap) {
    S.undo.push(snap);
    if (S.undo.length > 400) { S.undo.shift(); }
    S.redo = [];
}

// fn(doc) 이 신호 객체 배열을 반환하면 그 신호들을 선택한다
function change(fn, key) {
    const resel = fn(S.doc);
    M.tidy(S.doc);
    const snap = JSON.stringify(S.doc);
    if (snap !== S.snap) {
        if (!(key && key === S.lastKey)) { pushUndo(S.snap); }
        S.lastKey = key || null;
        S.snap = snap;
    }
    if (Array.isArray(resel)) {
        const lanes = M.flatten(S.doc).lanes.map((l) => l.sig);
        S.sel.lanes = new Set(resel.map((s) => lanes.indexOf(s)).filter((i) => i >= 0));
        S.sel.primary = S.sel.lanes.size ? Math.min(...S.sel.lanes) : null;
        S.sel.cells = null;
    }
    refresh({ fromProps: !!key && key.startsWith('p:') });
}

function dragBegin() { S.dragBase = S.snap; }
function dragApply(fn) {
    S.doc = JSON.parse(S.dragBase);
    const r = fn(S.doc);
    M.tidy(S.doc);
    refresh({ light: true });
    return r;
}
function dragEnd() {
    if (S.dragBase === null) { return; }
    const snap = JSON.stringify(S.doc);
    if (snap !== S.dragBase) { pushUndo(S.dragBase); S.snap = snap; S.lastKey = null; }
    S.dragBase = null;
    refresh();
}

function undo() {
    if (!S.undo.length) { return; }
    S.redo.push(S.snap);
    S.snap = S.undo.pop();
    S.doc = JSON.parse(S.snap);
    S.lastKey = null;
    refresh();
}
function redo() {
    if (!S.redo.length) { return; }
    S.undo.push(S.snap);
    S.snap = S.redo.pop();
    S.doc = JSON.parse(S.snap);
    S.lastKey = null;
    refresh();
}

const isDirty = () => S.snap !== S.clean;

function clearSel() {
    Object.assign(S.sel, { lanes: new Set(), primary: null, cells: null, edge: null, node: null, group: null });
}

// ───────────────────────── 렌더링 / 지오메트리 ─────────────────────────

function renderSVGString(doc) {
    return wavedrom.onml.stringify(wavedrom.renderAny(0, M.clone(doc), SKINS));
}

function renderDiagram() {
    const box = $('render');
    const err = $('renderError');
    try {
        box.innerHTML = renderSVGString(S.doc);
        err.hidden = true;
    } catch (e) {
        err.textContent = '렌더링 오류: ' + e.message;
        err.hidden = false;
    }
}

function computeGeometry() {
    const doc = S.doc;
    const cfg = M.isLane(doc.config) ? doc.config : {};
    const skin = SKINS[cfg.skin] || SKINS.default;
    const socket = skin[3][1][2][1];
    let hscale = 1;
    if (cfg.hscale) {
        const hs = Math.round(cfg.hscale > 0 ? Math.round(cfg.hscale) : 1);
        if (hs > 0) { hscale = Math.min(100, hs); }
    }
    let xmin = 0;
    const hb = cfg.hbounds;
    if (Array.isArray(hb) && hb.length === 2 && Math.floor(hb[0]) < Math.ceil(hb[1])) { xmin = 2 * Math.floor(hb[0]); }
    const svg = $('render').querySelector('svg');
    const lg = svg && svg.querySelector('#lanes_0');
    let xg = 40;
    let ytop = 0;
    if (lg) {
        const m = /translate\(([-\d.]+)(?:[ ,]+([-\d.]+))?\)/.exec(lg.getAttribute('transform') || '');
        if (m) { xg = parseFloat(m[1]) - 0.5; ytop = parseFloat(m[2] || '0.5') - 0.5; }
    }
    const f = M.flatten(doc);
    const xs = Number(socket.width);
    const lanes = f.lanes.map((l, idx) => {
        const sig = l.sig;
        const period = Number(sig.period) > 0 ? Number(sig.period) : 1;
        const phase = Number(sig.phase) || 0;
        const editable = M.hasStringWave(sig);
        const cells = editable ? M.parseWave(sig.wave) : [];
        const lay = M.layoutCells(cells, period, hscale);
        return { sig, idx, period, phase, P: 2 * phase + xmin, cells, lay, W: lay.W, editable, y: ytop + idx * YO, depth: l.depth };
    });
    const w0 = svg ? Number(svg.getAttribute('width')) : 200;
    const h0 = svg ? Number(svg.getAttribute('height')) : 60;
    let maxD = (w0 - xg) / xs;
    for (const l of lanes) { maxD = Math.max(maxD, l.lay.total - l.P); }
    const width = Math.ceil(Math.max(w0, xg + (maxD + GHOST_CYCLES * 2 * hscale) * xs) + 10);
    const lanesBottom = ytop + lanes.length * YO;
    const height = Math.max(h0, lanesBottom) + 34;
    S.G = { xs, ys: Number(socket.height), xlabel: Number(socket.x), hscale, xmin, xg, ytop, lanes, groups: f.groups, w0, h0, width, height, lanesBottom, dark: cfg.skin === 'dark' };
}

function cellBox(lane, c) {
    const n = lane.lay.cells.length;
    if (c < n) { return { d0: lane.lay.cells[c].b0 - lane.P, d1: lane.lay.cells[c].b1 - lane.P }; }
    const b0 = lane.lay.total + (c - n) * lane.W;
    return { d0: b0 - lane.P, d1: b0 + lane.W - lane.P };
}
function cellAt(lane, d) {
    const b = d + lane.P;
    if (b < 0) { return null; }
    if (b < lane.lay.total) {
        const cs = lane.lay.cells;
        for (let i = 0; i < cs.length; i++) { if (b >= cs[i].b0 && b < cs[i].b1) { return i; } }
        return null;
    }
    return lane.lay.cells.length + Math.floor((b - lane.lay.total) / lane.W);
}
const dx = (d) => S.G.xg + d * S.G.xs;

function runOf(lane, c) {
    let a = c;
    while (a > 0 && lane.cells[a] && M.isCont(lane.cells[a].ch)) { a--; }
    let b = c;
    while (lane.cells[b + 1] && M.isCont(lane.cells[b + 1].ch)) { b++; }
    return { a, b };
}

// 노드 좌표 (오버레이 좌표계)
function nodeXY(lane, pos) {
    const G = S.G;
    return { x: G.xg + G.xs * (pos * lane.W - lane.P) + G.xlabel + 0.5, y: lane.y + Y0 + G.ys / 2 + 0.5 };
}
function anchorAt(laneIdx, x) {
    const G = S.G;
    const lane = G.lanes[laneIdx];
    const pos = Math.max(0, Math.round(((x - G.xg - G.xlabel) / G.xs + lane.P) / lane.W));
    return Object.assign({ lane: laneIdx, pos }, nodeXY(lane, pos));
}
function allNodes() {
    const out = [];
    for (const lane of S.G.lanes) {
        if (typeof lane.sig.node !== 'string') { continue; }
        lane.sig.node.split('').forEach((ch, pos) => {
            if (ch !== '.') { out.push(Object.assign({ name: ch, lane: lane.idx, pos }, nodeXY(lane, pos))); }
        });
    }
    return out;
}

// 선택 사각형 → 레인별 셀 범위
function rectOf(a, f) {
    const G = S.G;
    const la = G.lanes[a.lane];
    const lf = G.lanes[f.lane];
    if (!la || !lf) { return null; }
    const ba = cellBox(la, a.cell);
    const bf = cellBox(lf, f.cell);
    return { l0: Math.min(a.lane, f.lane), l1: Math.max(a.lane, f.lane), d0: Math.min(ba.d0, bf.d0), d1: Math.max(ba.d1, bf.d1) };
}
function rangeIn(lane, rect) {
    if (!lane.editable) { return null; }
    const eps = 0.01;
    let c0 = cellAt(lane, rect.d0 + eps);
    const c1 = cellAt(lane, rect.d1 - eps);
    if (c0 === null) { c0 = cellAt(lane, Math.max(rect.d0 + eps, -lane.P + eps)); }
    if (c0 === null || c1 === null || c1 < c0) { return null; }
    return [c0, c1];
}
function selRanges() {
    const c = S.sel.cells;
    if (!c) { return []; }
    const rect = rectOf(c.a, c.f);
    if (!rect) { return []; }
    const out = [];
    for (let j = rect.l0; j <= rect.l1; j++) {
        const lane = S.G.lanes[j];
        const r = lane && rangeIn(lane, rect);
        if (r) { out.push({ lane, c0: r[0], c1: r[1] }); }
    }
    return out;
}

function clampSelection() {
    const n = S.G.lanes.length;
    S.sel.lanes = new Set([...S.sel.lanes].filter((i) => i < n));
    if (S.sel.primary !== null && S.sel.primary >= n) { S.sel.primary = n ? n - 1 : null; }
    if (S.sel.cells && (S.sel.cells.a.lane >= n || S.sel.cells.f.lane >= n)) { S.sel.cells = null; }
    if (S.sel.edge !== null && !(Array.isArray(S.doc.edge) && S.sel.edge < S.doc.edge.length)) { S.sel.edge = null; }
    if (S.sel.node && !(S.G.lanes[S.sel.node.lane] && M.getNode(S.G.lanes[S.sel.node.lane].sig, S.sel.node.pos))) { S.sel.node = null; }
    if (S.sel.group && !S.G.groups.some((g) => g.arr === S.sel.group)) {
        S.sel.group = null;
    }
}

function refresh(opts) {
    opts = opts || {};
    renderDiagram();
    computeGeometry();
    clampSelection();
    layoutStage();
    drawOverlay();
    if (!opts.light) {
        if (!(opts.fromProps && $('propBody').contains(document.activeElement))) { renderProps(); }
        if (!opts.fromCode) { updateCode(); }
        updateChrome();
        LS.set('autosave', { doc: S.doc, fileName: S.fileName });
    }
}

function layoutStage() {
    const G = S.G;
    const st = $('stage');
    st.style.width = G.width + 'px';
    st.style.height = G.height + 'px';
    st.style.transform = 'scale(' + S.zoom + ')';
    st.style.background = G.dark ? '#1f1f1f' : '#fff';
    $('sizer').style.width = G.width * S.zoom + 'px';
    $('sizer').style.height = G.height * S.zoom + 'px';
    const ov = $('overlay');
    ov.setAttribute('width', G.width);
    ov.setAttribute('height', G.height);
    ov.setAttribute('viewBox', '0 0 ' + G.width + ' ' + G.height);
    $('zoomLabel').textContent = Math.round(S.zoom * 100) + '%';
}

// ───────────────────────── 오버레이 ─────────────────────────

const OU_COLORS = { 1: '#000000', 2: '#e90000', 3: '#3edd00', 4: '#0074cd', 5: '#ff15db', 6: '#af9800', 7: '#00864f', 8: '#a076ff' };

function edgeDomPaths() {
    const g = $('render').querySelector('#wavearcs_0');
    if (!g || !Array.isArray(S.doc.edge)) { return []; }
    const ev = {};
    for (const n of allNodes()) { ev[n.name] = n; }
    const paths = [...g.children].filter((c) => c.tagName.toLowerCase() === 'path');
    const out = [];
    let k = 0;
    S.doc.edge.forEach((e, i) => {
        if (typeof e !== 'string') { return; }
        const p = M.parseEdge(e);
        if (ev[p.from] && ev[p.to] && paths[k]) { out.push({ index: i, d: paths[k].getAttribute('d') }); k++; }
    });
    return out;
}

function drawOverlay() {
    const G = S.G;
    const ink = G.dark ? '#7fb0ff' : '#2563eb';
    let s = '';
    // 확장(ghost) 영역
    if (G.width > G.w0 && G.lanes.length) {
        s += `<rect x="${G.w0}" y="${G.ytop}" width="${G.width - G.w0}" height="${G.lanes.length * YO}" fill="${G.dark ? '#2a2a2a' : '#f6f7fa'}" pointer-events="none"/>`;
        const step = 2 * G.hscale * G.xs;
        for (let x = G.xg + Math.ceil((G.w0 - G.xg) / step) * step; x < G.width; x += step) {
            s += `<line x1="${x}" y1="${G.ytop}" x2="${x}" y2="${G.lanesBottom}" stroke="#b9bfca" stroke-width="0.5" stroke-dasharray="1,3" pointer-events="none"/>`;
        }
    }
    // 선택된 레인
    for (const i of S.sel.lanes) {
        const l = G.lanes[i];
        if (l) {
            s += `<rect x="0" y="${l.y}" width="${G.width}" height="${YO}" fill="${ink}" fill-opacity="0.07" pointer-events="none"/>`;
            s += `<rect x="0" y="${l.y}" width="3" height="${YO}" fill="${ink}" pointer-events="none"/>`;
        }
    }
    // 그룹 히트 영역
    G.groups.forEach((g, i) => {
        const y = G.ytop + g.first * YO;
        const sel = S.sel.group === g.arr;
        s += `<rect data-group="${i}" x="${g.x - 20}" y="${y + 2}" width="24" height="${Math.max(6, g.count * YO - 4)}" rx="3" fill="${ink}" fill-opacity="${sel ? 0.18 : 0}" stroke="${sel ? ink : 'none'}" style="cursor:pointer"><title>그룹: 클릭=선택, 더블클릭=이름 바꾸기</title></rect>`;
    });
    // 셀 선택
    for (const r of selRanges()) {
        const a = cellBox(r.lane, r.c0);
        const b = cellBox(r.lane, r.c1);
        s += `<rect x="${dx(a.d0)}" y="${r.lane.y + 2}" width="${Math.max(2, dx(b.d1) - dx(a.d0))}" height="${YO - 4}" fill="${ink}" fill-opacity="0.16" stroke="${ink}" stroke-width="1.2" pointer-events="none"/>`;
    }
    // 화살표 히트 영역
    for (const e of edgeDomPaths()) {
        const sel = S.sel.edge === e.index;
        s += `<g transform="translate(${G.xg + 0.5},${G.ytop + 0.5})">`;
        if (sel) { s += `<path d="${esc(e.d)}" fill="none" stroke="#f59e0b" stroke-width="4" stroke-opacity="0.6" pointer-events="none"/>`; }
        s += `<path data-edge="${e.index}" d="${esc(e.d)}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="10" style="cursor:pointer"/></g>`;
    }
    // 노드
    const showNodes = S.tool === 'edge';
    for (const n of allNodes()) {
        const sel = S.sel.node && S.sel.node.lane === n.lane && S.sel.node.pos === n.pos;
        const hidden = n.name !== n.name.toLowerCase() || n.x <= G.xg + 0.5;
        if (showNodes || sel) {
            s += `<circle cx="${n.x}" cy="${n.y}" r="${sel ? 8 : 6.5}" fill="${sel ? '#f59e0b' : ink}" fill-opacity="${sel ? 0.35 : 0.15}" stroke="${sel ? '#f59e0b' : ink}" stroke-width="1" pointer-events="none"/>`;
            if (hidden) { s += `<text x="${n.x}" y="${n.y - 9}" text-anchor="middle" fill="${ink}" font-style="italic">${esc(n.name)}</text>`; }
        }
        s += `<circle data-node="${n.lane},${n.pos}" cx="${n.x}" cy="${n.y}" r="7" fill="#000" fill-opacity="0" style="cursor:pointer"/>`;
    }
    // 신호 추가 행
    const addY = Math.max(G.h0, G.lanesBottom) + 6;
    s += `<g data-act="add" style="cursor:pointer"><rect x="4" y="${addY}" width="96" height="22" rx="4" fill="${G.dark ? '#333' : '#f3f6ff'}" stroke="${ink}" stroke-dasharray="3,2"/><text x="52" y="${addY + 15}" text-anchor="middle" fill="${ink}">＋ 신호 추가</text></g>`;
    s += '<g id="ovHover" pointer-events="none"></g>';
    $('overlay').innerHTML = s;
    drawHover();
    $('overlay').style.cursor = { select: 'default', draw: 'crosshair', edge: 'crosshair', over: 'crosshair', gap: 'crosshair' }[S.tool];
}

function drawHover() {
    const g = document.getElementById('ovHover');
    if (!g) { return; }
    const G = S.G;
    const ink = G.dark ? '#7fb0ff' : '#2563eb';
    let s = '';
    const hv = S.hover;
    const d = S.drag;
    if (d && d.type === 'lanes' && d.moved && d.drop) {
        const l = G.lanes[d.drop.lane];
        const y = l.y + (d.drop.where === 'after' ? YO : 0);
        s += `<line x1="0" x2="${G.width}" y1="${y}" y2="${y}" stroke="#f59e0b" stroke-width="2.5"/><circle cx="5" cy="${y}" r="4" fill="#f59e0b"/>`;
    } else if (d && d.type === 'edge') {
        s += `<line x1="${d.from.x}" y1="${d.from.y}" x2="${d.to.x}" y2="${d.to.y}" stroke="${ink}" stroke-width="1.5" stroke-dasharray="4,3"/>`;
        s += `<circle cx="${d.from.x}" cy="${d.from.y}" r="5" fill="${ink}"/><circle cx="${d.to.x}" cy="${d.to.y}" r="5" fill="${ink}"/>`;
    } else if (hv && hv.zone === 'wave' && G.lanes[hv.lane]) {
        const lane = G.lanes[hv.lane];
        if (S.tool === 'edge') {
            const a = anchorAt(hv.lane, hv.x);
            for (let p = Math.max(0, a.pos - 3); p <= a.pos + 3; p++) {
                const q = nodeXY(lane, p);
                if (q.x > G.xg - 2) { s += `<circle cx="${q.x}" cy="${q.y}" r="2.5" fill="${ink}" fill-opacity="0.45"/>`; }
            }
            s += `<circle cx="${a.x}" cy="${a.y}" r="6" fill="${ink}" fill-opacity="0.3" stroke="${ink}"/>`;
        } else if (S.tool === 'over') {
            const key = hv.yy < YO / 2 ? 'over' : 'under';
            const y = lane.y + Y0 + (key === 'over' ? 0 : G.ys);
            s += `<line x1="${G.xg}" x2="${G.width}" y1="${y}" y2="${y}" stroke="${S.ouColor === 'erase' ? '#999' : OU_COLORS[S.ouColor]}" stroke-width="3" stroke-opacity="0.3"/>`;
            s += `<circle cx="${ouX(lane, ouIdx(lane, hv.x))}" cy="${y}" r="4" fill="${ink}"/>`;
        } else if (S.tool === 'gap') {
            const col = Math.floor((hv.x - G.xg) / (2 * G.hscale * G.xs));
            if (col >= 0) {
                const x = G.xg + (col + 0.5) * 2 * G.hscale * G.xs;
                s += `<rect x="${x - G.hscale * G.xs}" y="${G.ytop}" width="${2 * G.hscale * G.xs}" height="${G.lanes.length * YO}" fill="${ink}" fill-opacity="0.07"/>`;
                s += `<line x1="${x}" x2="${x}" y1="${G.ytop}" y2="${G.lanesBottom}" stroke="${ink}" stroke-dasharray="3,2"/>`;
            }
        } else if (hv.cell !== null && lane.editable) {
            const b = cellBox(lane, hv.cell);
            const w = Math.max(2, (b.d1 - b.d0) * G.xs);
            s += `<rect x="${dx(b.d0)}" y="${lane.y + 2}" width="${w}" height="${YO - 4}" fill="${ink}" fill-opacity="${S.tool === 'draw' ? 0.18 : 0.06}" stroke="${ink}" stroke-opacity="0.7" stroke-width="1" stroke-dasharray="${S.tool === 'draw' ? '' : '2,2'}"/>`;
            if (S.tool === 'draw') { s += `<text x="${dx(b.d0) + w / 2}" y="${lane.y + 1}" text-anchor="middle" fill="${ink}" font-weight="700">${esc(S.brush)}</text>`; }
        }
    } else if (hv && hv.zone === 'name' && G.lanes[hv.lane] && !S.sel.lanes.has(hv.lane)) {
        s += `<rect x="0" y="${G.lanes[hv.lane].y}" width="${G.xg - 2}" height="${YO}" fill="${ink}" fill-opacity="0.06"/>`;
    }
    g.innerHTML = s;
}

function ouIdx(lane, x) {
    return Math.max(0, Math.round(((x - S.G.xg) / S.G.xs + 2 * lane.phase) / (2 * lane.period)));
}
function ouX(lane, i) { return S.G.xg + (i * lane.period * 2 - 2 * lane.phase) * S.G.xs; }

// ───────────────────────── 마우스 ─────────────────────────

function local(e) {
    const r = $('stage').getBoundingClientRect();
    return { x: (e.clientX - r.left) / S.zoom, y: (e.clientY - r.top) / S.zoom };
}

function hit(p) {
    const G = S.G;
    const res = { x: p.x, y: p.y, zone: 'none', lane: null, cell: null, yy: 0 };
    if (p.y < G.ytop) { res.zone = 'head'; return res; }
    const j = Math.floor((p.y - G.ytop) / YO);
    if (j >= G.lanes.length) { res.zone = 'below'; return res; }
    res.lane = j;
    res.yy = p.y - G.ytop - j * YO;
    if (p.x < G.xg - 3) { res.zone = 'name'; return res; }
    res.zone = 'wave';
    res.cell = cellAt(G.lanes[j], (p.x - G.xg) / G.xs);
    return res;
}

function targetOf(e) {
    const t = e.target.closest ? e.target.closest('[data-edge],[data-node],[data-group],[data-act]') : null;
    return t ? t.dataset : {};
}

function selectLane(j, e) {
    const sel = S.sel;
    sel.cells = null; sel.edge = null; sel.node = null; sel.group = null;
    if (e && e.shiftKey && sel.primary !== null) {
        sel.lanes = new Set();
        for (let i = Math.min(sel.primary, j); i <= Math.max(sel.primary, j); i++) { sel.lanes.add(i); }
    } else if (e && (e.ctrlKey || e.metaKey)) {
        if (sel.lanes.has(j)) { sel.lanes.delete(j); } else { sel.lanes.add(j); }
        sel.primary = j;
    } else {
        sel.lanes = new Set([j]);
        sel.primary = j;
    }
    setTab('signal');
}

function selectGroup(i) {
    const g = S.G.groups[i];
    clearSel();
    for (let k = 0; k < g.count; k++) { S.sel.lanes.add(g.first + k); }
    S.sel.primary = g.first;
    S.sel.group = g.arr;
    setTab('signal');
}

function applyPaint(doc, a, f) {
    const rect = rectOf(a, f);
    let skipped = 0;
    if (!rect) { return 0; }
    const lanes = M.flatten(doc).lanes;
    for (let j = rect.l0; j <= rect.l1; j++) {
        const lane = S.G0.lanes[j];
        const r = lane && rangeIn(lane, rect);
        if (!r) { continue; }
        const sig = lanes[j].sig;
        if (S.brush === '|') { skipped += M.toggleGap(sig, r[0], r[1]); }
        else { M.paintCells(sig, r[0], r[1], S.brush); }
    }
    return skipped;
}

let lastDown = { t: 0, x: 0, y: 0 };
function onDown(e) {
    if (e.button !== 0) { return; }
    e.preventDefault(); // 포커스는 직접 관리한다 (인라인 편집기가 포커스를 잃지 않도록)
    hideMenu();
    commitInline();
    $('canvasWrap').focus({ preventScroll: true });
    const p = local(e);
    const ht = hit(p);
    const tg = Object.assign({}, targetOf(e));
    const sel = S.sel;
    S.lastKey = null;
    // 더블클릭 감지 (오버레이를 다시 그리기 때문에 DOM dblclick 이벤트에 의존하지 않는다)
    const now = performance.now();
    const isDbl = now - lastDown.t < 450 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 6;
    lastDown = isDbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
    const dblZone = ht.zone === 'name' || tg.group !== undefined || tg.edge !== undefined || (ht.zone === 'wave' && (S.tool === 'select' || isPwLane(ht.lane)));
    if (isDbl && dblZone && tg.act !== 'add') {
        S.drag = null;
        e.preventDefault(); // 포커스가 캔버스로 되돌아가지 않도록 (인라인 편집기가 바로 포커스를 가짐)
        onDbl(p, ht, tg);
        return;
    }
    if (tg.act === 'add') { cmd.addSignal(); return; }
    if (tg.group !== undefined) { selectGroup(Number(tg.group)); redrawSel(); return; }
    if (ht.zone === 'name') {
        if (!(sel.lanes.has(ht.lane) && !e.shiftKey && !e.ctrlKey && !e.metaKey)) { selectLane(ht.lane, e); }
        else { sel.primary = ht.lane; sel.cells = null; sel.group = null; }
        S.drag = { type: 'lanes', start: p, lane: ht.lane, moved: false, wasSel: true, ev: { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey } };
        $('overlay').setPointerCapture(e.pointerId);
        redrawSel();
        return;
    }
    if (ht.zone !== 'wave') { clearSel(); redrawSel(); return; }
    const lane = S.G.lanes[ht.lane];
    if (tg.edge !== undefined && (S.tool === 'select' || S.tool === 'edge')) {
        clearSel(); sel.edge = null; S.sel.edge = Number(tg.edge); setTab('edges'); redrawSel(); return;
    }
    $('overlay').setPointerCapture(e.pointerId);
    switch (S.tool) {
    case 'select': {
        if (tg.node !== undefined) {
            const [l, pos] = tg.node.split(',').map(Number);
            clearSel(); S.sel.node = { lane: l, pos }; setTab('edges'); redrawSel(); return;
        }
        if (ht.cell === null || !lane.editable) { clearSel(); redrawSel(); return; }
        const f = { lane: ht.lane, cell: ht.cell };
        const a = (e.shiftKey && sel.cells) ? sel.cells.a : f;
        clearSel();
        S.sel.cells = { a, f };
        S.sel.primary = ht.lane;
        S.drag = { type: 'cells' };
        setTab('signal');
        redrawSel();
        break;
    }
    case 'draw': {
        if (ht.cell === null || !lane.editable) { return; }
        clearSel();
        S.sel.primary = ht.lane;
        dragBegin();
        S.G0 = S.G;
        S.drag = { type: 'paint', a: { lane: ht.lane, cell: ht.cell }, skipped: 0 };
        S.drag.skipped = dragApply((doc) => applyPaint(doc, S.drag.a, S.drag.a));
        break;
    }
    case 'edge': {
        const a = anchorAt(ht.lane, p.x);
        S.drag = { type: 'edge', from: a, to: a };
        drawHover();
        break;
    }
    case 'over': {
        const key = ht.yy < YO / 2 ? 'over' : 'under';
        const i = ouIdx(lane, p.x);
        clearSel();
        S.sel.primary = ht.lane;
        dragBegin();
        S.drag = { type: 'over', lane: ht.lane, key, a: i, b: i };
        break;
    }
    case 'gap': {
        const col = Math.floor((p.x - S.G.xg) / (2 * S.G.hscale * S.G.xs));
        if (col >= 0) {
            change((doc) => {
                const cur = M.getGapTokens(doc)[col];
                M.setGapToken(doc, col, cur === S.gapMark ? null : S.gapMark);
            });
        }
        break;
    }
    }
}

function redrawSel() { drawOverlay(); renderProps(); updateChrome(); }

function onMove(e) {
    const p = local(e);
    const ht = hit(p);
    const d = S.drag;
    S.hover = ht;
    if (!d) { drawHover(); updateStatus(); return; }
    if (d.type === 'lanes') {
        if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) > 5) { d.moved = true; }
        if (d.moved) {
            const n = S.G.lanes.length;
            let j = Math.floor((p.y - S.G.ytop) / YO);
            let where = (p.y - S.G.ytop - j * YO) < YO / 2 ? 'before' : 'after';
            if (j < 0) { j = 0; where = 'before'; }
            if (j >= n) { j = n - 1; where = 'after'; }
            d.drop = { lane: j, where };
        }
        drawHover();
    } else if (d.type === 'cells') {
        if (ht.lane !== null || ht.zone === 'below' || ht.zone === 'head') {
            const j = ht.lane !== null ? ht.lane : (ht.zone === 'head' ? 0 : S.G.lanes.length - 1);
            const lane = S.G.lanes[j];
            const c = cellAt(lane, Math.max((p.x - S.G.xg) / S.G.xs, -lane.P + 0.01));
            if (c !== null && lane.editable) {
                const f = S.sel.cells.f;
                if (f.lane !== j || f.cell !== c) { S.sel.cells.f = { lane: j, cell: c }; drawOverlay(); updateStatus(); }
            }
        }
    } else if (d.type === 'paint') {
        const G0 = S.G0;
        let j = Math.floor((p.y - G0.ytop) / YO);
        j = Math.max(0, Math.min(G0.lanes.length - 1, j));
        const lane = G0.lanes[j];
        const c = cellAt(lane, Math.max((p.x - G0.xg) / G0.xs, -lane.P + 0.01));
        if (c !== null && (!d.f || d.f.lane !== j || d.f.cell !== c)) {
            d.f = { lane: j, cell: c };
            d.skipped = dragApply((doc) => applyPaint(doc, d.a, d.f));
        }
    } else if (d.type === 'edge') {
        const j = Math.max(0, Math.min(S.G.lanes.length - 1, Math.floor((p.y - S.G.ytop) / YO)));
        d.to = anchorAt(j, p.x);
        drawHover();
    } else if (d.type === 'over') {
        const lane = S.G.lanes[d.lane];
        const i = ouIdx(lane, p.x);
        if (i !== d.b) {
            d.b = i;
            dragApply((doc) => {
                const sig = M.flatten(doc).lanes[d.lane].sig;
                M.paintRun(sig, d.key, d.a, d.b, S.ouColor === 'erase' ? null : S.ouColor);
            });
        }
    }
}

function onUp(e) {
    const d = S.drag;
    if (!d) { return; }
    S.drag = null;
    try { $('overlay').releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (d.type === 'lanes') {
        if (d.moved && d.drop) {
            const sigs = selSigs();
            const ref = S.G.lanes[d.drop.lane].sig;
            change((doc) => { M.moveLanes(doc, sigs, ref, d.drop.where); return sigs; });
        } else if (!d.ev.shift && !d.ev.ctrl && S.sel.lanes.size > 1) {
            selectLane(d.lane, null);
            redrawSel();
        } else { drawHover(); }
    } else if (d.type === 'cells') {
        redrawSel();
    } else if (d.type === 'paint') {
        if (d.skipped) { toast('gap(|)은 이어지는 구간에만 넣을 수 있습니다 (' + d.skipped + '개 셀 건너뜀)'); }
        dragEnd();
    } else if (d.type === 'over') {
        if (d.a === d.b) { toast('가로로 드래그하여 구간을 지정하세요'); }
        dragEnd();
    } else if (d.type === 'edge') {
        finishEdge(d.from, d.to);
    }
}

function finishEdge(a, b) {
    const same = a.lane === b.lane && a.pos === b.pos;
    if (same) {
        const sig = S.G.lanes[a.lane].sig;
        if (!M.getNode(sig, a.pos)) {
            const name = M.freeNodeName(S.doc, S.nodeVisible);
            change((doc) => { M.setNode(M.flatten(doc).lanes[a.lane].sig, a.pos, name); });
        }
        clearSel();
        S.sel.node = { lane: a.lane, pos: a.pos };
        setTab('edges');
        redrawSel();
        return;
    }
    change((doc) => {
        const lanes = M.flatten(doc).lanes;
        const sa = lanes[a.lane].sig;
        const sb = lanes[b.lane].sig;
        let na = M.getNode(sa, a.pos);
        if (!na) { na = M.freeNodeName(doc, S.nodeVisible); M.setNode(sa, a.pos, na); }
        let nb = M.getNode(sb, b.pos);
        if (!nb) { nb = M.freeNodeName(doc, S.nodeVisible); M.setNode(sb, b.pos, nb); }
        if (!Array.isArray(doc.edge)) { doc.edge = []; }
        doc.edge.push(M.formatEdge({ from: na, to: nb, shape: S.edgeShape, label: '' }));
    });
    clearSel();
    S.sel.edge = S.doc.edge.length - 1;
    setTab('edges');
    redrawSel();
    const inp = $('propBody').querySelector('.edge-row.sel input.lbl');
    if (inp) { inp.focus(); }
}

function onDbl(p, ht, tg) {
    if (tg.group !== undefined) { renameGroupInline(Number(tg.group)); return; }
    if (tg.edge !== undefined) {
        const inp = $('propBody').querySelector('.edge-row.sel input.lbl');
        if (inp) { inp.focus(); inp.select(); }
        return;
    }
    if (ht.zone === 'name') { renameInline(ht.lane); return; }
    if (ht.zone === 'wave' && isPwLane(ht.lane)) { openPw(ht.lane); return; }
    if (ht.zone === 'wave' && S.tool === 'select' && ht.cell !== null) {
        const lane = S.G.lanes[ht.lane];
        if (!lane.editable) { return; }
        if (M.dataIndexOfCell(lane.sig, ht.cell) >= 0) { editDataInline(ht.lane, ht.cell); return; }
        const eff = M.effStates(lane.cells)[ht.cell];
        const lv = M.levelForm(eff || '');
        if (lv === '0' || lv === '1') {
            change((doc) => { M.paintCells(M.flatten(doc).lanes[ht.lane].sig, ht.cell, ht.cell, lv === '0' ? '1' : '0'); });
        }
    }
}

const isPwLane = (j) => !!S.G.lanes[j] && Array.isArray(S.G.lanes[j].sig.wave) && S.G.lanes[j].sig.wave[0] === 'pw';

// pw(구간별) 파형 그리기 창을 연다. 적용하면 실행 취소 한 단계로 문서에 반영된다.
function openPw(j) {
    const lane = S.G.lanes[j];
    if (!lane) { return; }
    const sig = lane.sig;
    const isPw = Array.isArray(sig.wave) && sig.wave[0] === 'pw';
    const attr = isPw && M.isLane(sig.wave[1]) ? sig.wave[1] : {};
    const hs = Math.max(1, Math.round(Number(S.doc.config && S.doc.config.hscale) || 1));
    commitInline(false);
    openPwEditor({
        h, showMenu, hideMenu,
        name: typeof sig.name === 'string' ? sig.name : '',
        d: isPw ? attr.d : '',
        minCycles: Math.ceil(M.maxCycles(S.doc, hs)),
        unitsPerCycle: hs,
        renderPreview(d) {
            const doc = M.clone(S.doc);
            M.flatten(doc).lanes[j].sig.wave = ['pw', Object.assign({}, attr, { d })];
            return renderSVGString(doc);
        },
        onApply(d) {
            change((doc) => { const s = M.flatten(doc).lanes[j].sig; s.wave = ['pw', Object.assign({}, attr, { d })]; if (!isPw) { delete s.data; } });
            toast('pw 파형을 적용했습니다');
        },
        onClose() { $('canvasWrap').focus(); }
    });
}

// ───────────────────────── 인라인 편집 ─────────────────────────

let inlineState = null;
function startInline(box, value, commit, onTab) {
    commitInline();
    const inp = $('inline');
    const z = S.zoom;
    const m = 24;
    inp.style.display = 'block';
    inp.style.left = (m + box.x * z) + 'px';
    inp.style.top = (m + box.y * z) + 'px';
    inp.style.width = Math.max(90, box.w * z) + 'px';
    inp.style.height = Math.max(24, box.h * z) + 'px';
    inp.value = value;
    inlineState = { commit, onTab };
    inp.focus();
    inp.select();
}
function commitInline(cancel) {
    if (!inlineState) { return; }
    const st = inlineState;
    inlineState = null;
    const inp = $('inline');
    inp.style.display = 'none';
    if (!cancel) { st.commit(inp.value); }
}
function fromRichInput(text) {
    const t = text.trim();
    if (t.startsWith('[')) { try { const v = JSON5.parse(t); if (Array.isArray(v)) { return v; } } catch (e) { /* 문자열로 처리 */ } }
    return text;
}
const toRichInput = (v) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : typeof v === 'number' ? String(v) : JSON.stringify(v));

function renameInline(j) {
    const lane = S.G.lanes[j];
    if (!lane) { return; }
    startInline({ x: 2, y: lane.y + 3, w: Math.max(S.G.xg - 6, 70), h: YO - 6 }, toRichInput(lane.sig.name), (v) => {
        change((doc) => {
            const sig = M.flatten(doc).lanes[j].sig;
            if (v === '') { delete sig.name; } else { sig.name = fromRichInput(v); }
        });
    });
}
function renameGroupInline(i) {
    const g = S.G.groups[i];
    const y = S.G.ytop + g.first * YO;
    startInline({ x: Math.max(0, g.x - 24), y: y + (g.count * YO) / 2 - 12, w: 80, h: 24 }, g.name === undefined ? '' : String(g.name), (v) => {
        change((doc) => { M.setGroupName(M.flatten(doc).groups[i].arr, v); });
    });
}
function editDataInline(j, c) {
    const lane = S.G.lanes[j];
    const k = M.dataIndexOfCell(lane.sig, c);
    if (k < 0) { return; }
    const run = runOf(lane, c);
    const a = cellBox(lane, run.a);
    const b = cellBox(lane, run.b);
    const cur = M.getDataArr(lane.sig)[k];
    const next = () => {
        const L = S.G.lanes[j];
        for (let i = run.b + 1; i < L.cells.length; i++) {
            if (M.isData(L.cells[i].ch)) { S.sel.cells = { a: { lane: j, cell: i }, f: { lane: j, cell: i } }; editDataInline(j, i); return; }
        }
    };
    startInline({ x: dx(a.d0), y: lane.y + 3, w: (b.d1 - a.d0) * S.G.xs, h: YO - 6 }, toRichInput(cur), (v) => {
        change((doc) => { M.setDataAt(M.flatten(doc).lanes[j].sig, k, fromRichInput(v)); });
    }, next);
}

// ───────────────────────── 컨텍스트 메뉴 ─────────────────────────

function hideMenu() { $('menu').hidden = true; }
function showMenu(x, y, items) {
    const m = $('menu');
    m.innerHTML = '';
    for (const it of items) {
        if (!it) { continue; }
        if (it === '-') { m.append(h('div', { class: 'sep' })); continue; }
        if (it.states) {
            const g = h('div', { class: 'states' });
            for (const ch of M.STATE_CHARS + '.|') {
                g.append(h('button', { title: STATE_INFO[ch], onclick: () => { hideMenu(); applyChar(ch); } }, ch));
            }
            m.append(g);
            continue;
        }
        m.append(h('div', { class: 'mi' + (it.disabled ? ' dis' : ''), onclick: () => { hideMenu(); it.act(); } }, it.label, it.key ? h('span', { class: 'k' }, it.key) : null));
    }
    m.hidden = false;
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, window.innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(y, window.innerHeight - r.height - 6) + 'px';
}

function onContext(e) {
    e.preventDefault();
    commitInline();
    const p = local(e);
    const ht = hit(p);
    const tg = targetOf(e);
    const items = [];
    if (tg.edge !== undefined) {
        clearSel(); S.sel.edge = Number(tg.edge); setTab('edges'); redrawSel();
        items.push({ label: '화살표 삭제', key: 'Del', act: cmd.del });
    } else if (tg.node !== undefined) {
        const [l, pos] = tg.node.split(',').map(Number);
        clearSel(); S.sel.node = { lane: l, pos }; setTab('edges'); redrawSel();
        items.push({ label: '노드 삭제 (연결된 화살표 포함)', key: 'Del', act: cmd.del });
    } else if (tg.group !== undefined) {
        selectGroup(Number(tg.group)); redrawSel();
        items.push({ label: '그룹 이름 바꾸기', act: () => renameGroupInline(Number(tg.group)) },
            { label: '그룹 해제', key: 'Ctrl+Shift+G', act: cmd.ungroup },
            { label: '그룹 삭제', key: 'Del', act: cmd.del });
    } else if (ht.zone === 'name') {
        if (!S.sel.lanes.has(ht.lane)) { selectLane(ht.lane, null); redrawSel(); }
        const many = S.sel.lanes.size > 1;
        items.push(
            { label: '이름 바꾸기', key: 'F2', act: () => renameInline(ht.lane), disabled: many },
            '-',
            { label: '위에 신호 추가', act: () => cmd.addSignalAt('before') },
            { label: '아래에 신호 추가', act: () => cmd.addSignalAt('after') },
            { label: '아래에 빈 줄 추가', act: cmd.addSpacer },
            '-',
            { label: '복제', key: 'Ctrl+D', act: cmd.duplicate },
            { label: '복사', key: 'Ctrl+C', act: cmd.copy },
            { label: '붙여넣기', key: 'Ctrl+V', act: cmd.paste, disabled: !S.clip },
            { label: '위로 이동', key: 'Alt+↑', act: () => cmd.moveLane(-1) },
            { label: '아래로 이동', key: 'Alt+↓', act: () => cmd.moveLane(1) },
            '-',
            { label: '그룹으로 묶기', key: 'Ctrl+G', act: cmd.group },
            { label: '그룹 해제', key: 'Ctrl+Shift+G', act: cmd.ungroup, disabled: !currentGroup() },
            '-',
            { label: '삭제', key: 'Del', act: cmd.del }
        );
    } else if (ht.zone === 'wave' && isPwLane(ht.lane)) {
        clearSel(); selectLane(ht.lane, null); redrawSel();
        items.push({ label: '✎ pw 그리기…', key: '더블클릭', act: () => openPw(ht.lane) });
    } else if (ht.zone === 'wave' && ht.cell !== null && S.G.lanes[ht.lane].editable) {
        const inSel = selRanges().some((r) => r.lane.idx === ht.lane && ht.cell >= r.c0 && ht.cell <= r.c1);
        if (!inSel) {
            clearSel();
            S.sel.cells = { a: { lane: ht.lane, cell: ht.cell }, f: { lane: ht.lane, cell: ht.cell } };
            S.sel.primary = ht.lane;
            setTab('signal');
            redrawSel();
        }
        const lane = S.G.lanes[ht.lane];
        const isD = M.dataIndexOfCell(lane.sig, ht.cell) >= 0;
        const sub = !!(lane.cells[ht.cell] && lane.cells[ht.cell].sub);
        items.push(
            { states: true },
            '-',
            { label: '데이터 라벨 편집', key: 'Enter', act: () => editDataInline(ht.lane, ht.cell), disabled: !isD },
            { label: 'gap(|) 켜기/끄기', key: '|', act: () => applyChar('|') },
            { label: '여기에 노드 추가', act: () => { const a = anchorAt(ht.lane, p.x); finishEdge(a, a); } },
            '-',
            { label: '사이클 삽입 (선택한 신호)', key: 'Ins', act: () => cmd.insertCycle(false) },
            { label: '사이클 삽입 (모든 신호)', key: 'Shift+Ins', act: () => cmd.insertCycle(true) },
            { label: '사이클 삭제 (선택한 신호)', key: 'Del', act: () => cmd.deleteCycle(false) },
            { label: '사이클 삭제 (모든 신호)', key: 'Shift+Del', act: () => cmd.deleteCycle(true) },
            '-',
            sub ? { label: '서브사이클 해제', act: () => cmd.subCycle(false) } : { label: '서브사이클(< >)로 전환', act: () => cmd.subCycle(true) },
            '-',
            { label: '복사', key: 'Ctrl+C', act: cmd.copy },
            { label: '잘라내기', key: 'Ctrl+X', act: cmd.cut },
            { label: '붙여넣기', key: 'Ctrl+V', act: cmd.paste, disabled: !S.clip }
        );
    } else {
        items.push({ label: '신호 추가', act: cmd.addSignal }, { label: '빈 줄 추가', act: cmd.addSpacer },
            { label: '붙여넣기', key: 'Ctrl+V', act: cmd.paste, disabled: !S.clip });
    }
    showMenu(e.clientX, e.clientY, items);
}

// ───────────────────────── 명령 ─────────────────────────

const selIdxs = () => [...S.sel.lanes].sort((a, b) => a - b);
const selSigs = () => selIdxs().map((i) => S.G.lanes[i].sig);
function currentGroup() {
    if (S.sel.group) { return S.sel.group; }
    const sigs = selSigs();
    return sigs.length ? M.innermostGroupOf(S.doc, sigs[0]) : null;
}
// 대상 레인: 셀 선택이 있으면 그 레인들, 없으면 선택된 레인
function targetLaneIdxs() {
    const r = selRanges();
    return r.length ? r.map((x) => x.lane.idx) : selIdxs();
}

function applyChar(ch) {
    const ranges = selRanges();
    if (!ranges.length) { return false; }
    let skipped = 0;
    const jobs = ranges.map((r) => [r.lane.idx, r.c0, r.c1]);
    change((doc) => {
        const lanes = M.flatten(doc).lanes;
        for (const [j, c0, c1] of jobs) {
            if (ch === '|') { skipped += M.toggleGap(lanes[j].sig, c0, c1); }
            else { M.paintCells(lanes[j].sig, c0, c1, ch); }
        }
    });
    if (skipped) { toast('gap(|)은 이어지는 구간에만 넣을 수 있습니다'); }
    return true;
}

function uniqueName(base) {
    const names = new Set(S.G.lanes.map((l) => l.sig.name));
    if (!names.has(base)) { return base; }
    for (let i = 1; ; i++) { if (!names.has(base + i)) { return base + i; } }
}

function defaultWave() {
    const n = Math.max(4, Math.ceil(M.maxCycles(S.doc, 1)) || 8);
    return 'x' + '.'.repeat(n - 1);
}

const cmd = {
    async new() {
        if (!(await confirmDiscard())) { return; }
        S.filePath = null; S.fileName = '제목 없음';
        setDoc(M.newDoc());
    },
    async open() {
        if (!(await confirmDiscard())) { return; }
        if (desktop) {
            const r = await desktop.open();
            if (r) { loadText(r.text, r.name, r.path); }
        } else {
            $('fileInput').value = '';
            $('fileInput').click();
        }
    },
    async save() { return saveDoc(false); },
    async saveAs() { return saveDoc(true); },
    undo, redo,
    addSignal() { cmd.addSignalAt('after'); },
    addSignalAt(where) {
        const idx = selIdxs();
        const refIdx = idx.length ? (where === 'before' ? idx[0] : idx[idx.length - 1]) : (S.sel.cells ? S.sel.cells.f.lane : null);
        const ref = refIdx !== null && S.G.lanes[refIdx] ? S.G.lanes[refIdx].sig : null;
        const sig = { name: uniqueName('sig'), wave: defaultWave() };
        change((doc) => { M.insertLane(doc, ref, where, sig); return [sig]; });
        renameInline(S.sel.primary);
    },
    addSpacer() {
        const idx = selIdxs();
        const ref = idx.length ? S.G.lanes[idx[idx.length - 1]].sig : null;
        const sig = {};
        change((doc) => { M.insertLane(doc, ref, 'after', sig); return [sig]; });
    },
    group() {
        const sigs = selSigs();
        if (!sigs.length) { toast('그룹으로 묶을 신호를 먼저 선택하세요 (이름 클릭, Shift/Ctrl 로 여러 개)'); return; }
        let g = null;
        change((doc) => { g = M.groupLanes(doc, sigs, 'Group'); return sigs; });
        if (g) {
            S.sel.group = g;
            redrawSel();
            const gi = S.G.groups.findIndex((x) => x.arr === g);
            if (gi >= 0) { renameGroupInline(gi); }
        }
    },
    ungroup() {
        const g = currentGroup();
        if (!g) { toast('해제할 그룹이 없습니다'); return; }
        const sigs = selSigs();
        change((doc) => { M.ungroup(doc, g); return sigs; });
    },
    duplicate() {
        const sigs = selSigs();
        if (!sigs.length) { return; }
        const copies = sigs.map((s) => M.clone(s));
        change((doc) => {
            let ref = sigs[sigs.length - 1];
            for (const c of copies) { M.insertLane(doc, ref, 'after', c); ref = c; }
            return copies;
        });
    },
    moveLane(dir) {
        const idx = selIdxs();
        if (!idx.length) { return; }
        const sigs = selSigs();
        const n = S.G.lanes.length;
        const refIdx = dir < 0 ? idx[0] - 1 : idx[idx.length - 1] + 1;
        if (refIdx < 0 || refIdx >= n) { return; }
        const ref = S.G.lanes[refIdx].sig;
        change((doc) => { M.moveLanes(doc, sigs, ref, dir < 0 ? 'before' : 'after'); return sigs; });
    },
    del() {
        const sel = S.sel;
        if (sel.edge !== null) {
            const i = sel.edge;
            sel.edge = null;
            change((doc) => { doc.edge.splice(i, 1); });
        } else if (sel.node) {
            const name = M.getNode(S.G.lanes[sel.node.lane].sig, sel.node.pos);
            sel.node = null;
            change((doc) => { M.removeNodeEverywhere(doc, name); });
        } else if (sel.cells) {
            cmd.deleteCycle(false);
        } else if (sel.lanes.size) {
            const sigs = selSigs();
            const first = selIdxs()[0];
            change((doc) => { M.removeLanes(doc, sigs); });
            clearSel();
            if (S.G.lanes.length) { selectLane(Math.min(first, S.G.lanes.length - 1), null); }
            redrawSel();
        }
    },
    insertCycle(all) {
        const ranges = selRanges();
        if (!ranges.length) { toast('먼저 셀을 선택하세요'); return; }
        const c = S.sel.cells;
        const rect = rectOf(c.a, c.f);
        const jobs = [];
        for (const lane of S.G.lanes) {
            if (!lane.editable) { continue; }
            const r = ranges.find((x) => x.lane === lane);
            if (r) { jobs.push([lane.idx, r.c0, r.c1 - r.c0 + 1]); }
            else if (all) {
                const rr = rangeIn(lane, rect);
                if (rr && rr[0] < lane.cells.length) { jobs.push([lane.idx, rr[0], rr[1] - rr[0] + 1]); }
            }
        }
        change((doc) => {
            const lanes = M.flatten(doc).lanes;
            for (const [j, at, n] of jobs) { M.insertCells(lanes[j].sig, at, n); }
        });
    },
    deleteCycle(all) {
        const ranges = selRanges();
        if (!ranges.length) { toast('먼저 셀을 선택하세요'); return; }
        const c = S.sel.cells;
        const rect = rectOf(c.a, c.f);
        const jobs = [];
        for (const lane of S.G.lanes) {
            if (!lane.editable) { continue; }
            const r = ranges.find((x) => x.lane === lane) || (all ? (() => { const rr = rangeIn(lane, rect); return rr ? { c0: rr[0], c1: rr[1] } : null; })() : null);
            if (r && r.c0 < lane.cells.length) { jobs.push([lane.idx, r.c0, r.c1]); }
        }
        change((doc) => {
            const lanes = M.flatten(doc).lanes;
            for (const [j, c0, c1] of jobs) { M.deleteCells(lanes[j].sig, c0, c1); }
        });
        const a = S.sel.cells && S.sel.cells.a;
        if (a) {
            const lo = { lane: Math.min(c.a.lane, c.f.lane), cell: Math.min(c.a.cell, c.f.cell) };
            S.sel.cells = { a: { lane: c.a.lane, cell: lo.cell }, f: { lane: c.f.lane, cell: lo.cell } };
            redrawSel();
        }
    },
    subCycle(on) {
        const jobs = selRanges().map((r) => [r.lane.idx, r.c0, r.c1]);
        if (jobs.some((j) => j[1] === 0) && on) { toast('첫 번째 셀은 서브사이클이 될 수 없습니다'); }
        change((doc) => {
            const lanes = M.flatten(doc).lanes;
            for (const [j, c0, c1] of jobs) { M.setSubCycle(lanes[j].sig, c0, c1, on); }
        });
    },
    copy() {
        const ranges = selRanges();
        if (ranges.length) {
            S.clip = { type: 'cells', rows: ranges.map((r) => M.copyCells(r.lane.sig, r.c0, r.c1)) };
            writeClipboard(S.clip.rows.map((r) => M.serializeWave(r)).join('\n'));
            toast('셀 복사됨');
        } else if (S.sel.lanes.size) {
            const sigs = selSigs().map((s) => M.clone(s));
            S.clip = { type: 'lanes', sigs };
            writeClipboard(stringify({ signal: sigs }, S.style));
            toast('신호 ' + sigs.length + '개 복사됨');
        }
    },
    cut() {
        if (!selRanges().length && !S.sel.lanes.size) { return; }
        cmd.copy();
        if (S.sel.cells) { applyChar('x'); } else { cmd.del(); }
    },
    paste() {
        const clip = S.clip;
        if (!clip) { return; }
        if (clip.type === 'cells') {
            const ranges = selRanges();
            if (!ranges.length) { toast('붙여넣을 위치의 셀을 선택하세요'); return; }
            const first = ranges[0];
            const jobs = [];
            if (clip.rows.length === 1) { for (const r of ranges) { jobs.push([r.lane.idx, r.c0, clip.rows[0]]); } }
            else {
                const rect = { d0: cellBox(first.lane, first.c0).d0, d1: cellBox(first.lane, first.c0).d1 };
                clip.rows.forEach((row, i) => {
                    const lane = S.G.lanes[first.lane.idx + i];
                    const rr = lane && rangeIn(lane, rect);
                    if (rr) { jobs.push([lane.idx, rr[0], row]); }
                });
            }
            change((doc) => {
                const lanes = M.flatten(doc).lanes;
                for (const [j, at, row] of jobs) { M.pasteCells(lanes[j].sig, at, row); }
            });
        } else {
            const idx = selIdxs();
            const ref = idx.length ? S.G.lanes[idx[idx.length - 1]].sig : null;
            const copies = clip.sigs.map((s) => M.clone(s));
            change((doc) => {
                let r = ref;
                for (const c of copies) { M.insertLane(doc, r, 'after', c); r = c; }
                return copies;
            });
        }
    },
    selectAll() {
        clearSel();
        S.G.lanes.forEach((l) => S.sel.lanes.add(l.idx));
        S.sel.primary = S.G.lanes.length ? 0 : null;
        redrawSel();
    },
    zoomIn() { setZoom(S.zoom * 1.2); },
    zoomOut() { setZoom(S.zoom / 1.2); },
    zoomFit() {
        const w = $('canvasWrap').clientWidth - 60;
        setZoom(Math.max(0.5, Math.min(3, w / S.G.width)));
    },
    async exportSVG() { await exportImage('svg'); },
    async exportPNG() { await exportImage('png'); },
    exportDialog() { return exportDialog(); },
    easterEgg() { modal('<div class="egg"><div class="egg-cup">☕️</div><p>이 창을 캡쳐하여 제작자에게 보여주세요☕️</p><p class="p-help">' + APP_NAME + '</p></div>', [{ label: '확인', value: true, primary: true }]); },
    help() { modal(helpHTML.replace('<h2>WaveDrom GUI 도움말</h2>', '<h2>' + APP_NAME + ' 도움말</h2>'), [{ label: '닫기', value: true, primary: true }]); }
};

function writeClipboard(text) {
    try { if (navigator.clipboard) { navigator.clipboard.writeText(text).catch(() => {}); } } catch (e) { /* ignore */ }
}

function setZoom(z) {
    S.zoom = Math.max(0.4, Math.min(5, z));
    LS.set('zoom', S.zoom);
    commitInline(true);
    layoutStage();
}

function setTool(t) {
    S.tool = t;
    buildPalette();
    drawOverlay();
    updateStatus();
}

// ───────────────────────── 파일 ─────────────────────────

const baseName = () => S.fileName.replace(/\.[^.]+$/, '') || 'wavedrom';

async function confirmDiscard() {
    if (!isDirty()) { return true; }
    const r = await modal('<h2>저장하지 않은 변경 사항</h2><p>"' + esc(S.fileName) + '" 의 변경 내용을 저장할까요?</p>', [
        { label: '저장', value: 'save', primary: true }, { label: '저장 안 함', value: 'discard' }, { label: '취소', value: 'cancel' }]);
    if (r === 'save') { return await saveDoc(false); }
    return r === 'discard';
}

function parseSource(text) {
    const obj = JSON5.parse(text);
    const err = M.validateDoc(obj);
    if (err) { throw new Error(err); }
    return obj;
}

function loadText(text, name, path) {
    try {
        const doc = parseSource(text);
        S.fileName = name || '제목 없음';
        S.filePath = path || null;
        setDoc(doc);
        return true;
    } catch (e) {
        modal('<h2>파일을 열 수 없습니다</h2><p>' + esc(e.message) + '</p><p class="p-help">WaveJSON(JSON 또는 JSON5 형식의 객체 리터럴)만 열 수 있습니다.</p>', [{ label: '확인', value: true, primary: true }]);
        return false;
    }
}

// ───────────────────────── 이미지 내보내기 ─────────────────────────

const exportOpts = () => normalizeExport(LS.get('export', {}));
function svgSize() {
    const el = $('render').querySelector('svg');
    return el ? { w: Number(el.getAttribute('width')), h: Number(el.getAttribute('height')) } : null;
}
// 저장된 내보내기 설정으로 SVG 문자열 / 래스터 이미지를 만든다
function buildSVG(o) {
    const size = svgSize();
    let svg = renderSVGString(S.doc);
    if (o.svgStyled && size) { svg = styleSVG(svg, size.w, size.h, o.padding, backgroundOf(o, skinBackground(svg), 'svg')); }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + svg;
}
function buildRaster(o, format) {
    const size = svgSize();
    if (!size) { throw new Error('그릴 다이어그램이 없습니다'); }
    return rasterize(renderSVGString(S.doc), size.w, size.h, o, format);
}
async function exportImage(format, opts) {
    const o = opts || exportOpts();
    try {
        if (format === 'svg') { await exportFile(baseName() + '.svg', 'SVG', ['svg'], buildSVG(o), false); return; }
        const r = await buildRaster(o, format);
        if (format === 'jpeg') { await exportFile(baseName() + '.jpg', 'JPEG', ['jpg', 'jpeg'], r.base64, true); }
        else { await exportFile(baseName() + '.png', 'PNG', ['png'], r.base64, true); }
    } catch (e) { toast((format === 'svg' ? 'SVG' : format === 'jpeg' ? 'JPEG' : 'PNG') + ' 내보내기 실패: ' + e.message); }
}
async function copyImage(o) {
    try {
        const r = await buildRaster(o, 'png');
        const blob = await new Promise((res) => r.canvas.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('이미지를 클립보드에 복사했습니다 (' + r.w + ' × ' + r.h + ')');
    } catch (e) { toast('클립보드 복사 실패: ' + ((e && e.message) || e)); }
}

// 내보내기 설정 창. 바꾼 값은 바로 저장되어 툴바의 SVG / PNG 버튼에도 적용된다.
async function exportDialog() {
    const size = svgSize();
    if (!size) { toast('내보낼 다이어그램이 없습니다'); return; }
    let o = exportOpts();
    const opt = (list, cur) => list.map(([v, t]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>').join('');
    const html = '<h2>이미지 내보내기</h2><div class="ex">'
        + '<div class="ex-form">'
        + '<label>형식</label><select id="exFormat">' + opt([['png', 'PNG (권장)'], ['jpeg', 'JPEG'], ['svg', 'SVG (벡터)']], o.format) + '</select>'
        + '<label class="ex-r">크기</label><div class="ex-r ex-line"><input id="exScale" type="number" min="100" step="10"> % <span class="ex-quick">' + [100, 200, 300, 400].map((v) => '<button type="button" data-scale="' + v + '">' + v + '%</button>').join('') + '</span></div>'
        + '<label class="ex-r">가로 × 세로</label><div class="ex-r ex-line"><input id="exW" type="number" min="1" step="1"> × <input id="exH" type="number" min="1" step="1"> px</div>'
        + '<label class="ex-s">배경</label><select id="exBg" class="ex-s">' + opt([['auto', '자동 (스킨에 맞춤)'], ['transparent', '투명'], ['white', '흰색'], ['custom', '색 지정']], o.bg) + '</select>'
        + '<label class="ex-c">배경색</label><input id="exBgColor" class="ex-c" type="color">'
        + '<label class="ex-s">여백</label><div class="ex-s ex-line"><input id="exPad" type="number" min="0" max="500" step="1"> px <span class="hint">(100% 기준)</span></div>'
        + '<label class="ex-j">JPEG 품질</label><div class="ex-j ex-line"><input id="exQuality" type="range" min="10" max="100" step="1"> <span id="exQualityLabel"></span></div>'
        + '<label class="ex-v"></label><label class="ex-v ex-check"><input id="exSvgStyled" type="checkbox"> SVG 에도 배경·여백 설정 적용 <span class="hint">(끄면 WaveDrom 원본 그대로)</span></label>'
        + '</div>'
        + '<div class="ex-side"><div id="exPreview" class="ex-preview"></div><div id="exInfo" class="ex-info"></div></div>'
        + '</div><p class="p-help">이 설정은 저장되어 툴바의 <b>SVG</b> / <b>PNG</b> 버튼에도 그대로 적용됩니다.</p>';
    const done = modal(html, [{ label: '내보내기', value: 'export', primary: true }, { label: '클립보드에 복사', value: 'copy' }, { label: '닫기', value: false }]);
    const box = $('modalBox');
    const q = (id) => box.querySelector('#' + id);
    let token = 0;
    const update = async (from) => {
        o = normalizeExport(o);
        LS.set('export', o);
        const fmt = o.format;
        const raster = fmt !== 'svg';
        const out = outputSize(size.w, size.h, o);
        if (from !== 'scale') { q('exScale').value = o.scale; }
        if (from !== 'w') { q('exW').value = out.w; }
        if (from !== 'h') { q('exH').value = out.h; }
        q('exBgColor').value = o.bgColor;
        if (from !== 'pad') { q('exPad').value = o.padding; }
        q('exQuality').value = o.quality;
        q('exQualityLabel').textContent = o.quality + '%';
        q('exSvgStyled').checked = o.svgStyled;
        const styled = raster || o.svgStyled;
        const show = (cls, on) => { for (const el of box.querySelectorAll('.' + cls)) { el.hidden = !on; } };
        show('ex-r', raster); show('ex-j', fmt === 'jpeg'); show('ex-v', fmt === 'svg'); show('ex-s', styled); show('ex-c', styled && o.bg === 'custom');
        for (const b of box.querySelectorAll('[data-scale]')) { b.classList.toggle('on', Number(b.dataset.scale) === o.scale); }
        const raw = renderSVGString(S.doc);
        const skinBg = skinBackground(raw);
        const bg = styled ? backgroundOf(o, skinBg, fmt) : skinBg; // 손대지 않는 SVG 는 WaveDrom 의 배경 그대로
        const pad = styled ? o.padding : 0;
        const notes = [];
        if (raster) { notes.push(out.w + ' × ' + out.h + ' px'); if (out.limited) { notes.push('⚠ 너무 커서 ' + out.scale + '% 로 줄여 내보냅니다'); } }
        else { notes.push((size.w + 2 * pad) + ' × ' + (size.h + 2 * pad) + ' (벡터, 크기 제한 없음)'); }
        notes.push(bg ? '배경 ' + bg : '배경 투명');
        if (fmt === 'jpeg' && o.bg === 'transparent') { notes.push('⚠ JPEG 는 투명을 지원하지 않아 배경색으로 채웁니다'); }
        q('exInfo').textContent = notes.join(' · ');
        q('exInfo').dataset.w = raster ? out.w : size.w + 2 * pad;
        q('exInfo').dataset.h = raster ? out.h : size.h + 2 * pad;
        q('exInfo').dataset.bg = bg || 'transparent';
        const my = ++token;
        const svg = styled ? styleSVG(raw, size.w, size.h, pad, bg) : raw;
        const img = new Image();
        img.onload = () => { if (my === token) { q('exPreview').replaceChildren(img); } };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    };
    const num = (id) => Number(q(id).value);
    const base = () => ({ w: size.w + 2 * o.padding, h: size.h + 2 * o.padding });
    q('exFormat').onchange = () => { o.format = q('exFormat').value; update(); };
    q('exScale').oninput = () => { if (num('exScale') >= 100) { o.scale = num('exScale'); update('scale'); } };
    q('exScale').onchange = () => { o.scale = num('exScale'); update(); };
    q('exW').oninput = () => { if (num('exW') >= base().w) { o.scale = num('exW') / base().w * 100; update('w'); } };
    q('exH').oninput = () => { if (num('exH') >= base().h) { o.scale = num('exH') / base().h * 100; update('h'); } };
    q('exW').onchange = q('exH').onchange = () => update();
    for (const b of box.querySelectorAll('[data-scale]')) { b.onclick = () => { o.scale = Number(b.dataset.scale); update(); }; }
    q('exBg').onchange = () => { o.bg = q('exBg').value; update(); };
    q('exBgColor').oninput = () => { o.bgColor = q('exBgColor').value; update(); };
    q('exPad').oninput = () => { o.padding = num('exPad'); update('pad'); };
    q('exPad').onchange = () => update();
    q('exQuality').oninput = () => { o.quality = num('exQuality'); update(); };
    q('exSvgStyled').onchange = () => { o.svgStyled = q('exSvgStyled').checked; update(); };
    update();
    const act = await done;
    o = normalizeExport(o);
    if (act === 'export') { await exportImage(o.format, o); }
    else if (act === 'copy') { await copyImage(o); }
}

function download(name, data, isBase64, mime) {
    const blob = isBase64
        ? new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: mime })
        : new Blob([data], { type: mime });
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

async function exportFile(name, label, exts, data, isBase64) {
    if (desktop) {
        const r = await desktop.saveAs({ defaultName: name, filters: [{ name: label, extensions: exts }], data, base64: isBase64 });
        if (r) { toast('내보냄: ' + r.name); }
    } else {
        download(name, data, isBase64, exts[0] === 'svg' ? 'image/svg+xml' : exts[0] === 'jpg' ? 'image/jpeg' : 'image/png');
        toast('내보냄: ' + name);
    }
}

async function saveDoc(as) {
    const text = stringify(S.doc, S.style) + '\n';
    const ext = S.style.format === 'json' ? 'json' : 'json5';
    if (desktop) {
        let r;
        if (S.filePath && !as) { r = await desktop.save(S.filePath, text); }
        else {
            r = await desktop.saveAs({
                defaultName: S.filePath ? S.fileName : baseName() + '.' + ext,
                filters: [{ name: 'WaveJSON', extensions: ext === 'json' ? ['json', 'json5', 'drom'] : ['json5', 'json', 'drom'] }, { name: '모든 파일', extensions: ['*'] }],
                data: text, base64: false
            });
        }
        if (!r) { return false; }
        if (r.error) { toast('저장 실패: ' + r.error); return false; }
        S.filePath = r.path; S.fileName = r.name;
    } else {
        const name = /\.(json5?|drom|wavedrom|js|txt)$/i.test(S.fileName) && !as ? S.fileName : baseName() + '.' + ext;
        download(name, text, false, 'application/json');
        S.fileName = name;
    }
    S.clean = S.snap;
    updateChrome();
    toast('저장됨: ' + S.fileName);
    return true;
}

// ───────────────────────── 팔레트 ─────────────────────────

const STATE_INFO = {
    p: '클록 (상승 에지 시작)', n: '클록 (하강 에지 시작)', P: '클록 + 상승 에지 화살표', N: '클록 + 하강 에지 화살표',
    h: 'High (에지 포함)', l: 'Low (에지 포함)', H: 'High + 화살표', L: 'Low + 화살표',
    0: 'Low 레벨', 1: 'High 레벨', x: '알 수 없음 (X)', z: '하이 임피던스 (Z)', u: '풀업 (약한 High)', d: '풀다운 (약한 Low)',
    '=': '데이터 버스 (흰색)', 2: '데이터 버스 (흰색)', 3: '데이터 (노랑)', 4: '데이터 (주황)', 5: '데이터 (파랑)',
    6: '데이터 (청록)', 7: '데이터 (연두)', 8: '데이터 (보라)', 9: '데이터 (분홍)',
    '.': '이전 상태 유지', '|': 'gap (생략 물결 표시)'
};
const DATA_FILL = { '=': '#fff', 2: '#fff', 3: '#ffffb4', 4: '#ffe0b9', 5: '#b9e0ff', 6: '#ccfdfe', 7: '#cdfdc5', 8: '#f0c1fb', 9: '#f5c2c0' };

function stateIcon(ch) {
    const st = 'fill="none" stroke="#000" stroke-width="1.2"';
    let b = '';
    const arrowUp = (x) => `<path d="M${x - 3} 13 L${x} 8 L${x + 3} 13 Z" fill="#000"/>`;
    const arrowDn = (x) => `<path d="M${x - 3} 9 L${x} 14 L${x + 3} 9 Z" fill="#000"/>`;
    switch (ch) {
    case '0': b = `<path d="M2 18 H38" ${st}/>`; break;
    case '1': b = `<path d="M2 4 H38" ${st}/>`; break;
    case 'h': case 'H': b = `<path d="M2 18 H10 V4 H38" ${st}/>` + (ch === 'H' ? arrowUp(10) : ''); break;
    case 'l': case 'L': b = `<path d="M2 4 H10 V18 H38" ${st}/>` + (ch === 'L' ? arrowDn(10) : ''); break;
    case 'p': case 'P': b = `<path d="M2 18 V4 H11 V18 H20 V4 H29 V18 H38" ${st}/>` + (ch === 'P' ? arrowUp(20) : ''); break;
    case 'n': case 'N': b = `<path d="M2 4 V18 H11 V4 H20 V18 H29 V4 H38" ${st}/>` + (ch === 'N' ? arrowDn(20) : ''); break;
    case 'x': b = `<path d="M2 4 H38 M2 18 H38 M4 18 L12 4 M12 18 L20 4 M20 18 L28 4 M28 18 L36 4" ${st} stroke-width="1"/>`; break;
    case 'z': b = `<path d="M2 11 H38" ${st}/>`; break;
    case 'u': b = `<path d="M2 4 H38" ${st} stroke-dasharray="2,3"/>`; break;
    case 'd': b = `<path d="M2 18 H38" ${st} stroke-dasharray="2,3"/>`; break;
    case '.': b = `<path d="M4 11 H30 M26 7 L31 11 L26 15" ${st} stroke="#888"/>`; break;
    case '|': b = `<path d="M2 4 H38" ${st} stroke="#999"/><path d="M17 20 C19 14 17 8 19 2 M21 20 C23 14 21 8 23 2" ${st}/>`; break;
    default: b = `<path d="M2 11 L6 4 H34 L38 11 L34 18 H6 Z" fill="${DATA_FILL[ch]}" stroke="#000" stroke-width="1.2"/>`;
    }
    return `<svg width="40" height="22" viewBox="0 0 40 22">${b}</svg>`;
}

const TOOLS = [
    { id: 'select', ico: '↖', label: '선택', key: 'V', tip: '셀/신호 선택 · 드래그로 범위 선택 · 이름 드래그로 순서 변경' },
    { id: 'draw', ico: '✎', label: '그리기', key: 'B', tip: '선택한 파형 상태를 클릭/드래그로 칠하기' },
    { id: 'edge', ico: '⤳', label: '화살표·노드', key: 'E', tip: '지점에서 지점으로 드래그 = 화살표, 클릭 = 노드' },
    { id: 'over', ico: '▔', label: '위/아래 선', key: 'O', tip: '신호 위쪽/아래쪽을 가로로 드래그 = over/under 선' },
    { id: 'gap', ico: '⫶', label: '세로 마커', key: 'G', tip: '사이클 열을 클릭 = 전체 높이 마커(gaps)' }
];

function buildPalette() {
    const tools = $('tools');
    tools.innerHTML = '';
    for (const t of TOOLS) {
        tools.append(h('button', { class: S.tool === t.id ? 'on' : '', title: t.tip, 'data-tool': t.id, onclick: () => setTool(t.id) },
            h('span', { class: 'ico' }, t.ico), t.label, h('kbd', {}, t.key)));
    }
    const br = $('brushes');
    br.innerHTML = '';
    for (const ch of M.STATE_CHARS + '.|') {
        br.append(h('button', {
            class: S.brush === ch && S.tool === 'draw' ? 'on' : '', title: STATE_INFO[ch] + '  [' + ch + ']', 'data-brush': ch,
            html: stateIcon(ch) + '<span class="ch">' + esc(ch) + '</span>',
            onclick: () => pickBrush(ch)
        }));
    }
    const opt = $('toolOptions');
    opt.innerHTML = '';
    if (S.tool === 'select') {
        opt.append(h('div', { class: 'opt-note', html: '셀을 선택한 뒤 상태 버튼이나 키보드 문자로 값을 넣습니다.<br>더블클릭: 0↔1 전환 / 데이터 라벨 편집<br>우클릭: 메뉴' }));
    } else if (S.tool === 'draw') {
        opt.append(h('div', { class: 'opt-note', html: '상태를 고르고 파형 위를 <b>클릭/드래그</b>하세요. 오른쪽 빈 영역으로 드래그하면 파형이 늘어납니다.' }));
    } else if (S.tool === 'edge') {
        opt.append(h('div', { class: 'pal-title' }, '화살표 모양'));
        const g = h('div', { class: 'opt-grid' });
        for (const sh of M.EDGE_SHAPES) {
            g.append(h('button', { class: S.edgeShape === sh ? 'on' : '', 'data-shape': sh, onclick: () => { S.edgeShape = sh; buildPalette(); } }, sh));
        }
        opt.append(g);
        opt.append(h('label', { class: 'opt-check' }, h('input', { type: 'checkbox', checked: S.nodeVisible, onchange: (e) => { S.nodeVisible = e.target.checked; } }), '노드 이름 표시 (소문자)'));
        opt.append(h('div', { class: 'opt-note', html: '한 지점에서 다른 지점으로 <b>드래그</b>하면 화살표가 생깁니다. <b>클릭</b>하면 노드만 추가됩니다.<br><code>-</code> 직선 <code>~</code> 곡선 <code>|</code> 꺾임 <code>&gt;</code> 화살촉 <code>+</code> 치수선' }));
    } else if (S.tool === 'over') {
        opt.append(h('div', { class: 'pal-title' }, '선 색'));
        const g = h('div', { class: 'swatches' });
        for (const c of Object.keys(OU_COLORS)) {
            g.append(h('button', { class: S.ouColor === c ? 'on' : '', title: '색 ' + c, 'data-color': c, style: 'background:' + OU_COLORS[c], onclick: () => { S.ouColor = c; buildPalette(); } }));
        }
        g.append(h('button', { class: S.ouColor === 'erase' ? 'on' : '', title: '지우기', 'data-color': 'erase', onclick: () => { S.ouColor = 'erase'; buildPalette(); } }, '✕'));
        opt.append(g);
        opt.append(h('div', { class: 'opt-note', html: '신호의 <b>위쪽 절반</b>을 드래그하면 over, <b>아래쪽 절반</b>은 under 선이 그려집니다. ✕ 로 지웁니다.' }));
    } else if (S.tool === 'gap') {
        opt.append(h('div', { class: 'pal-title' }, '마커 종류'));
        const g = h('div', { class: 'opt-grid' });
        const tips = { 0: '빈 틈', 1: '세로선 1줄', 2: '세로선 2줄', 3: '세로선 3줄', s: '물결(gap) 표시' };
        for (const mk of M.GAP_MARKS) {
            g.append(h('button', { class: S.gapMark === mk ? 'on' : '', title: tips[mk] || '괄호 ' + mk, 'data-mark': mk, onclick: () => { S.gapMark = mk; buildPalette(); } }, mk));
        }
        opt.append(g);
        opt.append(h('div', { class: 'opt-note', html: '사이클 열을 <b>클릭</b>하면 모든 신호에 걸친 마커가 놓입니다. 같은 마커를 다시 클릭하면 지워집니다.' }));
    }
}

function pickBrush(ch) {
    S.brush = ch;
    if (S.sel.cells && selRanges().length) {
        applyChar(ch);
        buildPalette();
    } else {
        S.tool = 'draw';
        buildPalette();
        drawOverlay();
    }
    updateStatus();
}

// ───────────────────────── 속성 패널 ─────────────────────────

function setTab(t) {
    S.tab = t;
    for (const b of $('propTabs').children) { b.classList.toggle('on', b.dataset.tab === t); }
}

function row(label, input, help) {
    const r = h('div', { class: 'p-row' }, h('label', {}, label), input);
    return help ? [r, h('div', { class: 'p-help', html: help })] : [r];
}
function txt(value, oninput, o) {
    o = o || {};
    return h(o.area ? 'textarea' : 'input', {
        type: o.area ? undefined : (o.number ? 'number' : 'text'), class: o.mono ? 'mono' : '', value: value === undefined || value === null ? '' : value,
        placeholder: o.placeholder, step: o.step, min: o.min, max: o.max, 'data-f': o.f, spellcheck: 'false',
        oninput: (e) => oninput(e.target.value, e.target)
    });
}
function setOrDel(obj, k, v) { if (v === undefined || v === '' || v === null) { delete obj[k]; } else { obj[k] = v; } }
function numOrDel(obj, k, v) { const n = Number(v); if (v === '' || !isFinite(n)) { delete obj[k]; } else { obj[k] = n; } }

function parseTick(v) {
    const t = v.trim();
    if (t === '') { return undefined; }
    if (/^-?\d+(\.\d+)?$/.test(t)) { return Number(t); }
    if (t.startsWith('[')) { try { const a = JSON5.parse(t); if (Array.isArray(a)) { return a; } } catch (e) { /* 문자열 */ } }
    return v;
}

const TEXT_SIZES = ['', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const TEXT_COLORS = ['', 'muted', 'warning', 'error', 'info', 'success'];
function splitRich(v) {
    if (Array.isArray(v) && v.length === 3 && v[0] === 'tspan' && M.isLane(v[1]) && typeof v[2] === 'string' &&
        Object.keys(v[1]).length === 1 && typeof v[1].class === 'string') {
        const cls = v[1].class.split(/\s+/);
        const size = cls.find((c) => TEXT_SIZES.includes(c)) || '';
        const color = cls.find((c) => TEXT_COLORS.includes(c)) || '';
        if (cls.filter(Boolean).length === (size ? 1 : 0) + (color ? 1 : 0)) { return { text: v[2], size, color }; }
    }
    return { text: toRichInput(v), size: '', color: '' };
}
function joinRich(text, size, color) {
    if (text === '') { return undefined; }
    const cls = [color, size].filter(Boolean).join(' ');
    return cls ? ['tspan', { class: cls }, text] : fromRichInput(text);
}

function renderProps() {
    const body = $('propBody');
    const scroll = body.scrollTop;
    body.innerHTML = '';
    if (S.tab === 'signal') { propsSignal(body); }
    else if (S.tab === 'diagram') { propsDiagram(body); }
    else { propsEdges(body); }
    body.scrollTop = scroll;
}

function propsSignal(body) {
    const G = S.G;
    const j = S.sel.primary;
    const lane = j !== null ? G.lanes[j] : null;
    if (S.sel.group) {
        const gi = G.groups.findIndex((g) => g.arr === S.sel.group);
        const g = G.groups[gi];
        body.append(h('div', { class: 'p-sec' }, '그룹'));
        body.append(...row('그룹 이름', txt(g.name === undefined ? '' : g.name, (v) => change((doc) => { M.setGroupName(M.flatten(doc).groups[gi].arr, v); S.sel.group = M.flatten(doc).groups[gi].arr; }, 'p:gname'), { f: 'gname' })));
        body.append(h('div', { class: 'p-btns' }, h('button', { onclick: cmd.ungroup }, '그룹 해제'), h('button', { onclick: cmd.del }, '그룹 삭제')));
    }
    if (!lane) {
        body.append(h('div', { class: 'p-empty', html: '신호 이름이나 파형 셀을 클릭하면<br>여기에서 속성을 편집할 수 있습니다.<br><br>아래 <b>＋ 신호 추가</b>로 새 신호를 만드세요.' }));
        return;
    }
    const sig = lane.sig;
    const ed = (fn, key) => change((doc) => { fn(M.flatten(doc).lanes[j].sig); }, 'p:' + key + j);
    body.append(h('div', { class: 'p-sec' }, '신호 #' + (j + 1) + (S.sel.lanes.size > 1 ? '  (' + S.sel.lanes.size + '개 선택됨)' : '') + (M.isSpacer(sig) ? '  — 빈 줄' : '')));
    body.append(...row('이름', txt(toRichInput(sig.name), (v) => ed((s) => { if (v === '') { delete s.name; } else { s.name = fromRichInput(v); } }, 'name'), { f: 'name' })));
    if (lane.editable) {
        body.append(...row('wave', txt(sig.wave, (v) => ed((s) => setOrDel(s, 'wave', v), 'wave'), { mono: true, f: 'wave' }),
            '<code>p n P N</code> 클록 · <code>0 1 h l H L</code> 레벨 · <code>x z u d</code> · <code>= 2-9</code> 데이터 · <code>.</code> 유지 · <code>|</code> gap · <code>&lt; &gt;</code> 서브사이클'));
        const data = M.getDataArr(sig);
        body.append(...row('data', txt(data.map(toRichInput).join('\n'), (v) => ed((s) => {
            const arr = v.split('\n').map(fromRichInput);
            while (arr.length && arr[arr.length - 1] === '') { arr.pop(); }
            if (!arr.length) { delete s.data; }
            else if (arr.every((d) => typeof d === 'string' && d !== '' && !/\s/.test(d)) && typeof s.data === 'string') { s.data = arr.join(' '); }
            else { s.data = arr; }
        }, 'data'), { area: true, f: 'data', placeholder: '한 줄에 라벨 하나' }), '데이터 구간(<code>= 2-9</code>) 순서대로 한 줄에 하나씩'));
    } else {
        const pw = Array.isArray(sig.wave) && M.isLane(sig.wave[1]) ? sig.wave[1].d : '';
        body.append(...row('pw 경로', txt(pwText(pw), (v) => ed((s) => { s.wave = ['pw', Object.assign({}, M.isLane(s.wave[1]) ? s.wave[1] : {}, { d: v })]; }, 'pw'), { mono: true, f: 'pw' }),
            '구간별(piece-wise) 파형: SVG path 문법 (x=사이클, y=0~1). <b>pw 그리기</b> 창에서 마우스로 그릴 수 있습니다 (파형을 더블클릭해도 열립니다).'));
        body.append(h('div', { class: 'p-btns' }, h('button', { 'data-act': 'pwDraw', class: 'primary', title: '마우스로 점을 찍어 pw 파형을 그립니다', onclick: () => openPw(j) }, '✎ pw 그리기…')));
    }
    body.append(h('div', { class: 'p-btns' }, lane.editable
        ? h('button', { 'data-act': 'toPw', title: 'SVG 경로로 자유 곡선 파형을 그립니다', onclick: () => change((doc) => { const s = M.flatten(doc).lanes[j].sig; s.wave = ['pw', { d: 'm 0 0 h 1 l 1 1 h 2 l 1 -1 h 1' }]; delete s.data; }) }, '구간별(pw) 파형으로 전환')
        : h('button', { 'data-act': 'toWave', onclick: () => change((doc) => { M.flatten(doc).lanes[j].sig.wave = defaultWave(); }) }, '일반 wave 로 전환')));
    body.append(...row('node', txt(sig.node, (v) => ed((s) => setOrDel(s, 'node', v), 'node'), { mono: true, f: 'node' }), '사이클마다 한 글자, <code>.</code>=없음. 소문자는 표시, 대문자는 숨김'));
    body.append(...row('period', txt(sig.period, (v) => ed((s) => numOrDel(s, 'period', v), 'period'), { number: true, step: 1, min: 1, f: 'period', placeholder: '1' })));
    body.append(...row('phase', txt(sig.phase, (v) => ed((s) => numOrDel(s, 'phase', v), 'phase'), { number: true, step: 0.25, f: 'phase', placeholder: '0' }), 'period: 한 문자의 길이(배수) · phase: 왼쪽으로 미는 양(사이클)'));
    body.append(...row('over', txt(sig.over, (v) => ed((s) => setOrDel(s, 'over', v), 'over'), { mono: true, f: 'over' })));
    body.append(...row('under', txt(sig.under, (v) => ed((s) => setOrDel(s, 'under', v), 'under'), { mono: true, f: 'under' }), '<code>1-8</code> 색으로 시작 · <code>.</code> 계속 · <code>0</code> 끝'));
    body.append(h('div', { class: 'p-btns' },
        h('button', { onclick: () => cmd.moveLane(-1) }, '▲ 위로'), h('button', { onclick: () => cmd.moveLane(1) }, '▼ 아래로'),
        h('button', { onclick: cmd.duplicate }, '복제'), h('button', { onclick: cmd.del, 'data-act': 'delLane' }, '삭제')));
    if (lane.editable) {
        body.append(h('div', { class: 'p-sec' }, '빠른 채우기'));
        const fill = (ch) => change((doc) => {
            const s = M.flatten(doc).lanes[j].sig;
            const n = Math.max(1, M.parseWave(s.wave).length || M.parseWave(defaultWave()).length);
            s.wave = ch + '.'.repeat(n - 1);
            delete s.data;
        });
        body.append(h('div', { class: 'p-btns' }, ...['p', 'n', 'P', 'N', '0', '1', 'x', 'z'].map((ch) => h('button', { title: STATE_INFO[ch], onclick: () => fill(ch) }, ch))));
    }
    const ranges = selRanges();
    if (ranges.length) {
        const r = ranges.find((x) => x.lane.idx === j) || ranges[0];
        body.append(h('div', { class: 'p-sec' }, '선택한 셀: ' + (r.c0 === r.c1 ? r.c0 : r.c0 + '–' + r.c1) + (ranges.length > 1 ? '  ×' + ranges.length + '개 신호' : '')));
        const k = M.dataIndexOfCell(r.lane.sig, r.c0);
        if (k >= 0) {
            const li = r.lane.idx;
            body.append(...row('라벨', txt(toRichInput(M.getDataArr(r.lane.sig)[k]), (v) => change((doc) => { M.setDataAt(M.flatten(doc).lanes[li].sig, k, fromRichInput(v)); }, 'p:dlabel' + li + '_' + k), { f: 'dlabel' })));
        }
        body.append(h('div', { class: 'p-btns' },
            h('button', { onclick: () => cmd.insertCycle(false) }, '사이클 삽입'), h('button', { onclick: () => cmd.insertCycle(true) }, '전체 삽입'),
            h('button', { onclick: () => cmd.deleteCycle(false) }, '사이클 삭제'), h('button', { onclick: () => cmd.deleteCycle(true) }, '전체 삭제'),
            h('button', { onclick: () => applyChar('|') }, 'gap'), h('button', { onclick: () => cmd.subCycle(true) }, '서브사이클'), h('button', { onclick: () => cmd.subCycle(false) }, '서브 해제')));
    }
    body.append(h('div', { class: 'p-help', html: '텍스트 서식: <code>&lt;b&gt;</code> <code>&lt;i&gt;</code> <code>&lt;o&gt;</code>윗줄 <code>&lt;ins&gt;</code>밑줄 <code>&lt;s&gt;</code>취소선 <code>&lt;sub&gt;</code> <code>&lt;sup&gt;</code> <code>&lt;tt&gt;</code>' }));
}

function propsDiagram(body) {
    const doc = S.doc;
    const cfg = M.isLane(doc.config) ? doc.config : {};
    const edc = (fn, key) => change((d) => { if (!M.isLane(d.config)) { d.config = {}; } fn(d.config); }, 'p:cfg' + key);
    body.append(h('div', { class: 'p-sec' }, '설정 (config)'));
    const skinSel = h('select', { 'data-f': 'skin', onchange: (e) => edc((c) => setOrDel(c, 'skin', e.target.value === 'default' ? undefined : e.target.value), 'skin') },
        M.SKINS.map((s) => h('option', { value: s, selected: (cfg.skin || 'default') === s }, s)));
    body.append(...row('skin', skinSel));
    body.append(...row('hscale', txt(cfg.hscale, (v) => edc((c) => numOrDel(c, 'hscale', v), 'hscale'), { number: true, min: 1, max: 100, step: 1, placeholder: '1', f: 'hscale' }), '가로 배율 (정수 1 이상)'));
    const hb = Array.isArray(cfg.hbounds) ? cfg.hbounds : ['', ''];
    const hbSet = () => {
        const a = body.querySelector('[data-f=hb0]').value;
        const b = body.querySelector('[data-f=hb1]').value;
        edc((c) => { if (a === '' || b === '') { delete c.hbounds; } else { c.hbounds = [Number(a), Number(b)]; } }, 'hb');
    };
    body.append(h('div', { class: 'p-row' }, h('label', {}, 'hbounds'), txt(hb[0], hbSet, { number: true, f: 'hb0', placeholder: '시작' }), txt(hb[1], hbSet, { number: true, f: 'hb1', placeholder: '끝' })));
    body.append(h('div', { class: 'p-help' }, '표시할 사이클 범위 [시작, 끝]. 비우면 전체'));
    body.append(...row('marks', h('label', {}, h('input', { type: 'checkbox', 'data-f': 'marks', checked: cfg.marks !== false, onchange: (e) => edc((c) => { if (e.target.checked) { delete c.marks; } else { c.marks = false; } }, 'marks') }), ' 세로 눈금선 표시')));
    body.append(...row('arcFontSize', txt(cfg.arcFontSize, (v) => edc((c) => numOrDel(c, 'arcFontSize', v), 'afs'), { number: true, min: 4, placeholder: '11', f: 'arcFontSize' }), '화살표 라벨/노드 글자 크기'));

    for (const part of ['head', 'foot']) {
        const o = M.isLane(doc[part]) ? doc[part] : {};
        const edp = (fn, key) => change((d) => { if (!M.isLane(d[part])) { d[part] = {}; } fn(d[part]); }, 'p:' + part + key);
        body.append(h('div', { class: 'p-sec' }, part === 'head' ? '머리말 (head)' : '꼬리말 (foot)'));
        const rich = splitRich(o.text);
        const upd = () => {
            const t = body.querySelector(`[data-f=${part}text]`).value;
            const sz = body.querySelector(`[data-f=${part}size]`).value;
            const co = body.querySelector(`[data-f=${part}color]`).value;
            edp((p) => setOrDel(p, 'text', joinRich(t, sz, co)), 'text');
        };
        body.append(...row('text', txt(rich.text, upd, { f: part + 'text' })));
        body.append(h('div', { class: 'p-row' }, h('label', {}, '글자 스타일'),
            h('select', { 'data-f': part + 'size', onchange: upd }, TEXT_SIZES.map((s) => h('option', { value: s, selected: rich.size === s }, s || '기본 크기'))),
            h('select', { 'data-f': part + 'color', onchange: upd }, TEXT_COLORS.map((s) => h('option', { value: s, selected: rich.color === s }, s || '기본 색')))));
        body.append(...row('tick', txt(toRichInput(o.tick), (v) => edp((p) => setOrDel(p, 'tick', parseTick(v)), 'tick'), { f: part + 'tick', placeholder: '예: 0' })));
        body.append(...row('tock', txt(toRichInput(o.tock), (v) => edp((p) => setOrDel(p, 'tock', parseTick(v)), 'tock'), { f: part + 'tock', placeholder: '예: 1' })));
        body.append(...row('every', txt(o.every, (v) => edp((p) => numOrDel(p, 'every', v), 'every'), { number: true, min: 1, f: part + 'every', placeholder: '1' })));
        if (part === 'head') {
            body.append(h('div', { class: 'p-help', html: 'tick: 눈금선 위치 번호, tock: 사이클 중앙 번호. 숫자=시작값, <code>a b c</code>=직접 라벨, <code>0 0.5</code>(두 숫자)=시작·간격. every: N번째마다 표시' }));
        }
    }
    body.append(h('div', { class: 'p-sec' }, '세로 마커 (gaps)'));
    body.append(...row('gaps', txt(doc.gaps, (v) => change((d) => setOrDel(d, 'gaps', v.trim() === '' ? undefined : v), 'p:gaps'), { mono: true, f: 'gaps' }),
        '사이클마다 공백으로 구분: <code>.</code> 없음 · <code>0</code> 틈 · <code>1 2 3</code> 세로선 · <code>[ ] ( ) )( (( ))</code> 괄호 · <code>s</code> 물결'));
}

function propsEdges(body) {
    const doc = S.doc;
    const edges = Array.isArray(doc.edge) ? doc.edge : [];
    const names = [...M.usedNodeNames(doc)];
    body.append(h('div', { class: 'p-sec' }, '화살표 (edge) — ' + edges.length + '개'));
    if (!edges.length) {
        body.append(h('div', { class: 'p-help', html: '<b>화살표·노드 도구(E)</b>로 캔버스에서 한 지점에서 다른 지점으로 드래그하면 화살표가 만들어집니다.' }));
    }
    edges.forEach((e, i) => {
        if (typeof e !== 'string') { return; }
        const p = M.parseEdge(e);
        const upd = (fn) => change((d) => { const q = M.parseEdge(d.edge[i]); fn(q); d.edge[i] = M.formatEdge(q); }, 'p:edge' + i);
        const nodeSel = (cur, set) => h('select', { onchange: (ev) => upd((q) => set(q, ev.target.value)) },
            (names.includes(cur) ? names : [cur, ...names]).map((n) => h('option', { value: n, selected: n === cur }, n)));
        const r = h('div', { class: 'edge-row' + (S.sel.edge === i ? ' sel' : ''), 'data-edge-row': i, onpointerdown: () => { if (S.sel.edge !== i) { clearSel(); S.sel.edge = i; drawOverlay(); for (const x of body.querySelectorAll('.edge-row')) { x.classList.toggle('sel', x === r); } } } },
            nodeSel(p.from, (q, v) => { q.from = v; }),
            h('select', { class: 'shape', onchange: (ev) => upd((q) => { q.shape = ev.target.value; }) },
                (M.EDGE_SHAPES.includes(p.shape) ? M.EDGE_SHAPES : [p.shape, ...M.EDGE_SHAPES]).map((sh) => h('option', { value: sh, selected: sh === p.shape }, sh))),
            nodeSel(p.to, (q, v) => { q.to = v; }),
            h('input', { type: 'text', class: 'lbl', value: p.label, placeholder: '라벨', oninput: (ev) => upd((q) => { q.label = ev.target.value; }) }),
            h('button', { title: '삭제', onclick: () => { S.sel.edge = null; change((d) => { d.edge.splice(i, 1); }); } }, '✕'));
        body.append(r);
    });
    const nodes = allNodes();
    body.append(h('div', { class: 'p-sec' }, '노드 (node) — ' + nodes.length + '개'));
    if (!nodes.length) { body.append(h('div', { class: 'p-help' }, '화살표·노드 도구로 파형 위 지점을 클릭하면 노드가 추가됩니다.')); }
    for (const n of nodes) {
        const lane = S.G.lanes[n.lane];
        const sel = S.sel.node && S.sel.node.lane === n.lane && S.sel.node.pos === n.pos;
        body.append(h('div', { class: 'node-row edge-row' + (sel ? ' sel' : ''), style: 'grid-template-columns:34px 1fr 24px' },
            h('input', { type: 'text', maxlength: 1, value: n.name, title: '이름 (한 글자, 소문자=표시 / 대문자=숨김)', onchange: (ev) => {
                const v = ev.target.value;
                if (!v || v === '.' || v === n.name) { ev.target.value = n.name; return; }
                if (M.usedNodeNames(S.doc).has(v)) { toast('이미 사용 중인 노드 이름입니다'); ev.target.value = n.name; return; }
                change((d) => { M.renameNode(d, n.name, v); });
            } }),
            h('span', {}, toRichInput(lane.sig.name) || '(이름 없음)', ' · 사이클 ' + n.pos),
            h('button', { title: '노드 삭제 (연결된 화살표 포함)', onclick: () => { S.sel.node = null; change((d) => { M.removeNodeEverywhere(d, n.name); }); } }, '✕')));
    }
    body.append(h('div', { class: 'p-help', html: '모양: <code>-</code> 직선, <code>~</code> 곡선, <code>-|</code> <code>|-</code> <code>-|-</code> 꺾은선, <code>&gt;</code>/<code>&lt;</code> 화살촉, <code>+</code> 치수선.<br>소문자 노드는 그림에 이름이 표시되고 대문자 노드는 숨겨집니다.' }));
}

// ───────────────────────── 코드 패널 ─────────────────────────

function updateCode() {
    const ta = $('code');
    if (document.activeElement === ta && !S.codeForce) { return; }
    S.codeForce = false;
    const code = stringify(S.doc, S.style);
    if (ta.value !== code) { ta.value = code; }
    $('codeHl').innerHTML = highlight(code) + '\n';
    setCodeStatus(true);
}
function setCodeStatus(ok, msg) {
    S.codeValid = ok;
    const el = $('codeStatus');
    el.className = ok ? 'ok' : 'err';
    el.textContent = ok ? '✓ 유효한 WaveJSON' : '✗ ' + msg;
    el.title = ok ? '' : msg;
}
let codeTimer = null;
function onCodeInput() {
    const ta = $('code');
    $('codeHl').innerHTML = highlight(ta.value) + '\n';
    syncCodeScroll();
    clearTimeout(codeTimer);
    codeTimer = setTimeout(applyCode, 200);
}
function applyCode() {
    clearTimeout(codeTimer);
    const ta = $('code');
    let doc;
    try { doc = parseSource(ta.value); } catch (e) { setCodeStatus(false, e.message); return false; }
    const snap = JSON.stringify(doc);
    if (snap !== S.snap) {
        if (S.lastKey !== 'code') { pushUndo(S.snap); }
        S.lastKey = 'code';
        S.doc = doc;
        S.snap = snap;
        refresh({ fromCode: true });
    }
    setCodeStatus(true);
    return true;
}
function syncCodeScroll() {
    $('codeHl').scrollTop = $('code').scrollTop;
    $('codeHl').scrollLeft = $('code').scrollLeft;
}
function syncStyleControls() {
    $('stFormat').value = S.style.format;
    $('stQuote').value = S.style.quote;
    $('stQuote').disabled = S.style.format === 'json';
    $('stIndent').value = String(S.style.indent);
    $('stIndent').disabled = S.style.layout === 'minified';
    $('stLayout').value = S.style.layout;
    $('stAlign').checked = !!S.style.align;
    $('stAlign').disabled = S.style.layout !== 'compact';
    $('stSort').checked = !!S.style.sortKeys;
}
function onStyleChange() {
    const ind = $('stIndent').value;
    S.style = {
        format: $('stFormat').value, quote: $('stQuote').value, indent: ind === 'tab' ? 'tab' : Number(ind),
        layout: $('stLayout').value, align: $('stAlign').checked, sortKeys: $('stSort').checked
    };
    LS.set('style', S.style);
    syncStyleControls();
    if (S.codeValid || applyCode()) { S.codeForce = true; updateCode(); }
}

// ───────────────────────── 상태 표시 ─────────────────────────

function updateChrome() {
    $('btnUndo').disabled = !S.undo.length;
    $('btnRedo').disabled = !S.redo.length;
    const title = (isDirty() ? '● ' : '') + S.fileName + ' — ' + APP_NAME;
    document.title = title;
    if (desktop) { desktop.setState({ title, dirty: isDirty() }); }
    updateStatus();
}
function updateStatus() {
    const G = S.G;
    const hv = S.hover;
    const tool = TOOLS.find((t) => t.id === S.tool);
    let left = '도구: ' + tool.label + (S.tool === 'draw' ? ' [' + S.brush + '] ' + STATE_INFO[S.brush] : '');
    if (hv && hv.lane !== null && G.lanes[hv.lane]) {
        const lane = G.lanes[hv.lane];
        left += '   |   신호: ' + (toRichInput(lane.sig.name) || '(이름 없음)');
        if (hv.zone === 'wave' && hv.cell !== null && lane.editable) {
            const eff = M.effStates(lane.cells)[hv.cell];
            left += '   셀: ' + hv.cell + (eff !== undefined ? '   상태: ' + eff : '   (빈 영역 — 그리면 확장)');
        }
    }
    $('statusLeft').textContent = left;
    const r = selRanges();
    $('statusRight').textContent = (r.length ? '셀 선택: ' + r.length + '개 신호 × ' + (r[0].c1 - r[0].c0 + 1) + '칸   ' : S.sel.lanes.size ? '신호 ' + S.sel.lanes.size + '개 선택   ' : '') +
        '신호 ' + G.lanes.length + '개 · ' + APP_NAME + ' · WaveDrom ' + wavedrom.version;
}

// ───────────────────────── 키보드 ─────────────────────────

function moveCellSel(dl, dc, extend) {
    const c = S.sel.cells;
    const G = S.G;
    if (!c) { return; }
    let lane = c.f.lane;
    let cell = c.f.cell;
    if (dl) {
        const box = cellBox(G.lanes[lane], cell);
        let j = lane + dl;
        while (G.lanes[j] && !G.lanes[j].editable) { j += dl; }
        if (!G.lanes[j]) { return; }
        const nc = cellAt(G.lanes[j], Math.max((box.d0 + box.d1) / 2, -G.lanes[j].P + 0.01));
        if (nc === null) { return; }
        lane = j;
        cell = nc;
    }
    cell = Math.max(0, cell + dc);
    const f = { lane, cell };
    S.sel.cells = { a: extend ? c.a : f, f };
    S.sel.primary = lane;
    redrawSel();
}

function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    const inField = tag === 'input' || tag === 'textarea' || tag === 'select';
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (!$('modal').hidden) { return; }
    if (k === 'Escape') { hideMenu(); }
    // 전역 단축키
    if (mod && !e.altKey) {
        const kl = k.toLowerCase();
        const map = { s: e.shiftKey ? 'saveAs' : 'save', o: 'open', n: 'new', e: e.shiftKey ? 'exportDialog' : undefined };
        if (map[kl]) { e.preventDefault(); commitInline(); if (document.activeElement === $('code')) { applyCode(); } cmd[map[kl]](); return; }
        if (k === '=' || k === '+') { e.preventDefault(); cmd.zoomIn(); return; }
        if (k === '-') { e.preventDefault(); cmd.zoomOut(); return; }
        if (k === '0') { e.preventDefault(); cmd.zoomFit(); return; }
        if (!inField) {
            if (kl === 'z') { e.preventDefault(); if (e.shiftKey) { redo(); } else { undo(); } return; }
            if (kl === 'y') { e.preventDefault(); redo(); return; }
            if (kl === 'c') { e.preventDefault(); cmd.copy(); return; }
            if (kl === 'x') { e.preventDefault(); cmd.cut(); return; }
            if (kl === 'v') { e.preventDefault(); cmd.paste(); return; }
            if (kl === 'd') { e.preventDefault(); cmd.duplicate(); return; }
            if (kl === 'a') { e.preventDefault(); cmd.selectAll(); return; }
            if (kl === 'g') { e.preventDefault(); if (e.shiftKey) { cmd.ungroup(); } else { cmd.group(); } return; }
        }
        return;
    }
    if (k === 'F1') { e.preventDefault(); cmd.help(); return; }
    if (inField) { return; }
    if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); cmd.moveLane(k === 'ArrowUp' ? -1 : 1); return; }
    if (e.altKey) { return; }
    const sel = S.sel;
    switch (k) {
    case 'Escape':
        if (S.drag && S.dragBase !== null) { S.doc = JSON.parse(S.dragBase); S.dragBase = null; S.drag = null; refresh(); }
        else if (sel.cells || sel.lanes.size || sel.edge !== null || sel.node || sel.group) { clearSel(); redrawSel(); }
        else if (S.tool !== 'select') { setTool('select'); }
        return;
    case 'Delete': case 'Backspace':
        e.preventDefault();
        if (sel.cells && e.shiftKey) { cmd.deleteCycle(true); } else { cmd.del(); }
        return;
    case 'Insert':
        e.preventDefault(); cmd.insertCycle(e.shiftKey); return;
    case 'Enter': case 'F2':
        e.preventDefault();
        if (sel.cells) {
            const f = sel.cells.f;
            if (M.dataIndexOfCell(S.G.lanes[f.lane].sig, f.cell) >= 0) { editDataInline(f.lane, f.cell); }
            else if (k === 'F2') { renameInline(f.lane); }
        } else if (sel.group && !e.shiftKey && sel.lanes.size > 1) {
            renameGroupInline(S.G.groups.findIndex((g) => g.arr === sel.group));
        } else if (sel.primary !== null) { renameInline(sel.primary); }
        return;
    case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
        e.preventDefault();
        const dl = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
        const dc = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0;
        if (sel.cells) { moveCellSel(dl, dc, e.shiftKey); }
        else if (sel.primary !== null && dl) {
            const j = Math.max(0, Math.min(S.G.lanes.length - 1, sel.primary + dl));
            if (e.shiftKey) { sel.lanes.add(j); sel.primary = j; } else { selectLane(j, null); }
            redrawSel();
        } else if (sel.primary !== null && dc > 0 && S.G.lanes[sel.primary].editable) {
            sel.lanes = new Set();
            sel.cells = { a: { lane: sel.primary, cell: 0 }, f: { lane: sel.primary, cell: 0 } };
            redrawSel();
        } else if (S.G.lanes.length && sel.primary === null) { selectLane(0, null); redrawSel(); }
        return;
    }
    }
    if (k.length === 1 && !mod) {
        if ((M.STATE_CHARS + '.|').includes(k)) {
            e.preventDefault();
            S.brush = k;
            if (!applyChar(k)) { S.tool = 'draw'; drawOverlay(); }
            else if (sel.cells && !e.shiftKey) {
                // 입력 후 다음 칸으로 이동 (연속 입력)
                const r = selRanges();
                if (r.length && sel.cells.a.cell === sel.cells.f.cell && sel.cells.a.lane === sel.cells.f.lane) { moveCellSel(0, 1, false); }
            }
            buildPalette();
            updateStatus();
            return;
        }
        const tool = TOOLS.find((t) => t.key.toLowerCase() === k.toLowerCase());
        if (tool) { e.preventDefault(); setTool(tool.id); }
    }
}

// ───────────────────────── 초기화 ─────────────────────────

function init() {
    buildPalette();
    for (const ex of EXAMPLES) { $('exampleSel').append(h('option', { value: EXAMPLES.indexOf(ex) }, ex.title)); }
    $('exampleSel').addEventListener('change', async (e) => {
        const i = e.target.value;
        e.target.value = '';
        if (i === '' || !(await confirmDiscard())) { return; }
        S.filePath = null; S.fileName = '제목 없음';
        setDoc(M.clone(EXAMPLES[Number(i)].doc));
    });
    $('toolbar').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-cmd]');
        if (b) { commitInline(); cmd[b.dataset.cmd](); }
    });
    $('propTabs').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-tab]');
        if (b) { setTab(b.dataset.tab); renderProps(); }
    });
    const ov = $('overlay');
    ov.addEventListener('pointerdown', onDown);
    ov.addEventListener('pointermove', onMove);
    ov.addEventListener('pointerup', onUp);
    ov.addEventListener('pointercancel', onUp);
    ov.addEventListener('contextmenu', onContext);
    ov.addEventListener('pointerleave', () => { if (!S.drag) { S.hover = null; drawHover(); updateStatus(); } });
    $('canvasWrap').addEventListener('pointerdown', (e) => {
        if (e.target === $('canvasWrap') || e.target === $('sizer') || e.target === $('stage')) { commitInline(); clearSel(); redrawSel(); }
    });
    $('canvasWrap').addEventListener('contextmenu', (e) => { if (!e.target.closest('#overlay') && e.target !== $('inline')) { onContext(e); } });
    $('canvasWrap').addEventListener('wheel', (e) => {
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }
    }, { passive: false });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#menu')) { hideMenu(); } }, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', hideMenu);

    const inl = $('inline');
    inl.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); commitInline(); $('canvasWrap').focus(); }
        else if (e.key === 'Escape') { commitInline(true); $('canvasWrap').focus(); }
        else if (e.key === 'Tab') { e.preventDefault(); const st = inlineState; commitInline(); if (st && st.onTab) { st.onTab(); } else { $('canvasWrap').focus(); } }
    });
    inl.addEventListener('blur', () => commitInline());

    const ta = $('code');
    ta.addEventListener('input', onCodeInput);
    ta.addEventListener('scroll', syncCodeScroll);
    ta.addEventListener('blur', () => { if (applyCode()) { S.lastKey = null; S.codeForce = true; updateCode(); } });
    ta.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const ind = S.style.indent === 'tab' ? '\t' : ' '.repeat(S.style.indent);
            ta.setRangeText(ind, ta.selectionStart, ta.selectionEnd, 'end');
            onCodeInput();
        }
    });
    for (const id of ['stFormat', 'stQuote', 'stIndent', 'stLayout', 'stAlign', 'stSort']) { $(id).addEventListener('change', onStyleChange); }
    syncStyleControls();
    $('btnFormat').addEventListener('click', () => { if (applyCode()) { S.codeForce = true; updateCode(); toast('코드를 정리했습니다'); } else { toast('코드에 오류가 있어 정리할 수 없습니다'); } });
    $('btnCopy').addEventListener('click', () => { writeClipboard($('code').value); toast('코드를 클립보드에 복사했습니다'); });
    $('btnToggleCode').addEventListener('click', () => {
        const c = $('codePanel').classList.toggle('collapsed');
        $('btnToggleCode').textContent = c ? '▴' : '▾';
    });
    // 스플리터
    const sp = $('splitter');
    sp.addEventListener('pointerdown', (e) => {
        sp.setPointerCapture(e.pointerId);
        const startY = e.clientY;
        const startH = $('codePanel').offsetHeight;
        const mv = (ev) => { $('codePanel').style.height = Math.max(34, Math.min(window.innerHeight - 200, startH + startY - ev.clientY)) + 'px'; };
        const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); LS.set('codeH', $('codePanel').offsetHeight); };
        sp.addEventListener('pointermove', mv);
        sp.addEventListener('pointerup', up);
    });
    const ch = LS.get('codeH', null);
    if (ch) { $('codePanel').style.height = ch + 'px'; }

    $('fileInput').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (f) { loadText(await f.text(), f.name, null); }
    });
    // 파일 드래그 앤 드롭
    window.addEventListener('dragover', (e) => { e.preventDefault(); });
    window.addEventListener('drop', async (e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f && (await confirmDiscard())) { loadText(await f.text(), f.name, null); }
    });

    if (desktop) {
        desktop.onCommand(async (c, arg) => {
            if (c === 'close-request') {
                commitInline();
                if (await confirmDiscard()) { desktop.closeNow(); }
            } else if (c === 'open-file') {
                if (await confirmDiscard()) { loadText(arg.text, arg.name, arg.path); }
            } else if (cmd[c]) { commitInline(); cmd[c](); }
        });
    } else {
        window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
    }
    if (desktop && desktop.kind === 'neutralino') {
        // 웹뷰 기본 동작(새로 고침, 브라우저 메뉴)을 막아 일반 프로그램처럼 동작하게 한다
        window.addEventListener('keydown', (e) => {
            const k = e.key.toLowerCase();
            if (e.key === 'F5' || e.key === 'F7' || ((e.ctrlKey || e.metaKey) && (k === 'r' || k === 'p' || k === 'f' || k === 'j' || k === 'u'))) { e.preventDefault(); }
        }, true);
        window.addEventListener('contextmenu', (e) => {
            const t = (e.target.tagName || '').toLowerCase();
            if (t !== 'input' && t !== 'textarea') { e.preventDefault(); }
        });
    }

    const saved = LS.get('autosave', null);
    let doc = M.clone(EXAMPLES[0].doc);
    if (saved && saved.doc && !M.validateDoc(saved.doc)) { doc = saved.doc; }
    setDoc(doc);
    if (desktop) {
        desktop.initialFile().then((r) => { if (r) { loadText(r.text, r.name, r.path); } });
    }
    $('canvasWrap').focus();
}

// 테스트/자동화용 훅
window.__app = {
    S, M, cmd, setDoc, refresh, stringify, openPw, pwEditor, appName: APP_NAME,
    // 테스트용: 현재 내보내기 설정으로 만든 이미지의 크기와 왼쪽 위 픽셀
    async exportProbe(format) {
        const r = await buildRaster(exportOpts(), format || 'png');
        const ctx = r.canvas.getContext('2d');
        const all = ctx.getImageData(0, 0, r.w, r.h).data;
        let clear = 0;
        for (let i = 3; i < all.length; i += 4) { if (all[i] === 0) { clear++; } }
        return { w: r.w, h: r.h, px: [...ctx.getImageData(0, 0, 1, 1).data], clear: clear / (r.w * r.h) }; // clear: 완전히 투명한 픽셀의 비율
    },
    getDoc: () => M.clone(S.doc),
    load: (doc) => { S.filePath = null; setDoc(M.clone(doc)); },
    pt(x, y) { const r = $('stage').getBoundingClientRect(); return { x: r.left + x * S.zoom, y: r.top + y * S.zoom }; },
    cellPoint(lane, cell, fy) {
        const L = S.G.lanes[lane];
        const b = cellBox(L, cell);
        return this.pt(dx((b.d0 + b.d1) / 2), L.y + YO * (fy === undefined ? 0.5 : fy));
    },
    namePoint(lane) { return this.pt(Math.max(8, S.G.xg / 2), S.G.lanes[lane].y + YO / 2); },
    nodePoint(lane, pos) { const q = nodeXY(S.G.lanes[lane], pos); return this.pt(q.x, q.y); },
    ouPoint(lane, i, key) { const L = S.G.lanes[lane]; return this.pt(ouX(L, i), L.y + (key === 'over' ? 6 : 24)); },
    gapPoint(col) { return this.pt(S.G.xg + (col + 0.5) * 2 * S.G.hscale * S.G.xs, S.G.ytop + 10); },
    brickX: (lane, b) => dx(b - S.G.lanes[lane].P),
    svg: () => renderSVGString(S.doc)
};

async function boot() {
    if (!desktop && window.NL_OS && window.Neutralino) {
        try {
            desktop = await createNeuDesktop();
            LS.mem = desktop.store;
            LS.flush = desktop.flush;
            S.zoom = LS.get('zoom', 1.5);
            S.style = Object.assign({}, DEFAULT_STYLE, LS.get('style', {}));
        } catch (e) {
            desktop = null;
            console.error(e);
        }
    }
    init();
    if (desktop && desktop.selfTest) { runSelfTest(desktop, window.__app); }
}
boot();
