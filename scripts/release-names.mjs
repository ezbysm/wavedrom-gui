// 배포 파일 이름 (버전 포함). 버전은 package.json 에서 읽고, Neutralino 설정과 어긋나면 빌드를 멈춘다.
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const cfg = JSON.parse(readFileSync(join(root, 'neutralino', 'neutralino.config.json'), 'utf8'));
if (cfg.version !== version || cfg.modes.window.title !== 'WaveDrom GUI v' + version) {
    throw new Error('neutralino.config.json 의 version / window.title 을 package.json 버전(' + version + ')에 맞추세요');
}
export const NAMES = {
    win: 'WaveDromGUI-v' + version + '.exe',
    mac: 'WaveDromGUI-v' + version + '-mac.zip',
    html: 'wavedrom-gui-v' + version + '.html'
};
// 같은 종류의 다른 버전 파일을 지운다 (release/ 에는 현재 버전만 둔다)
export function removeOld(rel, kind) {
    const re = { win: /^WaveDromGUI(-v[\d.]+)?\.exe$/, mac: /^WaveDromGUI(-v[\d.]+)?-mac\.zip$/, html: /^wavedrom-gui(-v[\d.]+)?\.html$/ }[kind];
    for (const f of readdirSync(rel)) { if (re.test(f) && f !== NAMES[kind]) { rmSync(join(rel, f)); } }
}
