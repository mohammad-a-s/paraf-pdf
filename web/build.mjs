import { mkdir, cp, rm } from 'node:fs/promises';

const dir = new URL('./', import.meta.url);
const at = path => new URL(path, dir);
await rm(at('dist/'), { recursive: true, force: true });
await mkdir(at('dist/vendor/'), { recursive: true });
const staticFiles = ['index.html', 'style.css', 'app.mjs', 'signer.mjs', 'svg.mjs', 'defaults.mjs'];
const pdfjsFiles = ['build/pdf.mjs', 'build/pdf.worker.mjs', 'standard_fonts', 'cmaps', 'wasm'];
await Promise.all([
  ...staticFiles.map(file => cp(at(file), at('dist/' + file))),
  ...pdfjsFiles.map(file => cp(at('node_modules/pdfjs-dist/' + file), at('dist/vendor/' + file.split('/').at(-1)), { recursive: true })),
  cp(at('node_modules/pdf-lib/dist/pdf-lib.esm.min.js'), at('dist/vendor/pdf-lib.mjs')),
  cp(at('node_modules/pdfjs-dist/LICENSE'), at('dist/vendor/pdfjs-LICENSE')),
  cp(at('node_modules/pdf-lib/LICENSE.md'), at('dist/vendor/pdf-lib-LICENSE.md')),
]);
