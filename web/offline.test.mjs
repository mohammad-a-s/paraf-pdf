import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { PDFDocument, rgb } from 'pdf-lib';

const dist = new URL('dist/', import.meta.url);
const assets = new Set(await readdir(dist, { recursive: true }));
const types = { js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', css: 'text/css',
  webmanifest: 'application/manifest+json', png: 'image/png', wasm: 'application/wasm' };
let release = 1;
const server = createServer(async (req, res) => {
  const file = req.url.slice('/paraf-pdf/'.length) || 'index.html';
  if (!req.url.startsWith('/paraf-pdf/') || !assets.has(file)) return res.writeHead(404).end();
  const data = await readFile(new URL(file, dist));
  res.setHeader('Content-Type', types[file.split('.').pop()] || 'application/octet-stream');
  res.end(file === 'sw.js' ? data.toString().replace('const VERSION = "', 'const VERSION = "' + release + '-') : data);
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/paraf-pdf/';
  const context = await browser.newContext({ viewport: {width: 390, height: 844} });
  const page = await context.newPage();
  page.on('pageerror', console.error);
  await page.goto(url);
  await page.locator('#offline[data-ready]').waitFor();
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), url + 'sw.js');
  await context.setOffline(true);
  await page.close();
  const app = await context.newPage();
  await app.goto(url);
  await app.locator('#offline[data-ready]').waitFor();
  const doc = await PDFDocument.create();
  const sheet = doc.addPage();
  for (const [text, y] of [['Direktur,',400],['Dr. Ayodhia Example',320],['NIP 123',303]]) {
    sheet.drawText(text, {x: 260, y, size: 11});
  }
  const mark = await PDFDocument.create();
  mark.addPage([25,25]).drawRectangle({x:4,y:4,width:15,height:15,color:rgb(0,0,0)});
  await app.locator('#letters').setInputFiles({name:'letter.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
  await app.locator('#source').setInputFiles({name:'mark.pdf',mimeType:'application/pdf',buffer:Buffer.from(await mark.save())});
  await app.locator('[data-kind="paraf"] [data-action="save"]').click();
  await app.waitForFunction(() => document.querySelector('#status').textContent.includes('disimpan'));
  await app.locator('button[value="apply"]').click();
  await app.waitForFunction(() => !document.querySelector('#letters').disabled);
  assert.match(await app.locator('#results').innerText(), /PARAF DIBUBUHKAN/);
  const cached = await app.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    return (await cache.keys()).map(req => req.url);
  });
  const expected = JSON.parse((await readFile(new URL('sw.js', dist),'utf8')).split('\n')[1].slice(14,-1));
  assert.deepEqual(cached.sort(), expected.map(([path]) => url + path).sort());
  console.log('Cold offline launch, PDF placement and static-only cache passed');
  const oldCache = await app.evaluate(async () => (await caches.keys())[0]);
  await app.evaluate(async key => {
    const cache = await caches.open(key);
    await cache.delete('./icon-192.png');
    document.dispatchEvent(new Event('visibilitychange'));
  }, oldCache);
  await app.getByText('Akses offline belum tersedia').waitFor();
  release++;
  await context.setOffline(false);
  await app.locator('#offline[data-ready]').waitFor();
  await app.locator('#update').waitFor();
  const download = app.waitForEvent('download');
  await app.locator('article a').click();
  assert.equal((await download).suggestedFilename(), 'letter - paraf.pdf');
  await app.close();
  const next = await context.newPage();
  await next.goto(url);
  await next.locator('#offline[data-ready]').waitFor();
  await next.getByText(/Paraf default: mark.pdf/).waitFor();
  await next.waitForFunction(async oldKey => {
    const reg = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    return !reg.waiting && keys.length === 1 && keys[0] !== oldKey;
  }, oldCache);
  console.log('Pending update, preserved output and saved default passed');
} finally {
  server.close();
  await browser.close();
}
