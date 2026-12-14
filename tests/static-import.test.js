const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{value:'',checked:false,textContent:'',classList:{add(){},remove(){}},scrollIntoView(){}});return elements.get(id)};
const store=new Map([['recipe_vault_v1_gemini_key','test-key']]);let calls=[],mode='success';
const source='https://example.com/recipe/',fixture={title:'Pasta',ingredients:['1 lb pasta'],steps:['Cook pasta.'],servings:4};
const ctx=vm.createContext({URL,AbortController,setTimeout,clearTimeout,document:{getElementById:get},state:{editingId:'r',uploadedCoverData:'existing'},localStorage:{getItem:k=>store.get(k)||'',setItem:(k,v)=>store.set(k,v)},GEMINI_KEY_STORAGE:'v2-key',hasValidWebRecipe:x=>!!x?.ingredients?.length&&!!x?.steps?.length,setCoverPhoto(){throw Error('Existing cover should not change')},showToast(){},fetch:async(u,opts)=>{calls.push(u);if(!u.includes('googleapis'))throw Error('CORS');if(mode==='slow')return new Promise(()=>{});if(mode==='quota')return {ok:false,status:429,json:async()=>({})};return {ok:true,status:200,json:async()=>({candidates:[{finishReason:'STOP',urlContextMetadata:{urlMetadata:[{retrievedUrl:source,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}]},content:{parts:[{text:JSON.stringify(fixture)}]}}]})}}});
vm.runInContext(fs.readFileSync('js/web-import.js','utf8'),ctx);
(async()=>{
 get('field-import-url').value=source;get('field-steps').value='old';
 await vm.runInContext('fetchRecipeFromUrl()',ctx);
 assert.equal(calls.length,1);assert.equal(get('field-steps').value,'old');assert.match(get('btn-save-gemini-key').textContent,/retry/);
 assert.equal(get('field-gemini-key').value,'');assert.match(get('field-gemini-key').placeholder,/Existing/);
 get('confirm-free-key').checked=true;vm.runInContext('saveRecipeApiSettings()',ctx);await new Promise(r=>setTimeout(r,10));
 assert.equal(get('field-steps').value,'Cook pasta.');assert.equal(store.get('v2-key'),'test-key');assert.equal(calls.length,2);
 await vm.runInContext('fetchRecipeFromUrl()',ctx);assert.equal(calls.filter(x=>x.includes('googleapis')).length,2);assert.equal(calls.length,3);
 mode='quota';get('field-steps').value='saved';await vm.runInContext('fetchRecipeFromUrl()',ctx);assert.equal(get('field-steps').value,'saved');assert.match(get('url-import-status').textContent,/quota/);
 mode='slow';const pending=vm.runInContext('fetchRecipeFromUrl()',ctx);await new Promise(r=>setTimeout(r,5));vm.runInContext('cancelWebImport(true)',ctx);await pending;assert.equal(get('field-steps').value,'saved');assert.equal(get('btn-fetch-url').textContent,'Fetch');
 assert.equal(vm.runInContext('groundedRecipe({candidates:[]},"https://example.com/recipe/")',ctx),null);
 console.log('PASS: setup, reusable key, automatic retry, later imports, quota and cancellation');
})().catch(e=>{console.error(e);process.exitCode=1});
