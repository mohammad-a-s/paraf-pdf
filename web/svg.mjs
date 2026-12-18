// Read simple filled-path SVG files (such as extracted signatures) as vector outlines.
// Returns null when the SVG uses features this reader does not handle; the caller
// then falls back to drawing the SVG as a picture.

const NUMBER = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const SHAPES = 'line, polyline, polygon, rect, circle, ellipse, use, image, text, foreignObject, mask, pattern, clipPath, filter';

export function parsePath(d) {
  const tokens = d.match(/[MmLlHhVvCcSsQqZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (!tokens || /[AaTt]/.test(d)) return null;
  const segs = [];
  let i = 0, cmd = null, x = 0, y = 0, startX = 0, startY = 0, lastCtrl = null;
  const num = () => {
    const value = Number(tokens[i++]);
    if (!Number.isFinite(value)) throw new Error('bad number');
    return value;
  };
  try {
    while (i < tokens.length) {
      if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++];
      else if (!cmd) return null;
      const rel = cmd === cmd.toLowerCase();
      const ox = rel ? x : 0, oy = rel ? y : 0;
      switch (cmd.toUpperCase()) {
        case 'M':
          x = ox + num(); y = oy + num(); startX = x; startY = y;
          segs.push(['M', x, y]);
          cmd = rel ? 'l' : 'L'; lastCtrl = null; break;
        case 'L':
          x = ox + num(); y = oy + num(); segs.push(['L', x, y]); lastCtrl = null; break;
        case 'H':
          x = ox + num(); segs.push(['L', x, y]); lastCtrl = null; break;
        case 'V':
          y = oy + num(); segs.push(['L', x, y]); lastCtrl = null; break;
        case 'C': {
          const x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num();
          x = ox + num(); y = oy + num();
          segs.push(['C', x1, y1, x2, y2, x, y]); lastCtrl = [x2, y2]; break;
        }
        case 'S': {
          const x1 = lastCtrl ? 2 * x - lastCtrl[0] : x, y1 = lastCtrl ? 2 * y - lastCtrl[1] : y;
          const x2 = ox + num(), y2 = oy + num();
          x = ox + num(); y = oy + num();
          segs.push(['C', x1, y1, x2, y2, x, y]); lastCtrl = [x2, y2]; break;
        }
        case 'Q': {
          const qx = ox + num(), qy = oy + num();
          const nx = ox + num(), ny = oy + num();
          segs.push(['C', x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), nx + 2 / 3 * (qx - nx), ny + 2 / 3 * (qy - ny), nx, ny]);
          x = nx; y = ny; lastCtrl = null; break;
        }
        case 'Z':
          segs.push(['Z']); x = startX; y = startY; lastCtrl = null; cmd = null; break;
        default:
          return null;
      }
    }
  } catch {
    return null;
  }
  return segs;
}

function parseTransform(text) {
  let m = [1, 0, 0, 1, 0, 0];
  if (!text) return m;
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g;
  let rest = text, part;
  while ((part = re.exec(text))) {
    rest = rest.replace(part[0], '');
    const v = (part[2].match(NUMBER) || []).map(Number);
    let t;
    if (part[1] === 'matrix' && v.length === 6) t = v;
    else if (part[1] === 'translate') t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (part[1] === 'scale') t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (part[1] === 'rotate') {
      const a = (v[0] ?? 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const cx = v[1] ?? 0, cy = v[2] ?? 0;
      t = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
    } else return null;
    m = multiply(m, t);
  }
  return rest.replace(/[\s,]/g, '') ? null : m;
}

function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function style(element, name) {
  for (let el = element; el && el.getAttribute; el = el.parentNode) {
    const inline = (el.getAttribute('style') || '').match(new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;]+)'));
    if (inline) return inline[1].trim();
    const attr = el.getAttribute(name);
    if (attr) return attr.trim();
  }
  return null;
}

function color(value) {
  if (!value || value === 'black' || value === 'currentColor') return [0, 0, 0];
  if (value === 'none') return null;
  let hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (hex) {
    if (hex.length === 3) hex = [...hex].map(c => c + c).join('');
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  }
  const parts = value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);
  if (parts) return parts.slice(1).map(v => Number(v) / 255);
  if (value === 'white') return [1, 1, 1];
  return undefined;
}

export function readSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null;
  if (svg.querySelector(SHAPES)) return null;
  let box = (svg.getAttribute('viewBox') || '').match(NUMBER)?.map(Number);
  if (!box || box.length !== 4) {
    const width = parseFloat(svg.getAttribute('width')), height = parseFloat(svg.getAttribute('height'));
    if (!(width > 0 && height > 0)) return null;
    box = [0, 0, width, height];
  }
  if (!(box[2] > 0 && box[3] > 0)) return null;
  const paths = [];
  for (const element of svg.querySelectorAll('path')) {
    const stroke = style(element, 'stroke');
    if (stroke && stroke !== 'none') return null;
    const fill = color(style(element, 'fill'));
    if (fill === undefined) return null;
    if (fill === null) continue;
    let matrix = [1, 0, 0, 1, 0, 0];
    for (let el = element; el && el !== svg; el = el.parentNode) {
      const t = parseTransform(el.getAttribute('transform'));
      if (!t) return null;
      matrix = multiply(t, matrix);
    }
    const segs = parsePath(element.getAttribute('d') || '');
    if (!segs) return null;
    const [a, b, c, d, e, f] = matrix;
    const map = (px, py) => [a * px + c * py + e, b * px + d * py + f];
    paths.push({
      color: fill,
      evenOdd: style(element, 'fill-rule') === 'evenodd',
      segs: segs.map(seg => {
        if (seg[0] === 'Z') return seg;
        const out = [seg[0]];
        for (let k = 1; k < seg.length; k += 2) out.push(...map(seg[k], seg[k + 1]));
        return out;
      }),
    });
  }
  if (!paths.length) return null;
  return { paths, box: { x: box[0], y: box[1], width: box[2], height: box[3] }, width: box[2], height: box[3] };
}
