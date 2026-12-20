// Render a paper sheet and check mark with the existing PDF dependency's PNG encoder.
import { createRequire } from 'node:module';
const { encode } = createRequire(import.meta.url)('@pdf-lib/upng').default;

export function icon(size) {
  const rgba = new Uint8Array(size * size * 4);
  function stroke(x, y, a, b, c, d) {
    const dx = c - a, dy = d - b;
    const t = Math.max(0, Math.min(1, ((x-a)*dx + (y-b)*dy)/(dx*dx + dy*dy)));
    return Math.hypot(x-a-t*dx, y-b-t*dy) < 3.6;
  }
  function pixel(x, y) {
    if (stroke(x,y,37,54,46,63) || stroke(x,y,46,63,64,43)) return [8,116,91];
    if (x >= 26 && x <= 74 && y >= 20 && y <= 80 && x-y <= 39)
      return x >= 59 && y <= 35 ? [131,217,186] : [250,255,251];
    return [22,77,65];
  }
  for (let i=0; i<size*size; i++) {
    const sum = [0,0,0];
    for (const a of [.25,.75]) for (const b of [.25,.75]) {
      const rgb = pixel((i%size+a)*100/size, (Math.floor(i/size)+b)*100/size);
      for (let j=0; j<3; j++) sum[j] += rgb[j];
    }
    rgba.set([...sum.map(n => Math.round(n/4)), 255], i*4);
  }
  return new Uint8Array(encode([rgba.buffer], size, size, 0));
}
