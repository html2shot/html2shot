// Fails when the bundled, minified and gzipped library grows past the limits promised in the README.
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const LIMITS = { 'index.js': 10240, 'html2shot.global.js': 10240 };
let failed = false;
for (const [file, limit] of Object.entries(LIMITS)) {
  const result = await build({
    entryPoints: [new URL(`../dist/${file}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
    bundle: true,
    minify: true,
    write: false,
    format: file.endsWith('global.js') ? 'iife' : 'esm',
  });
  const size = gzipSync(result.outputFiles[0].contents, { level: 9 }).length;
  console.log(`${file}: ${size} bytes bundled, minified and gzipped (limit ${limit})`);
  if (size > limit) failed = true;
}
if (failed) process.exitCode = 1;
