/* Shared security layer. AI keys stay in memory; existing Firebase vault access is governed by owner-configured database rules. */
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
    let body;
    if (method !== 'GET') {
      const payload = JSON.parse(options.body);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid vault payload.');
      body = JSON.stringify(payload);
    }
    // Rebuild from validated parts. Do not send cookies, credentials or follow redirects.
    const url = origin+'/'+path.split('/').map(encodeURIComponent).join('/')+'.json';
    return fetch(url, {method, ...(body === undefined ? {} : {body,headers:{'Content-Type':'application/json'}}),
      credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
  }
  async function verifyVault(db,vault,namespace) {
    const res = await request(databaseOrigin(db)+'/'+namespace+'/'+encodeURIComponent(vault)+'/recipes.json');
    if (!res.ok) throw new Error('Vault access denied.');
  }
  function generateVaultCode() {
    return Array.from(crypto.getRandomValues(new Uint8Array(24)), b=>b.toString(16).padStart(2,'0')).join('');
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
  window.VaultSecurity={databaseOrigin,publicUrl,getKey,setKey,clearKeys,request,verifyVault,generateVaultCode,inertHtml,readBounded};
})();