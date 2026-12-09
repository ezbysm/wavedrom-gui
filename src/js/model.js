// WaveJSON 문서 모델과 편집 연산 (DOM 의존성 없음 — 단위 테스트 가능)
// 문서는 WaveJSON 객체 그 자체이며, 알 수 없는 키도 그대로 보존한다.

export const STATE_CHARS = 'pnPNhlHL01xzud=23456789';
export const DATA_CHARS = '=23456789';
export const CLOCK_CHARS = 'pnPN';

export const isData = (ch) => ch !== undefined && ch.length === 1 && DATA_CHARS.includes(ch);
export const isCont = (ch) => ch === '.' || ch === '|';
export const isClock = (ch) => ch !== undefined && ch.length === 1 && CLOCK_CHARS.includes(ch);

export const EDGE_SHAPES = [
    '-', '~', '-~', '~-', '-|', '|-', '-|-',
    '->', '~>', '-~>', '~->', '-|>', '|->', '-|->',
    '<->', '<~>', '<-~>', '<-|>', '<-|->', '+'
];

export const GAP_MARKS = ['0', '1', '2', '3', '[', ']', '(', ')', ')(', '((', '))', 's'];

export const SKINS = ['default', 'narrow', 'narrower', 'narrowerer', 'lowkey', 'dark'];

export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

export const isLane = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

// ───────────────────────── wave 문자열 ─────────────────────────

// 'p.<2.3>1' → [{ch:'p'},{ch:'.'},{ch:'2',sub:true},{ch:'.',sub:true},{ch:'3',sub:true},{ch:'1'}]
export function parseWave(str) {
    const cells = [];
    let sub = false;
    for (const ch of String(str || '')) {
        if (ch === '<') { sub = true; continue; }
        if (ch === '>') { sub = false; continue; }
        cells.push({ ch, sub: sub && cells.length > 0 });
    }
    return cells;
}

export function serializeWave(cells) {
    let s = '';
    let sub = false;
    cells.forEach((c, i) => {
        const want = !!c.sub && i > 0;
        if (want !== sub) { s += want ? '<' : '>'; sub = want; }
        s += c.ch;
    });
    return s; // 끝의 '>'는 WaveDrom에서 불필요한 브릭을 만들기 때문에 쓰지 않는다
}

// 각 셀의 실효 상태( '.' '|' 는 직전 상태를 이어받음 )
export function effStates(cells) {
    const eff = [];
    let cur = 'x';
    cells.forEach((c, i) => {
        if (!isCont(c.ch)) { cur = c.ch; }
        else if (i > 0 && c.sub !== cells[i - 1].sub) { cur = 'x'; }
        eff.push(cur);
    });
    return eff;
}

// 이어지는 구간을 명시적으로 다시 쓸 때의 문자 (h→1, l→0 : 에지 화살표가 다시 그려지지 않도록)
export function levelForm(ch) {
    if (ch === 'h' || ch === 'H') { return '1'; }
    if (ch === 'l' || ch === 'L') { return '0'; }
    return ch;
}

function headOf(cells, i) {
    let h = i;
    while (h > 0 && isCont(cells[h].ch)) { h--; }
    return cells[h];
}

// 브릭 단위 레이아웃. WaveDrom parse-wave-lane / gen-brick 과 동일한 규칙.
export function layoutCells(cells, period, hscale) {
    period = Number(period) > 0 ? Number(period) : 1;
    hscale = hscale || 1;
    const W = 2 * period * hscale;
    const res = [];
    let b = 0;
    let i = 0;
    while (i < cells.length) {
        let j = i + 1;
        while (j < cells.length && isCont(cells[j].ch) && cells[j].sub === cells[i].sub) { j++; }
        const sub = cells[i].sub && i > 0;
        const clock = isClock(cells[i].ch);
        const f = (k) => (k <= 0 ? 0 : clock ? Math.max(0, k - period) * 2 : (k <= period ? 1 : 2 * (k - period)));
        for (let k = 1; k <= j - i; k++) {
            const n = sub ? f(k) - f(k - 1) : W;
            res.push({ b0: b, b1: b + n });
            b += n;
        }
        i = j;
    }
    return { cells: res, total: b, W };
}

