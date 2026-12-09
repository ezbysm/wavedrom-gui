// Windows 단일 실행 파일 빌드 (Neutralinojs + 리소스 내장) → release/WaveDromGUI.exe
import { execFileSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
copyFileSync(join(neuDir, 'dist', 'WaveDromGUI', 'WaveDromGUI-win_x64.exe'), join(rel, 'WaveDromGUI.exe'));
copyFileSync(join(root, 'dist', 'wavedrom-gui.html'), join(rel, 'wavedrom-gui.html'));
const sum = (f) => createHash('sha256').update(readFileSync(join(rel, f))).digest('hex') + '  ' + f;
writeFileSync(join(rel, 'SHA256SUMS.txt'), ['WaveDromGUI.exe', 'wavedrom-gui.html'].map(sum).join('\n') + '\n');
console.log('release/WaveDromGUI.exe', (readFileSync(join(rel, 'WaveDromGUI.exe')).length / 1048576).toFixed(1) + ' MB');
