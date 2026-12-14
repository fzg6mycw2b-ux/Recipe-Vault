    // ---------- RENDERING: LIBRARY ----------
    function getFilteredRecipes() {
      const q = state.search.trim().toLowerCase();
      let list = state.recipes.filter(r => {
        if (state.category === 'Favorites' && !r.favorite) return false;
        if (state.category !== 'All' && state.category !== 'Favorites' && r.category !== state.category) return false;
        if (!q) return true;
        const haystack = [
          r.title,
          r.category,
          ...(r.tags || []),
          ...(r.ingredients || [])
        ].join(' ').toLowerCase();
        return haystack.includes(q);
      });

      if (state.sort === 'az') {
        list.sort((a, b) => a.title.localeCompare(b.title));
      } else if (state.sort === 'quickest') {
        list.sort((a, b) => ((a.prepTime || 0) + (a.cookTime || 0)) - ((b.prepTime || 0) + (b.cookTime || 0)));
      }
      return list;
    }

    function renderCategoryPills() {
      const container = document.getElementById('category-pills');
      container.innerHTML = '';
      CATEGORIES.forEach(cat => {
        const active = state.category === cat;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = active
          ? 'px-3.5 py-1.5 rounded-full text-xs font-semibold bg-orange-700 text-white whitespace-nowrap shadow-xs transition-all'
          : 'px-3.5 py-1.5 rounded-full text-xs font-medium bg-stone-100 text-stone-700 hover:bg-stone-200 whitespace-nowrap transition-all';
        btn.textContent = cat === 'Favorites' ? '♥ Favorites' : cat;
        btn.addEventListener('click', () => {
          state.category = cat;
          renderLibrary();
        });
        container.appendChild(btn);
      });
    }

    function renderLibrary() {
      renderCategoryPills();
      const grid = document.getElementById('recipe-grid');
      const empty = document.getElementById('library-empty');
      const countEl = document.getElementById('library-count');
      const filtered = getFilteredRecipes();

      countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'recipe' : 'recipes'}`;
      grid.innerHTML = '';

      if (filtered.length === 0) {
        grid.classList.add('hidden');
        empty.classList.remove('hidden');
      } else {
        grid.classList.remove('hidden');
        empty.classList.add('hidden');

        filtered.forEach(r => {
          const totalTime = (Number(r.prepTime) || 0) + (Number(r.cookTime) || 0);
          const card = document.createElement('article');
          card.className = 'group bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-xs hover:shadow-md hover:border-orange-300 transition-all cursor-pointer flex flex-col';

          card.innerHTML = `
            <div class="relative aspect-[4/3] bg-stone-100 overflow-hidden">
              ${r.image
                ? `<img src="${escapeHtml(r.image)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${escapeHtml(r.title)}" class="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300" />`
                : `<div class="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-orange-50 to-amber-100 text-orange-800">
                    <i data-lucide="utensils" class="w-9 h-9 opacity-60"></i>
                   </div>`
              }
              <div class="absolute top-3 left-3 flex items-center gap-1.5">
                <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/95 text-stone-800 shadow-xs backdrop-blur">${escapeHtml(r.category)}</span>
                ${r.hasScannedSheet ? `<span class="px-2 py-1 rounded-full text-[11px] font-semibold bg-stone-900/80 text-white backdrop-blur">Sheet</span>` : ''}
              </div>
              <button type="button" data-fav-id="${escapeHtml(r.id)}" aria-label="Toggle favorite" aria-pressed="${!!r.favorite}" class="fav-card-btn absolute top-3 right-3 w-8 h-8 rounded-full bg-white/95 shadow-xs flex items-center justify-center hover:scale-105 transition-transform">
                <i data-lucide="heart" class="w-4 h-4 ${r.favorite ? 'fill-red-500 text-red-500' : 'text-stone-500'}"></i>
              </button>
            </div>
            <div class="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <h3 class="font-bold text-stone-900 text-base leading-snug group-hover:text-orange-700 transition-colors line-clamp-2">${escapeHtml(r.title)}</h3>
              </div>
              <div class="flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-stone-100">
                <span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3.5 h-3.5"></i> ${totalTime} min</span>
                <span class="inline-flex items-center gap-1"><i data-lucide="users" class="w-3.5 h-3.5"></i> Serves ${escapeHtml(r.servings)}</span>
                <span>${r.ingredients.length} items</span>
              </div>
            </div>
          `;

          card.tabIndex = 0;
          card.setAttribute('aria-label', 'Open ' + r.title);
          card.addEventListener('keydown', e => {
            if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openRecipeDetail(r.id); }
          });
          const photo = card.querySelector('img');
          if (photo) photo.addEventListener('error', () => {
            const placeholder = document.createElement('div');
            placeholder.className = 'w-full h-full flex items-center justify-center bg-orange-50 text-orange-800 text-sm';
            placeholder.textContent = 'Photo unavailable';
            photo.replaceWith(placeholder);
          }, { once: true });
          card.addEventListener('click', (e) => {
            if (e.target.closest('.fav-card-btn')) return;
            openRecipeDetail(r.id);
          });

          const favBtn = card.querySelector('.fav-card-btn');
          favBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleFavorite(r.id);
          });

          grid.appendChild(card);
        });
      }

      refreshIcons();
    }

