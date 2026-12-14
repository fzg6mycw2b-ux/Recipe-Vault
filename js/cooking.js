    // ---------- RENDERING: DETAIL & SCALER ----------
    function openRecipeDetail(id) {
      const recipe = state.recipes.find(r => r.id === id);
      if (!recipe) return;
      state.activeRecipeId = id;
      state.targetServings = Number(recipe.servings) || 4;
      state.checkedIngredients = {};
      state.checkedSteps = {};
      state.instructionMode = 'overview';
      state.showCompletedSteps = false;
      state.expandedUpcomingGroups = {};

      document.getElementById('view-library').classList.add('hidden');
      document.getElementById('view-detail').classList.remove('hidden');
      renderDetail();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function backToLibrary() {
      state.activeRecipeId = null;
      document.getElementById('view-detail').classList.add('hidden');
      document.getElementById('view-library').classList.remove('hidden');
      renderLibrary();
    }

    function renderDetail() {
      const r = state.recipes.find(item => item.id === state.activeRecipeId);
      if (!r) return;

      const img = document.getElementById('detail-image');
      const fallback = document.getElementById('detail-image-fallback');
      const zoomBtn = document.getElementById('btn-zoom-image');
      const sheetBtn = document.getElementById('btn-view-sheet');
      const sheetList = getRecipeSheetImages(r);
      const displayImg = r.image || sheetList[0] || '';
      if (displayImg) {
        img.onerror = () => {
          img.classList.add('hidden');
          fallback.classList.remove('hidden');
          zoomBtn.classList.add('hidden');
        };
        if (img.getAttribute('src') !== displayImg) img.src = displayImg;
        img.alt = r.title;
        img.classList.remove('hidden');
        fallback.classList.add('hidden');
        zoomBtn.classList.remove('hidden');
      } else {
        img.classList.add('hidden');
        fallback.classList.remove('hidden');
        zoomBtn.classList.add('hidden');
      }
      sheetBtn.classList.toggle('hidden', sheetList.length === 0);
      const sheetSpan = sheetBtn.querySelector('span');
      if (sheetSpan) {
        sheetSpan.textContent = sheetList.length > 1 ? `View Sheets (${sheetList.length})` : 'View Recipe Sheet';
      }

      document.getElementById('detail-category').textContent = r.category;
      document.getElementById('detail-ocr-badge').classList.toggle('hidden', !r.hasScannedSheet);
      const srcLink = document.getElementById('detail-source-link');
      if (r.sourceUrl) {
        srcLink.href = r.sourceUrl;
        srcLink.classList.remove('hidden');
      } else {
        srcLink.classList.add('hidden');
      }
      document.getElementById('detail-title').textContent = r.title;
      document.getElementById('detail-prep').textContent = `${r.prepTime || 0} min`;
      document.getElementById('detail-cook').textContent = `${r.cookTime || 0} min`;
      document.getElementById('detail-base-servings').textContent = `${r.servings} servings`;

      const tagsEl = document.getElementById('detail-tags');
      tagsEl.innerHTML = '';
      (r.tags || []).forEach(tag => {
        const span = document.createElement('span');
        span.className = 'px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-xs font-medium';
        span.textContent = `#${tag}`;
        tagsEl.appendChild(span);
      });

      const favBtn = document.getElementById('btn-detail-fav');
      favBtn.innerHTML = `<i data-lucide="heart" class="w-4 h-4 ${r.favorite ? 'fill-red-500 text-red-500' : ''}"></i><span>${r.favorite ? 'Favorited' : 'Favorite'}</span>`;

      // Scaler controls
      const base = Math.max(0.25, Number(r.servings) || 1);
      const ratio = state.targetServings / base;
      const targetInput = document.getElementById('input-target-servings');
      if (document.activeElement !== targetInput) targetInput.value = state.targetServings;
      document.getElementById('scale-ratio-label').textContent = `${Number(ratio.toFixed(2))}× original`;

      document.querySelectorAll('.mult-btn').forEach(btn => {
        const m = parseFloat(btn.dataset.mult);
        const isMatch = Math.abs(ratio - m) < 0.02;
        btn.className = isMatch
          ? 'mult-btn px-2.5 py-1.5 rounded-lg bg-orange-700 text-white shadow-xs transition-all'
          : 'mult-btn px-2.5 py-1.5 rounded-lg text-stone-700 hover:bg-white transition-all';
      });

      document.getElementById('btn-toggle-format').textContent = `Fractions: ${state.useFractions ? 'On' : 'Off'}`;
      document.getElementById('btn-toggle-units').textContent = `Units: ${state.useMetric ? 'Metric' : 'Original'}`;

      // Ingredients list
      const ingUl = document.getElementById('detail-ingredients');
      ingUl.innerHTML = '';
      r.ingredients.forEach((line, idx) => {
        const { qtyText, bodyText } = formatScaledIngredient(line, ratio, state.useFractions, state.useMetric);
        const checked = !!state.checkedIngredients[idx];
        const li = document.createElement('li');
        li.className = 'py-2.5 flex items-start gap-3 cursor-pointer group';
        li.innerHTML = `
          <input type="checkbox" ${checked ? 'checked' : ''} class="mt-1 w-4 h-4 rounded border-stone-300 text-orange-700 focus:ring-orange-600 cursor-pointer" />
          <span class="text-sm leading-relaxed ${checked ? 'line-through text-stone-400' : 'text-stone-800'}">
            ${qtyText ? `<strong class="font-bold text-orange-800 ${checked ? 'text-stone-400' : ''}">${escapeHtml(qtyText)}</strong> ` : ''}${escapeHtml(bodyText)}
          </span>
        `;
        li.addEventListener('click', (e) => {
          if (e.target.tagName !== 'INPUT') {
            state.checkedIngredients[idx] = !checked;
          } else {
            state.checkedIngredients[idx] = e.target.checked;
          }
          renderDetail();
        });
        ingUl.appendChild(li);
      });

      renderRecipeSteps(r);

      const notesCard = document.getElementById('detail-notes-card');
      if (r.notes && r.notes.trim()) {
        notesCard.classList.remove('hidden');
        document.getElementById('detail-notes').textContent = r.notes;
      } else {
        notesCard.classList.add('hidden');
      }

      refreshIcons();
    }

    // The two views share the same original instructions and completion state.
    function getCookingProgress(steps, checked) {
      const total = steps.length;
      let done = 0;
      let current = -1;
      for (let i = 0; i < total; i++) {
        if (checked[i]) done++;
        else if (current === -1) current = i;
      }
      return { total, done, current, prefix: current === -1 ? total : current, percent: total ? Math.round(done / total * 100) : 0 };
    }

    function setInstructionMode(mode) {
      if (mode !== 'overview' && mode !== 'cooking') return;
      state.instructionMode = mode;
      state.showCompletedSteps = false;
      state.expandedUpcomingGroups = {};
      renderActiveRecipeSteps();
    }

    function renderActiveRecipeSteps() {
      const r = state.recipes.find(item => item.id === state.activeRecipeId);
      if (r) renderRecipeSteps(r);
    }

    function toggleRecipeStep(r, index) {
      const before = getCookingProgress(r.steps, state.checkedSteps);
      const advance = state.instructionMode === 'cooking' && index === before.current && !state.checkedSteps[index];
      state.checkedSteps[index] = !state.checkedSteps[index];
      if (advance) {
        state.showCompletedSteps = false;
        state.expandedUpcomingGroups = {};
      } else if (getCookingProgress(r.steps, state.checkedSteps).current !== before.current) {
        state.expandedUpcomingGroups = {};
      }
      renderRecipeSteps(r);
      if (advance) {
        const next = getCookingProgress(r.steps, state.checkedSteps).current;
        const target = document.getElementById(next === -1 ? 'cooking-finished' : 'recipe-step-' + next);
        if (target) target.scrollIntoView({ block: 'nearest', behavior: 'auto' });
      } else {
        // Restore focus for keyboard users after the list is re-rendered.
        const target = document.getElementById('recipe-step-' + index);
        if (target && !target.classList.contains('cooking-collapsed')) {
          const button = target.querySelector('.recipe-step-number');
          if (button && typeof button.focus === 'function') button.focus({ preventScroll: true });
        }
      }
    }

    function getUpcomingGroups(total, current) {
      if (current < 0) return [];
      const groups = [];
      // Keep the next two instructions visible; remaining steps are in groups of five.
      for (let start = current + 3; start < total; start += 5) {
        groups.push({ start, end: Math.min(start + 4, total - 1) });
      }
      return groups;
    }

    function renderRecipeSteps(r) {
      const steps = Array.isArray(r.steps) ? r.steps : [];
      const progress = getCookingProgress(steps, state.checkedSteps);
      const cooking = state.instructionMode === 'cooking';
      const list = document.getElementById('detail-steps');
      const controls = document.getElementById('cooking-controls');
      controls.classList.toggle('is-cooking', cooking);
      document.getElementById('btn-steps-overview').setAttribute('aria-pressed', String(!cooking));
      document.getElementById('btn-steps-cooking').setAttribute('aria-pressed', String(cooking));
      document.getElementById('cooking-progress-label').textContent = progress.done + ' of ' + progress.total + ' done';
      const track = document.getElementById('cooking-progress-track');
      track.setAttribute('aria-valuenow', String(progress.percent));
      track.setAttribute('aria-valuetext', progress.done + ' of ' + progress.total + ' steps completed');
      document.getElementById('cooking-progress-fill').style.width = progress.percent + '%';
      const completed = document.getElementById('btn-cooking-completed');
      completed.classList.toggle('hidden', !cooking || progress.prefix === 0);
      completed.setAttribute('aria-expanded', String(cooking && state.showCompletedSteps));
      completed.textContent = (state.showCompletedSteps ? 'Hide ' : 'Show ') + (progress.prefix === 1 ? 'completed step 1' : 'completed steps 1–' + progress.prefix) + (state.showCompletedSteps ? ' ▴' : ' ▾');
      const finished = document.getElementById('cooking-finished');
      finished.classList.toggle('hidden', !cooking || !progress.total || progress.done !== progress.total);
      list.classList.toggle('is-cooking', cooking);
      list.innerHTML = '';
      const groups = cooking ? getUpcomingGroups(progress.total, progress.current) : [];
      const expanded = state.expandedUpcomingGroups || (state.expandedUpcomingGroups = {});
      steps.forEach((rawStep, idx) => {
        const group = groups.find(g => idx >= g.start && idx <= g.end);
        if (cooking && progress.current >= 0 && idx === progress.current + 1) {
          const heading = document.createElement('li');
          heading.className = 'no-print cooking-list-heading';
          heading.textContent = 'UP NEXT';
          list.appendChild(heading);
        }
        if (group && idx === group.start) {
          if (group === groups[0]) {
            const heading = document.createElement('li');
            heading.className = 'no-print cooking-list-heading';
            heading.textContent = 'LATER IN THE RECIPE';
            list.appendChild(heading);
          }
          const row = document.createElement('li');
          row.className = 'no-print cooking-group-row';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.id = 'cooking-group-' + group.start;
          btn.className = 'cooking-group-toggle';
          btn.setAttribute('aria-expanded', String(!!expanded[group.start]));
          btn.setAttribute('aria-controls', Array.from({length: group.end - group.start + 1}, (_, i) => 'recipe-step-' + (group.start + i)).join(' '));
          const title = group.start === group.end ? 'Step ' + (group.start + 1) : 'Steps ' + (group.start + 1) + '–' + (group.end + 1);
          const count = steps.slice(group.start, group.end + 1).filter((_, i) => state.checkedSteps[group.start + i]).length;
          btn.innerHTML = '<span>' + title + '</span><span class="cooking-group-meta">' + (count ? count + ' done · ' : '') + (expanded[group.start] ? 'Hide ▴' : 'Show ▾') + '</span>';
          btn.addEventListener('click', () => {
            expanded[group.start] = !expanded[group.start];
            renderRecipeSteps(r);
            const replacement = document.getElementById(btn.id);
            if (replacement) replacement.focus({preventScroll:true});
          });
          row.appendChild(btn);
          list.appendChild(row);
        }
        const step = String(rawStep);
        const done = !!state.checkedSteps[idx];
        const current = cooking && idx === progress.current;
        const collapsed = cooking && ((!state.showCompletedSteps && idx < progress.prefix) || (group && !expanded[group.start]));
        const timeMatch = step.match(/(\d+)\s*(minutes?|mins?|hours?|hrs?)/i);
        const mins = timeMatch ? parseInt(timeMatch[1], 10) * (/hour|hr/i.test(timeMatch[2]) ? 60 : 1) : 0;
        const li = document.createElement('li');
        li.id = 'recipe-step-' + idx;
        li.className = 'recipe-step' + (done ? ' is-done' : '') + (current ? ' is-current' : '') + (collapsed ? ' cooking-collapsed' : '');
        if (current) li.setAttribute('aria-current', 'step');
        li.innerHTML =
          '<button type="button" class="recipe-step-number" aria-pressed="' + done + '" aria-label="' + (done ? 'Mark step ' + (idx + 1) + ' incomplete' : 'Mark step ' + (idx + 1) + ' complete') + '">' + (idx + 1) + '</button>' +
          '<div class="recipe-step-content">' +
          (current ? '<div class="no-print recipe-current-label">CURRENT STEP · ' + (idx + 1) + ' OF ' + progress.total + '</div>' : '') +
          '<p class="recipe-step-text">' + escapeHtml(step) + '</p>' +
          (mins > 0 ? '<button type="button" class="step-timer-btn no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-100 text-orange-800 hover:bg-orange-200 text-xs font-semibold transition-colors" data-timer-mins="' + mins + '"><i data-lucide="timer" class="w-3.5 h-3.5"></i> Start ' + mins + ' min timer</button>' : '') +
          (current ? '<button type="button" class="no-print recipe-complete-btn">Complete &amp; continue <span aria-hidden="true">→</span></button>' : '') +
          '</div>';
        li.addEventListener('click', e => {
          const timer = e.target.closest('.step-timer-btn');
          if (timer) {
            e.stopPropagation();
            startTimer(mins * 60, 'Step ' + (idx + 1));
            return;
          }
          toggleRecipeStep(r, idx);
        });
        list.appendChild(li);
      });
      refreshIcons();
    }

