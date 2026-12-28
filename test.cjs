const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);

const key = 'research-desk-v1';
const core = vm.createContext({ URL, Date, crypto: require('node:crypto').webcrypto });
vm.runInContext(script.split('let storageOK=true')[0], core);
const run = (code) => vm.runInContext(code, core);
const stamp = '2030-01-01T00:00:00Z';
const fixture = (kind, field, value) => `(() => {
 const s = validateState(initialState());
 s[${JSON.stringify(kind)}].push({id:'fixture',title:'Synthetic fixture',updated:${JSON.stringify(stamp)},[${JSON.stringify(field)}]:${JSON.stringify(value)}});
 return validateState(s);
})()`;

// --- Original 12 core v1.0 tests (preserved) ---
test('blank default state', () => {
  const s = run('validateState(initialState())');
  assert.equal(s.papers.length, 0); assert.equal(s.experiments.length, 0); assert.equal(s.decisions.length, 0);
});

test('validate unsafe URLs and HTML', () => {
  assert.equal(run('validUrl("javascript:alert(1)")'), '');
  assert.equal(run('validUrl("https://test: secret@example.com")'), '');
  assert.equal(run('escapeHtml("<img src=x>")'), '&lt;img src=x&gt;');
});

test('reject schema mismatch, invalid ID and timestamp', () => {
  assert.throws(() => run('validateState({schema:99})'));
  assert.throws(() => run('validateState({schema:1,papers:[{id:" ",title:"x",updated:"2030-01-01T00:00:00Z"}],experiments:[],decisions:[]})'), /记录 ID/);
  assert.throws(() => run('validateState({schema:1,papers:[{id:"a",title:"x",updated:"invalid"}],experiments:[],decisions:[]})'), /更新时间/);
});

test('input validation: fractions, metrics, integers, dates', () => {
  for (const [field, val] of [['map50', '101'], ['conf', '1.1'], ['batch', '0'], ['seed', '99999999999999999999'], ['map50', '0x10']])
    assert.throws(() => run(fixture('experiments', field, val)), /数值字段/);
  assert.throws(() => run(fixture('experiments', 'date', '2030-02-30')), /日期格式/);
  assert.equal(run(fixture('experiments', 'seed', '0')).experiments[0].seed, '0');
  assert.equal(run(fixture('experiments', 'map50', '  ')).experiments[0].map50, '');
});

test('missing metric not zero, pp comparison', () => {
  assert.equal(run('compareMetric("   ", 90)'), null);
  assert.equal(run('compareMetric(0,10)'), 10);
  assert.equal(run('compareMetric(80,82.25)'), 2.25);
});

test('timestamped merges and deletion tombstones', () => {
  assert.equal(run(`(()=>{let a=validateState(initialState()),b=validateState(initialState());a.papers=[{id:"x",title:"old",updated:"2030-01-01T00:00:00Z"}];b.papers=[{id:"x",title:"new",updated:"2030-01-02T00:00:00Z"}];return mergeState(a,b).papers[0].title})()`), 'new');
  assert.equal(run(`(()=>{let a=validateState(initialState()),b=validateState(initialState());a.deleted.papers=[{id:"x",updated:"2030-01-02T00:00:00Z"}];b.papers=[{id:"x",title:"old",updated:"2030-01-01T00:00:00Z"}];return mergeState(a,b).papers.length})()`), 0);
});

test('spreadsheet formula protection, Unicode-safe CSV', () => {
  for (const s of ['=1+1', ' =1+1', '\u00a0@SUM(1,2)', '\tformula']) assert.ok(run('csvCell(' + JSON.stringify(s) + ')').startsWith('"\''));
  assert.equal(run('csvCell("a,b")'), '"a,b"');
  assert.ok(run('toCsv([])').startsWith('\uFEFF'));
});

test('search, Markdown and JSON exports', () => {
  assert.equal(run(`filtered([{title:"example",updated:"2030-01-01T00:00:00Z",status:"待读"}],"EXAMPLE","待读").length`), 1);
  assert.ok(run('toMarkdown(initialState())').includes('科研手账'));
  assert.equal(run('validateState(JSON.parse(JSON.stringify(initialState()))).papers.length'), 0);
});

