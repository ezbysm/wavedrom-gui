const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

let win = null;
let forceClose = false;

function fileFromArgv(argv) {
    for (const a of argv.slice(app.isPackaged ? 1 : 2)) {
        if (a.startsWith('-')) { continue; }
        try { if (fs.statSync(a).isFile()) { return path.resolve(a); } } catch (e) { /* not a file */ }
    }
    return null;
}

function readDoc(p) {
    return { path: p, name: path.basename(p), text: fs.readFileSync(p, 'utf8').replace(/^﻿/, '') };
}

const send = (c, arg) => { if (win) { win.webContents.send('cmd', c, arg); } };

function buildMenu() {
    const item = (label, c, accelerator) => ({ label, accelerator, registerAccelerator: false, click: () => send(c) });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: '파일(&F)', submenu: [
            item('새 파일', 'new', 'Ctrl+N'), item('열기…', 'open', 'Ctrl+O'), { type: 'separator' },
            item('저장', 'save', 'Ctrl+S'), item('다른 이름으로 저장…', 'saveAs', 'Ctrl+Shift+S'), { type: 'separator' },
            item('SVG로 내보내기…', 'exportSVG'), item('PNG로 내보내기…', 'exportPNG'), item('내보내기 설정…', 'exportDialog', 'Ctrl+Shift+E'), { type: 'separator' },
            { label: '끝내기', role: 'quit' }
        ] },
        { label: '편집(&E)', submenu: [
            item('실행 취소', 'undo', 'Ctrl+Z'), item('다시 실행', 'redo', 'Ctrl+Y'), { type: 'separator' },
            item('복사', 'copy', 'Ctrl+C'), item('잘라내기', 'cut', 'Ctrl+X'), item('붙여넣기', 'paste', 'Ctrl+V'),
            item('복제', 'duplicate', 'Ctrl+D'), item('삭제', 'del', 'Delete'), { type: 'separator' },
            item('모든 신호 선택', 'selectAll', 'Ctrl+A')
        ] },
        { label: '신호(&S)', submenu: [
            item('신호 추가', 'addSignal'), item('빈 줄 추가', 'addSpacer'), { type: 'separator' },
            item('그룹으로 묶기', 'group', 'Ctrl+G'), item('그룹 해제', 'ungroup', 'Ctrl+Shift+G')
        ] },
        { label: '보기(&V)', submenu: [
            item('확대', 'zoomIn', 'Ctrl+='), item('축소', 'zoomOut', 'Ctrl+-'), item('화면에 맞춤', 'zoomFit', 'Ctrl+0'), { type: 'separator' },
            { label: '전체 화면', role: 'togglefullscreen' }, { label: '개발자 도구', role: 'toggleDevTools' }
        ] },
        { label: '도움말(&H)', submenu: [
            item('사용법 / 문법', 'help', 'F1'),
            { label: 'WaveDrom 홈페이지', click: () => shell.openExternal('https://wavedrom.com/') }
        ] }
    ]));
}

function createWindow() {
    win = new BrowserWindow({
        width: 1400, height: 900, minWidth: 900, minHeight: 600, title: 'WaveDrom GUI v' + app.getVersion(), backgroundColor: '#f3f4f7',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    win.on('page-title-updated', (e) => e.preventDefault());
    win.on('close', (e) => {
        if (forceClose) { return; }
        e.preventDefault();
        send('close-request');
    });
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
}

const FILTERS = [
    { name: 'WaveJSON', extensions: ['json', 'json5', 'drom', 'wavedrom', 'js', 'txt'] },
    { name: '모든 파일', extensions: ['*'] }
];

ipcMain.handle('file:open', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS });
    if (r.canceled || !r.filePaths.length) { return null; }
    try { return readDoc(r.filePaths[0]); } catch (e) { dialog.showErrorBox('열기 실패', e.message); return null; }
});
ipcMain.handle('file:save', async (_e, p, text) => {
    try { fs.writeFileSync(p, text, 'utf8'); return { path: p, name: path.basename(p) }; }
    catch (e) { return { error: e.message }; }
});
ipcMain.handle('file:saveAs', async (_e, opts) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: opts.defaultName, filters: opts.filters });
    if (r.canceled || !r.filePath) { return null; }
    try {
        fs.writeFileSync(r.filePath, opts.base64 ? Buffer.from(opts.data, 'base64') : opts.data, opts.base64 ? undefined : 'utf8');
        return { path: r.filePath, name: path.basename(r.filePath) };
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('file:initial', async () => {
    const p = fileFromArgv(process.argv);
    try { return p ? readDoc(p) : null; } catch (e) { return null; }
});
ipcMain.on('app:state', (_e, st) => { if (win) { win.setTitle(st.title); } });
ipcMain.on('app:close-now', () => { forceClose = true; if (win) { win.close(); } });

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', (_e, argv) => {
        if (!win) { return; }
        if (win.isMinimized()) { win.restore(); }
        win.focus();
        const p = fileFromArgv(argv);
        if (p) { try { send('open-file', readDoc(p)); } catch (e) { /* ignore */ } }
    });
    app.whenReady().then(() => { buildMenu(); createWindow(); });
    app.on('window-all-closed', () => app.quit());
}
