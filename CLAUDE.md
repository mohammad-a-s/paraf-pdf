# paraf-pdf

Adds a paraf or signature to PDF letters. Read README.md for detection rules.

## Branches
- `static-web`: browser app source. A push here deploys the live site.
- `main`: README, Mac tool, Claude skill. It has no `web/` and no browser tests.
- `static-web` also carries `mac/`, `skill/`, `tests/test_batch.py` and `.gitignore`. Keep them the same on both branches.
- Branch from the one you are changing. Open a PR. Merge only when the repo owner says so.
- Mirror README.md and CLAUDE.md changes too. Exception: the README's web test steps and offline section are only on `static-web`.

## Security
- This repo is public. Never commit a letter, paraf, signature or patient data.
- Never weaken the PDF and image rules in `.gitignore`. They miss uppercase extensions, `.docx`, `.webp` and `.heic`, so check `git status` before each commit.
- Files are processed on the device. Never add uploads, analytics or remote calls.
- Test with synthetic PDFs only.

## Code
- Detection logic is in three places: `mac/paraf.py`, `skill/scripts/paraf.py` and the code block in `skill/SKILL.md`. Change all three. The SKILL.md block must match `skill/scripts/paraf.py` exactly.
- If the signer block is ambiguous, flag it for manual review. Never guess.
- Browser app text is Indonesian. Leave the Python tools' messages as they are.

## Verify before saying "done"
Both branches (needs PyMuPDF):

    python3 -m unittest discover tests

`static-web` only (the last command needs Google Chrome):

    npm --prefix web ci
    npm --prefix web run build
    node --test tests/signer.test.mjs
    npm --prefix web run test:offline

- The tests do not cover `mac/paraf.py`. After changing it, run it on a temporary folder with a synthetic letter and `--source`.
- For placement changes, stamp a synthetic letter and look at the image.
- After a merge to `static-web`, check the deploy and open the live page. If you cannot open it, say so.
