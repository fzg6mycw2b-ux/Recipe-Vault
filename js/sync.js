    // ---------- CLOUD SYNC & VAULTS ENGINE ----------
    function sanitizeVaultId(raw) {
      return String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9_-]/g, '');
    }

    function normalizeDbUrl(raw) {
      let url = String(raw || '').trim().replace(/\/+$/, '');
      if (url && !/^https?:\/\//i.test(url)) {
        url = 'https://' + url;
      }
      return url;
    }

    function isCloudSyncEnabled() {
      return !!(state.sync.dbUrl && state.sync.vaultId);
    }

    function initSyncConfig() {
      let urlDb = '';
      let urlVault = '';
      try {
        const params = new URLSearchParams(window.location.search);
        urlDb = normalizeDbUrl(params.get('db') || '');
        urlVault = sanitizeVaultId(params.get('vault') || '');
        if (!urlVault && window.location.hash && window.location.hash.includes('vault=')) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          urlVault = sanitizeVaultId(hashParams.get('vault') || '');
        }
        if (urlDb) localStorage.setItem(SYNC_DB_KEY, urlDb);
        if (urlVault) localStorage.setItem(SYNC_VAULT_KEY, urlVault);
        if (urlDb || urlVault) {
          const cleanUrl = window.location.pathname;
          window.history.replaceState({}, document.title, cleanUrl);
        }
      } catch (e) {}

      try {
        const savedDb = normalizeDbUrl(localStorage.getItem(SYNC_DB_KEY) || '');
        const savedVault = sanitizeVaultId(localStorage.getItem(SYNC_VAULT_KEY) || '');
        const savedShopSync = localStorage.getItem(SYNC_SHOPPING_KEY);
        state.sync.dbUrl = urlDb || savedDb || normalizeDbUrl(DEFAULT_SYNC_DB_URL);
        state.sync.vaultId = urlVault || savedVault || '';
        state.sync.syncShopping = savedShopSync === null ? true : savedShopSync === 'true';
      } catch (e) {
        state.sync.dbUrl = normalizeDbUrl(DEFAULT_SYNC_DB_URL);
        state.sync.vaultId = '';
      }

      state.sync.status = isCloudSyncEnabled() ? 'syncing' : 'local';
      updateSyncStatusUi();
    }

    function updateSyncStatusUi() {
      const dot = document.getElementById('sync-status-dot');
      const label = document.getElementById('sync-status-label');
      const modalText = document.getElementById('sync-modal-status-text');
      const modalTime = document.getElementById('sync-modal-last-time');
      const disconnectBtn = document.getElementById('btn-sync-disconnect');
      if (!dot || !label) return;

      dot.className = 'w-2 h-2 rounded-full shrink-0';
      if (!isCloudSyncEnabled()) {
        dot.classList.add('bg-stone-400');
        label.textContent = 'Sync';
        if (modalText) modalText.textContent = 'Local Only (not syncing)';
        if (modalTime) modalTime.textContent = '';
        if (disconnectBtn) disconnectBtn.classList.add('hidden');
      } else {
        if (disconnectBtn) disconnectBtn.classList.remove('hidden');
        if (state.sync.status === 'syncing') {
          dot.classList.add('bg-amber-500', 'animate-pulse');
          label.textContent = state.sync.vaultId;
          if (modalText) modalText.textContent = `Syncing "${state.sync.vaultId}"...`;
        } else if (state.sync.status === 'error') {
          dot.classList.add('bg-red-500');
          label.textContent = state.sync.vaultId;
          if (modalText) modalText.textContent = `Sync error (${state.sync.error || 'check URL/rules'})`;
        } else {
          dot.classList.add('bg-emerald-500');
          label.textContent = state.sync.vaultId;
          if (modalText) modalText.textContent = `Synced to "${state.sync.vaultId}"`;
        }
        if (modalTime) {
          modalTime.textContent = state.sync.lastSyncedAt
            ? 'Updated ' + new Date(state.sync.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : '';
        }
      }
    }

    function getVaultEndpoint(subpath = '') {
      const base = `${state.sync.dbUrl}/vaults-v2/${encodeURIComponent(state.sync.vaultId)}`;
      return subpath ? `${base}/${subpath}.json` : `${base}.json`;
    }

    async function pushRecipeToCloud(recipe) {
      if (!isCloudSyncEnabled() || !recipe || !recipe.id) return;
      try {
        state.sync.status = 'syncing';
        updateSyncStatusUi();
        const res = await fetch(getVaultEndpoint(`recipes/${encodeURIComponent(recipe.id)}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(recipe)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        state.sync.status = 'synced';
        state.sync.lastSyncedAt = Date.now();
        state.sync.error = '';
      } catch (e) {
        state.sync.status = 'error';
        state.sync.error = e.message || 'Network error';
      }
      updateSyncStatusUi();
    }

    async function pushDeleteToCloud(recipeId) {
      if (!isCloudSyncEnabled() || !recipeId) return;
      const tombstone = { id: recipeId, _deleted: true, updatedAt: Date.now() };
      state.tombstones[recipeId] = tombstone.updatedAt;
      saveTombstones();
      try {
        state.sync.status = 'syncing';
        updateSyncStatusUi();
        const res = await fetch(getVaultEndpoint(`recipes/${encodeURIComponent(recipeId)}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tombstone)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        state.sync.status = 'synced';
        state.sync.lastSyncedAt = Date.now();
        state.sync.error = '';
      } catch (e) {
        state.sync.status = 'error';
        state.sync.error = e.message || 'Network error';
      }
      updateSyncStatusUi();
    }

    async function pushShoppingToCloud() {
      if (!isCloudSyncEnabled() || !state.sync.syncShopping) return;
      try {
        const res = await fetch(getVaultEndpoint('shopping'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: state.shopping, updatedAt: Date.now() })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (e) {
        // Non-fatal for shopping list
      }
    }

    async function pushAllRecipesToCloud(recipesToPush) {
      if (!isCloudSyncEnabled()) return false;
      const payload = {};
      recipesToPush.forEach(r => {
        if (r && r.id) {
          payload[r.id] = { ...r, updatedAt: r.updatedAt || Date.now() };
        }
      });
      const res = await fetch(getVaultEndpoint('recipes'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return true;
    }

    async function syncFromCloud({ seedIfEmpty = false, forcePushAll = false, silent = true } = {}) {
      if (!isCloudSyncEnabled() || state.sync.isSyncing) return;
      state.sync.isSyncing = true;
      state.sync.status = 'syncing';
      updateSyncStatusUi();

      try {
        if (forcePushAll) {
          await pushAllRecipesToCloud(state.recipes);
          if (state.sync.syncShopping) await pushShoppingToCloud();
          state.sync.status = 'synced';
          state.sync.lastSyncedAt = Date.now();
          state.sync.error = '';
          state.sync.isSyncing = false;
          updateSyncStatusUi();
          if (!silent) showToast(`Uploaded ${state.recipes.length} recipes to "${state.sync.vaultId}"!`);
          return;
        }

        const res = await fetch(getVaultEndpoint('recipes'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const remoteMap = await res.json();

        if (!remoteMap || typeof remoteMap !== 'object' || Object.keys(remoteMap).length === 0) {
          if (seedIfEmpty && state.recipes.length > 0) {
            await pushAllRecipesToCloud(state.recipes);
            if (state.sync.syncShopping) await pushShoppingToCloud();
            if (!silent) showToast(`Vault "${state.sync.vaultId}" initialized with your recipes!`);
          } else if (!silent) {
            showToast(`Connected to empty vault "${state.sync.vaultId}".`);
          }
        } else {
          const localOnlySamples = state.recipes.length > 0 && state.recipes.every(r => r.isSample);
          const mergedMap = new Map();

          if (!localOnlySamples) {
            state.recipes.forEach(r => {
              if (r && r.id) mergedMap.set(r.id, r);
            });
          }

          Object.values(remoteMap).forEach(rem => {
            if (!rem || !rem.id) return;
            const remTs = rem.updatedAt || 0;
            const localTombstoneTs = state.tombstones[rem.id] || 0;
            if (rem._deleted) {
              if (remTs >= localTombstoneTs) {
                state.tombstones[rem.id] = remTs;
                const existing = mergedMap.get(rem.id);
                if (!existing || (existing.updatedAt || 0) <= remTs) {
                  mergedMap.delete(rem.id);
                }
              }
              return;
            }
            if (localTombstoneTs > remTs) {
              return;
            }
            const existing = mergedMap.get(rem.id);
            if (!existing || remTs >= (existing.updatedAt || 0)) {
              mergedMap.set(rem.id, {
                ...rem,
                ingredients: Array.isArray(rem.ingredients) ? rem.ingredients.map(stripLeadingMarkers).filter(Boolean) : []
              });
            }
          });

          await saveTombstones();
          state.recipes = Array.from(mergedMap.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          await saveRecipes();

          if (state.sync.syncShopping) {
            try {
              const sRes = await fetch(getVaultEndpoint('shopping'));
              if (sRes.ok) {
                const sData = await sRes.json();
                if (sData && Array.isArray(sData.items)) {
                  state.shopping = sData.items;
                  await saveShopping(true);
                  renderShopping();
                }
              }
            } catch (e) {}
          }

          renderLibrary();
          if (state.activeRecipeId) {
            const stillExists = state.recipes.some(r => r.id === state.activeRecipeId);
            if (stillExists) renderDetail();
            else backToLibrary();
          }
          if (!silent) showToast(`Synced "${state.sync.vaultId}"!`);
        }

        state.sync.status = 'synced';
        state.sync.lastSyncedAt = Date.now();
        state.sync.error = '';
      } catch (e) {
        state.sync.status = 'error';
        state.sync.error = e.message || 'Network error';
        if (!silent) showToast(`Sync failed: ${state.sync.error}`);
      } finally {
        state.sync.isSyncing = false;
        updateSyncStatusUi();
      }
    }

    function startSyncPolling() {
      if (state.sync.pollTimer) clearInterval(state.sync.pollTimer);
      state.sync.pollTimer = setInterval(() => {
        if (isCloudSyncEnabled() && document.visibilityState === 'visible') {
          syncFromCloud({ silent: true });
        }
      }, 20000);
    }

