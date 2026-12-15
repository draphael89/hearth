// Bundles src/ into one self-contained page: node tools/build.mjs [--dev] [--out path]
import { build } from 'esbuild'; import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { dirname, isAbsolute } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
// `lane` keeps one wonders file and stubs the rest, so parallel builders cannot break each other.
export async function bundle({ dev = false, entry = 'src/main.js', out = 'out/index.html', lane = process.env.LANE, audio = !dev } = {}) {
  const stub = lane && { name: 'lane', setup(b) { b.onLoad({ filter: /src\/(wonders|life|nature|fx)\/[a-z0-9-]+\.js$/ }, (a) => { const n = a.path.split('/').pop(); if (n === 'index.js' || lane.split(',').includes(n.replace('.js', ''))) return null; return { contents: 'export const builders = {}; export const houses = []; export const create = null;' }; }); } };
  // the music travels inside the page; pictures for testing leave it out
  const sound = { name: 'sound', setup(b) { b.onResolve({ filter: /^virtual:audio$/ }, () => ({ path: 'audio', namespace: 'sound' })); b.onLoad({ filter: /.*/, namespace: 'sound' }, () => { const has = audio ? ['film', 'explore'].filter((n) => existsSync(`${root}src/assets/${n}.m4a`)) : []; return { contents: has.map((n) => `import ${n} from ${JSON.stringify(`${root}src/assets/${n}.m4a`)};`).join('\n') + `\nexport default { ${has.join(', ')} };`, resolveDir: root, loader: 'js' }; }); } };
  const r = await build({ entryPoints: [root + entry], bundle: true, write: false, format: 'esm', minify: !dev, target: 'es2022', sourcemap: dev ? 'inline' : false, logLevel: 'error', loader: { '.woff2': 'dataurl', '.m4a': 'binary', '.css': 'text' }, plugins: stub ? [stub, sound] : [sound] });
  const html = readFileSync(root + 'src/index.html', 'utf8').replace('<script>/*BUNDLE*/</script>', () => `<script type="module">${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`); const to = isAbsolute(out) ? out : root + out; mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, html); return to;
}
const i = process.argv.indexOf('--out'); if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await bundle({ dev: process.argv.includes('--dev'), audio: true, ...(i > 0 ? { out: process.argv[i + 1] } : {}) }));
