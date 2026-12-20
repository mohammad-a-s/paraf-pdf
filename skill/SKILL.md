---
name: paraf-pdf
description: Bubuhkan paraf (inisial) Yodi ke surat PDF RS/FK UNAIR yang parafnya masih kosong, di sebelah kiri nama Direktur atau Wakil Direktur. Use whenever the user asks to paraf, initial, "lengkapi paraf", "tambahkan paraf", or check which letters in a folder are still unparaf'd (surat tugas, surat pengantar, SK, nota dinas), even if he only says "yang masih kosong" or points at a folder like "Tanda tangan".
---

# Paraf PDF

Melengkapi paraf pada surat PDF yang akan ditandatangani Direktur/Wakil Direktur. Paraf ditempel di kiri nama penandatangan, sejajar baris nama, persis seperti paraf manual di surat yang sudah diparaf.

## Alur

1. **Tanyakan sumber paraf.** Jangan menebak. Minta Yodi menunjuk salah satu:
   - file arsip paraf vektor (PDF kecil berisi paraf saja, mis. `Paraf Yodi (vektor).pdf`; versi pertama disimpan di folder `~/Downloads/Tanda tangan`), atau
   - PDF surat yang sudah diparaf (hanya gambar potongan paraf yang disalin), atau
   - gambar paraf (PNG/JPG).
   Jika di folder ada PDF yang terdeteksi `PARAF` (langkah 2), sebut file itu sebagai calon sumber dan minta konfirmasi. Paraf tidak disimpan di dalam skill ini.
2. **Inventaris folder.** Stage semua PDF dari folder (device_stage_files), simpan skrip di bawah ke `/home/claude/paraf.py`, lalu jalankan:
   `python3 -I /home/claude/paraf.py check <staged>/*.pdf`
   Hasil per file: `PARAF`, `KOSONG`, atau `?` (blok tanda tangan Direktur/Wakil Direktur tidak ditemukan). Laporkan daftarnya singkat. File duplikat (`(1)`, `copy`) sebut terpisah; tanyakan apakah ikut diparaf.
3. **Periksa sumber.** Untuk sumber gambar, lihat dulu PNG-nya (Read). Gambar harus berisi paraf saja: tanpa potongan huruf, label "SIGN", atau garis lain, karena skrip menempelkannya apa adanya. Untuk sumber PDF surat, skrip otomatis mengambil goresan/gambar kecil di kiri nama penandatangan dan membuang teks. Untuk PDF arsip paraf (satu halaman kecil tanpa teks), seluruh halaman dipakai sebagai paraf dan ditempel tepat di kiri baris nama.
4. **Tempel.** `python3 -I /home/claude/paraf.py apply --source <sumber> --out-dir /home/claude/out <file KOSONG...>`
   - Default label: `Direktur` atau `Wakil Direktur`. Penandatangan lain: `--role "Dekan"` (regex).
   - Posisi dan ukuran mengikuti paraf di PDF sumber (offset relatif terhadap baris nama). Sumber gambar: tinggi 30 pt, di kiri baris nama.
   - File yang sudah berparaf, atau punya lebih/kurang dari satu blok yang cocok, otomatis di-SKIP. Laporkan alasannya.
5. **Periksa visual.** Gabungkan semua `*.preview.png` jadi satu gambar dan lihat. Pastikan paraf tidak menimpa teks, tidak ada artefak, dan berada di blok yang benar. Jalankan `check` pada hasil; semuanya harus `PARAF`.
6. **Simpan.** Salin hasil ke `/mnt/user-data/outputs/`, lalu device_commit_files ke folder asal dengan nama `<nama asli> - paraf.pdf`. Jangan timpa file asli.
7. **Tawarkan hapus.** Sebut file asli yang belum diparaf (dan duplikat tak berparaf) lalu tawarkan menghapusnya. Hapus hanya setelah Yodi setuju: device_request_delete_permission untuk folder itu, lalu `rm` via device_bash, dan tampilkan isi folder akhir. Penghapusan permanen (tidak ke Trash); sebutkan itu.

## Catatan

- Bahasa laporan: Indonesia, singkat. Sebut nomor surat dan RS, bukan path lengkap.
- Skrip memakai PyMuPDF (`pip install --break-system-packages pymupdf` bila belum ada).
- Deteksi blok tanda tangan: baris `NIP ...` → baris nama di atasnya (kolom sama) → label di atas jarak tanda tangan. Jika `check` memberi `?`, lihat halaman terakhir secara visual dan tanyakan label penandatangan yang benar.
- Paraf adalah milik Yodi. Jangan pakai skill ini untuk membubuhkan paraf atau tanda tangan orang lain tanpa permintaan eksplisit darinya.

