// Bundles src/ into one self-contained dist/index.html (three.js inlined).
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const watch = process.argv.includes('--watch');

async function build() {
  const res = await esbuild.build({
    entryPoints: ['src/main.js'],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    legalComments: 'none',
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = readFileSync('src/index.html', 'utf8').replace('/*__GAME__*/', () => js);
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', html);
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
}

if (watch) {
  const ctx = await esbuild.context({ entryPoints: ['src/main.js'] });
  await build();
  console.log('watching src/ ... (rebuild on save)');
  const { watch: fsWatch } = await import('node:fs');
  let t; fsWatch('src', { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => build().catch(e => console.error(e.message)), 80); });
  void ctx;
} else {
  await build();
}