// ───────────────────────── data ─────────────────────────

export function getDataArr(sig) {
    if (typeof sig.data === 'string') { return sig.data.trim() === '' ? [] : sig.data.trim().split(/\s+/); }
    if (Array.isArray(sig.data)) { return sig.data.slice(); }
    return [];
}

function setDataArr(sig, arr, wasString) {
    while (arr.length && arr[arr.length - 1] === undefined) { arr.pop(); }
    arr = arr.map((d) => (d === undefined || d === null ? '' : d));
    if (!arr.length) { delete sig.data; return; }
    const simple = arr.every((d) => typeof d === 'string' && d !== '' && !/\s/.test(d));
    sig.data = (wasString && simple) ? arr.join(' ') : arr;
}

export const hasStringWave = (sig) => sig.wave === undefined || typeof sig.wave === 'string';

// wave 를 셀 배열로 풀어서 편집하고 data 정렬을 유지한 채 다시 기록한다.
export function editWave(sig, mutate) {
    if (!hasStringWave(sig)) { return false; }
    const cells = parseWave(sig.wave);
    const data = getDataArr(sig);
    const wasString = typeof sig.data === 'string';
    let k = 0;
    for (const c of cells) { if (isData(c.ch)) { c.data = data[k++]; } }
    const extra = data.slice(k);
    mutate(cells);
    if (cells.length) { sig.wave = serializeWave(cells); } else { delete sig.wave; }
    const nd = cells.filter((c) => isData(c.ch)).map((c) => c.data);
    if (extra.length) { for (let i = 0; i < nd.length; i++) { if (nd[i] === undefined) { nd[i] = ''; } } }
    setDataArr(sig, nd.concat(extra), wasString);
    return true;
}

// 편집 범위 바로 뒤 셀이 원래 모습을 유지하도록 보호
function guard(cells, idx) {
    const next = cells[idx];
    if (!next || !isCont(next.ch)) { return () => {}; }
    const oldEff = effStates(cells)[idx];
    const oldHead = headOf(cells, idx);
    const headData = oldHead.data;
    return () => {
        const ni = cells.indexOf(next);
        if (ni < 0 || !isCont(next.ch)) { return; }
        const newEff = effStates(cells)[ni];
        const newHead = headOf(cells, ni);
        const same = ni > 0 && (isData(oldEff)
            ? (newHead === oldHead && newHead.ch === oldEff)
            : levelForm(newEff) === levelForm(oldEff));
        if (!same) {
            next.ch = levelForm(oldEff);
            if (isData(next.ch)) { next.data = headData; }
        }
    };
}

function pad(cells, to) {
    while (cells.length <= to) { cells.push({ ch: cells.length === 0 ? 'x' : '.', sub: false }); }
}

// 셀 [from..to] 를 상태 ch 로 칠한다. ch: 상태문자 | '.' (유지) | '|' (gap)
// 반환: 적용하지 못한 셀 수 (gap 전용)
export function paintCells(sig, from, to, ch) {
    let skipped = 0;
    editWave(sig, (cells) => {
        pad(cells, to);
        const restore = guard(cells, to + 1);
        if (ch === '|') {
            const eff = effStates(cells);
            for (let i = from; i <= to; i++) {
                const c = cells[i];
                if (i === 0) { skipped++; continue; }
                if (isCont(c.ch)) { c.ch = '|'; }
                else if (!isData(c.ch) && c.sub === cells[i - 1].sub && levelForm(eff[i - 1]) === levelForm(c.ch) && !'hlHL'.includes(c.ch)) { c.ch = '|'; }
                else { skipped++; }
            }
        } else if (ch === '.') {
            for (let i = from; i <= to; i++) {
                cells[i].ch = '.';
                delete cells[i].data;
                if (i > 0) { cells[i].sub = cells[i - 1].sub; }
            }
        } else {
            const old = cells[from];
            const fresh = { ch, sub: old.sub };
            if (isData(ch) && isData(old.ch)) { fresh.data = old.data; }
            cells[from] = fresh;
            for (let i = from + 1; i <= to; i++) {
                cells[i].ch = '.';
                cells[i].sub = fresh.sub;
                delete cells[i].data;
            }
        }
        restore();
    });
    return skipped;
}

