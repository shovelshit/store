const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const start = html.indexOf('  async function triggerDownload(url) {');
const end = html.indexOf('  async function openViewer(', start);
assert.ok(start > 0 && end > start);

test('private attachment click requests exact same-origin URL without claiming transfer success', async () => {
  const links = [];
  const messages = [];
  const url = '/store/api/github/asset?account=shovelshit&repo=shovelshit%2Fmy-knowledge-base&id=690802170';
  const document = { createElement() { const link = { click() { links.push({ href: this.href, download: this.download }); }, remove() {} }; return link; },
    body: { appendChild() {} } };
  const scope = { state:{booted:true}, identityEpoch:0, protectedFetch:async()=>({ok:true,json:async()=>({url:"https://release-assets.githubusercontent.com/synthetic.apk"})}), authRecovering:false, staleIdentity:()=>false, assertIdentity(){}, verifyIdentity:async()=>{}, savePreferences(){}, URL, location: { href:'https://store.ltools.asia/', origin:'https://store.ltools.asia' }, fetch:async()=>({ok:true}), checkProtectedResponse:async r=>r, document, toast: (value) => messages.push(value), resolveUrl: async () => url };
  vm.runInNewContext(`${html.slice(start, end)}\nthis.downloadFile = downloadFile;`, scope);
  await scope.downloadFile('release-manifest.json', null);
  assert.deepEqual(links, [{ href: "https://release-assets.githubusercontent.com/synthetic.apk", download: '' }]);
  assert.deepEqual(messages, ['已提交下载请求，请在下载管理中查看状态']);
});

test('GitHub asset action dispatches the real anchor and identifies direct delivery as a request', async () => {
  const links = [];
  const messages = [];
  const url = '/store/api/github/asset?account=shovelshit&repo=shovelshit%2Fmy-knowledge-base&id=690802170';
  const button = { dataset: { ghUrl: url } };
  const document = {
    createElement() { return { click() { links.push(this.href); }, remove() {} }; },
    body: { appendChild() {} },
    addEventListener(type, handler) { if (type === 'click') this.clickHandler = handler; }
  };
  const clickStart = html.indexOf("  document.addEventListener('click',");
  const clickEnd = html.indexOf("  document.addEventListener('keydown',", clickStart);
  const scope = { state:{booted:true}, identityEpoch:0, protectedFetch:async()=>({ok:true,json:async()=>({url:"https://release-assets.githubusercontent.com/synthetic.apk"})}), authRecovering:false, staleIdentity:()=>false, assertIdentity(){}, verifyIdentity:async()=>{}, savePreferences(){}, URL, location: { href:'https://store.ltools.asia/', origin:'https://store.ltools.asia' }, fetch:async()=>({ok:true}), checkProtectedResponse:async r=>r, document, toast: (value) => messages.push(value), deliveryUrl() { throw new Error('private route must stay same-origin'); } };
  vm.runInNewContext(`${html.slice(start, end)}\n${html.slice(clickStart, clickEnd)}`, scope);
  await document.clickHandler({ target: { closest(selector) { return selector === '[data-gh-url]' ? button : null; } }, stopPropagation() {} });
  assert.deepEqual(links, ["https://release-assets.githubusercontent.com/synthetic.apk"]);
  assert.deepEqual(messages, ['已提交下载请求（直连），请查看下载状态']);
});

test('binary delivery uses an exact scoped native URL and rejects broad same-origin fallback', async () => {
  const origin = 'https://store.ltools.asia';
  const original = '/store/api/github/asset?account=sample&repo=sample%2Frepo&id=1';
  const delivery = origin + original + '&delivery=' + 'a'.repeat(16) + '.' + 'b'.repeat(60);
  const links = [];
  let responseUrl = delivery;
  const scope = {
    URL, identityEpoch: 0, assertIdentity() {},
    location: { origin, href: origin + '/' },
    protectedFetch: async () => ({ok:true,json:async()=>({url:responseUrl})}),
    document: {createElement:()=>({click(){links.push({url:this.href,policy:this.referrerPolicy});},remove(){}}),body:{appendChild(){}}},
  };
  vm.runInNewContext(html.slice(start, html.indexOf('  async function downloadFile(',start)),scope);
  await scope.triggerDownload(original);
  assert.deepEqual(links,[{url:delivery,policy:'no-referrer'}]);
  for (const invalid of [
    origin+'/store/file?url=synthetic', delivery.replace('id=1','id=2'),
    delivery.replace('sample%2Frepo','sample%2Fother'),delivery+'&redirect=https://evil.invalid',
    delivery+'#leak','https://evil.invalid/synthetic.apk',
    'https://user@release-assets.githubusercontent.com/synthetic.apk',
  ]) {
    responseUrl=invalid;
    await assert.rejects(scope.triggerDownload(original), /下载地址无效/);
    assert.equal(links.length,1);
  }
});
