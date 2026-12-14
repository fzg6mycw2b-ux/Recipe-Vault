// Run from the repository root: node tests/static-import.test.js
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,{value:'',checked:false,textContent:'',classList:{add(){},remove(){}},focus(){}});return elements.get(id)};
let requests=[], mode='blocked';
const fixture={title:'Fixture pasta',ingredients:['1 lb pasta','2 cups milk'],steps:['Boil pasta.','Mix and bake.'],servings:4};
const source='https://example.com/recipe/';
const context=vm.createContext({URL,AbortController,setTimeout,clearTimeout,console,document:{getElementById:get},state:{editingId:'r',uploadedCoverData:'existing'},localStorage:{getItem:k=>k==='key'?'test-key':''},GEMINI_KEY_STORAGE:'key',setCoverPhoto(){throw Error('must preserve cover')},showToast(){},hasValidWebRecipe:r=>!!r?.ingredients?.length&&!!r?.steps?.length,parseWebRecipeText:t=>t==='valid card'?fixture:null,fetch:async(u,opts)=>{requests.push([u,opts]);if(u.includes('googleapis'))return {ok:true,status:200,json:async()=>({candidates:[{finishReason:'STOP',urlContextMetadata:{urlMetadata:[{retrievedUrl:source,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}]},content:{parts:[{text:JSON.stringify(fixture)}]}}]})};if(mode==='slow')return new Promise(()=>{});throw Error('CORS')}});
vm.runInContext(fs.readFileSync('js/web-import.js','utf8'),context);
(async()=>{
 get('field-import-url').value=source;get('field-steps').value='old';
 await vm.runInContext('fetchRecipeFromUrl()',context);
 assert.equal(get('field-steps').value,'old');assert.equal(requests.length,1);assert.match(get('url-import-status').textContent,/browser could not read/);
 get('allow-gemini-url').checked=true;await vm.runInContext('fetchRecipeFromUrl()',context);
 assert.equal(get('field-steps').value,'Boil pasta.\nMix and bake.');assert.equal(requests.length,3);assert.equal(requests[2][1].headers['x-goog-api-key'],'test-key');
 assert.equal(vm.runInContext('groundedRecipe({candidates:[{content:{parts:[{text:"{}"}]}}]},"https://example.com/recipe/")',context),null);
 assert.equal(vm.runInContext('sameRecipeSource("https://www.example.com/recipe/?utm_source=foo","https://example.com/recipe/")',context),true);
 assert.equal(vm.runInContext('sameRecipeSource("https://example.com/recipe/","https://example.com/other/")',context),false);
 assert.equal(vm.runInContext('publicRecipeUrl("http://example.com/recipe/")',context),null);
 assert.equal(vm.runInContext('pasteWebsiteRecipe("valid card")',context),true);
 assert.equal(vm.runInContext('pasteWebsiteRecipe("blog")',context),false);assert.equal(get('field-steps').value,'Boil pasta.\nMix and bake.');
 mode='slow';get('field-steps').value='original';const pending=vm.runInContext('fetchRecipeFromUrl()',context);vm.runInContext('cancelWebImport(true)',context);await pending;assert.equal(get('field-steps').value,'original');assert.equal(get('btn-fetch-url').textContent,'Fetch');
 console.log('PASS: static import control flow, optional AI, source check, paste and cancellation');
})().catch(e=>{console.error(e);process.exitCode=1});
