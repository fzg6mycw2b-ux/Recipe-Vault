    // ---------- BACKUP / IMPORT ----------
    function exportLibrary() {
      const dataStr = JSON.stringify({ recipes: state.recipes, shopping: state.shopping }, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `recipevault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded!');
    }

    function planBackupMerge(parsed, existingRecipes, existingShopping) {
      const incoming = Array.isArray(parsed) ? parsed : parsed && parsed.recipes;
      if (!Array.isArray(incoming)) throw new Error('Invalid recipe backup');
      const valid = incoming.filter(r => r && typeof r.id === 'string' && r.id &&
        typeof r.title === 'string' && r.title.trim() &&
        Array.isArray(r.ingredients) && r.ingredients.every(x => typeof x === 'string') &&
        Array.isArray(r.steps) && r.steps.every(x => typeof x === 'string'));
      if (valid.length !== incoming.length) throw new Error('Backup has invalid recipes');
      const onlySamples = existingRecipes.length > 0 && existingRecipes.every(r => r.isSample);
      const map = new Map((onlySamples && valid.length ? [] : existingRecipes).map(r=>[r.id,r]));
      const added = [];
      for (const r of valid) {
        if (map.has(r.id)) continue;
        const item = { ...r, servings: Math.max(0.25, Number(r.servings) || 1),
          tags: Array.isArray(r.tags) ? r.tags.filter(x=>typeof x==='string') : [],
          notes: typeof r.notes === 'string' ? r.notes : '', updatedAt: r.updatedAt || Date.now() };
        map.set(item.id,item); added.push(item);
      }
      const shopping = [...existingShopping];
      const key = x => JSON.stringify([x.text,x.source]);
      const shoppingKeys = new Set(shopping.map(key));
      if (!Array.isArray(parsed) && Array.isArray(parsed.shopping)) {
        for (const x of parsed.shopping) {
          if (!x || typeof x.text !== 'string') continue;
          const item = { ...x, source:typeof x.source === 'string' ? x.source : '', checked:!!x.checked };
          if (!shoppingKeys.has(key(item))) { shoppingKeys.add(key(item)); shopping.push(item); }
        }
      }
      return { recipes:[...map.values()], shopping, added };
    }

    function importLibrary(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onerror = () => showToast('Could not read backup file.');
      reader.onload = async ev => {
        try {
          const parsed = JSON.parse(ev.target.result);
          const result = planBackupMerge(parsed,state.recipes,state.shopping);
          state.recipes = result.recipes;
          state.shopping = result.shopping;
          await saveRecipes();
          await saveShopping(true);
          if (isCloudSyncEnabled()) result.added.forEach(r=>pushRecipeToCloud(r));
          renderLibrary();
          renderShopping();
          document.getElementById('modal-backup').classList.add('hidden');
          showToast('Imported ' + result.added.length + ' new recipes and merged the shopping list.');
        } catch (e) { showToast('Could not import backup. Check the file and retry.'); }
      };
      reader.readAsText(file);
    }

