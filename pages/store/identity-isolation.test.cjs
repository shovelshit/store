const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const admin = { userId: 'admin', role: 'admin' };
const a = { userId: 'wx:' + 'a'.repeat(24), role: 'user' };
const b = { userId: 'wx:' + 'b'.repeat(24), role: 'user' };
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const settle = async () => { for (let i = 0; i < 15; i++) await new Promise(setImmediate); };

function fixture(storage = new Map()) {
  const nodes = new Map(), events = {}, documentEvents = {}, calls = [], links = [], navigation = [];
  const node = key => {
    if (!nodes.has(key)) nodes.set(key, {
      value: '', innerHTML: '', textContent: '', dataset: {}, hidden: false, open: false, events: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(type, fn) { this.events[type] = fn; },
      showModal() { this.open = true; }, close() { this.open = false; this.events.close?.(); },
      removeAttribute(name) { delete this[name]; }, focus() {},
    });
    return nodes.get(key);
  };
  const f = { account: admin, hook: null, storage, node, events, documentEvents, calls, links, navigation };
  const context = {
    URL, URLSearchParams, Response, Headers, AbortController, AbortSignal, TextEncoder, Uint8Array,
    crypto: webcrypto, setTimeout, clearTimeout,
    location: { origin: 'https://synthetic-store.invalid', href: 'https://synthetic-store.invalid/', replace: url => navigation.push(url) },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
    sessionStorage: { getItem: () => String(Date.now()), setItem() {} },
    window: { addEventListener: (name, fn) => { events[name] = fn; }, scrollTo() {} },
    document: {
      querySelector: node, addEventListener: (name, fn) => { documentEvents[name] = fn; },
      createElement: () => ({ click() { links.push(this.href); }, remove() {} }), body: { appendChild() {} },
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      const hooked = f.hook?.(url, options); if (hooked) return hooked;
      if (url === '/store/auth/session' || url === '/store/auth/renew') return f.account ? Response.json({ ok: true, account: f.account, identity: (f.account?.userId === "admin" ? "m" : f.account?.userId?.slice(-1) || "u").repeat(43) }) : Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
      if (url === '/store/api/fs/list') return Response.json({ code: 200, data: { content: [] } });
      if (url === '/store/api/fs/get') return Response.json({ code: 200, data: { raw_url: 'https://appstore.cnmlynk.org/synthetic.png' } });
      if (url.startsWith('/store/api/github/')) return Response.json({ accounts: [], repos: [], releases: [], hasMore: false });
      throw Error('Offline fixture rejected unexpected fetch');
    },
  };
  vm.createContext(context);
  vm.runInContext(script + '\nthis.api = {state, checkSession, revalidateSession, clearIdentity, recoverSession, loadGithubAccounts, loadGithub, openGithubDialog, openViewer, downloadFile, refreshProxyState, githubApi, checkProtectedResponse, savePreferences, protectedFetch, epoch:()=>identityEpoch};', context);
  f.api = context.api; f.context = context;
  f.switchTo = async account => { f.account = account; f.api.revalidateSession(); await settle(); };
  return f;
}

test('legacy keys are discarded, never claimed by admin or first WeChat login', async () => {
  const storage = new Map([['gh:user','synthetic-old-admin'], ['gh:mode','custom'], ['gh:custom','https://synthetic-private.invalid/']]);
  const f = fixture(storage); await settle();
  assert.equal(f.api.state.ghUser, 'shovelshit');
  assert.equal(f.api.state.ghCustom, '');
  for (const key of ['gh:user','gh:mode','gh:custom']) assert.equal(storage.has(key), false);
  await f.switchTo(a);
  assert.equal(f.node('#ghUser').value, 'shovelshit');
  assert.equal([...storage.values()].some(v => v.includes('synthetic-old-admin')), false);
});

test('admin to WeChat and A to B isolate preferences; same account restores safe preferences', async () => {
  const f = fixture(); await settle();
  f.api.state.ghUser = 'synthetic-admin'; f.api.state.ghMode = 'direct'; f.api.savePreferences();
  await f.switchTo(a);
  assert.equal(f.api.state.ghUser, 'shovelshit');
  f.api.state.ghUser = 'synthetic-user-a'; f.api.state.ghMode = 'direct'; f.api.state.ghCustom = 'https://synthetic-private.invalid/?secret=synthetic'; f.api.savePreferences();
  await f.switchTo(b);
  assert.equal(f.api.state.ghUser, 'shovelshit'); assert.equal(f.api.state.ghCustom, '');
  await f.switchTo(a);
  assert.equal(f.node('#ghUser').value, 'synthetic-user-a'); assert.equal(f.api.state.ghMode, 'direct');
  await f.switchTo(admin); assert.equal(f.api.state.ghUser, 'synthetic-admin');
  const serialized = JSON.stringify([...f.storage]);
  assert.doesNotMatch(serialized, /wx:|synthetic-private|secret=/);
  const reload = fixture(f.storage); await settle();
  assert.equal(reload.api.state.ghUser, 'synthetic-admin');
});

