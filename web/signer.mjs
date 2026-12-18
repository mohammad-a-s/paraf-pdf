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
  // A signer block is a stack of label lines (e.g. "Dekan" / "Fakultas ..." or
  // "Yang Membuat Pernyataan"), a gap of more than 20 pt for the signature, then the
  // name line in the same column. The role must match one of the label lines.
  const sameColumn = (a, b) => Math.abs(a.x - b.x) < 40;
  const hits = [];
  merged.forEach((bottom, index) => {
    const name = merged.slice(index + 1).find(line => line.y < bottom.y - 1 && sameColumn(line, bottom));
    if (!name || bottom.y - name.top <= 20) return;
    const block = [bottom];
    for (let j = index - 1; j >= 0; j--) {
      const line = merged[j];
      if (!sameColumn(line, bottom) || line.y <= block.at(-1).y + 1) continue;
      if (line.y - block.at(-1).top >= 8) break;
      block.push(line);
    }
    const label = block.find(line => role.test(line.text));
    if (!label) return;
    const nip = merged.some(line => /^NIP\b/i.test(line.text) && line.y < name.y - 1 &&
      Math.abs(line.x - name.x) < 6 && name.y - line.top < 8);
    hits.push({ name, label: label.text, labelLine: bottom, nip });
  });
  // Letters with NIP lines: keep only blocks with a NIP under the name, as before.
  // This ignores address blocks such as "Kepada Yth. / Direktur RSUD ..." above the body.
  return hits.some(hit => hit.nip) ? hits.filter(hit => hit.nip) : hits;
}
