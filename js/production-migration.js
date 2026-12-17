// Non-destructive production upgrade. Never modify the v1 database.
const PRODUCTION_MIGRATION_KEY='recipe_vault_production_v2_import_1';
function mergeLegacyLibrary(currentRecipes, originalRecipes, currentShopping, originalShopping) {
  const existing=Array.isArray(currentRecipes)?currentRecipes:[];
  const incoming=Array.isArray(originalRecipes)?originalRecipes:[];
  if(incoming.some(r=>!r||typeof r.id!=='string'||typeof r.title!=='string'||!Array.isArray(r.ingredients)||!Array.isArray(r.steps)))throw Error('Original recipe data needs manual backup import.');
  const combined=new Map(existing.map(r=>[r.id,r]));
  for(const r of incoming)if(!combined.has(r.id))combined.set(r.id,r);
  let recipes=[...combined.values()];
  if(recipes.some(r=>!r.isSample))recipes=recipes.filter(r=>!r.isSample||existing.some(x=>x.id===r.id));
  const shopping=Array.isArray(currentShopping)?[...currentShopping]:[];
  const key=x=>JSON.stringify([x?.text,x?.source||'']);
  const known=new Set(shopping.map(key));
  for(const x of Array.isArray(originalShopping)?originalShopping:[]){
    if(x&&typeof x.text==='string'&&!known.has(key(x))){known.add(key(x));shopping.push(x);}
  }
  return {recipes,shopping};
}
function readOriginalLocalLibrary() {
  return new Promise((resolve,reject)=>{
    let missing=false;
    const req=indexedDB.open('RecipeVaultDB');
    req.onupgradeneeded=()=>{missing=true;req.transaction.abort();};
    req.onerror=()=>missing?resolve({}):reject(req.error||Error('Original storage unavailable'));
    req.onblocked=()=>reject(Error('Original storage busy'));
    req.onsuccess=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('kv')){db.close();resolve({});return;}
      const tx=db.transaction('kv','readonly'),store=tx.objectStore('kv');
      const recipes=store.get('recipe_vault_v1_recipes'),shopping=store.get('recipe_vault_v1_shopping');
      tx.oncomplete=()=>{db.close();resolve({recipes:recipes.result,shopping:shopping.result});};
      tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Original storage read failed'));};
    };
  });
}
function readLocalJson(key){
  const raw=localStorage.getItem(key);
  return raw===null?undefined:JSON.parse(raw);
}
async function migrateProductionLibrary() {
  try {
    if(!localStorage.getItem(GEMINI_KEY_STORAGE)){
      const key=localStorage.getItem('recipe_vault_v1_gemini_key');
      if(key)localStorage.setItem(GEMINI_KEY_STORAGE,key);
    }
    // Do not combine separate cloud vaults or automatically attach the new app to an old vault.
    if(state.sync.vaultId)return;
    if(await idbGet(PRODUCTION_MIGRATION_KEY))return;
    const old=await readOriginalLocalLibrary();
    const originalRecipes=old.recipes??readLocalJson('recipe_vault_v1_recipes');
    const originalShopping=old.shopping??readLocalJson('recipe_vault_v1_shopping');
    const existingRecipes=(await idbGet(STORAGE_KEY))??readLocalJson(STORAGE_KEY);
    const existingShopping=(await idbGet(SHOPPING_KEY))??readLocalJson(SHOPPING_KEY);
    const merged=mergeLegacyLibrary(existingRecipes,originalRecipes,existingShopping,originalShopping);
    const db=await openRecipeDb();
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_STORE,'readwrite'),store=tx.objectStore(IDB_STORE);
      if(existingRecipes!==undefined||originalRecipes!==undefined)store.put(merged.recipes,STORAGE_KEY);
      if(existingShopping!==undefined||originalShopping!==undefined)store.put(merged.shopping,SHOPPING_KEY);
      store.put(true,PRODUCTION_MIGRATION_KEY);
      tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Migration not saved'));
    });
    return null;
  }catch(e){return 'Original library was not imported automatically. Your original data is intact; use a backup to import it.';}
}
