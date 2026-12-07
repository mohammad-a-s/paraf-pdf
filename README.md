# paraf-pdf

Adds a paraf (initials) to PDF letters, to the left of the Direktur or Wakil Direktur name in the signature block. Built for RS/FK Universitas Airlangga letters (surat tugas, surat pengantar), where the signer block is a name line above an `NIP` line.

The paraf itself is **not** in this repository. Keep `Paraf Yodi (vektor).pdf` (or a PNG/JPG of the paraf) locally. `.gitignore` blocks `*.pdf`, `*.png` and `*.jpg` so letters and the paraf cannot be committed by accident.

## Contents

| Path | What it is |
|---|---|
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

## How detection works

1. Find each `NIP ...` line.
2. The name block is the lines directly above it, same left edge.
3. The label is the nearest line above the signature gap (e.g. `Direktur,`), matched against the role regex (default: `Direktur` or `Wakil Direktur`).
4. A paraf is "present" if small drawings or images sit within ~75 pt left of the name line.

Paraf sources:
- a paraf-only PDF (whole one-page PDF with no text is used as the paraf),
- a letter that already has a paraf (its strokes and images are copied, text is removed),
- a PNG/JPG (placed at 30 pt height, left of the name).

## Troubleshooting

- **`?` / "signer block not found"**: the layout differs from the NIP-below-name pattern, or the label is not Direktur/Wakil Direktur. Open the letter and check by hand, or pass `--role`.
- **Paraf lands in the wrong place**: check `_preview paraf.png`. Positions are taken from the source paraf's offset relative to the name line, so a source taken from a letter with a different layout may need a new source file.
- **The Mac tool uses the first signer block it finds**; the Claude skill skips files with more than one. Look at the preview either way.

## Notes

- `mac/paraf.py` and `skill/scripts/paraf.py` are two copies of the same logic with different command-line interfaces. If you change detection, change both.
- Paraf and letters are personal or institutional documents. Keep them out of this repository and out of shared folders.

## Requirements

Python 3.9+ and [PyMuPDF](https://pymupdf.readthedocs.io/):

```bash
python3 -m pip install --user pymupdf
```

## Browser version

`web/` contains a static browser app. Build it with Node.js 22.16+ (or a
supported newer release):

```bash
npm --prefix web ci
npm --prefix web run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory web/dist
```

Open http://127.0.0.1:8000, or serve the contents of `web/dist` from a static
host such as GitHub Pages. The build bundles the PDF libraries, fonts, and
worker. The app reads selected files locally and writes new PDFs through
browser downloads. It does not upload the files or modify the originals.

Use **Periksa surat** for a report or select a paraf source and use
**Bubuhkan paraf** to generate previews and downloads. A standalone,
text-free, single-page paraf PDF keeps the mark in its original vector form.
A paraf taken from another letter is rendered as a cropped PNG. The browser
uses text positions and a rendered sample near the name, so it can classify
marks differently from the Python implementation. It flags multiple matching
blocks, rotated signer pages, and ambiguous graphics for manual review.
