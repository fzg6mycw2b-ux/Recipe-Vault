// Run with Firebase RTDB emulator and @firebase/rules-unit-testing + firebase installed.
// firebase emulators:exec --only database --project demo-recipe-vault "node --test tests/firebase-rules.test.cjs"
const {test}=require('node:test'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {ref,get,set,update,remove}=require('firebase/database');
test('vault membership and data preservation for both namespaces',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-recipe-vault',database:{rules:fs.readFileSync('database.rules.json','utf8')}});
 try{
  for(const ns of ['vaults','vaults-v2']){
   await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.database();await set(ref(d,ns+'/existing'),{recipes:{first:{id:'first'},other:{id:'other'}},shopping:{items:['milk']}});await set(ref(d,'vaultMembers/'+ns+'/existing/alice'),true);await set(ref(d,'vaultMembers/'+ns+'/existing/partner'),true);});
   const a=env.authenticatedContext('alice').database(),p=env.authenticatedContext('partner').database(),b=env.authenticatedContext('bob').database(),n=env.unauthenticatedContext().database();
   for(const db of [n,b]){await assertFails(get(ref(db,ns+'/existing/recipes')));await assertFails(set(ref(db,ns+'/existing/recipes/first'),{id:'first'}));await assertFails(remove(ref(db,ns+'/existing/shopping')));await assertFails(set(ref(db,'vaultMembers/'+ns+'/existing/bob'),true));}
   await assertSucceeds(get(ref(a,ns+'/existing/recipes')));await assertSucceeds(get(ref(p,ns+'/existing/shopping')));await assertFails(get(ref(a,ns+'/another/recipes')));await assertFails(get(ref(a,ns)));await assertFails(set(ref(a,'vaultMembers/'+ns+'/existing/bob'),true));
   await assertSucceeds(update(ref(a,ns+'/existing/recipes'),{first:{id:'first',title:'updated'}}));const snapshot=await get(ref(p,ns+'/existing/recipes/other'));if(!snapshot.exists())throw Error('Unrelated recipe lost');
   await assertSucceeds(set(ref(p,ns+'/existing/recipes/first'),{id:'first',_deleted:true}));await assertSucceeds(set(ref(a,ns+'/existing/shopping'),{items:['eggs']}));await assertFails(remove(ref(a,ns+'/existing')));await assertFails(remove(ref(a,ns+'/existing/recipes')));
  }
 }finally{await env.cleanup();}
});