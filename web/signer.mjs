export function findSigner(items, role) {
  const lines = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, angle, skew, , x, y] = item.transform;
    if (Math.abs(angle) > .01 || Math.abs(skew) > .01) continue;
    lines.push({ x, y, top: y + item.height, width: item.width, text: item.str.trim() });
  }
  lines.sort((a, b) => b.y - a.y || a.x - b.x);
  const merged = [];
  for (const line of lines) {
    const previous = merged.at(-1);
    const gap = previous && line.x - previous.x - previous.width;
    if (previous && Math.abs(previous.y - line.y) < 1 && gap >= -1 && gap < 7) {
      previous.text += ' ' + line.text;
      previous.width = line.x + line.width - previous.x;
      previous.top = Math.max(previous.top, line.top);
    } else {
      merged.push(line);
    }
  }
  const hits = [];
  for (const nip of merged.filter(line => /^NIP\b/i.test(line.text))) {
    const column = merged.filter(line => line.y > nip.y + 1 && Math.abs(line.x - nip.x) < 6);
    let name = nip;
    for (const line of column.reverse()) {
      if (line.y - name.top >= 8) break;
      name = line;
    }
    if (name === nip) continue;
    const label = merged.filter(line => line.y - name.top > 20 && Math.abs(line.x - nip.x) < 40).at(-1);
    if (label && role.test(label.text)) hits.push({ name, label: label.text, labelLine: label });
  }
  return hits;
}