export function toggleGap(sig, from, to) {
    const cells = parseWave(sig.wave);
    let all = true;
    for (let i = Math.max(1, from); i <= to; i++) { if (!cells[i] || cells[i].ch !== '|') { all = false; } }
    if (all && to >= 1) {
        editWave(sig, (cs) => { for (let i = Math.max(1, from); i <= to; i++) { cs[i].ch = '.'; } });
        return 0;
    }
    return paintCells(sig, from, to, '|');
}

function strInsert(s, at, n) {
    if (typeof s !== 'string' || at >= s.length) { return s; }
    return s.slice(0, at) + '.'.repeat(n) + s.slice(at);
}
function strDelete(s, from, n) {
    if (typeof s !== 'string' || from >= s.length) { return s; }
    return s.slice(0, from) + s.slice(from + n);
}

function cycleOf(sig, cellIdx, hscale) {
    const cells = parseWave(sig.wave);
    const lay = layoutCells(cells, sig.period, hscale);
    if (cellIdx < lay.cells.length) { return Math.round(lay.cells[cellIdx].b0 / lay.W); }
    return Math.round((lay.total + (cellIdx - lay.cells.length) * lay.W) / lay.W);
}

// at 위치 앞에 n 사이클 삽입 (node/over/under 도 함께 민다)
export function insertCells(sig, at, n) {
    if (!hasStringWave(sig)) { return; }
    const cyc = cycleOf(sig, at, 1);
    editWave(sig, (cells) => {
        if (at > cells.length) { pad(cells, at - 1); }
        const ins = [];
        if (at === 0 && cells.length) {
            const old = cells[0];
            ins.push({ ch: old.ch, sub: false, data: old.data });
            old.ch = '.'; delete old.data;
            for (let i = 1; i < n; i++) { ins.push({ ch: '.', sub: false }); }
        } else {
            const sub = !!(cells[at] && cells[at].sub && cells[at - 1] && cells[at - 1].sub);
            for (let i = 0; i < n; i++) { ins.push({ ch: cells.length ? '.' : (i ? '.' : 'x'), sub }); }
        }
        cells.splice(at, 0, ...ins);
    });
    for (const k of ['node', 'over', 'under']) {
        if (typeof sig[k] === 'string') { sig[k] = strInsert(sig[k], cyc, n); }
    }
}

export function deleteCells(sig, from, to) {
    if (typeof sig.wave !== 'string') { return; }
    const cyc = cycleOf(sig, from, 1);
    let n = 0;
    editWave(sig, (cells) => {
        to = Math.min(to, cells.length - 1);
        if (to < from) { return; }
        n = to - from + 1;
        const restore = guard(cells, to + 1);
        cells.splice(from, n);
        if (cells.length && isCont(cells[0].ch) && from === 0) { /* guard 가 처리 */ }
        restore();
        if (cells.length) { cells[0].sub = false; }
    });
    if (!n) { return; }
    for (const k of ['node', 'over', 'under']) {
        if (typeof sig[k] === 'string') {
            sig[k] = strDelete(sig[k], cyc, n);
            if (k === 'node') { sig[k] = sig[k].replace(/\.+$/, ''); }
            if (sig[k] === '') { delete sig[k]; }
        }
    }
}

