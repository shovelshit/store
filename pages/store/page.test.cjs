const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

test("页面带登录门禁，会话由服务端滑动续期", () => {
  assert.match(html, /id="authShell"/);
  assert.match(html, /id="authStart"/);
  assert.match(html, /authError === null/);
  assert.match(html, /response.status === 401/);
  assert.match(html, /location.replace\(start\)/);
  assert.doesNotMatch(html, /wechat-mp-qr|pollWechat/);
  assert.doesNotMatch(html, /id="authKey"|id="authForm"/);
  assert.match(html, /function checkSession\(\)/);
  assert.match(html, /\/store\/auth\/session/);
  assert.doesNotMatch(html, /auth\.js/); // 无外部登录脚本
  assert.doesNotMatch(html, /auth\.css/);
});

test("登录成功后才加载目录（不再无门禁直连）", () => {
  assert.match(html, /function showApp\(\)/);
  assert.match(html, /state\.booted/);
  assert.match(html, /loadPath\(CATEGORIES\[0\], CATEGORIES\[0\]\.path\)/);
  assert.match(html, /checkSession\(\)/);
  assert.match(html, /\/store\/api/);
});

test("目录页使用列表布局而不是卡片网格", () => {
  assert.match(html, /<section class="list" id="list"/);
  assert.match(html, /class="row"/);
  assert.doesNotMatch(html, /class="grid"/);
});

test("APK、图片与其它文件都进入列表，并区分动作", () => {
  assert.match(html, /function isApkFile\(name\)/);
  assert.match(html, /function isImageFile\(name\)/);
  assert.match(html, /data-download=/);
  assert.match(html, /data-preview=/);
  assert.match(html, /IMG_EXT|IMAGE_EXT/);
});

test("图片使用 AList thumb 缩略图并可打开预览", () => {
  assert.match(html, /item\.thumb/);
  assert.match(html, /id="viewer"/);
  assert.match(html, /function openViewer\(path/);
});

test("所有 APK 共用一个内置图标", () => {
  assert.match(html, /const APK_ICON = 'data:image\/svg\+xml/);
  assert.match(html, /<img src="\$\{APK_ICON\}"/);
  assert.doesNotMatch(html, /icons\/manifest\.json/);
  assert.doesNotMatch(html, /state\.icons/);
});

test("下载与预览直连上游，不再走 Worker 文件代理", () => {
  assert.match(html, /function directUrl\(url\)/);
  assert.doesNotMatch(html, /\/store\/file/);
  assert.doesNotMatch(html, /safeUrl/);
  assert.match(html, /directUrl\(detail\.raw_url\)/);
});

test("GitHub 发布页支持配置账号与下载线路", () => {
  assert.match(html, /id="ghUser"/);
  assert.match(html, /id="ghProxyMode"/);
  assert.match(html, /GH_CANDIDATES/);
  assert.match(html, /function proxyUrl\(url\)/);
  assert.match(html, /githubApi\(`releases\?/);
  assert.match(html, /data-mode="github"/);
});

test("下载线路下拉框支持自动探测与自定义前缀", () => {
  assert.match(html, /<option value="auto">/);
  assert.match(html, /<option value="direct">/);
  assert.match(html, /<option value="custom">/);
  assert.match(html, /id="ghProxyCustom"/);
  assert.match(html, /function probeProxy\(prefix\)/);
  assert.match(html, /function deliveryUrl\(url\)/);
  assert.match(html, /mode: 'no-cors'/);
  assert.match(html, /id="ghProxyHint"/);
});

test("GitHub 账号和 Token 由服务端保存，仓库与 Release 按需加载", () => {
  assert.match(html, /id="ghToken"/);
  assert.match(html, /id="ghAccounts"/);
  assert.match(html, /githubApi\('accounts'/);
  assert.match(html, /githubApi\(`repos\?/);
  assert.match(html, /data-gh-repo/);
  assert.doesNotMatch(html, /localStorage\.setItem\('gh:token'/);
});

test("打开页面先校验会话，登录后加载首个分类", () => {
  assert.match(html, /loadPath\(CATEGORIES\[0\], CATEGORIES\[0\]\.path\)/);
  assert.match(html, /\/store\/api/);
});

test("保留平板与触屏尺寸适配", () => {
  assert.match(html, /@media \(min-width: 769px\) and \(max-width: 1180px\)/);
  assert.match(html, /@media \(pointer: coarse\)/);
});
