// Electron 데스크톱 셸 스모크 테스트 (Linux 에서는 xvfb-run 으로 실행)
// 파일 인자로 열기 → 편집 → 저장 / 다른 이름으로 저장 / SVG·PNG 내보내기 / 닫기 확인
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const JSON5 = require('json5');
const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.WDG_APP || join(here, '../..'); // WDG_APP: 패키징된 app.asar 경로로 테스트
const out = join(here, 'out', 'electron');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const input = join(out, 'in.json5');
writeFileSync(input, '﻿{ signal: [ { name: \'clk\', wave: \'p...\' }, { name: \'d\', wave: \'x=.x\', data: [\'v\'] } ] }\n');

const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', input], cwd: here });
const page = await app.firstWindow();
await page.waitForFunction(() => window.__app && window.__app.S.fileName === 'in.json5');
const doc = () => page.evaluate(() => window.__app.getDoc());
const stubSave = (p) => app.evaluate(({ dialog }, fp) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: fp }); }, p);
let n = 0;
const ok = (m) => { n++; console.log('  ✔ ' + m); };

assert.equal((await doc()).signal[1].data[0], 'v');
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), 'in.json5 — WaveDrom GUI v' + JSON.parse(readFileSync(join(here, '../../package.json'), 'utf8')).version);
ok('명령줄 인자로 받은 파일 열기 (BOM 처리 포함) + 창 제목');

await page.click('#brushes [data-brush="1"]');
const p = await page.evaluate(() => window.__app.cellPoint(0, 5));
await page.mouse.click(p.x, p.y);
assert.equal((await doc()).signal[0].wave, 'p....1');
assert.ok((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).startsWith('●'));
await page.keyboard.press('Control+s');
await page.waitForFunction(() => !document.title.startsWith('●'));
assert.deepEqual(JSON5.parse(readFileSync(input, 'utf8')), await doc());
ok('편집 후 Ctrl+S 로 같은 파일에 저장');

const as = join(out, 'copy.json');
await stubSave(as);
await page.selectOption('#stFormat', 'json');
await page.keyboard.press('Control+Shift+S');
await page.waitForFunction(() => window.__app.S.fileName === 'copy.json');
assert.deepEqual(JSON.parse(readFileSync(as, 'utf8')), await doc());
ok('다른 이름으로 저장 (표준 JSON)');

await stubSave(join(out, 'x.svg'));
await page.click('[data-cmd=exportSVG]');
await page.waitForFunction(() => document.getElementById('toast').textContent.includes('x.svg'));
assert.ok(readFileSync(join(out, 'x.svg'), 'utf8').includes('<svg'));
await stubSave(join(out, 'x.png'));
await page.click('[data-cmd=exportPNG]');
await page.waitForFunction(() => document.getElementById('toast').textContent.includes('x.png'));
assert.equal(readFileSync(join(out, 'x.png')).slice(1, 4).toString(), 'PNG');
ok('SVG / PNG 내보내기');

await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, as);
await page.keyboard.press('Control+o');
await page.waitForFunction(() => window.__app.S.filePath && window.__app.S.filePath.endsWith('copy.json') && window.__app.S.undo.length === 0);
ok('열기 대화상자로 파일 열기');

await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.send('cmd', 'addSpacer'); });
await page.waitForFunction(() => window.__app.S.G.lanes.length === 3);
ok('메뉴 명령 전달');

// 저장하지 않은 변경이 있으면 닫기 전에 확인
app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
await page.waitForSelector('#modal:not([hidden])');
await page.click('#modalBox button:has-text("취소")');
assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
const closed = app.waitForEvent('close');
app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
await page.waitForSelector('#modal:not([hidden])');
await page.click('#modalBox button:has-text("저장 안 함")');
await closed;
assert.ok(existsSync(as));
ok('닫기 확인 대화상자 (취소 / 저장 안 함)');

console.log(`\nElectron: ${n}/7 통과`);
