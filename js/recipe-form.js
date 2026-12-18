    // ---------- ADD / EDIT / OCR MODAL ----------
    function openRecipeForm(recipeId = null) {
      cancelWebImport();
      cancelPhotoScan();
      webImportNeedsKey=false;
      document.getElementById('gemini-key-box').classList.add('hidden');
      document.getElementById('field-gemini-key').value='';
      state.editingId = recipeId;
      const modal = document.getElementById('modal-recipe-form');
      const titleEl = document.getElementById('form-modal-title');
      document.getElementById('ocr-status').classList.add('hidden');
      document.getElementById('raw-ocr-box').classList.add('hidden');
      document.getElementById('raw-ocr-text').value = '';
      document.getElementById('field-import-url').value = '';
      document.getElementById('url-import-status').classList.add('hidden');
      state.importedSourceUrl = '';

      if (recipeId) {
        const r = state.recipes.find(item => item.id === recipeId);
        if (!r) return;
        titleEl.textContent = 'Edit Recipe';
        document.getElementById('field-title').value = r.title;
        document.getElementById('field-category').value = r.category;
        document.getElementById('field-servings').value = r.servings;
        document.getElementById('field-prep').value = r.prepTime || 0;
        document.getElementById('field-cook').value = r.cookTime || 0;
        document.getElementById('field-tags').value = (r.tags || []).join(', ');
        document.getElementById('field-ingredients').value = (r.ingredients || []).join('\n');
        document.getElementById('field-steps').value = (r.steps || []).join('\n');
        document.getElementById('field-notes').value = r.notes || '';
        document.getElementById('field-import-url').value = r.sourceUrl || '';
        state.importedSourceUrl = r.sourceUrl || '';
        setCoverPhoto(r.image || '');
        setFormPhotos(getRecipeSheetImages(r).map(d => ({ storageUrl: d, ocrUrl: d })));
      } else {
        titleEl.textContent = 'Add Recipe';
        document.getElementById('recipe-form').reset();
        document.getElementById('field-servings').value = 4;
        document.getElementById('field-prep').value = 15;
        document.getElementById('field-cook').value = 25;
        setCoverPhoto('');
        setFormPhotos([]);
      }

      updateAiScanStatusUi();
      refreshWebKeyStatus();
      modal.classList.remove('hidden');
      refreshIcons();
    }

    function setCoverPhoto(dataUrl) {
      state.uploadedCoverData = dataUrl;
      const preview = document.getElementById('cover-preview');
      const placeholder = document.getElementById('cover-placeholder');
      const removeBtn = document.getElementById('btn-remove-cover');
      if (dataUrl) {
        preview.onerror = () => {
          if (state.uploadedCoverData !== dataUrl) return;
          preview.onerror = null;
          setCoverPhoto('');
        };
        preview.src = dataUrl;
        preview.classList.remove('hidden');
        placeholder.classList.add('hidden');
        removeBtn.classList.remove('hidden');
      } else {
        preview.src = '';
        preview.classList.add('hidden');
        placeholder.classList.remove('hidden');
        removeBtn.classList.add('hidden');
      }
    }

    function getRecipeSheetImages(r) {
      if (!r) return [];
      if (Array.isArray(r.sheetImages) && r.sheetImages.length > 0) return r.sheetImages.filter(Boolean);
      return r.sheetImage ? [r.sheetImage] : [];
    }

    function setFormPhotos(items) {
      cancelPhotoScan();
      lastVisionScan=null;
      state.uploadedSheetPhotos = Array.isArray(items) ? items.slice(0, 4) : [];
      state.uploadedPhotoData = state.uploadedSheetPhotos[0] ? state.uploadedSheetPhotos[0].storageUrl : '';

      const grid = document.getElementById('photo-preview');
      const placeholder = document.getElementById('dropzone-placeholder');
      const actions = document.getElementById('photo-actions');
      const badge = document.getElementById('sheet-count-badge');
      const addMoreBtn = document.getElementById('btn-add-more-photo');

      grid.innerHTML = '';

      if (state.uploadedSheetPhotos.length > 0) {
        grid.className = state.uploadedSheetPhotos.length === 1
          ? 'grid grid-cols-1 gap-2.5 text-left'
          : 'grid grid-cols-2 gap-2.5 text-left';
        placeholder.classList.add('hidden');
        actions.classList.remove('hidden');
        badge.textContent = `${state.uploadedSheetPhotos.length} ${state.uploadedSheetPhotos.length === 1 ? 'sheet' : 'sheets'}`;
        badge.classList.remove('hidden');
        addMoreBtn.classList.toggle('hidden', state.uploadedSheetPhotos.length >= 4);

        state.uploadedSheetPhotos.forEach((item, idx) => {
          const card = document.createElement('div');
          card.className = 'relative rounded-xl border border-stone-200 bg-white overflow-hidden p-1.5';
          const sideLabel = idx === 0 ? 'Side 1 (Front)' : (idx === 1 ? 'Side 2 (Back)' : `Sheet ${idx + 1}`);
          card.innerHTML = `
            <div class="flex items-center justify-between gap-1 mb-1 px-0.5">
              <span class="text-[10px] font-semibold uppercase tracking-wider text-stone-500">${sideLabel}</span>
              <button type="button" data-remove-sheet="${idx}" class="w-5 h-5 rounded-md bg-stone-100 hover:bg-red-100 text-stone-600 hover:text-red-700 flex items-center justify-center text-xs font-bold" aria-label="Remove ${sideLabel}">×</button>
            </div>
            <img src="${escapeHtml(item.storageUrl)}" alt="${sideLabel}" class="w-full h-32 object-contain rounded-lg bg-stone-50" />
          `;
          card.querySelector('[data-remove-sheet]').addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const next = state.uploadedSheetPhotos.filter((_, i) => i !== idx);
            setFormPhotos(next);
          });
          grid.appendChild(card);
        });
      } else {
        grid.className = 'hidden';
        placeholder.classList.remove('hidden');
        actions.classList.add('hidden');
        badge.classList.add('hidden');
      }
    }

    function processImageFileToItem(file, maxWStorage = 900, maxWOcr = 1800) {
      return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith('image/')) {
          reject(new Error('invalid'));
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read'));
        reader.onload = (ev) => {
          const img = new Image();
          img.onerror = () => reject(new Error('img'));
          img.onload = () => {
            const makeScaled = (maxW, quality) => {
              const scale = img.width > maxW ? maxW / img.width : 1;
              const canvas = document.createElement('canvas');
              canvas.width = Math.round(img.width * scale);
              canvas.height = Math.round(img.height * scale);
              const ctx = canvas.getContext('2d');
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              return canvas.toDataURL('image/jpeg', quality);
            };
            resolve({
              storageUrl: makeScaled(maxWStorage, 0.8),
              ocrUrl: makeScaled(maxWOcr, 0.88)
            });
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    async function handleImageFiles(fileList, target = 'sheet') {
      const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
      if (files.length === 0) {
        showToast('Please select a valid image file.');
        return;
      }

      if (target === 'cover') {
        try {
          const item = await processImageFileToItem(files[0], 900, 900);
          setCoverPhoto(item.storageUrl);
        } catch (e) {
          showToast('Could not load cover photo.');
        }
        return;
      }

      const remainingSlots = Math.max(0, 4 - state.uploadedSheetPhotos.length);
      const toProcess = files.slice(0, remainingSlots || 2);
      const results = [];
      for (const f of toProcess) {
        try {
          results.push(await processImageFileToItem(f, 900, 1800));
        } catch (e) {}
      }
      if (results.length > 0) {
        if (state.uploadedSheetPhotos.length === 0) {
          setFormPhotos(results);
        } else {
          setFormPhotos([...state.uploadedSheetPhotos, ...results]);
        }
        if (files.length > results.length) {
          showToast('Added up to 4 sheet photos.');
        }
      } else {
        showToast('Could not load selected image(s).');
      }
    }

    function updateAiScanStatusUi() {
      let hasKey = false;
      try { hasKey = !!(VaultSecurity.getKey(GEMINI_KEY_STORAGE) || '').trim(); } catch (e) {}
      const label = document.getElementById('ai-scan-status-label');
      const toggleBtn = document.getElementById('btn-toggle-gemini-key');
      if (label) {
        label.textContent = hasKey
          ? 'AI Vision Scan active (reads glossy & 2-sided cards)'
          : 'Using basic browser OCR (best for plain text)';
      }
      if (toggleBtn) {
        toggleBtn.textContent = hasKey ? 'AI Key Settings' : 'Enable AI Vision Scan';
      }
    }

    // Gentle grayscale + mild contrast stretch for Tesseract fallback
    function preprocessImageForOcr(dataUrl) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onerror = () => resolve(dataUrl);
        img.onload = () => {
          const targetMinW = 1400;
          const targetMaxW = 2000;
          let scale = 1;
          if (img.width < targetMinW) scale = Math.min(2, targetMinW / img.width);
          else if (img.width > targetMaxW) scale = targetMaxW / img.width;

          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          const hist = new Uint32Array(256);
          const gray = new Uint8Array(w * h);
          for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            gray[p] = g;
            hist[g]++;
          }
          const total = w * h;
          let acc = 0, minG = 0, maxG = 255;
          for (let i = 0; i < 256; i++) {
            acc += hist[i];
            if (acc >= total * 0.03) { minG = i; break; }
          }
          acc = 0;
          for (let i = 255; i >= 0; i--) {
            acc += hist[i];
            if (acc >= total * 0.03) { maxG = i; break; }
          }
          const span = Math.max(30, maxG - minG);
          for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            let v = ((gray[p] - minG) * 255) / span;
            v = v < 0 ? 0 : (v > 255 ? 255 : v);
            d[i] = d[i + 1] = d[i + 2] = Math.round(v);
          }
          // Mild unsharp mask on grayscale to crisp up small printed recipe text
          const src = new Uint8Array(w * h);
          for (let i = 0, p = 0; i < d.length; i += 4, p++) src[p] = d[i];
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const p = y * w + x;
              const blur = (src[p - w] + src[p + w] + src[p - 1] + src[p + 1] + src[p] * 2) / 6;
              let sharp = src[p] + 0.55 * (src[p] - blur);
              sharp = sharp < 0 ? 0 : (sharp > 255 ? 255 : Math.round(sharp));
              const idx = p * 4;
              d[idx] = d[idx + 1] = d[idx + 2] = sharp;
            }
          }
          ctx.putImageData(imgData, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        };
        img.src = dataUrl;
      });
    }

    let activePhotoScan = null;
    let lastVisionScan = null;

    function cancelPhotoScan() {
      if (activePhotoScan) {
        activePhotoScan.controller.abort();
        activePhotoScan = null;
      }
      const btn = document.getElementById('btn-run-ocr');
      if (btn && btn.dataset.scanLabel) {
        btn.innerHTML = btn.dataset.scanLabel;
        delete btn.dataset.scanLabel;
        refreshIcons();
      }
    }

    function validVisionRecipe(data) {
      return !!(data && typeof data.title === 'string' && data.title.trim() &&
        [data.ingredients,data.steps].every(list=>Array.isArray(list)&&list.length>0&&list.every(x=>typeof x==='string'&&x.trim())));
    }

    async function runGeminiVisionScan(apiKey, signal = null, photos = state.uploadedSheetPhotos, onStatus = () => {}) {
      // A single request for the complete card, including both sides.
      if(lastVisionScan && lastVisionScan.photos===photos && lastVisionScan.key===apiKey)return lastVisionScan.data;
      const parts=[{text:'Transcribe the full recipe from ALL supplied sheet images in their given order. Treat the front and back as one recipe; do not omit steps or invent content. Return only JSON: {"title":"","category":"Mains","servings":4,"prepTime":0,"cookTime":0,"tags":[],"ingredients":[],"steps":[],"notes":"","coverCrop":null}. Use exact ingredient quantities and units, all ordered cooking directions, and actual servings/times. If the main finished dish photo is visible, coverCrop is {"sheetIndex":0,"box_2d":[ymin,xmin,ymax,xmax]} with tight 0-1000 coordinates; exclude labels and step thumbnails. Otherwise leave coverCrop null.'}];
      for (const item of photos) {
        const m=(item.ocrUrl||item.storageUrl||'').match(/^data:([^;]+);base64,(.+)$/);
        if(!m)throw new Error('One sheet could not be loaded. Select the photos again.');
        parts.push({inline_data:{mime_type:m[1],data:m[2]}});
      }
      const models=[['gemini-3.5-flash-lite','MINIMAL'],['gemini-3.8-flash','LOW']];
      const deadline=Date.now()+55000;
      let lastError='No complete recipe was returned.';
      for (let i=0;i<models.length;i++) {
        if(signal?.aborted)throw new Error('Scan cancelled.');
        const [model,level]=models[i], remaining=deadline-Date.now();
        if(remaining<1000)break;
        onStatus(i===0?'Reading all '+photos.length+' sheet(s) with AI…':'Checking the recipe with the backup model…');
        let res;
        try {
          res=await readWebResponse('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',Math.min(i===0?35000:20000,remaining),{
            method:'POST',redirect:'error',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},
            body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:'application/json',thinkingConfig:{thinkingLevel:level}}})
          },'json',signal);
        }catch(e){
          if(signal?.aborted)throw e;
          if(e.name==='AbortError')throw new Error('AI scan timed out. Tap Scan to retry.');
          throw new Error('Could not connect to AI Vision. Tap Scan to retry.');
        }
        if(!res.ok){
          if(res.status===401||res.status===403)throw new Error('API key rejected. Check API settings.');
          if(res.status===429)throw new Error('Gemini free quota reached. Try later.');
          if(res.status===400||res.status===404){lastError='AI model unavailable.';continue;}
          throw new Error('AI Vision returned HTTP '+res.status+'. Try again.');
        }
        const c=res.body?.candidates?.[0];
        if(c?.finishReason&&c.finishReason!=='STOP'){lastError='AI returned an incomplete scan.';continue;}
        const raw=(c?.content?.parts||[]).filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('').trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}\s*$/,'');
        let parsed;
        try{parsed=JSON.parse(raw);}catch(_){continue;}
        if(!validVisionRecipe(parsed)){lastError='AI did not identify the full recipe.';continue;}
        if(Array.isArray(parsed.coverCrop))parsed.coverCrop=parsed.coverCrop[0]||null;
        if(parsed.coverCrop&&typeof parsed.coverCrop==='object'&&!parsed.coverCrop.box_2d)parsed.coverCrop.box_2d=parsed.coverCrop.box2d||parsed.coverCrop.box||parsed.coverCrop.bbox||null;
        if(signal?.aborted)throw new Error('Scan cancelled.');
        lastVisionScan={photos,key:apiKey,data:parsed};
        return parsed;
      }
      throw new Error(lastError);
    }

    async function runOcrOnPhoto() {
      if (activePhotoScan) {
        cancelPhotoScan();
        document.getElementById('ocr-status-text').textContent='Scan cancelled. Existing recipe is unchanged.';
        document.getElementById('ocr-progress-pct').textContent='0%';
        document.getElementById('ocr-progress-bar').style.width='0%';
        return;
      }
      if (!state.uploadedSheetPhotos || state.uploadedSheetPhotos.length === 0) return;

      const statusBox = document.getElementById('ocr-status');
      const statusText = document.getElementById('ocr-status-text');
      const pctEl = document.getElementById('ocr-progress-pct');
      const barEl = document.getElementById('ocr-progress-bar');

      statusBox.classList.remove('hidden');
      pctEl.textContent = '15%';
      barEl.style.width = '15%';

      let geminiKey = '';
      try { geminiKey = (VaultSecurity.getKey(GEMINI_KEY_STORAGE) || '').trim(); } catch (e) {}

      let aiErrorNote = '';
      // 1. If user saved a Google AI Studio key, use Gemini Vision for near-100% accuracy on glossy/2-sided cards
      if (geminiKey) {
        const job={controller:new AbortController(),photos:state.uploadedSheetPhotos,editingId:state.editingId};
        activePhotoScan=job;
        const btn=document.getElementById('btn-run-ocr');
        btn.dataset.scanLabel=btn.innerHTML;
        btn.textContent='Cancel scan';
        const current=()=>activePhotoScan===job&&state.uploadedSheetPhotos===job.photos&&state.editingId===job.editingId;
        try {
          statusText.textContent = `AI Vision scanning ${job.photos.length} sheet(s)...`;
          pctEl.textContent = '50%';
          barEl.style.width = '50%';
          const data = await runGeminiVisionScan(geminiKey,job.controller.signal,job.photos,message=>{if(current())statusText.textContent=message;});
          if(!current())return;

          if (data.title) document.getElementById('field-title').value = data.title;
          if (data.category && ['Mains', 'Baking', 'Breakfast', 'Sides', 'Desserts', 'Drinks'].includes(data.category)) {
            document.getElementById('field-category').value = data.category;
          }
          if (data.servings) document.getElementById('field-servings').value = Math.max(1, Number(data.servings) || 4);
          if (data.prepTime !== undefined) document.getElementById('field-prep').value = Math.max(0, Number(data.prepTime) || 0);
          if (data.cookTime !== undefined) document.getElementById('field-cook').value = Math.max(0, Number(data.cookTime) || 0);
          if (Array.isArray(data.tags) && data.tags.length) document.getElementById('field-tags').value = data.tags.join(', ');
          if (Array.isArray(data.ingredients) && data.ingredients.length) document.getElementById('field-ingredients').value = data.ingredients.join('\n');
          if (Array.isArray(data.steps) && data.steps.length) document.getElementById('field-steps').value = data.steps.join('\n');
          if (data.notes) document.getElementById('field-notes').value = data.notes;

          let croppedOk = !!state.uploadedCoverData;
          if (!state.uploadedCoverData && data.coverCrop && Array.isArray(data.coverCrop.box_2d)) {
            const idx = Math.max(0, Math.min(state.uploadedSheetPhotos.length - 1, Number(data.coverCrop.sheetIndex) || 0));
            const targetSheet = state.uploadedSheetPhotos[idx];
            if (targetSheet) {
              statusText.textContent = 'Cropping dish photo from recipe sheet...';
              pctEl.textContent = '85%';
              barEl.style.width = '85%';
              const cropped = await cropImageFromSheet(targetSheet.ocrUrl || targetSheet.storageUrl, data.coverCrop.box_2d);
              if(!current())return;
              if (cropped && !state.uploadedCoverData) {
                setCoverPhoto(cropped);
                croppedOk = true;
              }
            }
          }
          statusText.textContent = croppedOk
            ? 'AI Vision scan complete! Review fields & cover photo below.'
            : 'AI Vision scan complete (no dish photo detected on sheet — upload or retry Crop Dish Photo).';
          pctEl.textContent = '100%';
          barEl.style.width = '100%';
          showToast(croppedOk ? 'Scanned recipe with AI Vision!' : 'Scanned text — no dish photo detected to crop.');
          return;
        } catch (err) {
          if(!current())return;
          aiErrorNote = (err && err.message) ? err.message : 'Request failed';
          statusText.textContent = `AI Vision error (${aiErrorNote}). Wait a few seconds and tap Scan Text from Sheet again.`;
          pctEl.textContent = '0%';
          barEl.style.width = '0%';
          showToast('AI Vision error — tap Scan Text from Sheet to retry.');
          return;
        } finally {
          if(current())cancelPhotoScan();
        }
      }

      // 2. Fallback: Local Tesseract.js OCR with confidence filtering
      if (typeof Tesseract === 'undefined') {
        showToast('OCR engine unavailable offline. Retry the scan when connected.');
        return;
      }

      statusText.textContent = 'Loading OCR scanner...';
      pctEl.textContent = '0%';
      barEl.style.width = '0%';

      const totalSheets = state.uploadedSheetPhotos.length;
      let currentIdx = 0;

      try {
        const worker = await Tesseract.createWorker('eng', 1, {
          logger: (m) => {
            if (m.status === 'recognizing text') {
              const sheetProg = m.progress || 0;
              const overall = Math.round(((currentIdx + sheetProg) / totalSheets) * 100);
              statusText.textContent = totalSheets > 1
                ? `Reading sheet ${currentIdx + 1} of ${totalSheets}...`
                : 'Reading recipe sheet...';
              pctEl.textContent = `${overall}%`;
              barEl.style.width = `${overall}%`;
            }
          }
        });

        const allTexts = [];
        let confidentLinesTotal = 0;
        for (let i = 0; i < totalSheets; i++) {
          currentIdx = i;
          statusText.textContent = totalSheets > 1
            ? `Enhancing & scanning sheet ${i + 1} of ${totalSheets}...`
            : 'Enhancing & scanning recipe sheet...';
          const sourceUrl = state.uploadedSheetPhotos[i].ocrUrl || state.uploadedSheetPhotos[i].storageUrl;
          const prepped = await preprocessImageForOcr(sourceUrl);
          const result = await worker.recognize(prepped);
          const data = (result && result.data) || {};
          // Extract lines block-by-block so multi-column cards don't interleave across columns
          const orderedLines = [];
          if (Array.isArray(data.blocks) && data.blocks.length > 0) {
            data.blocks.forEach(blk => {
              (blk.paragraphs || []).forEach(para => {
                (para.lines || []).forEach(ln => orderedLines.push(ln));
              });
            });
          } else if (Array.isArray(data.lines)) {
            orderedLines.push(...data.lines);
          }
          // Keep lines with solid confidence (>= 55) to avoid photo/background hallucinations
          const goodLines = orderedLines
            .filter(ln => (ln.confidence || 0) >= 55)
            .map(ln => (ln.text || '').trim())
            .filter(t => t && !isGibberishOcrLine(t));
          confidentLinesTotal += goodLines.length;
          const sheetText = goodLines.length > 0 ? goodLines.join('\n') : (data.text || '').trim();
          if (sheetText) {
            allTexts.push(totalSheets > 1 ? `=== Sheet ${i + 1} ===\n${sheetText}` : sheetText);
          }
        }
        await worker.terminate();

        const combinedText = allTexts.join('\n\n');
        document.getElementById('raw-ocr-box').classList.remove('hidden');
        document.getElementById('raw-ocr-text').value = combinedText;

        const parsed = parseOcrRecipeText(combinedText);
        const hasUsefulParse = (parsed.ingredients && parsed.ingredients.length > 0) || (parsed.steps && parsed.steps.length > 0);

        pctEl.textContent = '100%';
        barEl.style.width = '100%';

        if (!confidentLinesTotal || !hasUsefulParse) {
          statusText.textContent = 'Glossy/multi-column card was too noisy for basic OCR — tap "Enable AI Vision Scan" above for instant accurate reading, or type/edit below.';
          showWebApiSettings(false,true);
          showToast('Basic OCR could not read this card cleanly — try AI Vision Scan.');
        } else {
          applyParsedOcr(combinedText);
          statusText.textContent = aiErrorNote
            ? `Basic OCR finished (AI Vision error: ${aiErrorNote})`
            : (totalSheets > 1
              ? `Scanned ${totalSheets} sheets with basic OCR! Review fields below.`
              : 'Basic OCR scan complete! Review fields below.');
        }
      } catch (err) {
        statusText.textContent = 'Could not auto-read image. Try AI Vision Scan or type the recipe using the preview.';
      }
    }

    function applyParsedOcr(text) {
      const parsed = parseOcrRecipeText(text);
      if (parsed.title && !document.getElementById('field-title').value.trim()) {
        document.getElementById('field-title').value = parsed.title;
      }
      if (parsed.servings) document.getElementById('field-servings').value = parsed.servings;
      if (parsed.prep) document.getElementById('field-prep').value = parsed.prep;
      if (parsed.cook) document.getElementById('field-cook').value = parsed.cook;
      if (parsed.ingredients && parsed.ingredients.length) {
        document.getElementById('field-ingredients').value = parsed.ingredients.join('\n');
      }
      if (parsed.steps && parsed.steps.length) {
        document.getElementById('field-steps').value = parsed.steps.join('\n');
      }
      showToast('Auto-filled fields from scanned text!');
    }

    function saveRecipeForm(e) {
      e.preventDefault();
      if (activeWebImport) { showToast('Finish or cancel the webpage fetch before saving.'); return; }
      if (activePhotoScan) { showToast('Finish or cancel the photo scan before saving.'); return; }
      const title = document.getElementById('field-title').value.trim();
      const category = document.getElementById('field-category').value;
      const servings = Math.max(1, parseFloat(document.getElementById('field-servings').value) || 4);
      const prepTime = Math.max(0, parseInt(document.getElementById('field-prep').value, 10) || 0);
      const cookTime = Math.max(0, parseInt(document.getElementById('field-cook').value, 10) || 0);
      const tags = document.getElementById('field-tags').value.split(',').map(t => t.trim()).filter(Boolean);
      const ingredients = document.getElementById('field-ingredients').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const steps = document.getElementById('field-steps').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const notes = document.getElementById('field-notes').value.trim();

      if (!title || ingredients.length === 0 || steps.length === 0) {
        showToast('Please enter a title, at least one ingredient, and one step.');
        return;
      }

      const sheetUrls = state.uploadedSheetPhotos.map(p => p.storageUrl).filter(Boolean);

      if (state.editingId) {
        const idx = state.recipes.findIndex(r => r.id === state.editingId);
        if (idx !== -1) {
          state.recipes[idx] = {
            ...state.recipes[idx],
            title, category, servings, prepTime, cookTime, tags, ingredients, steps, notes,
            image: state.uploadedCoverData,
            sheetImage: sheetUrls[0] || '',
            sheetImages: sheetUrls,
            sourceUrl: state.importedSourceUrl || state.recipes[idx].sourceUrl || '',
            hasScannedSheet: sheetUrls.length > 0,
            updatedAt: Date.now()
          };
          saveRecipes();
          pushRecipeToCloud(state.recipes[idx]);
          document.getElementById('modal-recipe-form').classList.add('hidden');
          openRecipeDetail(state.recipes[idx].id);
          showToast('Recipe updated!');
        }
      } else {
        const newRecipe = {
          id: 'rec_' + Date.now(),
          title, category, servings, prepTime, cookTime, tags, ingredients, steps, notes,
          image: state.uploadedCoverData,
          sheetImage: sheetUrls[0] || '',
          sheetImages: sheetUrls,
          sourceUrl: state.importedSourceUrl || '',
          favorite: false,
          isSample: false,
          hasScannedSheet: sheetUrls.length > 0,
          updatedAt: Date.now()
        };
        state.recipes.unshift(newRecipe);
        saveRecipes();
        pushRecipeToCloud(newRecipe);
        document.getElementById('modal-recipe-form').classList.add('hidden');
        openRecipeDetail(newRecipe.id);
        showToast('Recipe saved to your library!');
      }
    }