test('missing or malformed identity uses safe defaults and refuses personal GitHub API', async () => {
  const f = fixture(); await settle();
  for (const account of [{}, {userId:a.userId,role:'admin'}, {userId:'raw-wechat-identifier',role:'user'}]) {
    await f.switchTo(account);
    assert.equal(f.api.state.ghUser, 'shovelshit');
    await assert.rejects(f.api.githubApi('accounts'), /无法确认账号身份/);
    const before = f.storage.size; f.api.savePreferences(); assert.equal(f.storage.size, before);
  }
});

test('cross-tab signal synchronously clears sensitive UI and memory before verifying new session', async () => {
  const f = fixture(); await settle();
  f.api.state.ghAccounts = [{login:'synthetic-admin'}]; f.api.state.ghRepos = [{private:true}];
  for (const key of ['#ghList','#ghAccounts','#ghDialogContent']) f.node(key).innerHTML = 'synthetic-private';
  f.node('#ghToken').value = 'synthetic-token'; f.node('#ghProxyCustom').value = 'synthetic-proxy';
  f.node('#ghDialog').showModal(); f.account = b;
  f.events.storage({key:'store:session-change:v1'});
  assert.equal(f.node('#appPage').hidden, true); assert.equal(f.node('#ghToken').value, '');
  assert.equal(f.node('#ghProxyCustom').value, ''); assert.equal(f.node('#ghDialog').open, false);
  assert.equal(f.api.state.ghAccounts.length, 0); assert.equal(f.api.state.ghRepos.length, 0);
  for (const key of ['#ghList','#ghAccounts','#ghDialogContent']) assert.equal(f.node(key).innerHTML, '');
  await settle(); assert.equal(f.node('#appPage').hidden, false);
});

test('logout/401 and hidden-page fences discard late account data and proxy results', async () => {
  const f = fixture(); await settle();
  const pending = deferred(); f.hook = url => url === '/store/api/github/accounts' ? pending.promise : null;
  const old = f.api.loadGithubAccounts(); await settle();
  f.account = null; f.api.recoverSession();
  pending.resolve(Response.json({accounts:[{login:'synthetic-old-owner',hasToken:true}]}));
  await assert.rejects(old); assert.equal(f.node('#ghAccounts').innerHTML, '');
  f.hook = null; await f.switchTo(b);
  const probe = deferred(); f.hook = url => url.startsWith('https://') ? probe.promise : null;
  f.api.state.ghMode = 'custom'; f.api.state.ghCustom = 'https://synthetic-proxy.invalid/';
  const oldProbe = f.api.refreshProxyState();
  f.context.document.hidden = true; f.documentEvents.visibilitychange();
  probe.resolve({ok:true}); await oldProbe;
  assert.equal(f.api.state.ghProxy, ''); assert.equal(f.api.state.ghProxyOk, null);
  assert.equal(f.node('#appPage').hidden, true);
});

test('late save, delete, release and preview callbacks cannot affect the next user', async () => {
  for (const operation of ['save','delete','release','preview','download']) {
    const f = fixture(); await settle();
    const pending = deferred();
    f.hook = url => (url.includes('/github/') || url === '/store/api/fs/get') ? pending.promise : null;
    f.node('#ghUser').value = 'synthetic-old-owner'; f.node('#ghToken').value = 'synthetic-token';
    const job = operation === 'save' ? f.node('#ghSave').events.click()
      : operation === 'delete' ? f.node('#ghDelete').events.click()
      : operation === 'release' ? f.api.openGithubDialog('synthetic-old/private',null)
      : operation === 'preview' ? f.api.openViewer('/synthetic-old.png', null)
      : f.api.downloadFile('/synthetic-old.apk',null);
    await settle(); await f.switchTo(b);
    pending.resolve(Response.json({code:200,data:{raw_url:'https://appstore.cnmlynk.org/synthetic-old.png'},releases:[{tag:'synthetic-old'}]}));
    await job; await settle();
    assert.equal(f.node('#ghToken').value, ''); assert.equal(f.node('#ghStatus').textContent, '');
    assert.equal(f.node('#ghDialogContent').innerHTML, ''); assert.equal(f.node('#viewerImg').src, undefined);
    assert.equal(f.links.length, 0); assert.equal(f.node('#toast').textContent, '');
  }
});

