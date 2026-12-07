import * as pdfjs from './vendor/pdf.mjs';
import { PDFDocument } from './vendor/pdf-lib.mjs';
import { findSigner } from './signer.mjs';

const asset = path => new URL('./vendor/' + path, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');
const form = document.querySelector('form');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
const letters = document.querySelector('#letters');
const sourceInput = document.querySelector('#source');
const roleInput = document.querySelector('#role');
const downloadUrls = [];
const textOps = new Set([
  pdfjs.OPS.showText, pdfjs.OPS.showSpacedText,
  pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText,
]);

function openPdf(bytes) {
  return pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: asset('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts/'),
    wasmUrl: asset('wasm/'),
    isEvalSupported: false,
  });
}

async function signerBlocks(pdf, role) {
  const hits = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { items } = await page.getTextContent();
    hits.push(...findSigner(items, role).map(hit => ({ ...hit, page })));
  }
  return hits;
}

async function renderCrop(page, bounds, scale, omitText = false) {
  const viewport = page.getViewport({ scale, rotation: 0 });
  const [x1, y1] = viewport.convertToViewportPoint(bounds[0], bounds[1]);
  const [x2, y2] = viewport.convertToViewportPoint(bounds[2], bounds[3]);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(x2 - x1);
  canvas.height = Math.ceil(y1 - y2);
  const canvasContext = canvas.getContext('2d', { willReadFrequently: omitText });
  await page.render({
    canvasContext, viewport,
    transform: [1, 0, 0, 1, -x1, -y2],
    background: omitText ? 'rgba(0, 0, 0, 0)' : '#fff',
    annotationMode: pdfjs.AnnotationMode.DISABLE,
    operationsFilter: omitText ? (index, operators) => !textOps.has(operators.fnArray[index]) : undefined,
  }).promise;
  return canvas;
}

async function nearbyMark({ page, name }) {
  const [left, bottom, , top] = page.view;
  const x = Math.max(left, name.x - 75);
  const y = Math.min(top, name.top + 26);
  const bounds = [x, Math.max(bottom, name.y - 25), name.x - 1, y];
  if (bounds[2] <= bounds[0] || bounds[3] <= bounds[1]) return null;
  const scale = 3;
  const canvas = await renderCrop(page, bounds, scale, true);
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  let firstX = width, firstY = height, lastX = -1, lastY = -1, count = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = 4 * (row * width + col);
      if (data[i + 3] < 48 || Math.min(data[i], data[i + 1], data[i + 2]) > 200) continue;
      firstX = Math.min(firstX, col);
      firstY = Math.min(firstY, row);
      lastX = Math.max(lastX, col);
      lastY = Math.max(lastY, row);
      count++;
    }
  }
  if (count < 5) return null;
  const markWidth = lastX - firstX + 1;
  const markHeight = lastY - firstY + 1;
  const clipped = firstX === 0 || firstY === 0 || lastX === width - 1 || lastY === height - 1;
  if (clipped || markWidth >= 70 * scale || markHeight >= 70 * scale) return { ambiguous: true };
  const mark = document.createElement('canvas');
  mark.width = markWidth;
  mark.height = markHeight;
  mark.getContext('2d').drawImage(canvas, firstX, firstY, markWidth, markHeight, 0, 0, markWidth, markHeight);
  return {
    canvas: mark, width: markWidth / scale, height: markHeight / scale,
    dx: x + firstX / scale - name.x,
    dy: y - (lastY + 1) / scale - name.top,
  };
}

async function loadSource(file, role) {
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.png$/i.test(file.name)) return { kind: 'png', data };
  if (/\.jpe?g$/i.test(file.name)) return { kind: 'jpg', data };
  if (!/\.pdf$/i.test(file.name)) throw new Error('Gunakan PDF, PNG, atau JPG sebagai sumber paraf.');
  const task = openPdf(data);
  try {
    const pdf = await task.promise;
    const first = await pdf.getPage(1);
    const [left, bottom, right, top] = first.view;
    const width = right - left;
    const height = top - bottom;
    if (pdf.numPages === 1 && !first.rotate && width < 120 && height < 120 &&
        !(await first.getTextContent()).items.some(item => item.str?.trim())) {
      return { kind: 'pdf', doc: await PDFDocument.load(data), bounds: { left, bottom, right, top }, width, height };
    }
    const hits = await signerBlocks(pdf, role);
    if (hits.length === 1 && !hits[0].page.rotate) {
      const mark = await nearbyMark(hits[0]);
      if (mark && !mark.ambiguous) {
        const blob = await new Promise(resolve => mark.canvas.toBlob(resolve));
        return { ...mark, kind: 'png', data: new Uint8Array(await blob.arrayBuffer()) };
      }
    }
    throw new Error('Paraf sumber tidak dapat diambil. Gunakan satu halaman PDF paraf atau gambar PNG/JPG.');
  } finally {
    await task.destroy();
  }
}

