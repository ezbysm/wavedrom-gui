// 이미지 내보내기: 옵션 정규화, SVG 에 배경·여백 넣기, PNG/JPEG 로 래스터화
export const EXPORT_DEFAULTS = {
    format: 'png',     // 내보내기 창의 형식: png | jpeg | svg
    scale: 200,        // 배율(%). 100 = 화면의 100% 크기
    bg: 'auto',        // auto(스킨에 맞춤) | transparent | white | custom
    bgColor: '#ffffff',
    padding: 0,        // 바깥 여백 (100% 기준 px)
    quality: 92,       // JPEG 품질
    svgStyled: false   // SVG 에도 배경·여백을 넣을지
};
export const MAX_SIDE = 16384;      // 브라우저 캔버스 한계
export const MAX_AREA = 120e6;

export function normalizeExport(o) {
    const r = Object.assign({}, EXPORT_DEFAULTS, o || {});
    if (!['png', 'jpeg', 'svg'].includes(r.format)) { r.format = 'png'; }
    if (!['auto', 'transparent', 'white', 'custom'].includes(r.bg)) { r.bg = 'auto'; }
    if (!/^#[0-9a-fA-F]{6}$/.test(r.bgColor)) { r.bgColor = '#ffffff'; }
    r.scale = Math.round(Number(r.scale)); if (!isFinite(r.scale) || r.scale < 100) { r.scale = 100; }
    r.padding = Math.round(Number(r.padding)); if (!isFinite(r.padding) || r.padding < 0) { r.padding = 0; } if (r.padding > 500) { r.padding = 500; }
    r.quality = Math.round(Number(r.quality)); if (!isFinite(r.quality)) { r.quality = 92; } r.quality = Math.max(10, Math.min(100, r.quality));
    r.svgStyled = !!r.svgStyled;
    return r;
}

// 실제 배경색. null = 투명. JPEG 는 투명을 담을 수 없으므로 항상 색이 있다.
// skinBg: WaveDrom 이 그 스킨에 넣는 배경색 (skinBackground 로 얻는다)
export function backgroundOf(o, skinBg, format) {
    const auto = skinBg || '#ffffff';
    if (o.bg === 'white') { return '#ffffff'; }
    if (o.bg === 'custom') { return o.bgColor; }
    if (o.bg === 'transparent') { return format === 'jpeg' ? auto : null; }
    return auto;
}

// 배율을 캔버스 한계 안으로 줄인다. { scale, w, h, limited }
export function outputSize(w, h, o) {
    const bw = w + 2 * o.padding, bh = h + 2 * o.padding;
    let s = o.scale / 100;
    const max = Math.min(MAX_SIDE / bw, MAX_SIDE / bh, Math.sqrt(MAX_AREA / (bw * bh)));
    const limited = s > max;
    if (limited) { s = Math.max(1, Math.floor(max * 100) / 100); }
    return { scale: Math.round(s * 100), w: Math.ceil(bw * s), h: Math.ceil(bh * s), baseW: bw, baseH: bh, limited };
}

// WaveDrom 은 SVG 맨 앞에 그림 전체를 덮는 배경 사각형(스킨 배경색)을 항상 넣는다.
const BG_RECT = /<rect width="[\d.]+" height="[\d.]+" style="stroke:none;fill:([^";]*)"\s*(?:\/>|><\/rect>)/;
export function skinBackground(svg) { const m = BG_RECT.exec(svg); return m ? m[1] : null; }
export function stripBackground(svg) { return svg.replace(BG_RECT, ''); }

// WaveDrom 의 배경 사각형을 떼어 내고, 여백과 지정한 배경을 넣는다 (bg = null 이면 투명)
export function styleSVG(svg, w, h, padding, bg) {
    svg = stripBackground(svg);
    if (!padding && !bg) { return svg; }
    const p = padding || 0;
    const W = w + 2 * p, H = h + 2 * p;
    const m = /<svg\b[^>]*>/.exec(svg);
    if (!m) { return svg; }
    let tag = m[0];
    const set = (name, value) => {
        const re = new RegExp('\\s' + name + '="[^"]*"');
        tag = re.test(tag) ? tag.replace(re, ' ' + name + '="' + value + '"') : tag.replace(/>$/, ' ' + name + '="' + value + '">');
    };
    set('width', W); set('height', H); set('viewBox', -p + ' ' + -p + ' ' + W + ' ' + H);
    const rect = bg ? '<rect x="' + -p + '" y="' + -p + '" width="' + W + '" height="' + H + '" fill="' + bg + '"/>' : '';
    return svg.slice(0, m.index) + tag + rect + svg.slice(m.index + m[0].length);
}

// SVG → PNG/JPEG. 결과: { base64, mime, w, h }
export async function rasterize(svg, w, h, o, format) {
    const size = outputSize(w, h, o);
    const bg = backgroundOf(o, skinBackground(svg), format);
    const src = styleSVG(svg, w, h, o.padding, null); // 배경은 캔버스에 직접 칠한다
    const img = new Image();
    await new Promise((res, rej) => {
        img.onload = res; img.onerror = () => rej(new Error('SVG 이미지를 만들 수 없습니다'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
    });
    const cv = document.createElement('canvas');
    cv.width = size.w; cv.height = size.h;
    const ctx = cv.getContext('2d');
    if (!ctx) { throw new Error('이미지가 너무 큽니다'); }
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const url = cv.toDataURL(mime, o.quality / 100);
    if (!url.startsWith('data:' + mime)) { throw new Error('이미지가 너무 큽니다'); }
    return { base64: url.split(',')[1], mime, w: size.w, h: size.h, canvas: cv };
}
