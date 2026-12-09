// macOS 앱 번들 빌드 (Neutralinojs) → release/WaveDromGUI-v<버전>-mac.zip (안에 WaveDromGUI.app)
// Intel/Apple Silicon 공용(universal) 바이너리를 수정 없이 그대로 넣는다. 리소스를 바이너리에
// 내장하면 코드 서명이 사라져 Apple Silicon 에서 실행이 거부되므로, resources.neu 는 번들 안에 따로 둔다.
// 실행 권한을 보존하려고 시스템 `zip` 을 쓰므로 Linux/macOS 에서 실행한다.
import { execFileSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSums } from './sums.mjs';
import { NAMES, removeOld } from './release-names.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const neuDir = join(root, 'neutralino');
const neu = join(root, 'node_modules', '.bin', 'neu');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
const cfg = JSON.parse(readFileSync(join(neuDir, 'neutralino.config.json'), 'utf8'));

run(process.execPath, [join(root, 'scripts', 'build.mjs')], root);
if (!existsSync(join(neuDir, 'bin', 'neutralino-mac_universal')) || !existsSync(join(neuDir, 'resources', 'neutralino.js'))) {
    run(neu, ['update'], neuDir);
}
// 리소스를 내장하지 않는 빌드 → resources.neu 를 얻는다. Windows 빌드(dist/)와 섞이지 않게 dist-mac/ 으로 옮긴다.
run(neu, ['build', '--clean'], neuDir);
const out = join(neuDir, 'dist-mac');
rmSync(out, { recursive: true, force: true });
renameSync(join(neuDir, 'dist', 'WaveDromGUI'), out);

const app = join(out, 'WaveDromGUI.app');
const macos = join(app, 'Contents', 'MacOS');
const res = join(app, 'Contents', 'Resources');
mkdirSync(macos, { recursive: true });
mkdirSync(res, { recursive: true });
copyFileSync(join(neuDir, 'bin', 'neutralino-mac_universal'), join(macos, 'WaveDromGUI')); // 원본 그대로 (서명 유지)
chmodSync(join(macos, 'WaveDromGUI'), 0o755);
copyFileSync(join(out, 'resources.neu'), join(macos, 'resources.neu')); // Neutralino 는 실행 파일과 같은 폴더에서 찾는다
copyFileSync(join(neuDir, 'icon.icns'), join(res, 'icon.icns'));
writeFileSync(join(app, 'Contents', 'PkgInfo'), 'APPL????');
writeFileSync(join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key><string>${cfg.applicationName}</string>
    <key>CFBundleDisplayName</key><string>${cfg.applicationName}</string>
    <key>CFBundleIdentifier</key><string>${cfg.applicationId}</string>
    <key>CFBundleExecutable</key><string>WaveDromGUI</string>
    <key>CFBundleIconFile</key><string>icon</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
    <key>CFBundleShortVersionString</key><string>${cfg.version}</string>
    <key>CFBundleVersion</key><string>${cfg.version}</string>
    <key>LSMinimumSystemVersion</key><string>10.13</string>
    <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSHumanReadableCopyright</key><string>${cfg.copyright}</string>
</dict>
</plist>
`);

const rel = join(root, 'release');
mkdirSync(rel, { recursive: true });
removeOld(rel, 'mac');
const zip = join(rel, NAMES.mac);
rmSync(zip, { force: true });
run('zip', ['-r', '-y', '-X', '-q', zip, 'WaveDromGUI.app'], out);
writeSums(rel);
console.log('release/' + NAMES.mac, (readFileSync(zip).length / 1048576).toFixed(1) + ' MB');
