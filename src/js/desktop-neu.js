// Neutralinojs(Windows 단일 실행 파일) 용 데스크톱 어댑터.
// Electron preload 가 제공하는 window.desktop 과 같은 인터페이스를 만든다.

const FILTERS = [
    { name: 'WaveJSON', extensions: ['json', 'json5', 'drom', 'wavedrom', 'js', 'txt'] },
    { name: '모든 파일', extensions: ['*'] }
];
const baseName = (p) => String(p).replace(/\\/g, '/').split('/').pop();
const b64ToBuffer = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

export async function createNeuDesktop() {
    const N = window.Neutralino;
    N.init();
    const sep = window.NL_OS === 'Windows' ? '\\' : '/';
    const dir = (await N.os.getPath('data')) + sep + 'WaveDromGUI';
    const settingsFile = dir + sep + 'settings.json';
    try { await N.filesystem.createDirectory(dir); } catch (e) { /* 이미 있음 */ }
    let store = {};
    try { store = JSON.parse(await N.filesystem.readFile(settingsFile)) || {}; } catch (e) { store = {}; }

    let timer = null;
    let dirty = false;
    const flushNow = async () => {
        clearTimeout(timer);
        if (!dirty) { return; }
        dirty = false;
        try { await N.filesystem.writeFile(settingsFile, JSON.stringify(store)); } catch (e) { /* 설정 저장 실패는 무시 */ }
    };
    const flush = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flushNow, 500); };

    const read = async (p) => ({ path: p, name: baseName(p), text: (await N.filesystem.readFile(p)).replace(/^﻿/, '') });
    const write = async (p, data, base64) => {
        try {
            if (base64) { await N.filesystem.writeBinaryFile(p, b64ToBuffer(data)); }
            else { await N.filesystem.writeFile(p, data); }
            return { path: p, name: baseName(p) };
        } catch (e) { return { error: (e && e.message) || String(e) }; }
    };
    const args = (window.NL_ARGS || []).slice(1);
    const selfTest = (args.find((a) => a.startsWith('--selftest=')) || '').slice(11);

    return {
        kind: 'neutralino',
        store,
        flush,
        selfTest,
        write,
        async open() {
            let r;
            try { r = await N.os.showOpenDialog('열기', { filters: FILTERS }); } catch (e) { return null; }
            if (!r || !r.length) { return null; }
            try { return await read(r[0]); } catch (e) { await N.os.showMessageBox('열기 실패', (e && e.message) || String(e), 'OK', 'ERROR'); return null; }
        },
        save: (p, text) => write(p, text, false),
        async saveAs(opts) {
            let p;
            try { p = await N.os.showSaveDialog('저장', { defaultPath: opts.defaultName, filters: opts.filters }); } catch (e) { return null; }
            if (!p) { return null; }
            const ext = opts.filters && opts.filters[0] && opts.filters[0].extensions[0];
            if (ext && ext !== '*' && !/\.[A-Za-z0-9]+$/.test(baseName(p))) { p += '.' + ext; }
            return write(p, opts.data, opts.base64);
        },
        async initialFile() {
            for (const a of args) {
                if (a.startsWith('-')) { continue; }
                try {
                    const st = await N.filesystem.getStats(a);
                    if (st.isFile) { return await read(a); }
                } catch (e) { /* 파일이 아님 */ }
            }
            return null;
        },
        setState(st) { N.window.setTitle(st.title).catch(() => {}); },
        async closeNow() { await flushNow(); await N.app.exit(); },
        onCommand(cb) {
            N.events.on('windowClose', () => cb('close-request'));
            if (window.NL_OS === 'Darwin' && N.window.setMainMenu) {
                // macOS: 앱 메뉴에 종료(⌘Q)만 둔다. 저장 확인을 거치도록 창 닫기와 같은 경로로 보낸다.
                N.events.on('mainMenuItemClicked', (e) => { if (e && e.detail && e.detail.id === 'quit') { cb('close-request'); } });
                N.window.setMainMenu([{ id: 'app', text: 'WaveDrom GUI', menuItems: [{ id: 'quit', text: 'WaveDrom GUI 종료', shortcut: 'q' }] }]).catch(() => {});
            }
        }
    };
}

// 자동 검증: `--selftest=<결과 파일>` 인자로 실행하면 네이티브 연동을 점검하고 종료한다.
export async function runSelfTest(desktop, app) {
    const N = window.Neutralino;
    const out = desktop.selfTest;
    const res = { ok: false, steps: [] };
    const step = (name, cond, info) => { res.steps.push({ name, ok: !!cond, info }); if (!cond) { throw new Error(name); } };
    try {
        await new Promise((r) => setTimeout(r, 800));
        step('render', !!document.querySelector('#render svg') && document.getElementById('renderError').hidden);
        step('initialFile', app.S.filePath && app.S.fileName === baseName(app.S.filePath), app.S.fileName);
        step('title', (await N.window.getTitle()).includes(app.S.fileName) && (await N.window.getTitle()).endsWith(app.appName) && /v\d+\.\d+\.\d+$/.test(app.appName), await N.window.getTitle());
        const before = app.getDoc();
        app.S.doc.signal.push({ name: '한글 신호', wave: '01.x' });
        app.setDoc(app.S.doc, { keepHistory: true });
        step('dirty', document.title.startsWith('●'));
        step('save', await app.cmd.save());
        const back = await N.filesystem.readFile(app.S.filePath);
        step('saved-content', back.trimEnd() === app.stringify(app.S.doc, app.S.style) && app.S.doc.signal.length === before.signal.length + 1);
        const png = app.S.filePath + '.png';
        const w = await desktop.write(png, 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', true);
        step('binary-write', !w.error && (await N.filesystem.getStats(png)).size === 70, JSON.stringify(w));
        desktop.store.selftest = Date.now();
        desktop.flush();
        await new Promise((r) => setTimeout(r, 900));
        const dir = await N.os.getPath('data');
        const s = JSON.parse(await N.filesystem.readFile(dir + (window.NL_OS === 'Windows' ? '\\' : '/') + 'WaveDromGUI' + (window.NL_OS === 'Windows' ? '\\' : '/') + 'settings.json'));
        step('settings', s.selftest === desktop.store.selftest && !!s.autosave);
        res.ok = true;
    } catch (e) { res.error = String(e && e.message || e); }
    res.os = window.NL_OS;
    res.userAgent = navigator.userAgent;
    try { await N.filesystem.writeFile(out, JSON.stringify(res, null, 2)); } catch (e) { /* ignore */ }
    await N.app.exit(res.ok ? 0 : 1);
}