test('session change discovered during request discards response and stale 401 cannot log out new user', async () => {
  const f = fixture(); await settle();
  const old = deferred(); f.hook = url => url === '/store/api/github/accounts' ? old.promise : null;
  const request = f.api.loadGithubAccounts(); await settle(); f.account = b;
  old.resolve(Response.json({code:'IDENTITY_CHANGED'},{status:409}));
  await assert.rejects(request); await settle(); assert.equal(f.api.state.ghAccounts.length, 0);
  const parsed = deferred();
  const stale401 = f.api.checkProtectedResponse({status:401,clone:()=>({json:()=>parsed.promise})});
  await f.switchTo(a); parsed.resolve({code:'UNAUTHORIZED'}); await assert.rejects(stale401);
  assert.equal(f.node('#appPage').hidden, false); assert.equal(f.navigation.length, 0);
});

test('normal list, preview, download and account operations retain their behavior', async () => {
  const f = fixture(); await settle();
  f.hook = url => url === '/store/api/fs/list' ? Response.json({code:200,data:{content:[{name:'synthetic.apk',size:100,is_dir:false,modified:'2026-12-15'}]}}) : null;
  await f.api.checkSession();
  f.api.revalidateSession(); await settle();
  assert.match(f.node('#list').innerHTML, /synthetic/);
  assert.doesNotMatch(f.node('#list').innerHTML, /加载失败/);
  await f.api.openViewer('/synthetic.png', null);
  assert.match(f.node('#viewerImg').src, /\/store\/file\?/);
  await f.api.downloadFile('/synthetic.apk', null);
  assert.equal(f.links.length, 1);
  f.node('#ghUser').value = 'synthetic-owner';
  f.node('#ghToken').value = 'synthetic-not-real-token';
  await f.node('#ghSave').events.click();
  assert.equal(f.node('#ghToken').value, '');
  await f.node('#ghDelete').events.click();
  assert.match(f.node('#ghStatus').textContent, /synthetic-owner.*已删除/);
  assert.doesNotMatch(JSON.stringify([...f.storage]), /synthetic-not-real-token/);
  assert.equal(f.calls.some(call => /wx:|synthetic-not-real-token/.test(call.url)), false);
});

test('network failure hides previous identity and late repository listing stays discarded', async () => {
  const f = fixture(); await settle();
  const pending = deferred();
  f.hook = url => url.startsWith('/store/api/github/repos') ? pending.promise : null;
  f.api.state.ghMode = 'direct';
  const old = f.api.loadGithub(); await settle();
  await f.switchTo(b);
  pending.resolve(Response.json({repos:[{fullName:'synthetic-admin/private',private:true}],hasMore:false}));
  await old;
  assert.equal(f.api.state.ghRepos.length, 0); assert.equal(f.node('#ghList').innerHTML, '');
  f.hook = url => url === '/store/auth/session' ? Promise.reject(Error('synthetic offline')) : null;
  await assert.rejects(f.api.checkSession().then(()=>{throw Error('synthetic offline');}), /synthetic offline/);
  assert.equal(f.node('#appPage').hidden, true); assert.equal(f.node('#ghUser').value, 'shovelshit');
});

test('one bound API request needs no session probes; missing page fence fails locally', async () => {
  const f = fixture(); await settle();
  const start = f.calls.length;
  await f.api.githubApi('accounts');
  const calls = f.calls.slice(start);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/store/api/github/accounts');
  assert.equal(new Headers(calls[0].options.headers).get('X-Store-Identity'), 'm'.repeat(43));
  vm.runInContext('requestIdentity = null;', f.context);
  await assert.rejects(f.api.githubApi('accounts'), /无法确认账号身份/);
  assert.equal(f.calls.length, start + 1);
});

test('old save rejected by server is never retried under new page identity', async () => {
  const f = fixture(); await settle();
  f.account = b;
  f.hook = url => url === '/store/api/github/accounts' ? Response.json({code:'IDENTITY_CHANGED'},{status:409}) : null;
  f.node('#ghUser').value = 'synthetic-old-admin'; f.node('#ghToken').value = 'synthetic-token';
  const start = f.calls.length;
  await f.node('#ghSave').events.click(); await settle();
  assert.equal(f.calls.slice(start).filter(call => call.options?.method === 'POST' && call.url.includes('/github/')).length, 1);
  assert.equal(f.node('#ghToken').value, ''); assert.equal(f.api.state.ghUser, 'shovelshit');
});
