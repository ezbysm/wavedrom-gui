// WaveJSON 코드 생성기 — 여러 가지 코드 스타일 지원
// format : 'wavejson' (키 따옴표 없음, JS 리터럴) | 'json' (표준 JSON)
// quote  : 'single' | 'double'  (wavejson 에서만 의미 있음)
// indent : 숫자(공백 수) | 'tab'
// layout : 'compact' (신호 한 줄에 하나) | 'expanded' (모두 펼침) | 'minified' (한 줄)
// align  : compact 에서 같은 그룹의 신호 키 열 맞춤
// sortKeys : 키 순서를 표준 순서로 정리

export const DEFAULT_STYLE = { format: 'wavejson', quote: 'single', indent: 2, layout: 'compact', align: true, sortKeys: true };

const LANE_ORDER = ['name', 'wave', 'data', 'node', 'period', 'phase', 'over', 'under'];
const TOP_ORDER = ['signal', 'edge', 'gaps', 'head', 'foot', 'config'];
const HF_ORDER = ['text', 'tick', 'tock', 'every'];
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

function sortedKeys(obj, order, on) {
    const keys = Object.keys(obj);
    if (!on) { return keys; }
    const rank = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
    return keys.map((k, i) => [k, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
}

export function stringify(doc, style) {
    const st = Object.assign({}, DEFAULT_STYLE, style);
    const json = st.format === 'json';
    const q = json || st.quote === 'double' ? '"' : '\'';
    const ind = st.indent === 'tab' ? '\t' : ' '.repeat(Number(st.indent) || 2);

    const str = (s) => {
        if (q === '"') { return JSON.stringify(s); }
        const body = JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, '\\\'');
        return '\'' + body + '\'';
    };
    const key = (k) => (json || !IDENT.test(k) ? str(k) : k);
    const prim = (v) => {
        if (typeof v === 'string') { return str(v); }
        if (typeof v === 'number') { return isFinite(v) ? String(v) : 'null'; }
        if (typeof v === 'boolean') { return String(v); }
        return 'null';
    };
    const orderFor = (ctx) => (ctx === 'lane' ? LANE_ORDER : ctx === 'top' ? TOP_ORDER : ctx === 'hf' ? HF_ORDER : []);
    const childCtx = (ctx, k) => (ctx === 'top' ? (k === 'signal' ? 'signals' : (k === 'head' || k === 'foot') ? 'hf' : '') : '');

    // 한 줄 표현
    const inline = (v, ctx, sp) => {
        if (Array.isArray(v)) {
            return '[' + v.map((x) => inline(x, ctx === 'signals' ? 'signals' : '', sp)).join(',' + sp) + ']';
        }
        if (isObj(v)) {
            const c = ctx === 'signals' ? 'lane' : ctx;
            const keys = sortedKeys(v, orderFor(c), st.sortKeys);
            if (!keys.length) { return '{}'; }
            const pad = sp && !json ? ' ' : '';
            return '{' + pad + keys.map((k) => key(k) + ':' + sp + inline(v[k], childCtx(c, k), sp)).join(',' + sp) + pad + '}';
        }
        return prim(v);
    };

    if (st.layout === 'minified') { return inline(doc, 'top', ''); }

    const expanded = (v, ctx, level) => {
        const pre = ind.repeat(level);
        const pre1 = ind.repeat(level + 1);
        if (Array.isArray(v)) {
            if (!v.length) { return '[]'; }
            return '[\n' + v.map((x) => pre1 + expanded(x, ctx === 'signals' ? 'signals' : '', level + 1)).join(',\n') + '\n' + pre + ']';
        }
        if (isObj(v)) {
            const c = ctx === 'signals' ? 'lane' : ctx;
            const keys = sortedKeys(v, orderFor(c), st.sortKeys);
            if (!keys.length) { return '{}'; }
            return '{\n' + keys.map((k) => pre1 + key(k) + ': ' + expanded(v[k], childCtx(c, k), level + 1)).join(',\n') + '\n' + pre + '}';
        }
        return prim(v);
    };

    if (st.layout === 'expanded') { return expanded(doc, 'top', 0); }

    // compact
    const WIDTH = 100;
    const laneLine = (sig, nameW) => {
        const keys = sortedKeys(sig, LANE_ORDER, st.sortKeys);
        if (!keys.length) { return '{}'; }
        const parts = keys.map((k) => key(k) + ': ' + inline(sig[k], '', ' '));
        if (st.align && nameW && keys[0] === 'name' && keys.length > 1) {
            parts[0] = (parts[0] + ',').padEnd(nameW + 1);
            return '{ ' + parts[0] + ' ' + parts.slice(1).join(', ') + ' }';
        }
        return '{ ' + parts.join(', ') + ' }';
    };
    const sigArray = (arr, level, isGroup) => {
        const pre = ind.repeat(level);
        const pre1 = ind.repeat(level + 1);
        let nameW = 0;
        if (st.align) {
            for (const x of arr) {
                if (isObj(x)) {
                    const keys = sortedKeys(x, LANE_ORDER, st.sortKeys);
                    if (keys[0] === 'name' && keys.length > 1) {
                        nameW = Math.max(nameW, (key('name') + ': ' + inline(x.name, '', ' ')).length);
                    }
                }
            }
        }
        const items = [];
        let head = '[';
        arr.forEach((x, i) => {
            if (isGroup && i === 0 && !Array.isArray(x) && !isObj(x)) { head = '[' + prim(x) + (arr.length > 1 ? ',' : ''); return; }
            if (Array.isArray(x)) { items.push(pre1 + sigArray(x, level + 1, true)); }
            else if (isObj(x)) { items.push(pre1 + laneLine(x, nameW)); }
            else { items.push(pre1 + prim(x)); }
        });
        if (!items.length) { return head === '[' ? '[]' : head.replace(/,$/, '') + ']'; }
        return head + '\n' + items.join(',\n') + '\n' + pre + ']';
    };
    const generic = (v, ctx, level, used) => {
        const one = inline(v, ctx, ' ');
        if (!(Array.isArray(v) || isObj(v)) || one.length + used <= WIDTH) { return one; }
        const pre = ind.repeat(level);
        const pre1 = ind.repeat(level + 1);
        if (Array.isArray(v)) {
            return '[\n' + v.map((x) => pre1 + generic(x, '', level + 1, pre1.length)).join(',\n') + '\n' + pre + ']';
        }
        const keys = sortedKeys(v, orderFor(ctx), st.sortKeys);
        return '{\n' + keys.map((k) => {
            const kk = pre1 + key(k) + ': ';
            return kk + generic(v[k], childCtx(ctx, k), level + 1, kk.length);
        }).join(',\n') + '\n' + pre + '}';
    };

    const keys = sortedKeys(doc, TOP_ORDER, st.sortKeys);
    if (!keys.length) { return '{}'; }
    const lines = keys.map((k) => {
        const kk = ind + key(k) + ': ';
        if (k === 'signal' && Array.isArray(doc[k])) { return kk + sigArray(doc[k], 1, false); }
        return kk + generic(doc[k], childCtx('top', k), 1, kk.length);
    });
    return '{\n' + lines.join(',\n') + '\n}';
}

// 간단한 구문 강조 (HTML 문자열 반환)
export function highlight(code) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const re = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')(\s*:)?|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_$][A-Za-z0-9_$]*)(\s*:)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(code))) {
        out += esc(code.slice(last, m.index));
        if (m[1]) { out += m[2] ? '<span class="t-key">' + esc(m[1]) + '</span>' + m[2] : '<span class="t-str">' + esc(m[1]) + '</span>'; }
        else if (m[3]) { out += '<span class="t-com">' + esc(m[3]) + '</span>'; }
        else if (m[4]) { out += '<span class="t-lit">' + m[4] + '</span>'; }
        else if (m[5]) { out += '<span class="t-num">' + m[5] + '</span>'; }
        else if (m[6]) { out += '<span class="t-key">' + m[6] + '</span>' + m[7]; }
        last = re.lastIndex;
    }
    return out + esc(code.slice(last));
}
