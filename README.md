# paraf-pdf

Adds a paraf (initials) to PDF letters, to the left of the signer's name in the signature block. Built for RS/FK Universitas Airlangga letters (surat tugas, surat pengantar).

Three tools share this repository:
- **Browser app** (live on GitHub Pages): paraf or full signature (tanda tangan). Finds signer blocks with or without a `NIP` line.
- **Mac tool** and **Claude skill** (Python): paraf only. Need a `NIP` line under the name.

The paraf and signatures are **not** in this repository. Keep them locally. `.gitignore` blocks `*.pdf`, `*.png`, `*.jpg`, `*.jpeg` and `*.svg` so letters, paraf and signatures cannot be committed by accident.

## Use in your browser

[Open Paraf PDF](https://mohammad-a-s.github.io/paraf-pdf/)

1. Under **Yang dibubuhkan**, choose **Paraf** or **Tanda tangan**. To add both, run the letter through twice.
2. Select one or more PDF letters under **Surat PDF**.
3. Use **Periksa surat** to see what each letter already has: `PARAF` or `Paraf KOSONG`, and `TTD` or `TTD KOSONG`.
4. Select the source files and choose **Bubuhkan**. Only the empty parts are filled. Review the placement preview, then choose **Unduh PDF**.

The signer field follows the mode: **Paraf** uses `^(Wakil\s+)?Direktur\b`, **Tanda tangan** uses `Ayodhia`. A value you type yourself is kept when you switch.

Default paraf and signature: pick a source file, then choose **Jadikan default**. The file is stored in this browser only (IndexedDB), never uploaded and never in this repository. Next time, **Bubuhkan** uses it when no source is picked. A file you pick still takes precedence. **Hapus default** removes it.
- Do this once on each browser and device you use.
- Clearing site data for the page also removes it.
- Anyone using that browser profile can apply the saved signature. Do not save a default on a shared computer.

Sources:
- **Paraf:** a standalone paraf PDF (under 120 × 120 pt, no text), a previously marked letter, or a PNG/JPG.
- **Tanda tangan:** an SVG of filled outlines (kept as vector, stays sharp), a one-page PDF with one signature and no text (cropped to the ink), or a PNG/JPG with a transparent background. SVGs with strokes, arcs or other shapes are drawn as a picture instead.

Signer block (browser version): a stack of role lines, a gap of more than 20 pt, then the name line in the same column. The **Jabatan atau nama penandatangan** regex must match one of the role lines or the name line, so `Dekan` finds "Dekan / Fakultas Kedokteran …", `Yang Membuat Pernyataan` finds a statement signed by the writer, and part of a name (e.g. `Ayodhia`) finds that person's block. The space between role and name must be free of text across the signature area, and lines that continue a paragraph or a "Nama : …" field, or recipient lines starting with "Yth." or "Kepada", are never treated as a signer block. A `NIP` line under the name is no longer required. When a letter has blocks with a NIP, only those count, so an address block such as "Kepada Yth. / Direktur RSUD …" is ignored.

Placement:
- The paraf goes left of the name line.
- The signature goes in the gap between the role line (e.g. `Direktur,`) and the name, starting at the name's left edge, centred on the name, at most 60 pt high. It never enters the paraf area, so the paraf check is not affected.
- Output names end in ` - paraf.pdf` or ` - ttd.pdf`.

The browser processes the selected files on your device and downloads new copies. Your originals stay intact. A placed signature is a picture of a signature, not a certified electronic signature. Only place a signature with the signer's permission.

How the browser differs from the Python tools:
- A standalone, text-free, single-page paraf PDF keeps the mark in its original vector form. A paraf taken from another letter is rendered as a cropped PNG.
- It reads text positions and a rendered sample near the name, so it can classify a mark differently from the Python tools.
- It flags multiple matching blocks, rotated signer pages and ambiguous graphics for manual review.

## Contents

| Path | What it is |
|---|---|
| `web/` | Browser app. Source on the `static-web` branch, deployed to GitHub Pages. |
| `skill/` | Claude skill (`SKILL.md` + `scripts/paraf.py`). Claude checks a folder, applies the paraf, verifies each result visually, and offers to delete the originals. |
| `mac/` | Standalone tool for macOS. No Claude needed. |

## Mac tool

1. Put `paraf.py`, `Paraf Tanda tangan.command` and `Paraf Yodi (vektor).pdf` in one folder. The script also looks for the paraf file in the folder it processes.
2. Double-click `Paraf Tanda tangan.command`. The first run installs PyMuPDF.
3. For each letter still missing a paraf, it writes `<name> - paraf.pdf`, moves the original to `_asli (belum diparaf)/`, and opens `_preview paraf.png` so you can check the placements.

By default it processes `~/Downloads/Tanda tangan`. Nothing is deleted. Files that already have a paraf are skipped, and files where no signer block is found are reported with `?` and left alone.

If macOS blocks the `.command` file the first time, right-click it and choose Open.

Command line:

```bash
python3 paraf.py                         # process ~/Downloads/Tanda tangan
python3 paraf.py "/path/to/folder"       # process another folder
python3 paraf.py --check                 # report only, change nothing
python3 paraf.py --source paraf.png      # other paraf source (PDF or PNG/JPG)
python3 paraf.py --role "Dekan"          # other signer label (regex)
```

Results per file: `PARAF` (already signed), `KOSONG` (will be parafed), `?` (no matching signer block; check by hand).

## Claude skill

`skill/` is for use inside Claude. Claude asks which paraf source to use, runs `check` on a folder, applies the paraf to the letters that are still empty, looks at the previews, saves results as `<name> - paraf.pdf`, and only deletes the originals after you agree. Deletion is permanent, not to Trash.

Install it the same way you install any Claude skill. The skill's `SKILL.md` expects `paraf.py` at `/home/claude/paraf.py` inside Claude's sandbox; the copy in `mac/` is for running locally and is not used by the skill.

## How detection works (Mac tool and Claude skill)

1. Find each `NIP ...` line.
2. The name block is the lines directly above it, same left edge.
3. The label is the nearest line above the signature gap (e.g. `Direktur,`), matched against the role regex (default: `Direktur` or `Wakil Direktur`).
4. A paraf is "present" if small drawings or images sit within ~75 pt left of the name line.

Paraf sources:
- a paraf-only PDF (whole one-page PDF with no text is used as the paraf),
- a letter that already has a paraf (only the rendered crop is copied after text removal),
- a PNG/JPG (placed at up to 30 pt height, left of the name).

## Troubleshooting

- **`?` / "signer block not found"**: the layout differs from the NIP-below-name pattern, or the label is not Direktur/Wakil Direktur. Open the letter and check by hand, or pass `--role`.
- **Paraf lands in the wrong place**: check `_preview paraf.png`. Positions are taken from the source paraf's offset relative to the name line, so a source taken from a letter with a different layout may need a new source file.
- **Multiple matching signer blocks** call for manual review. The Mac tool and Claude skill apply a paraf only when exactly one block matches.

## Notes

- `mac/paraf.py` and `skill/scripts/paraf.py` are two copies of the same logic with different command-line interfaces. If you change detection, change both.
- Paraf and letters are personal or institutional documents. Keep them out of this repository and out of shared folders.

## Requirements

Python 3.9+ and [PyMuPDF](https://pymupdf.readthedocs.io/):

```bash
python3 -m pip install --user pymupdf
```

## Build and deploy the browser version

The browser app lives in `web/` on the [`static-web` branch](https://github.com/mohammad-a-s/paraf-pdf/tree/static-web). Check out that branch, then build it with Node.js 22.13+ or 24+:

```bash
npm --prefix web ci
npm --prefix web run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory web/dist
```

Open http://127.0.0.1:8000. The build puts the app and its PDF libraries, fonts and worker in `web/dist`.

Pushes to `static-web` run the [GitHub Pages workflow](https://github.com/mohammad-a-s/paraf-pdf/blob/static-web/.github/workflows/pages.yml). It builds and publishes `web/dist` to the live site.

## Placement safeguards and checks

Use a standalone file for browser defaults. A previously marked letter can be used once. Recognized legacy letter defaults are removed when the app loads. Inspect the reported signer, page and preview before downloading. An annotation in the target area can block placement even if it is not a signature.

The Python tools rasterize initials extracted from a letter at 288 dpi to avoid copying unrelated page resources. Wide images are scaled down to fit detection limits. An uncertain name line requires manual review. Check the batch log for individual file errors.

Run the synthetic regression tests from the repository root with Node and PyMuPDF installed.

```sh
node --test tests/signer.test.mjs
python3 -m unittest discover tests
```

## iPhone and offline use

Open the site in Safari, choose Share → Add to Home Screen, enable Open as Web App if offered, and tap Add. Launch from the icon while online. Wait for **Siap digunakan offline** before disconnecting. Choose files downloaded to the device. Set your optional defaults inside the installed app because Safari storage is separate.

The service worker caches only versioned application assets under the project path. Letters, results and previews stay out of the offline cache. Optional defaults remain in IndexedDB. Storage may be cleared by the device. If offline support becomes unavailable, reconnect and reopen the app to repair the cache. Keep separate copies of your sources.

When **Versi baru tersedia** appears, save all results, close every Paraf PDF window and reopen the app. Updates wait for open sessions to end.

After building, run `npm --prefix web run test:offline` with Google Chrome installed. The test serves the build on loopback and uses synthetic documents. On an iPhone, repeat a cold launch in airplane mode, apply a mark, save to Files and verify the resulting PDF.
