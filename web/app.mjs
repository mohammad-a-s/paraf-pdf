import * as pdfjs from './vendor/pdf.mjs';
import {
  PDFDocument, PDFOperator, PDFOperatorNames, appendBezierCurve, closePath, fill,
  lineTo, moveTo, popGraphicsState, pushGraphicsState, setFillingRgbColor,
} from './vendor/pdf-lib.mjs';
import { findSigner } from './signer.mjs';
import { readSvg } from './svg.mjs';
import { forgetSource, loadSource, saveSource } from './defaults.mjs';

const asset = path => new URL('./vendor/' + path, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');
const form = document.querySelector('form');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
const letters = document.querySelector('#letters');
const sourceInput = document.querySelector('#source');
const signatureInput = document.querySelector('#signature');
const sourceField = document.querySelector('#source-field');
const signatureField = document.querySelector('#signature-field');
const roleInput = document.querySelector('#role');
const downloadUrls = [];
const textOps = new Set([
  pdfjs.OPS.showText, pdfjs.OPS.showSpacedText,
  pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText,
]);
const SIGNATURE_MAX_HEIGHT = 60;

const DEFAULT_ROLE = { paraf: String.raw`^(Wakil\s+)?Direktur\b`, ttd: 'Ayodhia' };
const savedBoxes = {
  paraf: document.querySelector('.saved[data-kind="paraf"]'),
  ttd: document.querySelector('.saved[data-kind="ttd"]'),
};
const pickers = { paraf: sourceInput, ttd: signatureInput };
const savedFiles = { paraf: null, ttd: null };

function currentMode() {
  return form.elements.mode.value;
}

function showFields() {
  const mode = currentMode();
  sourceField.hidden = mode === 'ttd';
  signatureField.hidden = mode === 'paraf';
  savedBoxes.paraf.hidden = mode !== 'paraf';
  savedBoxes.ttd.hidden = mode !== 'ttd';
}

// Switch the signer field to the new mode's default, unless the user typed something else.
function switchRole(mode) {
  const other = mode === 'paraf' ? 'ttd' : 'paraf';
  const value = roleInput.value.trim();
  if (!value || value === DEFAULT_ROLE[other]) roleInput.value = DEFAULT_ROLE[mode];
}

function showSaved(kind) {
  const box = savedBoxes[kind];
  const saved = savedFiles[kind];
  const picked = pickers[kind].files[0];
  const what = kind === 'paraf' ? 'Paraf' : 'Tanda tangan';
  box.querySelector('p').textContent = saved
    ? `${what} default: ${saved.name}${picked ? ' (file yang dipilih di atas dipakai lebih dulu)' : ''}`
    : `Belum ada ${what.toLowerCase()} default di browser ini.`;
  box.querySelector('[data-action="save"]').hidden = !picked;
  box.querySelector('[data-action="forget"]').hidden = !saved;
}

for (const kind of ['paraf', 'ttd']) {
  pickers[kind].addEventListener('change', () => showSaved(kind));
  savedBoxes[kind].addEventListener('click', async event => {
    const action = event.target.dataset?.action;
    if (!action) return;
    try {
      if (action === 'save') {
        const file = pickers[kind].files[0];
        if (!file) return;
        // Check the file is usable before keeping it.
        if (kind === 'paraf') {
          const mark = await loadParaf(file, new RegExp(roleInput.value, 'i'));
          if (mark.canvas) throw new Error('Surat tidak dapat disimpan sebagai default. Pilih file paraf saja.');
        }
        else await loadSignature(file);
        await saveSource(kind, file);
        savedFiles[kind] = file;
        pickers[kind].value = '';
        status.textContent = 'Default disimpan di browser ini.';
      } else {
        await forgetSource(kind);
        savedFiles[kind] = null;
        status.textContent = 'Default dihapus dari browser ini.';
      }
    } catch (error) {
      status.textContent = error.message;
    }
    showSaved(kind);
  });
}

form.addEventListener('change', event => {
  if (event.target.name === 'mode') {
    switchRole(currentMode());
    showFields();
  }
});
switchRole(currentMode());
showFields();
for (const kind of ['paraf', 'ttd']) {
  showSaved(kind);
  loadSource(kind).then(async file => {
    // Older versions allowed full letters as defaults. Preserve standalone files.
    if (kind === 'paraf' && file && /\.pdf$/i.test(file.name)) {
      try {
        const mark = await loadParaf(file, new RegExp(DEFAULT_ROLE.paraf, 'i'));
        if (mark.canvas) {
          await forgetSource(kind);
          status.textContent = 'Default surat dihapus. Pilih file paraf saja.';
          return;
        }
      } catch {
        status.textContent = 'Periksa ulang PDF paraf default.';
        return;
      }
    }
    savedFiles[kind] = file;
    showSaved(kind);
  }, () => {});
}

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
  return hits.some(hit => hit.nip) ? hits.filter(hit => hit.nip) : hits;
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
    annotationMode: pdfjs.AnnotationMode.ENABLE,
    operationsFilter: omitText ? (index, operators) => !textOps.has(operators.fnArray[index]) : undefined,
  }).promise;
  return canvas;
}

