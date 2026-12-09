// 구간별(piece-wise, pw) 파형의 경로 모델.
// WaveDrom 은 pw 의 d(SVG path 문법)에서 m l t h v q a 만 크기를 맞춰 주므로 그림 편집은
// 직선 / 계단 / 2차 곡선만 다룬다. 좌표: x = 사이클, y = 0(low) ~ 1(high).
//
// 모델: [ [ {x, y, k, cx, cy}, ... ], ... ]   (선 여러 개, 선마다 점 목록)
//   k (점으로 들어오는 구간 모양): 'L' 직선 · 'S' 계단(수평 → 수직) · 'Q' 곡선(조절점 cx, cy)
//   각 선의 첫 점은 시작점이라 k 를 쓰지 않는다.

const ARGS = { m: 2, l: 2, h: 1, v: 1, q: 4, t: 2 };
export const round = (n) => { const r = Math.round(n * 10000) / 10000; return Object.is(r, -0) ? 0 : r; };
const same = (a, b) => Math.abs(a - b) < 1e-9;

export function pwText(d) {
    if (Array.isArray(d)) { return d.join(' '); }
    return d === undefined || d === null ? '' : String(d);
}

// 경로 텍스트 → 모델. 그림으로 표현할 수 없는 명령이 있으면 { ok: false, reason }.
export function parsePw(d) {
    const src = pwText(d).trim();
    if (!src) { return { ok: true, paths: [] }; }
    const tokens = src.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
    if (tokens.join('') !== src.replace(/[\s,]+/g, '')) { return { ok: false, reason: '해석할 수 없는 문자가 있습니다' }; }
    const paths = [];
    let cur = null;
    let x = 0, y = 0;
    let i = 0;
    let cmd = null;
    let prevQ = null; // 직전 곡선의 조절점 (t 명령용)
    let prevH = false; // 직전 명령이 수평선(h)인가 → 바로 뒤의 v 와 합쳐 계단으로
    const need = (n) => {
        const a = [];
        for (let k = 0; k < n; k++) {
            const t = tokens[i + k];
            if (t === undefined || /^[a-zA-Z]$/.test(t)) { return null; }
            a.push(Number(t));
        }
        i += n;
        return a;
    };
    while (i < tokens.length) {
        if (/^[a-zA-Z]$/.test(tokens[i])) {
            cmd = tokens[i++];
            const lc = cmd.toLowerCase();
            if (!(lc in ARGS)) {
                return { ok: false, reason: (lc === 'a' ? '호(a)' : lc === 'z' ? '닫기(z)' : '"' + cmd + '"') + ' 명령은 그림으로 편집할 수 없습니다' };
            }
        } else if (cmd === null) { return { ok: false, reason: '명령 없이 숫자로 시작합니다' }; }
        const lc = cmd.toLowerCase();
        const rel = cmd === lc;
        const a = need(ARGS[lc]);
        if (!a) { return { ok: false, reason: '"' + cmd + '" 명령의 숫자가 모자랍니다' }; }
        if (lc !== 'm' && !cur) { cur = [{ x, y }]; paths.push(cur); }
        let wasH = false;
        let q = null;
        if (lc === 'm') {
            x = rel ? x + a[0] : a[0]; y = rel ? y + a[1] : a[1];
            cur = [{ x, y }]; paths.push(cur);
            cmd = rel ? 'l' : 'L'; // 이어지는 좌표쌍은 직선
        } else if (lc === 'l') {
            x = rel ? x + a[0] : a[0]; y = rel ? y + a[1] : a[1];
            cur.push({ x, y, k: 'L' });
        } else if (lc === 'h') {
            x = rel ? x + a[0] : a[0];
            cur.push({ x, y, k: 'L' });
            wasH = true;
        } else if (lc === 'v') {
            y = rel ? y + a[0] : a[0];
            const last = cur[cur.length - 1];
            if (prevH && cur.length > 1 && !same(last.y, y) && !same(last.x, cur[cur.length - 2].x)) { last.y = y; last.k = 'S'; }
            else { cur.push({ x, y, k: 'L' }); }
        } else if (lc === 'q') {
            const cx = rel ? x + a[0] : a[0], cy = rel ? y + a[1] : a[1];
            x = rel ? x + a[2] : a[2]; y = rel ? y + a[3] : a[3];
            cur.push({ x, y, k: 'Q', cx, cy });
            q = { x: cx, y: cy };
        } else if (lc === 't') {
            const cx = prevQ ? 2 * x - prevQ.x : x, cy = prevQ ? 2 * y - prevQ.y : y;
            x = rel ? x + a[0] : a[0]; y = rel ? y + a[1] : a[1];
            cur.push({ x, y, k: 'Q', cx, cy });
            q = { x: cx, y: cy };
        }
        prevH = wasH;
        prevQ = q;
    }
    for (const p of paths) { for (const pt of p) { for (const key of ['x', 'y', 'cx', 'cy']) { if (key in pt) { pt[key] = round(pt[key]); } } } }
    return { ok: true, paths };
}

