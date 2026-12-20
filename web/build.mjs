import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { icon } from './icons.mjs';

import { relative, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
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

for (const size of [180, 192, 512]) {
  await writeFile(at('dist/icon-' + size + '.png'), icon(size));
}
for (const file of ['manifest.webmanifest', 'offline.mjs']) {
  await cp(at(file), at('dist/' + file));
}
// Pin each response to this build, even during a partial Pages rollout.
const digest = data => createHash('sha256').update(data).digest('base64');
const files = [];
for (const entry of await readdir(at('dist/'), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = relative(fileURLToPath(at('dist/')), join(entry.parentPath, entry.name)).split(sep).join('/');
  files.push([path, 'sha256-' + digest(await readFile(at('dist/' + path)))]);
}
const assets = JSON.stringify(files.sort());
const worker = await readFile(at('worker.js'), 'utf8');
await writeFile(at('dist/sw.js'), 'const VERSION = "' + digest(worker + assets) +
  '";\nconst FILES = ' + assets + ';\n' + worker);
