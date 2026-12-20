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
  // Signer blocks may be left-aligned, centred, or right-aligned.
  const sameColumn = (a, b) => Math.abs(a.x - b.x) < 40 ||
    Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)) < 20 ||
    Math.abs(a.x + a.width - (b.x + b.width)) < 20;
  // A line that continues text to its left on the same row (a justified paragraph,
  // or a "Nama : ..." field) is not part of a signer block.
  const startsRow = line => !merged.some(other => other !== line && Math.abs(other.y - line.y) < 2 &&
    other.x < line.x && line.x - (other.x + other.width) < 40);
  const hits = [];
  merged.forEach((bottom, index) => {
    const name = merged.slice(index + 1).find(line => line.y < bottom.y - 1 && sameColumn(line, bottom));
    if (!name || bottom.y - name.top <= 20 || !startsRow(name) || !startsRow(bottom)) return;
    // A recipient line ("Yth. dr. ...", "Kepada ...") is not a signer's name.
    const recipient = /^(?:Yth\b|Kepada\b|Dengan hormat\b|di tempat\b)/i;
    if (recipient.test(name.text) || recipient.test(bottom.text)) return;
    // The signature space must be empty: no text between the role and the name
    // anywhere across the area where the signature goes.
    const left = Math.min(name.x, bottom.x), right = name.x + Math.max(name.width, 170);
    if (merged.some(line => line.y < bottom.y - 1 && line.top > name.top + 1 &&
        line.x < right && line.x + line.width > left)) return;
    const block = [bottom];
    for (let j = index - 1; j >= 0; j--) {
      const line = merged[j];
      if (!sameColumn(line, bottom) || line.y <= block.at(-1).y + 1) continue;
      if (line.y - block.at(-1).top >= 8) break;
      block.push(line);
    }
    if (block.some(line => recipient.test(line.text))) return;
    // The field may name the role (e.g. "Dekan") or the signer (e.g. "Ayodhia").
    const label = block.find(line => role.test(line.text)) ?? (role.test(name.text) ? bottom : null);
    if (!label) return;
    const nip = merged.some(line => /^NIP\b/i.test(line.text) && line.y < name.y - 1 &&
      Math.abs(line.x - name.x) < 6 && name.y - line.top < 8);
    hits.push({ name, label: label.text, labelLine: bottom, nip });
  });
  // Rank candidates only after collecting all pages.
  // This ignores address blocks such as "Kepada Yth. / Direktur RSUD ..." above the body.
  return hits;
}
