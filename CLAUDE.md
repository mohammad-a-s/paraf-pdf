# paraf-pdf

Adds a paraf or signature to PDF letters. Read README.md for detection rules.

## Branches
- `static-web`: browser app source. A push here deploys the live site.
- `main`: README, Mac tool, Claude skill. It has no `web/`.
- Branch from the one you are changing. Open a PR. Merge only when I say so.
- If README.md or CLAUDE.md changes on one branch, make the same change on the other.

## Security
- This repo is public. Never commit a letter, paraf, signature or patient data.
- Never weaken the PDF and image rules in `.gitignore`.
- Files are processed on the device. Never add uploads, analytics or remote calls.
- Test with synthetic PDFs only.

## Code
- `mac/paraf.py` and `skill/scripts/paraf.py` share detection logic. Change both.
- If the signer block is ambiguous, flag it for manual review. Never guess.
- Interface text is Indonesian.

## Verify before saying "done"
Both branches (needs PyMuPDF):

    python3 -m unittest discover tests

`static-web` only (the last command needs Google Chrome):

    npm --prefix web ci
    npm --prefix web run build
    node --test tests/signer.test.mjs
    npm --prefix web run test:offline

- For placement changes, stamp a synthetic letter and look at the image.
- After a merge to `static-web`, check the deploy and open the live page. If you cannot open it, say so.
