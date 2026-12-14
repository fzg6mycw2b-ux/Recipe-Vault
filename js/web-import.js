// Same-origin import client. No public CORS relays, Jina, or AI for website URLs.
async function readWebResponse(url, ms, options = {}, kind = 'text', parentSignal = null) {
  const ctrl = new AbortController();
  let timer, rejectAbort;
  const stopped = new Promise((_, reject) => { rejectAbort = reject; });
  const abort = () => {
    ctrl.abort();
    const error = new Error('Request cancelled or timed out');
    error.name = 'AbortError';
    rejectAbort(error);
  };
  try {
    if (parentSignal && parentSignal.aborted) abort();
    else if (parentSignal) parentSignal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(abort, Math.max(1, ms));
    const work = (async () => {
      if (ctrl.signal.aborted) throw new Error('Request cancelled');
      const res = await fetch(url, { ...options, signal: ctrl.signal });
      const body = kind === 'json' ? await res.json() : await res.text();
      return { ok: res.ok, status: res.status, body };
    })();
    return await Promise.race([work, stopped]);
  } finally {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', abort);
  }
}

let activeWebImport = null;
function resetWebImportButton() {
  const btn = document.getElementById('btn-fetch-url');
  btn.disabled = false;
  btn.textContent = 'Fetch';
}
function cancelWebImport(notify = false) {
  const job = activeWebImport;
  activeWebImport = null;
  if (job) job.controller.abort();
  resetWebImportButton();
  if (job && notify) webImportStatus('Fetch cancelled. Your existing recipe is unchanged.', 'amber');
}
function webImportStatus(message, tone = 'stone') {
  const status = document.getElementById('url-import-status');
  const colors = { stone: 'text-stone-600', amber: 'text-amber-800', red: 'text-red-700', emerald: 'text-emerald-700' };
  status.textContent = message;
  status.className = 'text-xs leading-relaxed ' + colors[tone];
  status.classList.remove('hidden');
}
function validImportedRecipe(data) {
  return !!(data && typeof data.title === 'string' && data.title.trim() &&
    [data.ingredients, data.steps].every(xs => Array.isArray(xs) && xs.length && xs.every(x => typeof x === 'string' && x.trim())));
}
function applyImportedRecipe(data, source) {
  const field = (id, value) => { document.getElementById('field-' + id).value = value; };
  if (data.title) field('title', data.title);
  if (Number.isFinite(data.servings) && data.servings > 0) field('servings', data.servings);
  if (Number.isFinite(data.prep)) field('prep', data.prep);
  if (Number.isFinite(data.cook)) field('cook', data.cook);
  if (Array.isArray(data.tags) && data.tags.length) field('tags', data.tags.join(', '));
  field('ingredients', data.ingredients.join('\n'));
  field('steps', data.steps.join('\n'));
  if (data.notes) field('notes', data.notes);
  if (!state.uploadedCoverData && typeof data.imageUrl === 'string' && /^https:\/\//i.test(data.imageUrl)) setCoverPhoto(data.imageUrl);
  if (source) state.importedSourceUrl = source;
}
async function fetchRecipeFromUrl() {
  if (activeWebImport) { cancelWebImport(true); return; }
  const input = document.getElementById('field-import-url');
  let raw = input.value.trim();
  if (raw && !/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  let url;
  try { url = new URL(raw); } catch (e) {}
  if (!url || url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    webImportStatus('Enter a public HTTPS recipe page URL.', 'red');
    return;
  }
  url.hash = '';
  input.value = url.href;
  const job = { controller: new AbortController(), editingId: state.editingId };
  activeWebImport = job;
  const current = () => activeWebImport === job && job.editingId === state.editingId;
  const btn = document.getElementById('btn-fetch-url');
  btn.disabled = false;
  btn.textContent = 'Cancel fetch';
  webImportStatus('Reading the recipe card directly…');
  try {
    const res = await readWebResponse('/api/recipe', 30000, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({url:url.href})
    }, 'json', job.controller.signal);
    if (!current()) return;
    if (!res.ok) throw new Error(res.body?.error || 'The recipe service could not read this page.');
    const data = res.body?.recipe;
    if (!validImportedRecipe(data)) throw new Error('No complete recipe card found.');
    applyImportedRecipe(data, data.sourceUrl || url.href);
    webImportStatus('Recipe imported. Review the ingredients, directions and serving size, then save.', 'emerald');
    showToast('Recipe card imported!');
  } catch (e) {
    if (!current()) return;
    const reason = e.name === 'AbortError' ? 'Recipe import timed out.' : e instanceof SyntaxError || e instanceof TypeError ? 'Recipe service unavailable.' : e.message;
    webImportStatus(reason + ' Existing fields are unchanged. Paste the recipe card below if needed.', 'amber');
    document.getElementById('raw-ocr-box').classList.remove('hidden');
  } finally {
    if (current()) { activeWebImport = null; resetWebImportButton(); }
  }
}