/** A unit-level DOM/localStorage mock. This is not a real browser or UI test. */
function harness(saved, failed = false, envOpts = {}) {
  const elements = new Map(), data = new Map();
  if (saved !== undefined) data.set(key, saved);
  function el(id) {
    if (!elements.has(id)) elements.set(id, { id, value: '', innerHTML: '', textContent: '', className: '', hidden: false, open: false, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; }, click() {} });
    return elements.get(id);
  }
  let form = {};
  const doc = { getElementById: el, querySelectorAll: () => [], addEventListener() {} };
  const win = { scrollTo() {}, addEventListener() {}, isSecureContext: Boolean(envOpts.isSecureContext), matchMedia: envOpts.matchMedia || (() => ({ matches: false })) };
  const loc = envOpts.location || { protocol: 'https:', hostname: 'example.github.io', reload() {} };
  const nav = envOpts.navigator || { userAgent: 'Mozilla/5.0', platform: 'Win32', maxTouchPoints: 0 };
  const context = vm.createContext({
    document: doc, window: win, location: loc, navigator: nav,
    localStorage: { getItem: k => data.has(k) ? data.get(k) : null, setItem(k, v) { if (failed) throw new Error('quota'); data.set(k, v); } },
    URL, Date, crypto: require('node:crypto').webcrypto, setTimeout: () => 1, clearTimeout() {},
    FormData: class { get(k) { return form[k] ?? ''; } }
  });
  vm.runInContext(script, context);
  return { run: x => vm.runInContext(x, context), el, data, setForm: r => form = r };
}

test('mocked dashboard initializes without fixture records', () => {
  const h = harness();
  assert.ok(h.el('stats').innerHTML.includes('论文已读'));
  assert.equal(h.run('state.experiments.length'), 0);
});

test('mocked experiment create, compare, delete, undo and reload', () => {
  const h = harness();
  for (const [title, map50] of [['Fixture A', '80'], ['Fixture B', '82.25']]) {
    h.run('openEdit("experiments")');
    h.setForm({ title, map50, status: '已完成', model: 'Example', seed: '0', batch: '8' });
    h.run('saveEditor({preventDefault(){}})');
  }
  let s = JSON.parse(h.data.get(key)); assert.equal(s.experiments.length, 2);
  h.el('compareA').value = s.experiments[0].id; h.el('compareB').value = s.experiments[1].id; h.run('renderCompare()');
  assert.ok(h.el('compareResult').innerHTML.includes('+2.25 pp'));
  assert.ok(h.el('compareResult').innerHTML.includes('缺失配置'));
  h.run('delCtx={k:"experiments",id:state.experiments[0].id};$("performDelete").onclick()');
  s = JSON.parse(h.data.get(key)); assert.equal(s.experiments.length, 1); assert.equal(s.deleted.experiments.length, 1);
  h.run('$("undoDelete").onclick()'); s = JSON.parse(h.data.get(key)); assert.equal(s.experiments.length, 2);
  assert.equal(harness(JSON.stringify(s)).run('state.experiments.length'), 2);
});

test('corrupt storage is never overwritten', () => {
  const h = harness('broken-json');
  h.run('persist()');
  assert.equal(h.data.get(key), 'broken-json');
  assert.equal(h.el('exportRecovery').hidden, false);
});

test('quota failure warns and retains in-memory state', () => {
  const h = harness(undefined, true);
  h.run('openEdit("papers")');
  h.setForm({ title: 'Fixture', status: '待读', level: '尚未核验' });
  h.run('saveEditor({preventDefault(){}})');
  assert.equal(h.run('storageOK'), false);
  assert.equal(h.run('state.papers.length'), 1);
  assert.ok(h.el('toastText').textContent.includes('临时'));
  assert.equal(h.el('storageWarn').hidden, false);
});

// --- New PWA tests (manifest, icons, SW allowlist/isolation, install & safe update) ---
function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'valid PNG signature: ' + filePath);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('manifest.webmanifest schema, relative scope, and valid PNG icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './index.html');
  assert.equal(manifest.id, './');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);
  const purposes = new Set(manifest.icons.map(i => `${i.sizes}:${i.purpose}`));
  for (const req of ['192x192:any', '512x512:any', '192x192:maskable', '512x512:maskable']) {
    assert.ok(purposes.has(req), 'missing required icon spec: ' + req);
  }
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('./icons/'), 'relative icon path');
    const [w, h] = icon.sizes.split('x').map(Number);
    const dims = readPngSize(path.join(__dirname, icon.src));
    assert.equal(dims.width, w);
    assert.equal(dims.height, h);
  }
  const appleDims = readPngSize(path.join(__dirname, 'icons', 'apple-touch-icon.png'));
  assert.equal(appleDims.width, 180);
  assert.equal(appleDims.height, 180);
});