## Skrip `paraf.py`

```python
#!/usr/bin/env python3
"""Detect and apply a paraf (initials) next to the Direktur / Wakil Direktur signer block in PDFs.

Usage:
  paraf.py check  FILE.pdf [...]                     # which files already have a paraf
  paraf.py apply  --source SRC --out-dir DIR FILE.pdf [...]
        SRC = a PDF that already carries the paraf, or a PNG/JPG of the paraf
  options: --role "Direktur|Wakil Direktur" (regex, default both)  --suffix " - paraf"
Writes one preview PNG per output (<name>.preview.png) for visual checking.
"""
import argparse, os, re, sys
import pymupdf as fitz

ROLE_DEFAULT = r"^(Wakil\s+)?Direktur\b"

def lines(page):
    out = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            t = "".join(s["text"] for s in l["spans"]).strip()
            if t:
                out.append((fitz.Rect(l["bbox"]), t))
    return sorted(out, key=lambda x: (x[0].y0, x[0].x0))

def signer_lines(page, role_re):
    """Return name-line rects of signer blocks whose label matches role_re.
    A block = lines above an 'NIP' line, same left edge; label = nearest line above with a gap >= 25pt."""
    L = lines(page); found = []
    for i, (r, t) in enumerate(L):
        if not t.upper().startswith("NIP"):
            continue
        col = [(rr, tt) for rr, tt in L if abs(rr.x0 - r.x0) < 6 and rr.y1 <= r.y0 + 1]
        col.sort(key=lambda x: x[0].y0)
        if not col: continue
        # walk upward from NIP while gaps are small -> name block
        block_top = r; j = len(col) - 1
        while j >= 0 and block_top.y0 - col[j][0].y1 < 8:
            block_top = col[j][0]; j -= 1
        if block_top is r:
            continue  # No separate name line above NIP.
        # label: nearest line above with big gap, roughly same column
        above = [(rr, tt) for rr, tt in L if rr.y1 < block_top.y0 - 20 and abs(rr.x0 - r.x0) < 40]
        if not above: continue
        lab_r, lab_t = max(above, key=lambda x: x[0].y1)
        if re.search(role_re, lab_t, re.I):
            # exact name line rect (full line incl. 'Dr.')
            name = [rr for rr, tt in L if abs(rr.y0 - block_top.y0) < 1 and rr.x0 >= block_top.x0 - 1]
            found.append((min(name, key=lambda x: x.x0) if name else block_top, lab_t))
    return found

def window(name):
    return fitz.Rect(name.x0 - 75, name.y0 - 30, name.x0 + 3, name.y1 + 30)

def marks_near(page, name):
    w = window(name); rects = []
    for d in page.get_drawings():
        r = d["rect"]
        if r.intersects(w) and r.width < 70 and r.height < 70: rects.append(r)
    for im in page.get_image_info():
        r = fitz.Rect(im["bbox"])
        if r.intersects(w) and r.width < 70 and r.height < 70: rects.append(r)
    return rects

def find_signer(doc, role_re):
    hits = [(p.number, r, t) for p in doc for r, t in signer_lines(p, role_re)]
    return hits

def cmd_check(a):
    for f in a.files:
        try:
            d = fitz.open(f); hits = find_signer(d, a.role)
            if not hits: print(f"[?] {os.path.basename(f)}: signer block not found"); continue
            for pn, r, lab in hits:
                has = bool(marks_near(d[pn], r))
                print(f"[{'PARAF' if has else 'KOSONG'}] {os.path.basename(f)}  p{pn+1}  label='{lab}'")
        except Exception as error:
            print(f"[ERROR] {f}: {error}")

def load_source(src, role_re):
    ext = os.path.splitext(src)[1].lower()
    if ext != ".pdf":
        return ("image", src, None, None)
    d = fitz.open(src); hits = find_signer(d, role_re)
    for pn, name, _ in hits:
        m = marks_near(d[pn], name)
        if m:
            u = fitz.Rect(m[0])
            for r in m[1:]: u |= r
            u = fitz.Rect(u.x0 - 1, u.y0 - 1, u.x1 + 1, u.y1 + 1)
            # Embed only rendered pixels. Clipping an imported PDF retains unrelated resources.
            if len(hits) != 1 or d[pn].rotation:
                sys.exit("Ambiguous source letter. Use a standalone paraf.")
            c = fitz.open()
            c.insert_pdf(d, from_page=pn, to_page=pn)
            p = c[0]
            p.add_redact_annot(p.rect)
            p.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE,
                               graphics=fitz.PDF_REDACT_LINE_ART_NONE,
                               text=fitz.PDF_REDACT_TEXT_REMOVE)
            pixels = p.get_pixmap(clip=u, dpi=288, alpha=True)
            return ("crop", pixels.tobytes("png"), u, (u.x0 - name.x0, u.y0 - name.y0))
    # paraf-only PDF (e.g. archived "Paraf Yodi (vektor).pdf"): small page, no text -> whole page is the paraf
    if not hits and len(d) == 1 and d[0].rect.width < 120 and d[0].rect.height < 120 and not d[0].get_text().strip():
        u = fitz.Rect(d[0].rect)
        return ("pdf", d, u, (-u.width + 1.0, -5.8))
    sys.exit("No paraf found next to the Direktur/Wakil Direktur name in the source PDF.")

def unique(path):
    base, ext = os.path.splitext(path); n = 2
    while os.path.exists(path) or os.path.exists(os.path.splitext(path)[0] + ".preview.png"):
        path = f"{base} ({n}){ext}"; n += 1
    return path

def sample(page, rect):
    return page.get_pixmap(clip=rect, dpi=144, colorspace=fitz.csGRAY).samples


def place(page, name, kind, source, clip, offset):
    if page.rotation:
        raise ValueError("Review rotated page manually")
    if kind == "image":
        image = fitz.Pixmap(source)
        scale = min(30 / image.height, 68 / image.width)
        width, height = image.width * scale, image.height * scale
        x, y = name.x0 - width - 2, name.y0 - 6
    else:
        width, height = clip.width, clip.height
        x, y = name.x0 + offset[0], name.y0 + offset[1]
    dest = fitz.Rect(x, y, x + width, y + height)
    if not page.rect.contains(dest) or dest.x1 > name.x0 + 1.1:
        raise ValueError("Insufficient space for paraf")
    before = sample(page, dest)
    if kind == "pdf":
        page.show_pdf_page(dest, source, 0, clip=clip)
    elif kind == "crop":
        page.insert_image(dest, stream=source)
    else:
        page.insert_image(dest, filename=source)
    return dest, before


def verified(page, name, dest, before):
    after = sample(page, dest)
    return bool(marks_near(page, name)) and sum(a - b > 40 for a, b in zip(before, after)) >= 5


def cmd_apply(a):
    kind, src, clip, off = load_source(a.source, a.role)
    os.makedirs(a.out_dir, exist_ok=True)
    for f in a.files:
        try:
            d = fitz.open(f); hits = find_signer(d, a.role)
            if len(hits) != 1:
                print(f"[SKIP] {os.path.basename(f)}: {len(hits)} signer blocks found"); continue
            pn, name, lab = hits[0]; p = d[pn]
            if marks_near(p, name):
                print(f"[SKIP] {os.path.basename(f)}: already has a paraf"); continue
            dest, before = place(p, name, kind, src, clip, off)
            base = os.path.splitext(os.path.basename(f))[0]
            out = unique(os.path.join(a.out_dir, base + a.suffix + ".pdf"))
            d.save(out, garbage=3, deflate=True)
            chk = fitz.open(out)
            if not verified(chk[pn], name, dest, before):
                os.remove(out)
                print(f"[FAILED] {f}: invisible or unclear mark")
                continue
            prev = chk[pn].get_pixmap(dpi=150, clip=fitz.Rect(20, dest.y0 - 50, p.rect.width - 20, dest.y1 + 40))
            prev.save(os.path.splitext(out)[0] + ".preview.png")
            print(f"[OK] {os.path.basename(out)}  p{pn+1}  label='{lab}'")
        except Exception as error:
            print(f"[ERROR] {f}: {error}")

ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest="cmd", required=True)
c = sp.add_parser("check"); c.add_argument("files", nargs="+"); c.add_argument("--role", default=ROLE_DEFAULT)
x = sp.add_parser("apply"); x.add_argument("files", nargs="+"); x.add_argument("--source", required=True)
x.add_argument("--out-dir", required=True); x.add_argument("--role", default=ROLE_DEFAULT); x.add_argument("--suffix", default=" - paraf")
a = ap.parse_args(); cmd_check(a) if a.cmd == "check" else cmd_apply(a)
```
