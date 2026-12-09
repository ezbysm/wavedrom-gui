// 렌더러 번들 빌드: dist/ (Electron/브라우저용) + dist/wavedrom-gui.html (단일 파일)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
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
    legalComments: 'none',
    outfile: join(dist, 'app.js'),
    logLevel: 'warning'
});
copyFileSync(join(root, 'src/styles.css'), join(dist, 'styles.css'));
const html = readFileSync(join(root, 'src/index.html'), 'utf8');
writeFileSync(join(dist, 'index.html'), html);

// 단일 HTML (브라우저에서 바로 열 수 있음)
const css = readFileSync(join(dist, 'styles.css'), 'utf8');
const js = readFileSync(join(dist, 'app.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const single = html
    .replace('<link rel="stylesheet" href="styles.css">', () => '<style>\n' + css + '\n</style>')
    .replace('<script src="app.js"></script>', () => '<script>\n' + js + '\n</script>');
writeFileSync(join(dist, 'wavedrom-gui.html'), single);
console.log('build ok → dist/');
