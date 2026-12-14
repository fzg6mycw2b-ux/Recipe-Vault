# Recipe Vault 2.0 — development preview

This branch is independent of the production main branch. It uses the existing interface and working photo/cooking functions as a reference, separates the app by responsibility, and replaces website import with a same-origin Python extraction service. It is a rebuild foundation, not a validated production release.

## Run locally
```sh
python -m pip install -r requirements.txt
python backend/server.py
```
Open http://localhost:8000. The entire app and /api/recipe must be served by the backend, not GitHub Pages alone. For a private hosted preview, deploy the Dockerfile to an HTTPS service, set PORT if needed and PUBLIC_ORIGIN to the exact public origin. Do not point the live production Pages deployment at this branch. No extra API key is required for website imports. The Gemini key remains for photo scanning. The existing frontend still uses Tailwind/Lucide/Tesseract CDN scripts; offline behavior is not a release guarantee.

## What changed
- HTML, CSS and 17 separate JavaScript files. Classic scripts load in explicit order so shared UI state and existing functions stay compatible.
- Backend extracts JSON-LD Recipe objects or known WP Recipe Maker, Tasty Recipes and Create recipe-card markup. No whole-article fallback, public CORS relay, Jina, or AI for URL imports. Site-specific blocks and pages without structured data may still fail; manual card paste remains available.
- Public HTTPS only, DNS and redirects validated, TLS certificate verification, connection pinned to checked address, bounded response size and timeout, basic rate and concurrency limits. Production hosting still needs ingress abuse protection and review; this is a private preview server, not a hardened public service.
- New browser storage database and keys; cloud paths use /vaults-v2, never the existing /vaults namespace. Do not reuse a production Firebase configuration. Preview and original vaults are not automatically synchronized.
- To migrate: export a JSON backup from v1, keep the original backup, then import it into v2. Preview import preserves recipe IDs, images, scans, ingredient/step arrays and merges shopping entries. Default samples are replaced by imported data in a sample-only library. Existing non-sample IDs are not overwritten. Verify counts and representative photos before cutover.
- Existing cooking mode, timers, scaling, favorites, shopping, editing, vision and sync UI are carried forward. These are not all browser-regression-tested yet.

## Test commands
```sh
cd backend
python -m unittest -v test_server.py
python -m pip install playwright
python test_browser.py
```
The browser test expects Chromium at /usr/bin/chromium; it uses a local DOM harness and fixture-backed fetch, not an external website. A full real-device and live-site acceptance test remains required.

## Release gates
1. Deploy private HTTPS preview and confirm /healthz.
2. Verify live imports of the Mom On Timeout mac and cheese page and several independent recipe sites. Confirm no blog prose, correct serving count, ingredients, steps, thumbnail.
3. Check photo scanning with existing Gemini key, editing, storage across refresh, cooking flow, timer, scaling, shopping, backup and isolated sync.
4. Import a COPY of v1 backup and verify recipe/scan/thumbnail counts. Keep v1 intact.
5. Only after user approval, plan production cutover with backup and rollback.
