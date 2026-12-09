// 렌더러 번들 빌드: dist/ (Electron/브라우저용) + dist/wavedrom-gui.html (단일 파일)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 버전은 package.json 한 곳에서 정한다 (창 제목, 상태 표시줄, 배포 파일 이름에 쓰인다)
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
    entryPoints: [join(root, 'src/js/app.js')],
    bundle: true,
    format: 'iife',
    target: 'chrome110',
    minify: process.argv.includes('--no-minify') ? false : true,
    charset: 'utf8',
    define: { __APP_VERSION__: JSON.stringify(version) },
    legalComments: 'none',
    outfile: join(dist, 'app.js'),
    logLevel: 'warning'
});
copyFileSync(join(root, 'src/styles.css'), join(dist, 'styles.css'));
const html = readFileSync(join(root, 'src/index.html'), 'utf8').replace('<title>WaveDrom GUI</title>', '<title>WaveDrom GUI v' + version + '</title>');
writeFileSync(join(dist, 'index.html'), html);

// 단일 HTML (브라우저에서 바로 열 수 있음)
const css = readFileSync(join(dist, 'styles.css'), 'utf8');
const js = readFileSync(join(dist, 'app.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const single = html
    .replace('<link rel="stylesheet" href="styles.css">', () => '<style>\n' + css + '\n</style>')
    .replace('<script src="app.js"></script>', () => '<script>\n' + js + '\n</script>');
writeFileSync(join(dist, 'wavedrom-gui.html'), single);

// Neutralino(Windows 단일 실행 파일) 리소스
const neu = join(root, 'neutralino', 'resources');
mkdirSync(neu, { recursive: true });
writeFileSync(join(neu, 'index.html'), html
    // Neutralino 는 로컬 웹소켓으로 네이티브 API 와 통신하므로 CSP 메타 태그를 뺀다 (원격 콘텐츠를 불러오지 않음)
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '')
    .replace('<script src="app.js"></script>', '<script src="neutralino.js"></script>\n<script src="app.js"></script>'));
copyFileSync(join(dist, 'app.js'), join(neu, 'app.js'));
copyFileSync(join(dist, 'styles.css'), join(neu, 'styles.css'));
copyFileSync(join(root, 'neutralino', 'icon.png'), join(neu, 'icon.png'));
console.log('build ok → dist/, neutralino/resources/');
