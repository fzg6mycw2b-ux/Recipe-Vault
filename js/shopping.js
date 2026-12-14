    // ---------- SHOPPING LIST ----------
    function renderShopping() {
      const badge = document.getElementById('shopping-badge');
      const uncheckedCount = state.shopping.filter(i => !i.checked).length;
      if (uncheckedCount > 0) {
        badge.textContent = uncheckedCount;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      const listEl = document.getElementById('shopping-items');
      listEl.innerHTML = '';

      if (state.shopping.length === 0) {
        listEl.innerHTML = `
          <div class="text-center py-12 text-stone-400 space-y-2">
            <i data-lucide="shopping-bag" class="w-10 h-10 mx-auto opacity-50"></i>
            <p class="text-sm font-medium text-stone-600">Your shopping list is empty</p>
            <p class="text-xs text-stone-400">Open any recipe and click "Add to Shopping List" to add scaled ingredients.</p>
          </div>
        `;
        refreshIcons();
        return;
      }

      state.shopping.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'flex items-start justify-between gap-2 p-2.5 rounded-xl border border-stone-100 hover:bg-stone-50';
        row.innerHTML = `
          <label class="flex items-start gap-2.5 cursor-pointer flex-1">
            <input type="checkbox" ${item.checked ? 'checked' : ''} class="mt-1 w-4 h-4 rounded border-stone-300 text-orange-700 focus:ring-orange-600" />
            <div>
              <span class="text-sm block ${item.checked ? 'line-through text-stone-400' : 'text-stone-800 font-medium'}">${escapeHtml(item.text)}</span>
              <span class="text-[11px] text-stone-400">${escapeHtml(item.source)}</span>
            </div>
          </label>
          <button type="button" class="remove-shop-btn p-1 text-stone-400 hover:text-red-600" aria-label="Remove item">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        `;
        row.querySelector('input').addEventListener('change', (e) => {
          state.shopping[idx].checked = e.target.checked;
          saveShopping();
          renderShopping();
        });
        row.querySelector('.remove-shop-btn').addEventListener('click', () => {
          state.shopping.splice(idx, 1);
          saveShopping();
          renderShopping();
        });
        listEl.appendChild(row);
      });
      refreshIcons();
    }

    function addScaledToShopping() {
      const r = state.recipes.find(item => item.id === state.activeRecipeId);
      if (!r) return;
      const base = Math.max(0.25, Number(r.servings) || 1);
      const ratio = state.targetServings / base;

      r.ingredients.forEach((line, idx) => {
        if (state.checkedIngredients[idx]) return; // Skip already-checked pantry items
        const { qtyText, bodyText } = formatScaledIngredient(line, ratio, state.useFractions, state.useMetric);
        const fullText = qtyText ? `${qtyText} ${bodyText}` : bodyText;
        state.shopping.push({
          text: fullText,
          source: `${r.title} (${state.targetServings} serv.)`,
          checked: false
        });
      });

      saveShopping();
      renderShopping();
      showToast('Added scaled ingredients to Shopping List!');
    }

