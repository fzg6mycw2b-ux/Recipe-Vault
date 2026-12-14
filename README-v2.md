# Recipe Vault 2 — static preview
The original app remains untouched; the preview uses a separate recipe database.
## Website import
Tap Fetch on a recipe page URL. After the user confirmed a successful import on iPhone with a key, the app uses Gemini URL context as the primary import path when a billing-disabled free-tier key is approved. Without a key, direct structured browser retrieval is attempted and setup appears if access fails. The API setting is directly beside the URL field and an existing v1 key on the same browser origin can be reused without entering it again. Save & retry resumes the import when setup was required.
No copying and pasting website text is required or presented as a normal workflow. No public relays, Jina, separate backend hosting or extra account. A site or API outage may still prevent an automatic import. The app reports the failure without modifying the existing recipe. One-time free-tier confirmation is necessary because a browser key does not reveal the project's billing status. A paid key must not be used.
Photo scanning retains the existing Gemini path. Key settings are shared with photo scanning. The optional backend code is not deployed or used by the static preview.
Run node tests/static-import.test.js for simulated client flow. The user reported a successful live import on iPhone using their API key; broader website and regression testing remain release gates.

## Preview 2.0.4
Restores thumbnail metadata fallback (one anonymous Microlink request only if source images are absent or fail; free anonymous limit may apply). The recipe text import remains independent of cover availability. Photo scans send every sheet together to Gemini 3.5 Flash-Lite with minimal reasoning, preserve OCR resolution, and use 3.8 Flash low reasoning only on unsupported/incomplete results. API errors and timeouts stop without cascading retries. Scan cancellation and repeat crop reuse are supported. Actual device scan accuracy and speed still need testing.

## Preview 2.0.5
Replaces Overview/Cooking tabs with one active instruction card, compact numbered jump strip, expandable bounded outline, progress, previous/complete/next controls, step timers, and complete print-only instructions. Recipe text and storage schema are unchanged. Completion tracking stays in the current recipe session as before.

## Preview 2.0.6
Suppress accidental double-tap zoom across the app via CSS touch-action: manipulation, preserving scrolling and pinch zoom. No recipe or import changes. Actual iOS verification remains necessary.
