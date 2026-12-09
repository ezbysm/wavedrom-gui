// 단일 실행 파일(Neutralino) 셸 검증: Windows exe 와 같은 리소스가 내장된 Linux 바이너리를
// `--selftest` 로 실행해 파일 인자 열기 / 저장 / 바이너리 쓰기 / 설정 저장을 확인한다.
//   xvfb-run -a node test/e2e/neutralino.mjs      (libwebkit2gtk-4.1-0 필요)
// WDG_NEU=mac 이면 macOS 앱 번들과 같은 배치(수정하지 않은 바이너리 + 같은 폴더의 resources.neu)를
// Linux 바이너리로 재현하고, 번들처럼 다른 작업 디렉터리에서 실행한다.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, copyFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dir = mkdtempSync(join(tmpdir(), 'wdg-neu-'));
const mac = process.env.WDG_NEU === 'mac';
const bin = join(dir, 'WaveDromGUI');
copyFileSync(join(root, mac ? 'neutralino/dist-mac/WaveDromGUI-linux_x64' : 'neutralino/dist/WaveDromGUI/WaveDromGUI-linux_x64'), bin);
if (mac) { copyFileSync(join(root, 'neutralino/dist-mac/resources.neu'), join(dir, 'resources.neu')); }
chmodSync(bin, 0o755);
const doc = join(dir, '테스트 파일.json5');
writeFileSync(doc, '﻿{ signal: [ { name: "clk", wave: "p..." } ] }\n');
const result = join(dir, 'result.json');
const r = spawnSync(bin, [doc, '--selftest=' + result], { cwd: mac ? '/' : dir, timeout: 60000, stdio: 'ignore' });
let res = { ok: false, error: '결과 파일 없음 (exit ' + r.status + ')', steps: [] };
try { res = JSON.parse(readFileSync(result, 'utf8')); } catch (e) { /* keep default */ }
for (const s of res.steps) { console.log((s.ok ? '  ✔ ' : '  ✖ ') + s.name); }
const stray = readdirSync(dir).filter((f) => !['WaveDromGUI', 'resources.neu', '테스트 파일.json5', '테스트 파일.json5.png', 'result.json'].includes(f));
console.log((stray.length ? '  ✖ ' : '  ✔ ') + '실행 파일 옆에 부가 파일을 만들지 않음 ' + stray.join(','));
const ok = res.ok && !stray.length && readFileSync(doc, 'utf8').includes('한글 신호');
console.log('\nNeutralino' + (mac ? ' (mac 배치)' : '') + ': ' + (ok ? '통과' : '실패 ' + (res.error || '')));
process.exit(ok ? 0 : 1);
