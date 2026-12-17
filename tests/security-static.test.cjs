// Run with node tests/security-static.test.cjs. No production access.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const backing=new Map([['recipe_vault_v1_gemini_key','test-key'],['recipe_vault_v1_jina_key','old-jina']]);
const context={window:{},document:{addEventListener(){}},URL,localStorage:{getItem:k=>backing.get(k)||null,removeItem:k=>backing.delete(k),setItem:(k,v)=>backing.set(k,v)}};
vm.runInNewContext(fs.readFileSync(path.join(root,'security.js'),'utf8'),context);
const s=context.window.VaultSecurity;
assert.equal(s.getKey('recipe_vault_v1_gemini_key'),'test-key');
assert.equal(backing.size,0);
s.setKey('recipe_vault_v2_gemini_key','another');assert.equal(backing.size,0);
s.clearKeys();assert.equal(s.getKey('recipe_vault_v2_gemini_key'),'');
assert.equal(s.databaseOrigin('test-default-rtdb.firebaseio.com'),'https://test-default-rtdb.firebaseio.com');
assert.equal(s.databaseOrigin('https://test.europe-west1.firebasedatabase.app'),'https://test.europe-west1.firebasedatabase.app');
for(const x of ['http://test.firebaseio.com','https://test.firebaseio.com.evil.com','https://user@test.firebaseio.com','https://test.firebaseio.com/path','https://test.firebaseio.com?x=1','https://127.0.0.1','https://example.com'])assert.equal(s.databaseOrigin(x),'',x);
for(const x of ['https://127.0.0.1','https://2130706433','https://[::1]','https://foo.internal','http://example.org','https://user@example.org','https://example.org:81'])assert.equal(s.publicUrl(x),null,x);
assert.equal(s.publicUrl('https://www.example.org/recipe#foo').href,'https://www.example.org/recipe');
(async()=>{await assert.rejects(s.request('https://test.firebaseio.com/vaults/my-vault/recipes.json'),/Configure Firebase/);await assert.rejects(s.request('https://example.org/vaults/my-vault/recipes.json'),/Invalid Firebase/);
for(const dir of ['', 'preview-v2']){
 const p=path.join(root,dir,'index.html');if(!fs.existsSync(p))continue;
 const h=fs.readFileSync(p,'utf8');
 for(const m of h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new vm.Script(m[1]);
 const syncPath=path.join(root,dir,'js','sync.js');
 const source=fs.existsSync(syncPath)?fs.readFileSync(syncPath,'utf8'):h;
 assert.equal((source.match(/VaultSecurity\.request\(getVaultEndpoint/g)||[]).length,6);
 assert(!/fetch\(getVaultEndpoint/.test(source));
 assert(!/generateContent\?key=|api\.codetabs\.com|api\.allorigins\.win|corsproxy\.io|r\.jina\.ai|api\.microlink\.io/.test(h));
 for(const f of ['sync.js','bootstrap.js','web-import.js','recipe-form.js','production-migration.js']){const q=path.join(root,dir,'js',f);if(fs.existsSync(q)){const t=fs.readFileSync(q,'utf8');new vm.Script(t);assert(!/localStorage\.(?:getItem|setItem)\(GEMINI_KEY_STORAGE|generateContent\?key=|api\.microlink\.io/.test(t));}}
}
console.log('Static security, URL, memory key and unauthenticated client tests passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});