// Render an area without its text and find the ink (non-white, non-transparent pixels) in it.
async function inkIn(page, bounds, scale) {
  const canvas = await renderCrop(page, bounds, scale, true);
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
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
  return { canvas, width, height, firstX, firstY, lastX, lastY, count };
}

async function annotated(page, [left, bottom, right, top]) {
  return (await page.getAnnotations()).some(({ rect }) =>
    rect && rect[0] < right && rect[2] > left && rect[1] < top && rect[3] > bottom);
}

async function nearbyMark({ page, name }) {
  const [left, bottom, , top] = page.view;
  const x = Math.max(left, name.x - 75);
  const y = Math.min(top, name.top + 26);
  const bounds = [x, Math.max(bottom, name.y - 25), name.x - 1, y];
  if (bounds[2] <= bounds[0] || bounds[3] <= bounds[1]) return null;
  if (await annotated(page, bounds)) return { ambiguous: true };
  const scale = 3;
  const { canvas, width, height, firstX, firstY, lastX, lastY, count } = await inkIn(page, bounds, scale);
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

// The signature goes in the gap between the role line (e.g. "Direktur,") and the name,
// starting at the name's left edge so it never overlaps the paraf area left of the name.
function signatureBox({ page, name, labelLine }) {
  const [, , right] = page.view;
  const box = [name.x, name.top + 3, Math.min(right - 10, name.x + Math.max(name.width, 170)), labelLine.y - 3];
  return box[2] - box[0] >= 30 && box[3] - box[1] >= 15 ? box : null;
}

async function signatureMark(hit) {
  const box = signatureBox(hit);
  if (!box) return { noRoom: true };
  if (await annotated(hit.page, box)) return { present: true };
  const { count } = await inkIn(hit.page, box, 2);
  return { present: count >= 20 };
}

async function loadParaf(file, role) {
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

async function svgAsPng(data) {
  const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || 600, height = image.naturalHeight || 300;
    const k = 1600 / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadSignature(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.svg$/i.test(file.name)) {
    const vector = readSvg(new TextDecoder().decode(data));
    if (vector) return { kind: 'svg', ...vector };
    return { kind: 'png', data: await svgAsPng(data) };
  }
  if (/\.png$/i.test(file.name)) return { kind: 'png', data };
  if (/\.jpe?g$/i.test(file.name)) return { kind: 'jpg', data };
  if (!/\.pdf$/i.test(file.name)) throw new Error('Gunakan SVG, PDF, PNG, atau JPG sebagai sumber tanda tangan.');
  const task = openPdf(data);
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    if (pdf.numPages !== 1 || page.rotate || (await page.getTextContent()).items.some(item => item.str?.trim())) {
      throw new Error('PDF tanda tangan harus satu halaman, tanpa teks, berisi satu tanda tangan saja.');
    }
    const [left, , , top] = page.view;
    const scale = 2;
    const ink = await inkIn(page, page.view, scale);
    if (ink.count < 5) throw new Error('Tidak ada tanda tangan di PDF sumber.');
    const bounds = {
      left: left + ink.firstX / scale - 1, right: left + (ink.lastX + 1) / scale + 1,
      top: top - ink.firstY / scale + 1, bottom: top - (ink.lastY + 1) / scale - 1,
    };
    return {
      kind: 'pdf', doc: await PDFDocument.load(data), bounds,
      width: bounds.right - bounds.left, height: bounds.top - bounds.bottom,
    };
  } finally {
    await task.destroy();
  }
}

function drawSvg(page, source, { x, y, width, height }) {
  const s = width / source.box.width;
  const X = px => x + (px - source.box.x) * s;
  const Y = py => y + height - (py - source.box.y) * s;
  const ops = [pushGraphicsState()];
  for (const path of source.paths) {
    ops.push(setFillingRgbColor(...path.color));
    for (const seg of path.segs) {
      if (seg[0] === 'M') ops.push(moveTo(X(seg[1]), Y(seg[2])));
      else if (seg[0] === 'L') ops.push(lineTo(X(seg[1]), Y(seg[2])));
      else if (seg[0] === 'C') ops.push(appendBezierCurve(X(seg[1]), Y(seg[2]), X(seg[3]), Y(seg[4]), X(seg[5]), Y(seg[6])));
      else ops.push(closePath());
    }
    ops.push(path.evenOdd ? PDFOperator.of(PDFOperatorNames.FillEvenOdd) : fill());
  }
  ops.push(popGraphicsState());
  page.pushOperators(...ops);
}

// Prepare a source for drawing on one output document: its natural size and a draw function.
async function embed(pdf, page, source) {
  if (source.kind === 'svg') {
    return { width: source.width, height: source.height, draw: options => drawSvg(page, source, options) };
  }
  if (source.kind === 'pdf') {
    const embedded = await pdf.embedPage(source.doc.getPage(0), source.bounds);
    return { width: source.width, height: source.height, draw: options => page.drawPage(embedded, options) };
  }
  const image = await (source.kind === 'jpg' ? pdf.embedJpg(source.data) : pdf.embedPng(source.data));
  return { width: image.width, height: image.height, draw: options => page.drawImage(image, options) };
}

async function placeParaf(pdf, page, hit, source) {
  const { name } = hit;
  const item = await embed(pdf, page, source);
  let width, height;
  if (source.kind === 'pdf') ({ width, height } = source);
  else {
    height = source.height ?? 30;
    width = source.width ?? height * item.width / item.height;
  }
  const x = name.x + (source.dx ?? -width - 2);
  const y = name.top + (source.dy ?? 6 - height);
  const [left, bottom, , top] = hit.page.view;
  if (x < left || y < bottom || y + height > top || x + width > name.x) {
    throw new Error('Ruang di sebelah kiri nama tidak cukup untuk paraf ini.');
  }
  item.draw({ x, y, width, height });
  return [x, y, x + width, y + height];
}

async function placeSignature(pdf, page, hit, source) {
  const box = signatureBox(hit);
  if (!box) throw new Error('Ruang tanda tangan antara jabatan dan nama tidak cukup.');
  const item = await embed(pdf, page, source);
  const aspect = item.width / item.height;
  const boxWidth = box[2] - box[0], boxHeight = box[3] - box[1];
  let height = Math.min(boxHeight, SIGNATURE_MAX_HEIGHT);
  let width = height * aspect;
  if (width > boxWidth) {
    width = boxWidth;
    height = width / aspect;
  }
  const center = hit.name.x + hit.name.width / 2;
  const x = Math.max(box[0], Math.min(center - width / 2, box[2] - width));
  const y = box[1] + (boxHeight - height) / 2;
  item.draw({ x, y, width, height });
  return [x, y, x + width, y + height];
}

async function applyMarks(bytes, hit, jobs) {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPage(hit.page.pageNumber - 1);
  const placed = [];
  for (const job of jobs) {
    placed.push(await (job.type === 'paraf' ? placeParaf : placeSignature)(pdf, page, hit, job.source));
  }
  const output = await pdf.save();
  const { name, labelLine } = hit;
  const [left, bottom, right, top] = hit.page.view;
  const area = [
    Math.min(name.x, ...placed.map(r => r[0])), Math.min(name.y, ...placed.map(r => r[1])),
    Math.max(name.x + name.width, ...placed.map(r => r[2])),
    Math.max(name.top, ...placed.map(r => r[3]), jobs.some(job => job.type === 'ttd') ? labelLine.top : -Infinity),
  ];
  const task = openPdf(output);
  try {
    const outputPage = await (await task.promise).getPage(hit.page.pageNumber);
    for (const job of jobs) {
      const updated = { ...hit, page: outputPage };
      const verified = job.type === 'paraf'
        ? await nearbyMark(updated)
        : (await signatureMark(updated)).present;
      if (!verified || verified.ambiguous) throw new Error('Tanda tidak terlihat jelas. Periksa ukuran dan warna sumber.');
    }
    const preview = await renderCrop(outputPage, [
      Math.max(left, area[0] - 16), Math.max(bottom, area[1] - 15),
      Math.min(right, area[2] + 28), Math.min(top, area[3] + 20),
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

async function processFile(file, role, mode, sources) {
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
    const location = hit.label + ' · ' + hit.name.text + ' · halaman ' + hit.page.pageNumber;
    const notes = [];
    const jobs = [];
    if (mode === 'paraf') {
      const mark = await nearbyMark(hit);
      if (mark?.ambiguous) notes.push('Paraf ? (ada grafis di dekat nama)');
      else if (mark) notes.push('PARAF');
      else if (sources.paraf) jobs.push({ type: 'paraf', source: sources.paraf });
      else notes.push('Paraf KOSONG');
    }
    if (mode === 'ttd') {
      const signature = await signatureMark(hit);
      if (signature.noRoom) notes.push('TTD ? (ruang tanda tangan tidak ditemukan)');
      else if (signature.present) notes.push('TTD');
      else if (sources.ttd) jobs.push({ type: 'ttd', source: sources.ttd });
      else notes.push('TTD KOSONG');
    }
    if (jobs.length) {
      const { output, preview } = await applyMarks(bytes, hit, jobs);
      const applied = jobs.map(job => job.type === 'paraf' ? 'paraf' : 'ttd');
      notes.push(applied.map(word => word.toUpperCase()).join(' + ') + ' DIBUBUHKAN');
      preview.setAttribute('aria-label', 'Pratinjau posisi ' + applied.join(' dan '));
      preview.setAttribute('role', 'img');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([output], { type: 'application/pdf' }));
      downloadUrls.push(link.href);
      link.download = file.name.replace(/\.pdf$/i, '') + ' - ' + applied.join(' ') + '.pdf';
      link.textContent = 'Unduh PDF';
      article.append(preview, link);
    }
    detail.textContent = notes.join(' · ') + ' — ' + location;
  } catch (error) {
    detail.textContent = '? — ' + error.message;
  } finally {
    await task?.destroy();
  }
}

const sameFile = (a, b) => b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

form.addEventListener('submit', async event => {
  event.preventDefault();
  for (const url of downloadUrls.splice(0)) URL.revokeObjectURL(url);
  results.replaceChildren();
  const apply = event.submitter?.value === 'apply';
  const mode = currentMode();
  const files = Array.from(letters.files);
  const parafFile = mode === 'paraf' ? sourceInput.files[0] ?? savedFiles.paraf : null;
  const signatureFile = mode === 'ttd' ? signatureInput.files[0] ?? savedFiles.ttd : null;
  const controls = Array.from(form.elements);
  controls.forEach(control => { control.disabled = true; });
  try {
    const role = new RegExp(roleInput.value, 'i');
    if (apply && mode === 'paraf' && !parafFile) throw new Error('Pilih sumber paraf terlebih dahulu.');
    if (apply && mode === 'ttd' && !signatureFile) throw new Error('Pilih sumber tanda tangan terlebih dahulu.');
    status.textContent = 'Memproses…';
    const sources = {
      paraf: apply && parafFile ? await loadParaf(parafFile, role) : null,
      ttd: apply && signatureFile ? await loadSignature(signatureFile) : null,
    };
    for (const file of files) {
      if (apply && (sameFile(file, parafFile) || sameFile(file, signatureFile))) continue;
      await processFile(file, role, mode, sources);
    }
    status.textContent = results.childElementCount + ' surat diperiksa.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
});
