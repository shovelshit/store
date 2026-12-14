const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
function section(start,end){return html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));}
function fixture(origin='https://store.ltools.asia',stored='0'){
 const nodes={},navigation=[],storage=new Map([['store:reauth-at',stored]]);
 const scope={GH_DEFAULT_USER:"synthetic-default",GH_CANDIDATES:[],Headers,crypto:require("node:crypto").webcrypto,clearTimeout,renderProxyHint(){},URL,URLSearchParams,Date,Response,location:{href:origin+(origin.includes('store.')?'/':'/store/'),origin,replace:x=>navigation.push(x)},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},state:{items:[1],ghAccounts:[1],ghRepos:[1],requestId:1,ghRequestId:1,ghDialogRequestId:1},closeViewer(){},closeGithubDialog(){},$:(key)=>nodes[key] ||= {classList:{remove(){}},value:'',innerHTML:''},fetch:async()=>Response.json({code:'UNAUTHORIZED'},{status:401}),API_BASE:'/store/api',AbortSignal};
 vm.runInNewContext(section('  function directUrl(url) {','  function displayName')+section('  async function requestApi(', '  async function fetchList(')+section('  async function githubApi(', '  async function loadGithubAccounts(')+'\nidentity=\'admin\'; requestIdentity=\'mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm\'; this.checkProtectedResponse=checkProtectedResponse;',scope);
 return {scope,nodes,navigation,storage};
}
for(const origin of ['https://store.ltools.asia','https://ltools.asia']) test('business URLs always protected on '+origin,()=>{
 const {scope}=fixture(origin);
 const target=new URL(scope.directUrl('http://appstore.cnmlynk.org/synthetic.apk?sign=synthetic'));
 assert.equal(target.origin,origin);assert.equal(target.pathname,'/store/file');assert.equal(target.searchParams.get('url'),'http://appstore.cnmlynk.org/synthetic.apk?sign=synthetic');
 for(const invalid of ['', 'javascript:alert(1)','https://evil.example/a','//evil.example/a','https://appstore.cnmlynk.org.evil.example/a','https://user:pass@appstore.cnmlynk.org/a'])assert.equal(scope.directUrl(invalid),'');
});
test('runtime AList and GitHub 401 clear UI and navigate once',async()=>{
 const {scope,nodes,navigation}=fixture();
 await assert.rejects(scope.requestApi('/fs/list',{}));await assert.rejects(scope.githubApi('accounts'));
 assert.equal(navigation.length,1);assert.equal(nodes['#appPage'].hidden,true);assert.equal(nodes['#list'].innerHTML,'');assert.equal(scope.state.ghAccounts.length,0);assert.equal(scope.state.items.length,0);
});
test('cooldown or failed callback offers manual login without redirect loop',async()=>{
 for(const failed of [false,true]){
 const {scope,nodes,navigation}=fixture('https://store.ltools.asia',failed?'0':String(Date.now()));if(failed)scope.location.href+='?auth_error=revoked';
 await assert.rejects(scope.githubApi('accounts'));assert.equal(navigation.length,0);assert.match(nodes['#authStart'].href,/wechat\/start/);
 }
});
test('GitHub upstream token 401 is an account error, not Store re-login',async()=>{
 const {scope,navigation}=fixture();scope.fetch=async url=>url==='/store/auth/session'?Response.json({ok:true,account:{userId:"admin",role:"admin"}}):Response.json({error:'synthetic GitHub Token invalid'},{status:401});await assert.rejects(scope.githubApi('repos'));assert.equal(navigation.length,0);
});
