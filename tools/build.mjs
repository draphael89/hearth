// Bundles src/ into one self-contained page: node tools/build.mjs [--dev]
import { build } from 'esbuild'; import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
// `lane` keeps one wonders file and stubs the rest, so parallel builders cannot break each other.
export async function bundle({ dev = false, entry = 'src/main.js', out = 'out/index.html', lane = process.env.LANE } = {}) {
  const stub = lane && { name: 'lane', setup(b) { b.onLoad({ filter: /src\/(wonders|life|nature|fx)\/[a-z0-9-]+\.js$/ }, (a) => { const n = a.path.split('/').pop(); if (n === 'index.js' || lane.split(',').includes(n.replace('.js', ''))) return null; return { contents: 'export const builders = {}; export const houses = []; export const create = null;' }; }); } };
  const r = await build({ entryPoints: [root + entry], bundle: true, write: false, format: 'esm', minify: !dev, target: 'es2022', sourcemap: dev ? 'inline' : false, logLevel: 'error', plugins: stub ? [stub] : [] });
  const html = readFileSync(root + 'src/index.html', 'utf8').replace('<script>/*BUNDLE*/</script>', () => `<script type="module">${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`); mkdirSync(root + 'out', { recursive: true }); writeFileSync(root + out, html); return root + out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await bundle({ dev: process.argv.includes('--dev') }));
