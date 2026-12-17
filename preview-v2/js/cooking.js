    // ---------- RENDERING: DETAIL & SCALER ----------
    function openRecipeDetail(id) {
      const recipe = state.recipes.find(r => r.id === id);
      if (!recipe) return;
      state.activeRecipeId = id;
      state.targetServings = Number(recipe.servings) || 4;
      state.checkedIngredients = {};
      state.checkedSteps = {};
      state.selectedStep = 0;
      state.stepOutlineOpen = false;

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
      if (VaultSecurity.publicUrl(r.sourceUrl)) {
        srcLink.href = VaultSecurity.publicUrl(r.sourceUrl).href;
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

    // One instruction view: current step, compact jump strip and optional outline.
    function getCookingProgress(steps, checked) {
      const total=steps.length;
      let done=0,current=-1;
      for(let i=0;i<total;i++){
        if(checked[i])done++;
        else if(current===-1)current=i;
      }
      return {total,done,current,percent:total?Math.round(done/total*100):0};
    }

    function activeCookingRecipe() {
      return state.recipes.find(r=>r.id===state.activeRecipeId);
    }

    function renderActiveRecipeSteps() {
      const r=activeCookingRecipe();
      if(r)renderRecipeSteps(r);
    }

    function normalizeStepIndex(total, selected, completed) {
      if(!total)return -1;
      const idx=Number.isInteger(selected)?selected:0;
      if(idx===total&&completed===total)return total;
      return Math.min(total-1,Math.max(0,idx));
    }

    function nextCookingIndex(steps, checked, index) {
      // Completing one step never silently completes skipped steps.
      if(!steps.length)return -1;
      const p=getCookingProgress(steps,checked);
      if(p.done===p.total)return p.total;
      if(index<p.total-1)return index+1;
      return p.current;
    }

    function stepDurations(text) {
      // Preserve the source time; for a range, offer the earlier check time.
      const matches=String(text).matchAll(/(\d+(?:\.\d+)?)\s*(?:[-–—]\s*\d+(?:\.\d+)?\s*)?(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi);
      const values=[];
      for(const m of matches){
        const seconds=Math.round(Number(m[1])*(/^(hour|hr)/i.test(m[2])?3600:/^(min)/i.test(m[2])?60:1));
        if(seconds>0&&seconds<=86400&&!values.includes(seconds))values.push(seconds);
      }
      return values.slice(0,3);
    }

    function durationLabel(seconds) {
      if(seconds%3600===0)return seconds/3600+' hr';
      if(seconds%60===0)return seconds/60+' min';
      if(seconds<60)return seconds+' sec';
      return Math.floor(seconds/60)+' min '+seconds%60+' sec';
    }

    function selectCookingStep(index) {
      const r=activeCookingRecipe();
      if(!r||!Array.isArray(r.steps)||!r.steps.length)return;
      state.selectedStep=Math.max(0,Math.min(r.steps.length-1,index));
      state.stepOutlineOpen=false;
      renderRecipeSteps(r);
      const card=document.getElementById('active-step-card');
      // Navigation stays in place unless the reader has scrolled away from the card.
      const rect=card.getBoundingClientRect();
      if(rect.top<90||rect.top>window.innerHeight-120)card.scrollIntoView({block:'start',behavior:'auto'});
    }

    function completeCookingStep() {
      const r=activeCookingRecipe();
      if(!r||!Array.isArray(r.steps)||!r.steps.length)return;
      const idx=normalizeStepIndex(r.steps.length,state.selectedStep,getCookingProgress(r.steps,state.checkedSteps).done);
      if(idx<0||idx>=r.steps.length)return;
      state.checkedSteps[idx]=true;
      state.selectedStep=nextCookingIndex(r.steps,state.checkedSteps,idx);
      state.stepOutlineOpen=false;
      renderRecipeSteps(r);
      const target=document.getElementById(state.selectedStep===r.steps.length?'cooking-finished':'active-step-card');
      const rect=target.getBoundingClientRect();
      if(rect.top<90||rect.top>window.innerHeight-120)target.scrollIntoView({block:'start',behavior:'auto'});
    }

    function undoCookingStep() {
      const r=activeCookingRecipe();
      const idx=state.selectedStep;
      if(!r||!state.checkedSteps[idx])return;
      delete state.checkedSteps[idx];
      renderRecipeSteps(r);
    }

    function restartCookingSteps() {
      state.checkedSteps={};
      state.selectedStep=0;
      state.stepOutlineOpen=false;
      renderActiveRecipeSteps();
    }

    function renderRecipeSteps(r) {
      const steps=Array.isArray(r.steps)?r.steps:[];
      const checked=state.checkedSteps;
      const progress=getCookingProgress(steps,checked);
      const index=normalizeStepIndex(progress.total,state.selectedStep,progress.done);
      state.selectedStep=index;
      const finished=progress.total>0&&index===progress.total;
      const empty=!progress.total;
      const get=id=>document.getElementById(id);
      get('cooking-progress-label').textContent=progress.done+' of '+progress.total+' complete';
      const track=get('cooking-progress-track');
      track.setAttribute('aria-valuenow',String(progress.percent));
      track.setAttribute('aria-valuetext',progress.done+' of '+progress.total+' steps completed');
      get('cooking-progress-fill').style.width=progress.percent+'%';
      get('active-step-card').classList.toggle('hidden',empty||finished);
      get('cooking-finished').classList.toggle('hidden',!finished);
      get('instructions-empty').classList.toggle('hidden',!empty);
      const all=get('btn-all-steps');
      all.disabled=empty;
      all.setAttribute('aria-expanded',String(!!state.stepOutlineOpen));
      get('all-steps-label').textContent=state.stepOutlineOpen?'Hide steps':'All '+progress.total+' steps';
      get('all-steps-chevron').textContent=state.stepOutlineOpen?'⌃':'⌄';
      get('step-outline').classList.toggle('hidden',!state.stepOutlineOpen||empty);

      const strip=get('step-number-strip');
      strip.replaceChildren();
      const outline=get('step-outline-list');
      outline.replaceChildren();
      const print=get('detail-steps');
      print.replaceChildren();
      let selectedButton=null;
      steps.forEach((raw,i)=>{
        const step=String(raw),done=!!checked[i],selected=i===index;
        const jump=document.createElement('button');
        jump.type='button';
        jump.className='step-chip'+(done?' is-done':'')+(selected?' is-selected':'');
        jump.textContent=done&&!selected?'✓':String(i+1);
        jump.setAttribute('aria-label','Step '+(i+1)+(done?', completed':''));
        if(selected){jump.setAttribute('aria-current','step');selectedButton=jump;}
        jump.addEventListener('click',()=>selectCookingStep(i));
        strip.appendChild(jump);
        if(state.stepOutlineOpen){
          const li=document.createElement('li');
          const button=document.createElement('button');
          button.type='button';
          button.className='step-outline-row'+(selected?' is-selected':'')+(done?' is-done':'');
          if(selected)button.setAttribute('aria-current','step');
          const num=document.createElement('span');
          num.className='outline-number';num.textContent=done?'✓':String(i+1);
          const copy=document.createElement('span');
          copy.className='outline-step-text';copy.textContent=step;
          button.append(num,copy);
          button.addEventListener('click',()=>selectCookingStep(i));
          li.appendChild(button);outline.appendChild(li);
        }
        // All unabridged instructions remain printable regardless of selection.
        const li=document.createElement('li');
        li.textContent=step;print.appendChild(li);
      });
      strip.classList.toggle('hidden',empty);
      if(selectedButton){
        // Keep the selected number visible without scrolling the whole page.
        const left=selectedButton.offsetLeft-strip.offsetLeft;
        strip.scrollLeft=Math.max(0,left-(strip.clientWidth-selectedButton.offsetWidth)/2);
      }
      if(empty||finished)return;
      get('active-step-title').textContent='Step '+(index+1)+' of '+progress.total;
      get('active-step-text').textContent=String(steps[index]);
      get('btn-step-prev').disabled=index===0;
      const next=get('btn-step-next');
      next.textContent=checked[index]?'Next step →':progress.done===progress.total-1?'Finish recipe ✓':index===progress.total-1?'Done & continue →':'Done & next →';
      get('btn-step-undo').classList.toggle('hidden',!checked[index]);
      const timers=get('active-step-timers');
      timers.replaceChildren();
      for(const seconds of stepDurations(steps[index])){
        const button=document.createElement('button');
        button.type='button';
        button.className='step-timer-action';
        button.textContent='◷  '+durationLabel(seconds)+' timer';
        button.addEventListener('click',()=>startTimer(seconds,'Step '+(index+1)));
        timers.appendChild(button);
      }
      const hasNext=index+1<steps.length;
      get('next-step-preview').classList.toggle('hidden',!hasNext);
      get('next-step-text').textContent=hasNext?String(steps[index+1]):'';
    }