// 선택 범위를 서브사이클(<...>)로 전환/해제
export function setSubCycle(sig, from, to, on) {
    editWave(sig, (cells) => {
        to = Math.min(to, cells.length - 1);
        from = Math.max(from, 1);
        if (to < from) { return; }
        const eff = effStates(cells);
        const explicit = (i) => {
            const c = cells[i];
            if (c && isCont(c.ch)) {
                const head = headOf(cells, i);
                c.ch = levelForm(eff[i]);
                if (isData(c.ch)) { c.data = head.data; }
            }
        };
        if (cells[from].sub !== on) { explicit(from); }
        if (cells[to + 1] && cells[to + 1].sub !== on) { explicit(to + 1); }
        for (let i = from; i <= to; i++) { cells[i].sub = on; }
    });
}

// 셀 복사: 첫 셀은 실효 상태로 명시화
export function copyCells(sig, from, to) {
    const cells = parseWave(sig.wave);
    const data = getDataArr(sig);
    let k = 0;
    for (const c of cells) { if (isData(c.ch)) { c.data = data[k++]; } }
    const eff = effStates(cells);
    const out = [];
    for (let i = from; i <= to; i++) {
        const c = cells[i] ? { ...cells[i] } : { ch: '.', sub: false };
        if (i === from && isCont(c.ch)) {
            c.ch = cells[i] ? levelForm(eff[i]) : (cells.length ? levelForm(eff[cells.length - 1]) : 'x');
            if (isData(c.ch) && cells[i]) { c.data = headOf(cells, i).data; }
        }
        c.sub = false;
        out.push(c);
    }
    return out;
}

export function pasteCells(sig, at, clip) {
    editWave(sig, (cells) => {
        const to = at + clip.length - 1;
        pad(cells, to);
        const restore = guard(cells, to + 1);
        clip.forEach((c, i) => { cells[at + i] = { ch: c.ch, sub: cells[at + i].sub, data: c.data }; });
        restore();
    });
}

// 셀 인덱스에 해당하는 data 슬롯 (없으면 -1)
export function dataIndexOfCell(sig, cellIdx) {
    const cells = parseWave(sig.wave);
    if (!cells[cellIdx]) { return -1; }
    let h = cellIdx;
    while (h > 0 && isCont(cells[h].ch)) { h--; }
    if (!isData(cells[h].ch)) { return -1; }
    let k = -1;
    for (let i = 0; i <= h; i++) { if (isData(cells[i].ch)) { k++; } }
    return k;
}

export function setDataAt(sig, k, text) {
    const arr = getDataArr(sig);
    const wasString = typeof sig.data === 'string';
    while (arr.length <= k) { arr.push(''); }
    arr[k] = text;
    while (arr.length && arr[arr.length - 1] === '') { arr.pop(); }
    setDataArr(sig, arr, wasString);
}

// ───────────────────────── node ─────────────────────────

export function getNode(sig, pos) {
    const s = typeof sig.node === 'string' ? sig.node : '';
    const ch = s[pos];
    return ch && ch !== '.' ? ch : null;
}

export function setNode(sig, pos, ch) {
    let s = typeof sig.node === 'string' ? sig.node : '';
    while (s.length <= pos) { s += '.'; }
    s = s.slice(0, pos) + (ch || '.') + s.slice(pos + 1);
    s = s.replace(/\.+$/, '');
    if (s) { sig.node = s; } else { delete sig.node; }
}

export function usedNodeNames(doc) {
    const used = new Set();
    for (const l of flatten(doc).lanes) {
        if (typeof l.sig.node === 'string') { for (const ch of l.sig.node) { if (ch !== '.') { used.add(ch); } } }
    }
    return used;
}