test('index.html PWA links, strict CSP, and v1.0 key/schema preservation', () => {
  assert.ok(html.includes('<link rel="manifest" href="./manifest.webmanifest">'));
  assert.ok(html.includes('<link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png">'));
  assert.ok(html.includes('<meta name="theme-color" content="#0e1220">'));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("manifest-src 'self'"));
  assert.ok(html.includes("worker-src 'self'"));
  assert.ok(html.includes("img-src 'self'"));
  assert.ok(html.includes("form-action 'none'"));
  assert.equal(run('KEY'), 'research-desk-v1');
  assert.equal(run('SCHEMA'), 1);
});

test('service worker strict allowlist and scoped cache isolation', () => {
  const swSource = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  new vm.Script(swSource);
  const swCtx = vm.createContext({ URL });
  vm.runInContext(swSource, swCtx);
  const scope = 'https://example.github.io/research-desk/';
  const allowlist = vm.runInContext(`resolveAllowlist(${JSON.stringify(scope)})`, swCtx);
  assert.equal(vm.runInContext(`shouldHandleRequest({method:'GET',url:'${scope}'},'${scope}',resolveAllowlist('${scope}'))`, swCtx), true);
  assert.equal(vm.runInContext(`shouldHandleRequest({method:'GET',url:'${scope}index.html'},'${scope}',resolveAllowlist('${scope}'))`, swCtx), true);
  assert.equal(vm.runInContext(`shouldHandleRequest({method:'GET',url:'${scope}manifest.webmanifest'},'${scope}',resolveAllowlist('${scope}'))`, swCtx), true);
  assert.equal(vm.runInContext(`shouldHandleRequest({method:'GET',url:'${scope}icons/icon-192.png'},'${scope}',resolveAllowlist('${scope}'))`, swCtx), true);
  // Reject external links, non-GET, query strings, user exports, and sibling repo paths
  for (const req of [
    { method: 'GET', url: 'https://arxiv.org/abs/2405.14458' },
    { method: 'POST', url: `${scope}index.html` },
    { method: 'GET', url: `${scope}index.html?token=1` },
    { method: 'GET', url: `${scope}backup.json` },
    { method: 'GET', url: 'https://example.github.io/other-repo/index.html' }
  ]) {
    assert.equal(
      vm.runInContext(`shouldHandleRequest(${JSON.stringify(req)},'${scope}',resolveAllowlist('${scope}'))`, swCtx),
      false,
      'must not cache: ' + req.url
    );
  }
  assert.ok(allowlist.size === 8);
  // Cache cleanup must only delete older caches belonging to this app
  assert.equal(vm.runInContext(`isOwnedOldCache(scopeCachePrefix('https://example.github.io/research-desk/')+'v0','https://example.github.io/research-desk/')`, swCtx), true);
  assert.equal(vm.runInContext(`isOwnedOldCache(cacheNameForScope('https://example.github.io/research-desk/'),'https://example.github.io/research-desk/')`, swCtx), false);
  assert.equal(vm.runInContext(`isOwnedOldCache('other-site-cache-v1','https://example.github.io/research-desk/')`, swCtx), false);
});

test('service worker does not auto-skipWaiting; only skips on explicit SKIP_WAITING message', async () => {
  const swSource = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  const listeners = new Map();
  let skipped = 0;
  const cachedUrls = [];
  const deletedCaches = [];
  const scope = "https://example.github.io/research-desk/";
  const prefix = "research-desk-pwa-shell-" + encodeURIComponent(scope) + ":";
  const foreign = "research-desk-pwa-shell-" + encodeURIComponent("https://example.github.io/sibling/") + ":v0";
  const swGlobal = {
    URL, Request,
    registration: { scope },
    Promise,
    addEventListener(type, fn) { listeners.set(type, fn); },
    skipWaiting() { skipped++; },
    clients: { claim() { return Promise.resolve(); } },
    caches: {
      open: async () => ({ addAll: async (list) => { cachedUrls.push(...list); } }),
      keys: async () => [prefix+'v0', prefix+'v1.1-preview.1', foreign, 'foreign-app-v1'],
      delete: async (k) => deletedCaches.push(k)
    }
  };
  swGlobal.self = swGlobal;
  vm.runInContext(swSource, vm.createContext(swGlobal));
  let installPromise;
  listeners.get('install')({ waitUntil(p) { installPromise = p; } });
  await installPromise;
  assert.equal(skipped, 0, 'install must not auto skipWaiting');
  assert.equal(cachedUrls.length, 8);
  assert.ok(cachedUrls.every(r => r.url.startsWith(scope) && r.cache==='reload' && r.redirect==='error'));
  let activatePromise;
  listeners.get('activate')({ waitUntil(p) { activatePromise = p; } });
  await activatePromise;
  assert.deepEqual(deletedCaches,[prefix+'v0']);
  listeners.get('message')({ data: { type: 'OTHER' } });
  assert.equal(skipped, 0);
  listeners.get('message')({ data: { type: 'SKIP_WAITING' } });
  assert.equal(skipped, 1);
});

