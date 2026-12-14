    // ---------- EVENT BINDINGS ----------
    document.addEventListener('DOMContentLoaded', async () => {
      initSyncConfig();
      await loadState();
      renderLibrary();
      renderShopping();
      if (isCloudSyncEnabled()) {
        syncFromCloud({ seedIfEmpty: true, silent: true });
      }
      startSyncPolling();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          tickTimer();
          if (isCloudSyncEnabled()) syncFromCloud({ silent: true });
        }
      });
      window.addEventListener('focus', () => {
        if (isCloudSyncEnabled()) syncFromCloud({ silent: true });
      });

      document.getElementById('btn-home').addEventListener('click', backToLibrary);
      document.getElementById('btn-back-library').addEventListener('click', backToLibrary);

      document.getElementById('search-input').addEventListener('input', (e) => {
        state.search = e.target.value;
        renderLibrary();
      });

      document.getElementById('sort-select').addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderLibrary();
      });

      document.getElementById('btn-reset-filters').addEventListener('click', () => {
        state.search = '';
        state.category = 'All';
        document.getElementById('search-input').value = '';
        renderLibrary();
      });

      document.getElementById('btn-add-recipe').addEventListener('click', () => openRecipeForm(null));
      document.getElementById('btn-empty-add').addEventListener('click', () => openRecipeForm(null));
      const closeRecipeForm = () => { cancelWebImport(); document.getElementById('modal-recipe-form').classList.add('hidden'); };
      document.getElementById('btn-close-form').addEventListener('click', closeRecipeForm);
      document.getElementById('btn-cancel-form').addEventListener('click', closeRecipeForm);
      document.getElementById('recipe-form').addEventListener('submit', saveRecipeForm);

      // Dropzone & Photo
      const dropzone = document.getElementById('dropzone');
      const photoInput = document.getElementById('photo-input');
      photoInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length) {
          handleImageFiles(e.target.files, 'sheet');
        }
        e.target.value = '';
      });
      const coverInput = document.getElementById('cover-photo-input');
      coverInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length) {
          handleImageFiles(e.target.files, 'cover');
        }
      });
      document.getElementById('btn-remove-cover').addEventListener('click', () => {
        coverInput.value = '';
        setCoverPhoto('');
      });
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('border-orange-500'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('border-orange-500'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('border-orange-500');
        handleImageFiles(e.dataTransfer.files, 'sheet');
      });

      document.getElementById('btn-add-more-photo').addEventListener('click', () => photoInput.click());
      document.getElementById('btn-remove-photo').addEventListener('click', () => {
        photoInput.value = '';
        setFormPhotos([]);
      });
      document.getElementById('btn-run-ocr').addEventListener('click', runOcrOnPhoto);
      document.getElementById('btn-toggle-gemini-key').addEventListener('click', () => {
        const box = document.getElementById('gemini-key-box');
        box.classList.toggle('hidden');
        try {
          const existing = localStorage.getItem(GEMINI_KEY_STORAGE) || '';
          if (existing) document.getElementById('field-gemini-key').value = existing;
        } catch (e) {}
      });
      document.getElementById('btn-save-gemini-key').addEventListener('click', () => {
        const key = document.getElementById('field-gemini-key').value.trim();
        if (!key) {
          showToast('Paste a Google AI Studio key first.');
          return;
        }
        try { localStorage.setItem(GEMINI_KEY_STORAGE, key); } catch (e) {}
        document.getElementById('gemini-key-box').classList.add('hidden');
        updateAiScanStatusUi();
        runOcrOnPhoto();
      });
      document.getElementById('btn-fetch-url').addEventListener('click', fetchRecipeFromUrl);
      document.getElementById('btn-crop-from-sheet').addEventListener('click', async () => {
        if (!state.uploadedSheetPhotos || state.uploadedSheetPhotos.length === 0) {
          showToast('Upload your recipe sheet photo(s) first.');
          return;
        }
        let geminiKey = '';
        try { geminiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim(); } catch (e) {}
        if (!geminiKey) {
          document.getElementById('gemini-key-box').classList.remove('hidden');
          showToast('Enable AI Vision Scan first to auto-crop the dish photo.');
          return;
        }
        const btn = document.getElementById('btn-crop-from-sheet');
        btn.disabled = true;
        btn.textContent = 'Cropping dish photo...';
        try {
          const data = await runGeminiVisionScan(geminiKey);
          if (data && data.coverCrop && Array.isArray(data.coverCrop.box_2d)) {
            const idx = Math.max(0, Math.min(state.uploadedSheetPhotos.length - 1, Number(data.coverCrop.sheetIndex) || 0));
            const targetSheet = state.uploadedSheetPhotos[idx];
            const cropped = targetSheet ? await cropImageFromSheet(targetSheet.ocrUrl || targetSheet.storageUrl, data.coverCrop.box_2d) : '';
            if (cropped) {
              setCoverPhoto(cropped);
              showToast('Cropped dish photo from recipe sheet!');
            } else {
              showToast('Could not detect a dish photo on the sheet.');
            }
          } else {
            showToast('Could not detect a dish photo on the sheet.');
          }
        } catch (err) {
          showToast('AI Vision error — try again in a few seconds.');
        } finally {
          btn.disabled = false;
          btn.innerHTML = '<i data-lucide="crop" class="w-3.5 h-3.5 text-orange-700"></i><span>Crop Dish Photo from Sheet</span>';
          refreshIcons();
        }
      });
      document.getElementById('btn-show-recipe-paste').addEventListener('click', () => {
        document.getElementById('paste-card-mode').checked = true;
        revealRecipePaste(document.getElementById('field-import-url').value);
        document.getElementById('raw-ocr-text').focus();
      });
      document.getElementById('raw-ocr-text').addEventListener('paste', e => {
        const raw = e.clipboardData?.getData('text/plain') || '';
        const html = e.clipboardData?.getData('text/html') || '';
        if (document.getElementById('paste-card-mode').checked && html && pasteWebsiteRecipe(raw, html)) {
          e.preventDefault();
          e.target.value = raw;
        }
      });
      document.getElementById('btn-reparse-ocr').addEventListener('click', async () => {
        const rawText = document.getElementById('raw-ocr-text').value.trim();
        if (!rawText) {
          showToast('Paste recipe text first.');
          return;
        }
        const websiteInput = document.getElementById('field-import-url').value.trim();
        if (websiteInput || state.importedSourceUrl || document.getElementById('paste-card-mode').checked || /^(?:URL Source|Markdown Content):/im.test(rawText)) {
          pasteWebsiteRecipe(rawText);
          return;
        }
        let geminiKey = '';
        try { geminiKey = (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim(); } catch (e) {}
        if (geminiKey) {
          const btn = document.getElementById('btn-reparse-ocr');
          const orig = btn.textContent;
          btn.disabled = true;
          btn.textContent = 'Parsing...';
          try {
            const aiParsed = await extractRecipeFromTextWithGemini(rawText.slice(0, 45000), geminiKey);
            if (hasValidRecipe(aiParsed)) {
              if (aiParsed.title) document.getElementById('field-title').value = aiParsed.title;
              if (aiParsed.servings) document.getElementById('field-servings').value = aiParsed.servings;
              if (aiParsed.prep !== undefined) document.getElementById('field-prep').value = aiParsed.prep;
              if (aiParsed.cook !== undefined) document.getElementById('field-cook').value = aiParsed.cook;
              if (Array.isArray(aiParsed.tags) && aiParsed.tags.length) document.getElementById('field-tags').value = aiParsed.tags.join(', ');
              if (Array.isArray(aiParsed.ingredients) && aiParsed.ingredients.length) document.getElementById('field-ingredients').value = aiParsed.ingredients.join('\n');
              if (Array.isArray(aiParsed.steps) && aiParsed.steps.length) document.getElementById('field-steps').value = aiParsed.steps.join('\n');
              if (aiParsed.notes) document.getElementById('field-notes').value = aiParsed.notes;
              showToast('Auto-filled fields with AI!');
              return;
            }
          } catch (e) {
          } finally {
            btn.disabled = false;
            btn.textContent = orig;
          }
        }
        applyParsedOcr(rawText);
      });

      // Detail Actions & Scaler
      document.getElementById('btn-steps-overview').addEventListener('click', () => setInstructionMode('overview'));
      document.getElementById('btn-steps-cooking').addEventListener('click', () => setInstructionMode('cooking'));
      document.getElementById('btn-cooking-completed').addEventListener('click', () => {
        state.showCompletedSteps = !state.showCompletedSteps;
        renderActiveRecipeSteps();
      });
      document.getElementById('btn-detail-fav').addEventListener('click', () => toggleFavorite(state.activeRecipeId));
      document.getElementById('btn-detail-edit').addEventListener('click', () => openRecipeForm(state.activeRecipeId));
      document.getElementById('btn-detail-print').addEventListener('click', () => window.print());
      document.getElementById('btn-detail-delete').addEventListener('click', () => openDeleteModal(state.activeRecipeId));
      document.getElementById('btn-cancel-delete').addEventListener('click', () => document.getElementById('modal-delete').classList.add('hidden'));
      document.getElementById('btn-confirm-delete').addEventListener('click', confirmDelete);
      document.getElementById('btn-wake-lock').addEventListener('click', toggleWakeLock);

      function openLightbox(images, startIndex = 0) {
        const list = (images || []).filter(Boolean);
        if (!list.length) return;
        state.lightboxImages = list;
        state.lightboxIndex = Math.max(0, Math.min(startIndex, list.length - 1));
        const tabsEl = document.getElementById('lightbox-tabs');
        tabsEl.innerHTML = '';
        if (list.length > 1) {
          tabsEl.classList.remove('hidden');
          list.forEach((src, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const label = idx === 0 ? 'Side 1 (Front)' : (idx === 1 ? 'Side 2 (Back)' : `Sheet ${idx + 1}`);
            btn.textContent = label;
            btn.className = idx === state.lightboxIndex
              ? 'px-3 py-1 rounded-full text-xs font-semibold bg-orange-700 text-white'
              : 'px-3 py-1 rounded-full text-xs font-medium text-stone-200 hover:bg-white/15';
            btn.addEventListener('click', () => openLightbox(list, idx));
            tabsEl.appendChild(btn);
          });
        } else {
          tabsEl.classList.add('hidden');
        }
        document.getElementById('lightbox-img').src = list[state.lightboxIndex];
        document.getElementById('modal-lightbox').classList.remove('hidden');
      }

      document.getElementById('btn-zoom-image').addEventListener('click', () => {
        const r = state.recipes.find(item => item.id === state.activeRecipeId);
        const sheetList = getRecipeSheetImages(r);
        const imgSrc = r && (r.image || sheetList[0]);
        if (imgSrc) openLightbox([imgSrc], 0);
      });
      document.getElementById('btn-view-sheet').addEventListener('click', () => {
        const r = state.recipes.find(item => item.id === state.activeRecipeId);
        const sheetList = getRecipeSheetImages(r);
        if (sheetList.length) openLightbox(sheetList, 0);
      });
      document.getElementById('btn-close-lightbox').addEventListener('click', () => document.getElementById('modal-lightbox').classList.add('hidden'));

      document.getElementById('btn-servings-minus').addEventListener('click', () => {
        const step = state.targetServings <= 2 ? 0.5 : 1;
        state.targetServings = Math.max(0.25, Number((state.targetServings - step).toFixed(2)));
        renderDetail();
      });
      document.getElementById('btn-servings-plus').addEventListener('click', () => {
        const step = state.targetServings < 2 ? 0.5 : 1;
        state.targetServings = Number((state.targetServings + step).toFixed(2));
        renderDetail();
      });
      const servingsInput = document.getElementById('input-target-servings');
      servingsInput.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (Number.isFinite(val) && val >= 0.25) {
          state.targetServings = val;
          renderDetail();
        }
      });
      servingsInput.addEventListener('blur', () => { servingsInput.value = state.targetServings; });
      servingsInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          servingsInput.blur();
        }
      });
      document.querySelectorAll('.mult-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = state.recipes.find(item => item.id === state.activeRecipeId);
          if (!r) return;
          const mult = parseFloat(btn.dataset.mult);
          state.targetServings = Number((r.servings * mult).toFixed(2));
          renderDetail();
        });
      });
      document.getElementById('btn-toggle-format').addEventListener('click', () => {
        state.useFractions = !state.useFractions;
        renderDetail();
      });
      document.getElementById('btn-toggle-units').addEventListener('click', () => {
        state.useMetric = !state.useMetric;
        renderDetail();
      });

      // Shopping List
      document.getElementById('btn-add-to-shopping').addEventListener('click', addScaledToShopping);
      document.getElementById('btn-open-shopping').addEventListener('click', () => {
        renderShopping();
        document.getElementById('modal-shopping').classList.remove('hidden');
      });
      document.getElementById('btn-close-shopping').addEventListener('click', () => document.getElementById('modal-shopping').classList.add('hidden'));
      document.getElementById('btn-copy-shopping').addEventListener('click', () => {
        const text = state.shopping.map(i => `${i.checked ? '[x]' : '[ ]'} ${i.text}`).join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('Shopping list copied!')).catch(() => fallbackCopy(text));
        } else {
          fallbackCopy(text);
        }
      });
      document.getElementById('btn-clear-checked-shopping').addEventListener('click', () => {
        state.shopping = state.shopping.filter(i => !i.checked);
        saveShopping();
        renderShopping();
      });
      document.getElementById('btn-clear-all-shopping').addEventListener('click', () => {
        state.shopping = [];
        saveShopping();
        renderShopping();
      });

      // Timer
      document.getElementById('btn-quick-timer').addEventListener('click', () => startTimer(10 * 60, '10m Kitchen Timer'));
      document.getElementById('btn-timer-close').addEventListener('click', () => {
        clearInterval(state.timerInterval);
        state.timerRunning = false;
        document.getElementById('timer-widget').classList.add('hidden');
      });
      document.getElementById('btn-timer-toggle').addEventListener('click', () => {
        if (state.timerRunning) {
          tickTimer();
          if (!state.timerRunning) return;
          state.timerRunning = false;
          clearInterval(state.timerInterval);
        } else {
          if (state.timerSecondsLeft <= 0) return;
          state.timerDeadline = Date.now() + state.timerSecondsLeft * 1000;
          state.timerRunning = true;
          clearInterval(state.timerInterval);
          state.timerInterval = setInterval(tickTimer, 250);
        }
        document.getElementById('btn-timer-toggle').textContent = state.timerRunning ? 'Pause' : 'Resume';
      });
      document.getElementById('btn-timer-add1m').addEventListener('click', () => {
        if (state.timerRunning) {
          tickTimer();
          if (state.timerRunning) state.timerDeadline += 60000;
        }
        state.timerSecondsLeft += 60;
        if (!state.timerRunning) document.getElementById('btn-timer-toggle').textContent = 'Start';
        updateTimerDisplay();
      });
      document.getElementById('btn-timer-reset').addEventListener('click', () => {
        clearInterval(state.timerInterval);
        state.timerSecondsLeft = state.timerInitialSeconds;
        state.timerRunning = false;
        document.getElementById('btn-timer-toggle').textContent = 'Start';
        updateTimerDisplay();
      });

      // Cloud Sync & Vaults
      document.getElementById('btn-open-sync').addEventListener('click', () => {
        document.getElementById('sync-db-url').value = state.sync.dbUrl || '';
        document.getElementById('sync-vault-id').value = state.sync.vaultId || '';
        document.getElementById('sync-shopping-toggle').checked = state.sync.syncShopping;
        updateSyncStatusUi();
        document.getElementById('modal-sync').classList.remove('hidden');
        refreshIcons();
      });
      document.getElementById('btn-close-sync').addEventListener('click', () => document.getElementById('modal-sync').classList.add('hidden'));
      document.getElementById('btn-gen-vault').addEventListener('click', () => {
        const adj = ['sunny', 'warm', 'garlic', 'sage', 'honey', 'golden', 'cozy', 'amber'];
        const noun = ['kitchen', 'pantry', 'skillet', 'table', 'hearth', 'oven', 'bistro'];
        const num = Math.floor(100 + Math.random() * 900);
        const code = `${adj[Math.floor(Math.random() * adj.length)]}-${noun[Math.floor(Math.random() * noun.length)]}-${num}`;
        document.getElementById('sync-vault-id').value = code;
      });
      document.getElementById('btn-sync-connect').addEventListener('click', async () => {
        const dbUrl = normalizeDbUrl(document.getElementById('sync-db-url').value);
        const vaultId = sanitizeVaultId(document.getElementById('sync-vault-id').value);
        const syncShopping = document.getElementById('sync-shopping-toggle').checked;
        const seedIfEmpty = document.getElementById('sync-seed-empty').checked;
        if (!dbUrl || !vaultId) {
          showToast('Please enter both a Firebase Database URL and a Vault Code.');
          return;
        }
        const vaultChanged = vaultId !== state.sync.vaultId;
        state.sync.dbUrl = dbUrl;
        state.sync.vaultId = vaultId;
        state.sync.syncShopping = syncShopping;
        try {
          localStorage.setItem(SYNC_DB_KEY, dbUrl);
          localStorage.setItem(SYNC_VAULT_KEY, vaultId);
          localStorage.setItem(SYNC_SHOPPING_KEY, String(syncShopping));
        } catch (e) {}
        if (vaultChanged) {
          const prevRecipes = state.recipes;
          await loadState();
          if (seedIfEmpty && state.recipes.every(r => r.isSample) && prevRecipes.some(r => !r.isSample)) {
            state.recipes = prevRecipes;
            await saveRecipes();
          }
          renderLibrary();
          renderShopping();
        }
        await syncFromCloud({ seedIfEmpty, silent: false });
      });
      document.getElementById('btn-sync-now').addEventListener('click', () => {
        if (!isCloudSyncEnabled()) {
          showToast('Enter a Database URL and Vault Code first, then click Save & Sync.');
          return;
        }
        syncFromCloud({ seedIfEmpty: false, silent: false });
      });
      document.getElementById('btn-sync-push-local').addEventListener('click', () => {
        if (!isCloudSyncEnabled()) {
          showToast('Connect to a vault first.');
          return;
        }
        syncFromCloud({ forcePushAll: true, silent: false });
      });
      document.getElementById('btn-sync-copy-link').addEventListener('click', () => {
        const dbUrl = normalizeDbUrl(document.getElementById('sync-db-url').value || state.sync.dbUrl);
        const vaultId = sanitizeVaultId(document.getElementById('sync-vault-id').value || state.sync.vaultId);
        if (!vaultId) {
          showToast('Enter a Vault Code first.');
          return;
        }
        const base = window.location.origin + window.location.pathname;
        const params = new URLSearchParams();
        params.set('vault', vaultId);
        if (dbUrl && dbUrl !== normalizeDbUrl(DEFAULT_SYNC_DB_URL)) {
          params.set('db', dbUrl);
        }
        const shareUrl = `${base}?${params.toString()}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(() => showToast('Share link copied!')).catch(() => fallbackCopy(shareUrl));
        } else {
          fallbackCopy(shareUrl);
        }
      });
      document.getElementById('btn-sync-disconnect').addEventListener('click', async () => {
        const currentRecipes = state.recipes;
        const currentShopping = state.shopping;
        state.sync.vaultId = '';
        state.sync.status = 'local';
        state.sync.lastSyncedAt = null;
        state.sync.error = '';
        try {
          localStorage.removeItem(SYNC_VAULT_KEY);
        } catch (e) {}
        state.recipes = currentRecipes;
        state.shopping = currentShopping;
        await saveRecipes();
        await saveShopping(true);
        await loadTombstones();
        updateSyncStatusUi();
        document.getElementById('sync-vault-id').value = '';
        showToast('Disconnected — using local browser storage.');
      });

      // Backup
      document.getElementById('btn-open-backup').addEventListener('click', () => document.getElementById('modal-backup').classList.remove('hidden'));
      document.getElementById('btn-close-backup').addEventListener('click', () => document.getElementById('modal-backup').classList.add('hidden'));
      document.getElementById('btn-export-json').addEventListener('click', exportLibrary);
      document.getElementById('import-json-input').addEventListener('change', (e) => importLibrary(e.target.files[0]));
    });

    function fallbackCopy(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast('Shopping list copied!');
      } catch (e) {
        showToast('Could not copy automatically.');
      }
      ta.remove();
    }
  

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  