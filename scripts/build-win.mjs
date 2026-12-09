// Windows 단일 실행 파일 빌드 (Neutralinojs + 리소스 내장) → release/WaveDromGUI-v<버전>.exe
import { execFileSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSums } from './sums.mjs';
import { NAMES, removeOld } from './release-names.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const neuDir = join(root, 'neutralino');
const neu = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'neu.cmd' : 'neu');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });

run(process.execPath, [join(root, 'scripts', 'build.mjs')], root);
if (!existsSync(join(neuDir, 'bin', 'neutralino-win_x64.exe')) || !existsSync(join(neuDir, 'resources', 'neutralino.js'))) {
    run(neu, ['update'], neuDir); // 고정된 버전의 Neutralino 바이너리와 클라이언트 라이브러리를 내려받는다
}
run(neu, ['build', '--release', '--embed-resources', '--clean'], neuDir);

const rel = join(root, 'release');
mkdirSync(rel, { recursive: true });
removeOld(rel, 'win'); removeOld(rel, 'html');
copyFileSync(join(neuDir, 'dist', 'WaveDromGUI', 'WaveDromGUI-win_x64.exe'), join(rel, NAMES.win));
copyFileSync(join(root, 'dist', 'wavedrom-gui.html'), join(rel, NAMES.html));
writeSums(rel);
console.log('release/' + NAMES.win, (readFileSync(join(rel, NAMES.win)).length / 1048576).toFixed(1) + ' MB');
