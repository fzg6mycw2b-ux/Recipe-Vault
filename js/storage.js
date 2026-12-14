    // ---------- INDEXEDDB & STORAGE HELPERS ----------
    const IDB_NAME = 'RecipeVaultV2PreviewDB';
    const IDB_STORE = 'kv';
    let idbPromise = null;

    function openRecipeDb() {
      if (idbPromise) return idbPromise;
      idbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('IndexedDB unavailable'));
          return;
        }
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      });
      return idbPromise;
    }

    async function idbGet(key) {
      const db = await openRecipeDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    async function idbSet(key, value) {
      const db = await openRecipeDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }

    async function migrateFromLocalStorageIfNeeded(key, fallbackKey = null) {
      try {
        const existing = await idbGet(key);
        if (existing !== undefined) return existing;
      } catch (e) {
        // Fall through to localStorage
      }
      let raw = null;
      try {
        raw = localStorage.getItem(key) || (fallbackKey ? localStorage.getItem(fallbackKey) : null);
      } catch (e) {}
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          await idbSet(key, parsed);
          try {
            localStorage.removeItem(key);
          } catch (e) {}
          return parsed;
        } catch (e) {}
      }
      return undefined;
    }

    function getActiveRecipeStorageKey() {
      return state.sync.vaultId ? `${STORAGE_KEY}_vault_${state.sync.vaultId}` : STORAGE_KEY;
    }

    function getActiveShoppingStorageKey() {
      return state.sync.vaultId ? `${SHOPPING_KEY}_vault_${state.sync.vaultId}` : SHOPPING_KEY;
    }

    function getActiveTombstonesStorageKey() {
      return state.sync.vaultId ? `${SYNC_TOMBSTONES_KEY}_${state.sync.vaultId}` : SYNC_TOMBSTONES_KEY;
    }

    async function loadState() {
      await loadTombstones();
      const recipeKey = getActiveRecipeStorageKey();
      const fallbackRecipeKey = state.sync.vaultId ? null : STORAGE_KEY;
      try {
        let parsed = await migrateFromLocalStorageIfNeeded(recipeKey, fallbackRecipeKey);
        if (parsed === undefined && fallbackRecipeKey === null) {
          // If switching into a brand new vault with no local vault cache yet, stay undefined so starter recipes or cloud sync can populate
        }
        if (Array.isArray(parsed)) {
          state.recipes = parsed.map(r => ({
            ...r,
            ingredients: Array.isArray(r.ingredients) ? r.ingredients.map(stripLeadingMarkers).filter(Boolean) : []
          }));
        } else {
          state.recipes = structuredClone(STARTER_RECIPES);
        }
      } catch (e) {
        try {
          const raw = localStorage.getItem(recipeKey) || (fallbackRecipeKey ? localStorage.getItem(fallbackRecipeKey) : null);
          const parsed = raw ? JSON.parse(raw) : null;
          state.recipes = Array.isArray(parsed)
            ? parsed.map(r => ({ ...r, ingredients: Array.isArray(r.ingredients) ? r.ingredients.map(stripLeadingMarkers).filter(Boolean) : [] }))
            : structuredClone(STARTER_RECIPES);
        } catch (err) {
          state.recipes = structuredClone(STARTER_RECIPES);
        }
      }

      const shopKey = getActiveShoppingStorageKey();
      const fallbackShopKey = state.sync.vaultId ? null : SHOPPING_KEY;
      try {
        const parsedShop = await migrateFromLocalStorageIfNeeded(shopKey, fallbackShopKey);
        if (Array.isArray(parsedShop)) {
          state.shopping = parsedShop;
        } else {
          state.shopping = [];
        }
      } catch (e) {
        try {
          const rawShop = localStorage.getItem(shopKey) || (fallbackShopKey ? localStorage.getItem(fallbackShopKey) : null);
          const parsedShop = rawShop ? JSON.parse(rawShop) : [];
          state.shopping = Array.isArray(parsedShop) ? parsedShop : [];
        } catch (err) {
          state.shopping = [];
        }
      }
    }

    async function saveTombstones() {
      const key = getActiveTombstonesStorageKey();
      try {
        await idbSet(key, state.tombstones || {});
        try { localStorage.removeItem(key); } catch (e) {}
      } catch (e) {
        try { localStorage.setItem(key, JSON.stringify(state.tombstones || {})); } catch (err) {}
      }
    }

    async function loadTombstones() {
      const key = getActiveTombstonesStorageKey();
      try {
        const parsed = await migrateFromLocalStorageIfNeeded(key);
        state.tombstones = (parsed && typeof parsed === 'object') ? parsed : {};
      } catch (e) {
        try {
          const raw = localStorage.getItem(key);
          state.tombstones = raw ? JSON.parse(raw) : {};
        } catch (err) {
          state.tombstones = {};
        }
      }
    }

    async function saveRecipes() {
      const key = getActiveRecipeStorageKey();
      try {
        await idbSet(key, state.recipes);
        try { localStorage.removeItem(key); } catch (e) {}
      } catch (e) {
        try {
          localStorage.setItem(key, JSON.stringify(state.recipes));
        } catch (err) {
          showToast('Storage full — consider exporting a JSON backup or removing large photos.');
        }
      }
    }

    async function saveShopping(skipCloud = false) {
      const key = getActiveShoppingStorageKey();
      try {
        await idbSet(key, state.shopping);
        try { localStorage.removeItem(key); } catch (e) {}
      } catch (e) {
        try { localStorage.setItem(key, JSON.stringify(state.shopping)); } catch (err) {}
      }
      if (!skipCloud && isCloudSyncEnabled() && state.sync.syncShopping) {
        pushShoppingToCloud();
      }
    }

