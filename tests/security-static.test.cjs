const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const src=f=>fs.readFileSync(path.join(root,f),'utf8');
const db='https://test-default-rtdb.firebaseio.com';
const allowed='fixture-private-vault';
const config = () => {
  const backing=new Map([['recipe_vault_v1_gemini_key','test-key'],['recipe_vault_v1_jina_key','old-jina']]);
  const requests=[];
  const remote={recipes:{other:{id:'other'}},shopping:{items:[]}};
  const context=vm.createContext({
    window:{},URL,URLSearchParams,crypto:webcrypto,TextDecoder,Uint8Array,
    localStorage:{getItem:k=>backing.get(k)||null,removeItem:k=>backing.delete(k),setItem:(k,v)=>backing.set(k,v)},
    document:{getElementById:()=>null,title:'Recipe Vault'},
    fetch:async(url,options)=>{
      requests.push({url,options});
      const parts=new URL(url).pathname.slice(1,-5).split('/');
      if(parts[1]!==allowed)return {ok:false,status:401};
      const target=parts[2]; const item=parts[3];
      if(options.method==='PATCH')Object.assign(remote[target],JSON.parse(options.body));
      if(options.method==='PUT'){if(item)remote[target][item]=JSON.parse(options.body);else remote[target]=JSON.parse(options.body);}
      return {ok:true,status:200,json:async()=>item?remote[target][item]:remote[target]};
    }
  });
  vm.runInContext(src('security.js'),context);
  return {context,s:context.window.VaultSecurity,backing,requests,remote};
};
test('legacy API keys removed from localStorage; new keys are session only',()=>{
 const {s,backing}=config();
 assert.equal(s.getKey('recipe_vault_v2_gemini_key'),'test-key');
 assert.equal(backing.size,0);
 s.setKey('recipe_vault_v2_gemini_key','another');
 assert.equal(s.getKey('recipe_vault_v2_gemini_key'),'another');
 assert.equal(backing.size,0);
 s.clearKeys();assert.equal(s.getKey('recipe_vault_v2_gemini_key'),'');
});
test('Firebase host and recipe URL validation; cryptographic vault codes',()=>{
 const {s}=config();
 assert.equal(s.databaseOrigin('test-default-rtdb.firebaseio.com'),db);
 assert.equal(s.databaseOrigin('https://test.europe-west1.firebasedatabase.app'),'https://test.europe-west1.firebasedatabase.app');
 for(const x of ['http://test.firebaseio.com','https://test.firebaseio.com.evil.com','https://user@test.firebaseio.com','https://test.firebaseio.com/path','https://test.firebaseio.com?x=1','https://127.0.0.1','https://example.com'])assert.equal(s.databaseOrigin(x),'',x);
 for(const x of ['https://127.0.0.1','https://2130706433','https://[::1]','https://foo.internal','http://example.org','https://user@example.org','https://example.org:81'])assert.equal(s.publicUrl(x),null,x);
 assert.equal(s.publicUrl('https://www.example.org/recipe#foo').href,'https://www.example.org/recipe');
 const a=s.generateVaultCode(),b=s.generateVaultCode();assert.match(a,/^[a-f0-9]{48}$/);assert.notEqual(a,b);
});
test('shared-code REST sync retains current API and validates endpoint, requests and denied vaults',async()=>{
 const {s,requests,remote}=config();
 const base=db+'/vaults-v2/'+allowed;
 await s.verifyVault(db,allowed,'vaults-v2');
 assert.equal(requests[0].url,base+'/recipes.json');
 assert.equal(requests[0].options.credentials,'omit');
 assert.equal(requests[0].options.redirect,'error');
 assert.equal(requests[0].options.referrerPolicy,'no-referrer');
 await assert.rejects(s.verifyVault(db,'wrong-code','vaults-v2'),/access denied/);
 await s.request(base+'/recipes/first.json',{method:'PUT',body:JSON.stringify({id:'first',title:'test'})});
 await s.request(base+'/recipes.json',{method:'PATCH',body:JSON.stringify({second:{id:'second'}})});
 assert.deepEqual(Object.keys(remote.recipes).sort(),['first','other','second']);
 await s.request(base+'/recipes/first.json',{method:'PUT',body:JSON.stringify({id:'first',_deleted:true})});
 assert.equal(remote.recipes.first._deleted,true);
 await s.request(base+'/shopping.json',{method:'PUT',body:JSON.stringify({items:['milk']})});
 assert.deepEqual(remote.shopping.items,['milk']);
 const before=requests.length;
 for(const x of ['https://example.org/vaults-v2/'+allowed+'/recipes.json',db+'/vaults-v2.json',base+'/recipes/a%2Fb.json',base+'/recipes.json?auth=x',base+'/shopping/other.json'])await assert.rejects(s.request(x),/Invalid Firebase/);
 await assert.rejects(s.request(base+'/recipes.json',{method:'DELETE'}),/Unsupported/);
 await assert.rejects(s.request(base+'/recipes.json',{method:'PUT',body:'null'}),/Invalid vault payload/);
 assert.equal(requests.length,before);
});
test('new and old share links require confirmation and do not replace saved vault configuration',()=>{
 const {context,s,backing}=config();
 Object.assign(context,{VaultSecurity:s,state:{sync:{}},SYNC_DB_KEY:'db',SYNC_VAULT_KEY:'vault',SYNC_SHOPPING_KEY:'shop',DEFAULT_SYNC_DB_URL:''});
 backing.set('db',db);backing.set('vault',allowed);
 context.window.location={search:'',hash:'#vault=another-vault&db='+encodeURIComponent(db),pathname:'/Recipe-Vault/'};
 let cleared=false;context.window.history={replaceState:()=>cleared=true};
 vm.runInContext(src('js/sync.js'),context);
 let pending=context.initSyncConfig();
 assert.equal(context.state.sync.vaultId,allowed);
 assert.equal(backing.get('vault'),allowed);assert.equal(pending.vaultId,'another-vault');assert.equal(pending.dbUrl,db);assert.ok(cleared);
 context.window.location={search:'?vault=legacy-link&db='+encodeURIComponent(db),hash:'',pathname:'/Recipe-Vault/'};
 pending=context.initSyncConfig();assert.equal(pending.vaultId,'legacy-link');assert.equal(context.state.sync.vaultId,allowed);
});
test('all runtime script files parse and use safe API key and Cloud Sync paths',()=>{
 const h=src('index.html');assert(!/sync-auth-email|sync-auth-password/.test(h));
 for(const m of h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new vm.Script(m[1]);
 const sync=src('js/sync.js');
 assert.equal((sync.match(/VaultSecurity\.request\(getVaultEndpoint/g)||[]).length,6);
 assert(!/fetch\(getVaultEndpoint/.test(sync));assert.match(sync,/method: 'PATCH'/);
 for(const f of ['security.js',...fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js')).map(f=>'js/'+f)]){
   const t=src(f);new vm.Script(t);
   assert(!/localStorage\.(?:getItem|setItem)\(GEMINI_KEY_STORAGE|generateContent\?key=|api\.microlink\.io|r\.jina\.ai|corsproxy\.io|api\.allorigins\.win/.test(t),f);
 }
 assert.match(src('js/photo-scan-helpers.js'),/['"]x-goog-api-key['"]:\s*apiKey/);
 assert(!fs.existsSync(path.join(root,'firebase.json')));
});