// 모델 → 경로 텍스트 (절대 좌표). 점이 하나뿐인 선은 그릴 것이 없으므로 내보내지 않는다.
export function serializePw(paths) {
    const out = [];
    const n = (v) => String(round(v));
    for (const p of paths) {
        if (p.length < 2) { continue; }
        out.push('M', n(p[0].x), n(p[0].y));
        for (let i = 1; i < p.length; i++) {
            const a = p[i - 1], b = p[i];
            const dx = !same(a.x, b.x), dy = !same(a.y, b.y);
            if (b.k === 'Q') { out.push('Q', n(b.cx), n(b.cy), n(b.x), n(b.y)); }
            else if (b.k === 'S' && dx && dy) { out.push('H', n(b.x), 'V', n(b.y)); }
            else if (dx && !dy) { out.push('H', n(b.x)); }
            else if (dy && !dx) { out.push('V', n(b.y)); }
            else if (dx && dy) { out.push('L', n(b.x), n(b.y)); }
        }
    }
    return out.join(' ');
}

// 화면용 SVG path 조각 (한 구간). fx, fy: 모델 좌표 → 화면 좌표
export function segPath(a, b, fx, fy) {
    const m = 'M' + fx(a.x) + ' ' + fy(a.y);
    if (b.k === 'Q') { return m + 'Q' + fx(b.cx) + ' ' + fy(b.cy) + ' ' + fx(b.x) + ' ' + fy(b.y); }
    if (b.k === 'S') { return m + 'H' + fx(b.x) + 'V' + fy(b.y); }
    return m + 'L' + fx(b.x) + ' ' + fy(b.y);
}

export const defaultControl = (a, b) => ({ cx: round((a.x + b.x) / 2), cy: a.y });

export function setKind(path, i, k) {
    if (i < 1 || i >= path.length) { return; }
    const b = path[i];
    b.k = k;
    if (k === 'Q') { if (b.cx === undefined) { Object.assign(b, defaultControl(path[i - 1], b)); } }
    else { delete b.cx; delete b.cy; }
}

export function maxX(paths) {
    let m = 0;
    for (const p of paths) { for (const pt of p) { m = Math.max(m, pt.x, pt.cx === undefined ? 0 : pt.cx); } }
    return m;
}

export const PRESETS = [
    ['sine', '사인파'], ['triangle', '삼각파'], ['saw', '톱니파'], ['pulse', '펄스'], ['rcUp', 'RC 충전'], ['rcDown', 'RC 방전']
];

// 프리셋 파형: period(사이클) 길이의 한 주기를 repeat 번 반복한 선 하나
export function preset(kind, period, repeat) {
    const P = period > 0 ? period : 2;
    const N = Math.max(1, Math.round(repeat) || 1);
    const pts = [];
    const add = (x, y, k, cx, cy) => {
        const pt = { x: round(x), y: round(y) };
        if (k) { pt.k = k; }
        if (k === 'Q') { pt.cx = round(cx); pt.cy = round(cy); }
        pts.push(pt);
    };
    const t = P / (2 * Math.PI); // 사인파 0.5 지점의 접선이 꼭대기 높이에 닿는 거리
    add(0, kind === 'sine' ? 0.5 : kind === 'rcDown' ? 1 : 0);
    for (let r = 0; r < N; r++) {
        const o = r * P;
        switch (kind) {
        case 'sine':
            add(o + P / 4, 1, 'Q', o + t, 1);
            add(o + P / 2, 0.5, 'Q', o + P / 2 - t, 1);
            add(o + 3 * P / 4, 0, 'Q', o + P / 2 + t, 0);
            add(o + P, 0.5, 'Q', o + P - t, 0);
            break;
        case 'triangle': add(o + P / 2, 1, 'L'); add(o + P, 0, 'L'); break;
        case 'saw': add(o + P, 1, 'L'); add(o + P, 0, 'L'); break;
        case 'pulse': add(o + P / 2, 1, 'S'); add(o + P, 0, 'S'); break;
        case 'rcUp':
            add(o + P, 1, 'Q', o + P / 4, 1);
            if (r < N - 1) { add(o + P, 0, 'L'); }
            break;
        case 'rcDown':
            add(o + P, 0, 'Q', o + P / 4, 0);
            if (r < N - 1) { add(o + P, 1, 'L'); }
            break;
        default: break;
        }
    }
    return [pts];
}
