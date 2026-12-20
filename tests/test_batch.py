"""Run with python -m unittest discover tests."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import pymupdf as pdf

ROOT = Path(__file__).resolve().parents[1]


def letter(path, gap=17, source=False):
    with pdf.open() as doc:
        page = doc.new_page()
        for y, text in [(400, "Direktur,"), (480, "Dr. Example"), (480 + gap, "NIP 123")]:
            page.insert_text((260, y), text)
        if source:
            page.draw_rect((226, 463, 243, 480), fill=(0, 0, 0))
            image = pdf.Pixmap(pdf.csRGB, (0, 0, 67, 31), False)
            image.clear_with(128)
            page.insert_image((45, 45, 112, 76), pixmap=image)
        doc.save(path)


class Batch(unittest.TestCase):
    def test_apply(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            source = base / "source.pdf"
            letter(source, source=True)
            files = []
            for folder in ["a", "b"]:
                path = base / folder / "letter.pdf"
                path.parent.mkdir()
                letter(path)
                files.append(path)
            bad = base / "bad.pdf"
            bad.write_bytes(b"invalid")
            loose = base / "loose.pdf"
            letter(loose, gap=26)
            out = base / "out"
            subprocess.run([sys.executable, ROOT / "skill/scripts/paraf.py", "apply",
                            "--source", source, "--out-dir", out, bad, loose, *files], check=True)
            results = sorted(out.glob("*.pdf"))
            self.assertEqual(len(results), 2)
            for result in results:
                self.assertTrue(result.name.startswith("letter"))
                self.assertTrue(result.with_suffix(".preview.png").exists())
                with pdf.open(result) as doc:
                    self.assertNotIn((67, 31), [item[2:4] for item in doc[0].get_images(full=True)])

    def test_skill_copy(self):
        embedded = (ROOT / "skill/SKILL.md").read_text().split("```python\n")[1].split("```")[0]
        self.assertEqual(embedded, (ROOT / "skill/scripts/paraf.py").read_text())
