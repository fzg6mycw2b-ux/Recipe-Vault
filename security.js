/* Shared security layer. Firebase passwords and AI keys are never persisted by application code. */
(() => {
  'use strict';
  const keys = new Map();
  const oldKeys = ['recipe_vault_v1_gemini_key','recipe_vault_v2_gemini_key','recipe_vault_v1_jina_key','recipe_vault_v2_jina_key'];
  for (const name of oldKeys) {
    try {
      const value = localStorage.getItem(name);
      if (name.includes('gemini') && value) keys.set(name,value.trim());
      localStorage.removeItem(name);
    } catch (_) {}
  }
  // One-time in-memory migration; no credential is written to storage.
  const getKey = name => keys.get(name) || (name.includes('gemini') ? keys.get('recipe_vault_v1_gemini_key') || keys.get('recipe_vault_v2_gemini_key') : '') || '';
  const setKey = (name,value) => { if (value) keys.set(name,String(value).trim()); else keys.delete(name); };
  const clearKeys = () => { keys.clear(); };
  function databaseOrigin(raw) {
    try {
      const u = new URL(String(raw || '').trim().replace(/^([^:]+)$/, 'https://$1'));
      if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash) return '';
      if (!/^[a-z0-9][a-z0-9-]*\.firebaseio\.com$|^[a-z0-9][a-z0-9-]*\.[a-z0-9-]+\.firebasedatabase\.app$/i.test(u.hostname)) return '';
      return u.origin;
    } catch (_) { return ''; }
  }
  function publicUrl(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || u.username || u.password || u.port || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) ||
          /^(?:\d+\.){3}\d+$/.test(u.hostname) || /\.(?:local|localhost|internal|lan|home|test|invalid|example|onion)$/i.test(u.hostname)) return null;
      u.hash = '';
      return u;
    } catch (_) { return null; }
  }
  const configKey = db => 'recipe_vault_firebase_public_key:' + db;
  const readConfig = db => { try { return localStorage.getItem(configKey(db)) || ''; } catch (_) { return ''; } };
  const sessions = new Map();
  let sdkPromise;
  function sdk() {
    const root = 'https://www.gstatic.com/firebasejs/11.10.0/';
    return sdkPromise ||= Promise.all([import(root+'firebase-app.js'),import(root+'firebase-auth.js'),import(root+'firebase-database.js')])
      .then(([app,auth,db]) => ({...app,...auth,...db})).catch(e=>{sdkPromise=null;throw e;});
  }
  async function session(db,key) {
    db = databaseOrigin(db);
    if (!db || !key || !/^AIza[0-9A-Za-z_-]{30,50}$/.test(key)) throw new Error('Configure Firebase sign-in in Cloud Sync first.');
    const id = db+'|'+key;
    if (!sessions.has(id)) {
      const pending = (async()=>{
        const api = await sdk();
        const name = 'recipe-vault:' + id;
        const app = api.getApps().find(a=>a.name===name) || api.initializeApp({apiKey:key,databaseURL:db},name);
        const auth = api.getAuth(app);
        await api.setPersistence(auth,api.browserLocalPersistence);
        await auth.authStateReady();
        return {api,auth,db:api.getDatabase(app)};
      })();
      sessions.set(id,pending);
      pending.catch(()=>sessions.delete(id));
    }
    return sessions.get(id);
  }
  async function requireSession(db) {
    const s = await session(db,readConfig(databaseOrigin(db)));
    if (!s.auth.currentUser) throw new Error('Sign in to your Firebase account in Cloud Sync first.');
    await s.auth.currentUser.getIdToken();
    return s;
  }
  function parseEndpoint(endpoint) {
    const u = new URL(endpoint);
    const origin = databaseOrigin(u.origin);
    if (!origin || u.username || u.password || u.search || u.hash || !u.pathname.endsWith('.json')) throw new Error('Invalid Firebase endpoint.');
    const parts = u.pathname.slice(1,-5).split('/').map(decodeURIComponent);
    if (!/^(vaults|vaults-v2)$/.test(parts[0]) || parts.length<3 || parts.length>4 ||
        !/^[a-z0-9_-]+$/.test(parts[1]) || !/^(recipes|shopping)$/.test(parts[2]) ||
        (parts.length===4 && (parts[2]!=='recipes' || !parts[3] || /[.#$[\]/\u0000-\u001f\u007f]/.test(parts[3])))) throw new Error('Invalid Firebase path.');
    return {origin,path:parts.join('/')};
  }
  async function request(endpoint, options = {}) {
    const {origin,path} = parseEndpoint(endpoint);
    const method = options.method || 'GET';
    if (!['GET','PUT','PATCH'].includes(method)) throw new Error('Unsupported vault operation.');
    const {api,db} = await requireSession(origin);
    const target = api.ref(db,path);
    if (method==='GET') {
      const snap = await api.get(target);
      return {ok:true,status:200,json:async()=>snap.val()};
    }
    const payload = JSON.parse(options.body);
    if (payload===null) throw new Error('Bulk deletion is not supported.');
    if (method==='PATCH') await api.update(target,payload);
    else await api.set(target,payload);
    return {ok:true,status:200,json:async()=>null};
  }
  async function verifyVault(db,vault,namespace) {
    // Read the exact destination before switching the local vault; a denied read cannot be treated as empty.
    await request(databaseOrigin(db)+'/'+namespace+'/'+encodeURIComponent(vault)+'/recipes.json');
  }
  function inertHtml(html) {
    const t=document.createElement('template');
    t.innerHTML=String(html);
    return t.content;
  }
  async function readBounded(res,kind='text',limit=6*1024*1024) {
    const length=Number(res.headers?.get('content-length')||0);
    if(length>limit)throw new Error('Website response too large.');
    if(!res.body?.getReader)throw new Error('Streaming response unavailable.');
    const reader=res.body.getReader(), decoder=new TextDecoder();
    let total=0, text='';
    try {
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.byteLength;
        if(total>limit){await reader.cancel();throw new Error('Website response too large.');}
        text+=decoder.decode(value,{stream:true});
      }
      text+=decoder.decode();
      return kind==='json'?JSON.parse(text):text;
    } finally {reader.releaseLock();}
  }
  async function controlledImport(url,db,signal) {
    // Do not send tokens to another origin or GitHub Pages.
    if (location.protocol!=='https:' || location.hostname.endsWith('.github.io') || !publicUrl(url)) return null;
    let s;
    try {s=await requireSession(db);} catch (_) {return null;}
    const token=await s.auth.currentUser.getIdToken();
    const endpoint=new URL('/api/recipe',location.origin);
    const r=await fetch(endpoint.href,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({url}),signal});
    if(!r.ok)return null;
    return (await readBounded(r,'json',1024*1024))?.recipe||null;
  }
  function attach() {
    const dbInput=document.getElementById('sync-db-url');
    const key=document.getElementById('sync-auth-key');
    if (!dbInput || !key) return;
    const email=document.getElementById('sync-auth-email'), pass=document.getElementById('sync-auth-password');
    const info=document.getElementById('sync-auth-status'), button=document.getElementById('sync-auth-signin');
    const signout=document.getElementById('sync-auth-signout');
    let revision=0;
    async function refresh() {
      const current=++revision;
      const db=databaseOrigin(dbInput.value);
      key.value=readConfig(db);
      pass.value='';
      info.textContent='Sign in once on this device. A vault code is not a password.';
      try {
        const s=await requireSession(db);
        if(current===revision) {email.value=s.auth.currentUser.email || '';info.textContent='Signed in. User ID: '+s.auth.currentUser.uid;}
      } catch (_) {}
    }
    dbInput.addEventListener('change',refresh);
    document.getElementById('btn-close-sync')?.addEventListener('click',()=>{pass.value='';});
    document.getElementById('modal-sync')?.addEventListener('click',e=>{if(e.target.id==='modal-sync')pass.value='';});
    // Existing modal opener populates the database field synchronously.
    document.addEventListener('click',e=>{if(e.target.closest('#btn-open-sync, #btn-sync, #sync-status-label, #sync-status-dot, [data-open-sync]')) queueMicrotask(refresh);});
    const observer=new MutationObserver(()=>{if(!document.getElementById('modal-sync').classList.contains('hidden'))refresh();else pass.value='';});
    observer.observe(document.getElementById('modal-sync'),{attributes:true,attributeFilter:['class']});
    button.addEventListener('click',async()=>{
      const db=databaseOrigin(dbInput.value), publicKey=key.value.trim(), address=email.value.trim(), password=pass.value;
      if(!db || !publicKey || !address || !password){info.textContent='Enter the Firebase URL, public web API key, email and password.';return;}
      button.disabled=true;pass.value='';
      try {
        const s=await session(db,publicKey);
        const credential=await s.api.signInWithEmailAndPassword(s.auth,address,password);
        localStorage.setItem(configKey(db),publicKey);
        info.textContent='Signed in. User ID: '+credential.user.uid+' — the database owner must grant vault access.';
      } catch (_) {info.textContent='Sign-in failed. Check your Firebase project, email and password.';}
      finally {button.disabled=false;}
    });
    signout.addEventListener('click',async()=>{
      try {const s=await session(databaseOrigin(dbInput.value),readConfig(databaseOrigin(dbInput.value)));await s.api.signOut(s.auth);}catch(_){}
      email.value='';pass.value='';clearKeys();info.textContent='Signed out. Local recipes remain on this device.';
    });
  }
  document.addEventListener('DOMContentLoaded',attach);
  window.VaultSecurity={databaseOrigin,publicUrl,getKey,setKey,clearKeys,request,verifyVault,inertHtml,readBounded,controlledImport};
})();