async function applyMark(bytes, hit, source) {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPage(hit.page.pageNumber - 1);
  const { name } = hit;
  const { dx, dy } = source;
  let width, height, draw;
  if (source.kind === 'pdf') {
    ({ width, height } = source);
    const embedded = await pdf.embedPage(source.doc.getPage(0), source.bounds);
    draw = options => page.drawPage(embedded, options);
  } else {
    const image = await (source.kind === 'jpg' ? pdf.embedJpg(source.data) : pdf.embedPng(source.data));
    height = source.height ?? 30;
    width = source.width ?? height * image.width / image.height;
    draw = options => page.drawImage(image, options);
  }
  const x = name.x + (dx ?? -width - 2);
  const y = name.top + (dy ?? 6 - height);
  const [left, bottom, , top] = hit.page.view;
  if (x < left || y < bottom || y + height > top || x + width > name.x) {
    throw new Error('Ruang di sebelah kiri nama tidak cukup untuk paraf ini.');
  }
  draw({ x, y, width, height });
  const output = await pdf.save();
  const task = openPdf(output);
  try {
    const rendered = (await task.promise);
    const outputPage = await rendered.getPage(hit.page.pageNumber);
    const preview = await renderCrop(outputPage, [
      Math.max(left, x - 16), Math.max(bottom, Math.min(y, name.y) - 15),
      Math.min(outputPage.view[2], name.x + name.width + 28), Math.min(top, Math.max(y + height, name.top) + 20),
    ], 2);
    return { output, preview };
  } finally {
    await task.destroy();
  }
}

function addResult(file) {
  const article = document.createElement('article');
  const title = document.createElement('h2');
  title.textContent = file.name;
  const detail = document.createElement('p');
  article.append(title, detail);
  results.append(article);
  return { article, detail };
}

async function processFile(file, role, source) {
  const { article, detail } = addResult(file);
  let task;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    task = openPdf(bytes);
    const hits = await signerBlocks(await task.promise, role);
    if (hits.length !== 1 || hits[0].page.rotate) {
      detail.textContent = '? — Periksa blok tanda tangan secara manual.';
      return;
    }
    const hit = hits[0];
    const mark = await nearbyMark(hit);
    const location = hit.label + ' · halaman ' + hit.page.pageNumber;
    if (mark?.ambiguous) {
      detail.textContent = '? — Ada grafis di dekat nama. ' + location;
    } else if (mark) {
      detail.textContent = 'PARAF — ' + location;
    } else if (!source) {
      detail.textContent = 'KOSONG — ' + location;
    } else {
      const { output, preview } = await applyMark(bytes, hit, source);
      detail.textContent = 'PARAF DIBUBUHKAN — ' + location;
      preview.setAttribute('aria-label', 'Pratinjau posisi paraf');
      preview.setAttribute('role', 'img');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([output], { type: 'application/pdf' }));
      downloadUrls.push(link.href);
      link.download = file.name.replace(/\.pdf$/i, '') + ' - paraf.pdf';
      link.textContent = 'Unduh PDF';
      article.append(preview, link);
    }
  } catch (error) {
    detail.textContent = '? — ' + error.message;
  } finally {
    await task?.destroy();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  for (const url of downloadUrls.splice(0)) URL.revokeObjectURL(url);
  results.replaceChildren();
  const apply = event.submitter?.value === 'apply';
  const files = Array.from(letters.files);
  const sourceFile = sourceInput.files[0];
  const controls = Array.from(form.elements);
  controls.forEach(control => { control.disabled = true; });
  try {
    const role = new RegExp(roleInput.value, 'i');
    if (apply && !sourceFile) throw new Error('Pilih sumber paraf terlebih dahulu.');
    status.textContent = 'Memproses…';
    const source = apply ? await loadSource(sourceFile, role) : null;
    for (const file of files) {
      if (apply && file.name === sourceFile.name && file.size === sourceFile.size &&
          file.lastModified === sourceFile.lastModified) continue;
      await processFile(file, role, source);
    }
    status.textContent = results.childElementCount + ' surat diperiksa.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
});
