import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';
import {t} from '../strings.js';

const root = new URL('../', import.meta.url);
const source = name => readFileSync(new URL(name, root), 'utf8');

test('parent manifest and home-screen icons match the project scope', () => {
  const manifest = JSON.parse(source('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.match(source('index.html'), /rel="manifest"/);
  assert.doesNotMatch(source('admin.html'), /rel="manifest"/);
  for (const [file, size] of [
    ...manifest.icons.map(icon => [icon.src, Number(icon.sizes.split('x')[0])]),
    ['assets/icons/apple-touch-icon.png', 180]
  ]) {
    const bytes = readFileSync(new URL(file, root));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
});

test('the offline worker only caches static files in the scoped parent app', async () => {
  const scope = 'https://example.test/muqarrarat/';
  const handlers = {};
  const files = new Map();
  const expired = 'jeel-parent-shell:' + scope + ':v0';
  const deleted = [];
  let online = false;
  const context = createContext({
    URL, Request,
    self: {registration: {scope}, skipWaiting() {}, clients: {claim() {}},
      addEventListener(name, callback) { handlers[name] = callback; }},
    caches: {
      keys: async () => [expired, 'other-cache'],
      delete: async key => deleted.push(key),
      open: async () => ({
        async addAll(requests) {
          for (const request of requests) {
            assert.ok(request.url.startsWith(scope));
            readFileSync(new URL(new URL(request.url).pathname.slice('/muqarrarat/'.length) || 'index.html', root));
            files.set(request.url, new Response('cached'));
          }
        },
        put: async (url, response) => files.set(url, response),
        match: async url => files.get(url)
      })
    },
    fetch: async () => {
      if (!online) throw new Error('offline');
      return new Response('updated');
    }
  });
  runInContext(source('sw.js'), context);
  let wait;
  handlers.install({waitUntil: promise => { wait = promise; }});
  await wait;
  handlers.activate({waitUntil: promise => { wait = promise; }});
  await wait;
  assert.deepEqual(deleted, [expired]);

  function request(url, method = 'GET') {
    let reply;
    handlers.fetch({request: new Request(url, {method}), respondWith: result => { reply = result; }});
    return reply;
  }
  assert.equal(await (await request(scope)).text(), 'cached');
  assert.equal(await (await request(scope + 'js/install.js')).text(), 'cached');
  const entry = source('index.html').match(/<script type="module" src="([^"]+)"/)[1];
  const strings = source('js/parent.js').match(/from '\.\.\/(strings\.js\?[^']+)'/)[1];
  assert.equal(await (await request(scope + entry)).text(), 'cached');
  assert.equal(await (await request(scope + strings)).text(), 'cached');
  assert.equal(request(scope + 'admin.html'), undefined);
  assert.equal(request(scope, 'POST'), undefined);
  assert.equal(request('https://script.google.com/macros/s/test/exec', 'POST'), undefined);
  online = true;
  assert.equal(await (await request(scope)).text(), 'updated');
  online = false;
  assert.equal(await (await request(scope)).text(), 'updated');
});

function mockGuide(userAgent, standalone = false) {
  const handlers = {};
  const state = new Map();
  let shows = 0;
  let content;
  let title;
  const dialog = {
    open: false,
    addEventListener(_name, listener) { this.onClose = listener; },
    close() { this.open = false; this.onClose?.(); }
  };
  const ctx = createContext({
    t, navigator: {userAgent}, matchMedia: () => ({matches: standalone}),
    document: {querySelector: () => dialog, querySelectorAll: () => []},
    addEventListener(name, callback) { handlers[name] = callback; },
    get: key => state.get(key), store: (key, value) => state.set(key, value),
    button: (label, click) => ({label, click}), notice: text => ({textContent: text}),
    el: (tag, attrs, ...children) => ({tag, attrs, children: children.flat(Infinity)}),
    showDialog(value, node) { title = value; content = node; node.isConnected = true; dialog.open = true; shows++; return dialog; }
  });
  const script = source('js/install.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  runInContext(script, ctx);
  return {ctx, dialog, handlers, state, shows: () => shows, title: () => title, content: () => content};
}

test('the Arabic guide shows once and can be reopened on iPhone', () => {
  const guide = mockGuide('iPhone Mobile Safari');
  guide.ctx.offerInstallGuide();
  assert.equal(guide.title(), t.installTitle);
  assert.match(JSON.stringify(guide.content()), /Safari/);
  assert.match(JSON.stringify(guide.content()), /icon-192.png/);
  assert.equal(guide.content().children.at(-1).children[0].hidden, true);
  guide.dialog.close();
  guide.ctx.offerInstallGuide();
  assert.equal(guide.shows(), 1);
  guide.ctx.showInstallGuide();
  assert.equal(guide.shows(), 2);
});

test('the install action uses the Android prompt and the standalone app omits the guide', async () => {
  const guide = mockGuide('Android Mobile Chrome');
  guide.ctx.offerInstallGuide();
  const action = guide.content().children.at(-1).children[0];
  assert.equal(action.hidden, true);
  let intercepted = false;
  guide.handlers.beforeinstallprompt({
    preventDefault: () => { intercepted = true; },
    prompt: async () => ({outcome: 'accepted'})
  });
  assert.equal(intercepted, true);
  assert.equal(action.hidden, false);
  await action.click();
  assert.equal(guide.dialog.open, false);
  assert.equal(guide.ctx.canShowInstallGuide(), false);
  const installed = mockGuide('iPhone Mobile Safari', true);
  installed.ctx.offerInstallGuide();
  assert.equal(installed.shows(), 0);
});
