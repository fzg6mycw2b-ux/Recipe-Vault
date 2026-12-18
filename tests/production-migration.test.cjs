const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('js/production-migration.js','utf8');
test('preserve v2 conflict winners, original recipes, images and both shopping lists',()=>{
 const c=vm.createContext({});vm.runInContext(code,c);
 const rec=(id,title)=>({id,title,ingredients:['1 egg'],steps:['Cook'],image:'image-'+id});
 const v2=[rec('same','v2')],v1=[rec('same','original'),rec('old','original only')];
 const result=c.mergeLegacyLibrary(v2,v1,[{text:'milk'}],[{text:'milk'},{text:'eggs'}]);
 assert.equal(result.recipes.length,2);assert.equal(result.recipes[0].title,'v2');assert.equal(result.recipes[1].image,'image-old');assert.equal(result.shopping.length,2);
 assert.equal(v1.length,2);assert.equal(v2.length,1);
 assert(!/GEMINI_KEY_STORAGE|gemini_key/.test(code));
});
test('malformed original data fails closed',()=>{const c=vm.createContext({});vm.runInContext(code,c);assert.throws(()=>c.mergeLegacyLibrary([],[{id:'bad'}],[],[]),/manual backup/);});