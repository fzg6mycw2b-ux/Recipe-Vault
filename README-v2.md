# Recipe Vault 2 — static preview

This is an isolated development preview with its own IndexedDB and v2 localStorage/cloud namespaces. The original production app and its data remain unchanged.

## Static hosting

Serve index.html, styles.css, js/, assets/, manifest.json and sw.js from a static HTTPS site such as GitHub Pages. No backend deployment is required. The Python backend in backend/ is retained only as a possible future option; the static app never calls it.

## Website importing

1. Direct browser fetch, when the publisher permits cross-origin access. Only JSON-LD Recipe or known recipe-card markup is accepted.
2. Optional Gemini URL context using the existing free-tier key. One 45-second request, no automatic retries, with explicit retrieval metadata verification. A user must opt in and ensure their API project has no paid billing enabled. The app cannot verify the billing status of a key. No Jina, public relay, Google Search grounding, or additional accounts.
3. For blocked pages, open the original page and use Jump to Recipe or Print. Copy the actual card including Ingredients and Instructions, paste it into the recipe card box and tap Auto-Fill Fields. Clipboard HTML is parsed when available; plain text works without AI. Existing form fields remain unchanged on failure.

Photo scanning and other existing functions carry forward from v1. Import a copy of your v1 JSON backup to test your data; do not attach v2 to a production cloud vault. Test real websites and iPhone behavior before replacing the original app.

The tests in tests/static-import.test.js use simulated browser and API responses. They verify control flow, source verification, and parsing logic, not a live Gemini call or real Safari behavior.
