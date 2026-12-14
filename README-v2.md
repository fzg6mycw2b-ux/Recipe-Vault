# Recipe Vault 2 — static preview
The original app remains untouched; the preview uses a separate recipe database.
## Website import
Tap Fetch on a recipe page URL. The app first tries structured browser retrieval. If the publisher blocks it, the app automatically uses Gemini URL context once the user has saved a key from a billing-disabled free-tier project. The API setting is directly beside the URL field and an existing v1 key on the same browser origin can be reused without entering it again. Save & retry resumes the import when setup was required.
No copying and pasting website text is required or presented as a normal workflow. No public relays, Jina, separate backend hosting or extra account. A site or API outage may still prevent an automatic import. The app reports the failure without modifying the existing recipe. One-time free-tier confirmation is necessary because a browser key does not reveal the project's billing status. A paid key must not be used.
Photo scanning retains the existing Gemini path. Key settings are shared with photo scanning. The optional backend code is not deployed or used by the static preview.
Run node tests/static-import.test.js for simulated client flow. Live website, actual Gemini key, and iPhone testing remain release gates.