export function freeNodeName(doc, visible) {
    const used = usedNodeNames(doc);
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const upper = lower.toUpperCase();
    const pool = (visible ? lower : upper) + (visible ? '' : '0123456789') + 'αβγδεζηθικλμνξπρστυφχψω';
    for (const ch of pool) { if (!used.has(ch)) { return ch; } }
    for (let c = 0x100; c < 0x2000; c++) {
        const ch = String.fromCharCode(c);
        if (!used.has(ch) && (visible ? ch === ch.toLowerCase() : ch !== ch.toLowerCase())) { return ch; }
    }
    return null;
}

// ───────────────────────── edge ─────────────────────────

export function parseEdge(str) {
    const s = String(str);
    const words = s.trim().split(/\s+/);
    const w = words[0] || '';
    return {
        from: w.substr(0, 1),
        to: w.substr(-1, 1),
        shape: w.slice(1, -1),
        label: s.substring(w.length).substring(1)
    };
}

export function formatEdge(e) {
    return e.from + e.shape + e.to + (e.label ? ' ' + e.label : '');
}

export function removeNodeEverywhere(doc, name) {
    for (const l of flatten(doc).lanes) {
        if (typeof l.sig.node === 'string' && l.sig.node.includes(name)) {
            const s = l.sig.node.split(name).join('.').replace(/\.+$/, '');
            if (s) { l.sig.node = s; } else { delete l.sig.node; }
        }
    }
    if (Array.isArray(doc.edge)) {
        doc.edge = doc.edge.filter((e) => { const p = parseEdge(e); return p.from !== name && p.to !== name; });
        if (!doc.edge.length) { delete doc.edge; }
    }
}

export function renameNode(doc, oldName, newName) {
    for (const l of flatten(doc).lanes) {
        if (typeof l.sig.node === 'string') { l.sig.node = l.sig.node.split(oldName).join(newName); }
    }
    if (Array.isArray(doc.edge)) {
        doc.edge = doc.edge.map((e) => {
            const p = parseEdge(e);
            if (p.from === oldName) { p.from = newName; }
            if (p.to === oldName) { p.to = newName; }
            return formatEdge(p);
        });
    }
}

// ───────────────────────── over / under ─────────────────────────

// '.1..0.2.' → [{start:1,end:4,color:'1'},{start:6,end:8,color:'2'}]
export function parseRuns(str) {
    const runs = [];
    let cur = null;
    const arr = String(str || '').split('');
    arr.forEach((ch, i) => {
        if (ch === '.') { return; }
        if (cur) { cur.end = i; runs.push(cur); cur = null; }
        if (ch !== '0') { cur = { start: i, end: null, color: ch }; }
    });
    if (cur) { cur.end = arr.length; cur.open = true; runs.push(cur); }
    return runs.filter((r) => r.end > r.start);
}

export function serializeRuns(runs) {
    runs = runs.slice().sort((a, b) => a.start - b.start);
    let len = 0;
    for (const r of runs) { len = Math.max(len, r.open ? r.end : r.end + 1); }
    const arr = new Array(len).fill('.');
    for (const r of runs) { if (!r.open && arr[r.end] === '.') { arr[r.end] = '0'; } }
    for (const r of runs) { arr[r.start] = r.color; }
    return arr.join('');
}

// [a,b) 구간에 color 선을 긋는다. color 가 null 이면 지운다.
export function paintRun(sig, key, a, b, color) {
    if (a > b) { [a, b] = [b, a]; }
    if (a === b) { return; }
    const out = [];
    for (const r of parseRuns(sig[key])) {
        if (r.end <= a || r.start >= b) { out.push(r); continue; }
        if (r.start < a) { out.push({ start: r.start, end: a, color: r.color }); }
        if (r.end > b) { out.push({ start: b, end: r.end, color: r.color, open: r.open }); }
    }
    if (color) { out.push({ start: a, end: b, color: String(color) }); }
    const s = serializeRuns(out);
    if (s) { sig[key] = s; } else { delete sig[key]; }
}

// ───────────────────────── gaps (세로 마커) ─────────────────────────