test('PWA environment detection and install guidance states', () => {
  const fileEnv = run(`detectPwaEnv({protocol:'file:',hostname:''},{serviceWorker:{}},{})`);
  assert.equal(fileEnv.isFile, true);
  assert.equal(fileEnv.canRegisterSw, false);
  assert.equal(run(`describeInstallState(detectPwaEnv({protocol:'file:',hostname:''},{serviceWorker:{}},{}),false).showInstall`), false);

  const httpRemote = run(`detectPwaEnv({protocol:'http:',hostname:'example.com'},{serviceWorker:{}},{isSecureContext:false})`);
  assert.equal(httpRemote.canRegisterSw, false);

  const localEnv = run(`detectPwaEnv({protocol:'http:',hostname:'127.0.0.1'},{serviceWorker:{}},{isSecureContext:true})`);
  assert.equal(localEnv.isLocalhost, true);
  assert.equal(localEnv.canRegisterSw, true);
  assert.equal(run(`describeInstallState(detectPwaEnv({protocol:'http:',hostname:'127.0.0.1'},{serviceWorker:{}},{isSecureContext:true}),true).showInstall`), true);

  const iosSafari = run(`describeInstallState(detectPwaEnv({protocol:'https:',hostname:'example.github.io'},{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',serviceWorker:{}},{isSecureContext:true}),false)`);
  assert.equal(iosSafari.showIosGuide, true);
  assert.equal(iosSafari.showInstall, false);

  const standalone = run(`describeInstallState(detectPwaEnv({protocol:'https:',hostname:'example.github.io'},{standalone:true,serviceWorker:{}},{isSecureContext:true}),false)`);
  assert.equal(standalone.showInstall, false);
  assert.ok(standalone.badge.includes('已安装'));
});

test('safe SW update blocks activation while editor dialog is open', () => {
  const h = harness();
  let posted = 0;
  h.run('waitingWorker = { postMessage(msg) { if (msg.type === "SKIP_WAITING") globalThis.__posted = (globalThis.__posted || 0) + 1; } }');
  h.run('openEdit("papers")');
  h.run('applyPendingUpdate()');
  assert.equal(h.run('globalThis.__posted || 0'), 0);
  assert.ok(h.el('toastText').textContent.includes('先保存或关闭'));
  h.run('$("editor").close(); applyPendingUpdate()');
  posted = h.run('globalThis.__posted || 0');
  assert.equal(posted, 1);
});

test('updates never reload or discard an unsaved session', () => {
  assert.ok(!script.includes('location.reload('));
  const h = harness(undefined,true);
  h.run('openEdit("papers")');
  h.setForm({title:'Unsaved fixture',status:'待读',level:'尚未核验'});
  h.run('saveEditor({preventDefault(){}})');
  h.run('waitingWorker={postMessage(){globalThis.__posted=1}}; $("editor").close(); applyPendingUpdate()');
  assert.equal(h.run('globalThis.__posted || 0'),0);
  assert.equal(h.run('state.papers.length'),1);
});

test('cache names are isolated across sibling paths and origins', () => {
  const c=vm.createContext({URL});vm.runInContext(fs.readFileSync(path.join(__dirname,'sw.js'),'utf8'),c);
  assert.equal(vm.runInContext(`isOwnedOldCache(scopeCachePrefix('https://a.example/app-other/')+'v0','https://a.example/app/')`,c),false);
  assert.equal(vm.runInContext(`isOwnedOldCache(scopeCachePrefix('https://b.example/app/')+'v0','https://a.example/app/')`,c),false);
  assert.equal(vm.runInContext(`isOwnedOldCache(scopeCachePrefix('https://a.example/app/')+'v0','https://a.example/app/')`,c),true);
});