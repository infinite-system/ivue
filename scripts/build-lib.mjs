import { build } from 'vite';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Independent bundles: no shared JS chunk, and Vue in the engine alone.
// `cached` is an entry too, for a server and any code that has no Vue; the
// engine is a plain script as well (`index.umd.js`), for a page with no build.
for (const entry of ['index', 'extras', 'cached']) {
  const result = await build({
    build: {
      emptyOutDir: entry === 'index',
      lib: {
        entry: `./lib/${entry}.ts`,
        formats: entry === 'index' ? ['es', 'cjs', 'umd'] : ['es', 'cjs'],
      },
    },
  });
  for (const output of Array.isArray(result) ? result : [result]) {
    for (const chunk of output.output) {
      if (chunk.type !== 'chunk') continue;
      const unexpectedImports = chunk.imports.filter(name => entry !== 'index' || name !== 'vue');
      if (!chunk.isEntry || unexpectedImports.length || chunk.dynamicImports.length) {
        throw new Error(`${entry} must be self-contained${entry === 'index' ? ' apart from Vue' : ''}`);
      }
    }
  }
}

const coreBytes = gzipSync(readFileSync(new URL('../dist/index.es.js', import.meta.url))).length;
// The core is `Reactive` and `cached`, and stays within what a kilobyte holds.
const BUDGET = 1024;
if (coreBytes > BUDGET) throw new Error(`Core exceeds ${BUDGET} gzip bytes: ${coreBytes}`);
console.log(`Core: ${coreBytes} bytes gzipped (budget: ${BUDGET}).`);