export function getGapTokens(doc) {
    return typeof doc.gaps === 'string' && doc.gaps.trim() ? doc.gaps.trim().split(/\s+/) : [];
}

export function setGapToken(doc, col, tok) {
    const t = getGapTokens(doc);
    while (t.length <= col) { t.push('.'); }
    t[col] = tok || '.';
    while (t.length && t[t.length - 1] === '.') { t.pop(); }
    if (t.length) { doc.gaps = t.join(' '); } else { delete doc.gaps; }
}

// ───────────────────────── 신호 트리 ─────────────────────────

// WaveDrom rec() 과 동일한 순회. lanes: 평탄화된 레인, groups: 그룹(대괄호) 정보
export function flatten(doc) {
    const lanes = [];
    const groups = [];
    const walk = (arr, x, depth) => {
        const named = typeof arr[0] === 'string' || typeof arr[0] === 'number';
        x += named ? 25 : 10;
        for (let i = 0; i < arr.length; i++) {
            const it = arr[i];
            if (Array.isArray(it)) {
                const first = lanes.length;
                const g = { arr: it, parent: arr, index: i, first, depth };
                const gx = walk(it, x, depth + 1);
                g.count = lanes.length - first;
                g.x = gx;
                g.name = (typeof it[0] === 'string' || typeof it[0] === 'number') ? it[0] : undefined;
                groups.push(g);
            } else if (isLane(it)) {
                lanes.push({ sig: it, parent: arr, index: i, depth, x });
            }
        }
        return x;
    };
    if (Array.isArray(doc.signal)) { walk(doc.signal, 0, 0); }
    return { lanes, groups };
}

export const isSpacer = (sig) => Object.keys(sig).length === 0;

export function insertLane(doc, refSig, where, sig) {
    if (!Array.isArray(doc.signal)) { doc.signal = []; }
    const f = flatten(doc);
    const ref = f.lanes.find((l) => l.sig === refSig);
    if (!ref) { doc.signal.push(sig); return; }
    ref.parent.splice(ref.index + (where === 'after' ? 1 : 0), 0, sig);
}

function pruneEmptyGroups(arr) {
    for (let i = arr.length - 1; i >= 0; i--) {
        if (Array.isArray(arr[i])) {
            pruneEmptyGroups(arr[i]);
            if (!arr[i].some((x) => typeof x === 'object' && x !== null)) { arr.splice(i, 1); }
        }
    }
}

export function removeLanes(doc, sigs) {
    const set = new Set(sigs);
    const walk = (arr) => {
        for (let i = arr.length - 1; i >= 0; i--) {
            if (Array.isArray(arr[i])) { walk(arr[i]); }
            else if (set.has(arr[i])) { arr.splice(i, 1); }
        }
    };
    walk(doc.signal);
    pruneEmptyGroups(doc.signal);
}

// sigs 를 refSig 앞/뒤로 옮긴다 (refSig 의 그룹에 편입)
export function moveLanes(doc, sigs, refSig, where) {
    const set = new Set(sigs);
    if (set.has(refSig)) {
        // 기준이 선택에 포함되면 선택되지 않은 가장 가까운 이웃을 기준으로 삼는다
        const f = flatten(doc).lanes.map((l) => l.sig);
        let i = f.indexOf(refSig);
        if (where === 'after') {
            while (i < f.length && set.has(f[i])) { i++; }
            if (i >= f.length) { i = f.indexOf(refSig); while (i >= 0 && set.has(f[i])) { i--; } if (i < 0) { return; } where = 'after'; }
            else { where = 'before'; }
        } else {
            while (i >= 0 && set.has(f[i])) { i--; }
            if (i < 0) { i = f.indexOf(refSig); while (i < f.length && set.has(f[i])) { i++; } if (i >= f.length) { return; } where = 'before'; }
            else { where = 'after'; }
        }
        refSig = f[i];
    }
    const ordered = flatten(doc).lanes.map((l) => l.sig).filter((s) => set.has(s));
    const walk = (arr) => {
        for (let i = arr.length - 1; i >= 0; i--) {
            if (Array.isArray(arr[i])) { walk(arr[i]); }
            else if (set.has(arr[i])) { arr.splice(i, 1); }
        }
    };
    walk(doc.signal);
    const ref = flatten(doc).lanes.find((l) => l.sig === refSig);
    if (ref) { ref.parent.splice(ref.index + (where === 'after' ? 1 : 0), 0, ...ordered); }
    else { doc.signal.push(...ordered); }
    pruneEmptyGroups(doc.signal);
}

function containsAny(item, set) {
    if (Array.isArray(item)) { return item.some((x) => containsAny(x, set)); }
    return set.has(item);
}

// 선택된 레인을 포함하는 가장 깊은 공통 배열과 그 안의 항목들
function commonItems(doc, sigs) {
    const set = new Set(sigs);
    let arr = doc.signal;
    for (;;) {
        const hit = arr.filter((x) => typeof x === 'object' && x !== null && containsAny(x, set));
        if (hit.length === 1 && Array.isArray(hit[0])) { arr = hit[0]; continue; }
        return { arr, items: hit };
    }
}

export function groupLanes(doc, sigs, name) {
    if (!sigs.length) { return null; }
    const { arr, items } = commonItems(doc, sigs);
    if (!items.length) { return null; }
    const at = arr.indexOf(items[0]);
    const g = [name === undefined ? 'Group' : name, ...items];
    for (const it of items) { arr.splice(arr.indexOf(it), 1); }
    arr.splice(at, 0, g);
    return g;
}

export function ungroup(doc, groupArr) {
    const find = (arr) => {
        const i = arr.indexOf(groupArr);
        if (i >= 0) { return { arr, i }; }
        for (const x of arr) { if (Array.isArray(x)) { const r = find(x); if (r) { return r; } } }
        return null;
    };
    const r = find(doc.signal);
    if (!r) { return false; }
    const kids = groupArr.filter((x) => typeof x === 'object' && x !== null);
    r.arr.splice(r.i, 1, ...kids);
    return true;
}

export function innermostGroupOf(doc, sig) {
    const l = flatten(doc).lanes.find((x) => x.sig === sig);
    return l && l.parent !== doc.signal ? l.parent : null;
}

export function setGroupName(groupArr, name) {
    const named = typeof groupArr[0] === 'string' || typeof groupArr[0] === 'number';
    if (name === '' || name === undefined || name === null) { if (named) { groupArr.shift(); } }
    else if (named) { groupArr[0] = name; }
    else { groupArr.unshift(name); }
}

// ───────────────────────── 문서 ─────────────────────────

export function newDoc() {
    return {
        signal: [
            { name: 'clk', wave: 'p.......' },
            { name: 'data', wave: 'x.......' }
        ]
    };
}

export function validateDoc(obj) {
    if (Object.prototype.toString.call(obj) !== '[object Object]') { return '최상위는 객체여야 합니다: { signal: [...] }'; }
    if (!Array.isArray(obj.signal)) { return '"signal" 배열이 필요합니다: { signal: [...] }'; }
    return null;
}

// 빈 컨테이너 정리 (head:{} 등)
export function tidy(doc) {
    for (const k of ['head', 'foot', 'config']) {
        if (isLane(doc[k]) && Object.keys(doc[k]).length === 0) { delete doc[k]; }
    }
    if (Array.isArray(doc.edge) && !doc.edge.length) { delete doc.edge; }
    return doc;
}

export function maxCycles(doc, hscale) {
    let m = 0;
    for (const l of flatten(doc).lanes) {
        if (typeof l.sig.wave === 'string') {
            const lay = layoutCells(parseWave(l.sig.wave), l.sig.period, hscale);
            m = Math.max(m, lay.total / (2 * hscale));
        }
    }
    return m;
}
