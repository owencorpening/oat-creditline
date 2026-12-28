// A real, headless Firefox with the Firefox package installed, for extension.js. The profile and the Downloads folder
// are temporary, in dist/, because a Firefox installed as a snap can't see /tmp. It talks WebDriver BiDi to Firefox
// directly, so it needs no packages. FIREFOX_PATH picks another Firefox.
//
// Every address leads to the small server that the Chromium tests use, so nothing can leave the computer.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { serve, until, ROOT } = require('../chrome/browser');

const { version } = require(path.join(ROOT, 'extension/manifest.json'));
const PACKAGE = process.env.FIREFOX_PACKAGE || path.join(ROOT, 'dist', `creditline-${version}-firefox.zip`);
const ID = 'creditline@owensappliedthinking.com';
const UUID = '11111111-2222-4333-8444-555555555555';
// Firefox closes the background page after this long without an event. The usual 30 seconds would make the test slow.
const IDLE_MS = 7000;

async function open() {
  const root = fs.mkdtempSync(path.join(ROOT, 'dist', 'firefox-test-'));
  const downloads = path.join(root, 'downloads'), profile = path.join(root, 'profile');
  let web, firefox, socket;
  const kill = signal => { try { process.kill(-firefox.pid, signal); } catch { /* already gone */ } };
  const tidy = () => {
    if (firefox) kill('SIGKILL');
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  process.on('exit', tidy);
  async function close() {
    if (firefox && firefox.exitCode === null) {
      kill('SIGTERM');
      await Promise.race([new Promise(done => firefox.once('exit', done)), new Promise(done => setTimeout(done, 10000))]);
    }
    if (web) web.server.close();
    process.off('exit', tidy);
    tidy();
  }

  try {
    web = await serve(root);
    fs.mkdirSync(downloads);
    fs.mkdirSync(profile);
    fs.writeFileSync(path.join(profile, 'user.js'), Object.entries({
      'extensions.webextensions.uuids': JSON.stringify({ [ID]: UUID }), // so its pages have a known address
      'extensions.background.idle.timeout': IDLE_MS,
      'extensions.webextOptionalPermissionPrompts': false, // the question is Firefox's own; the test says yes
      'network.dns.forceResolve': '127.0.0.1',
      'network.socket.forcePort': `443=${web.port};80=${web.port}`,
      'network.trr.mode': 5,
      'browser.download.folderList': 2,
      'browser.download.dir': downloads,
      'browser.download.useDownloadDir': true,
      'browser.download.alwaysOpenPanel': false, // the panel would swallow the next click
      'browser.shell.checkDefaultBrowser': false,
      'browser.startup.page': 0,
      'datareporting.policy.dataSubmissionEnabled': false,
      // Firefox's own requests, which would count as strays.
      'app.update.enabled': false,
      'network.captive-portal-service.enabled': false,
      'network.connectivity-service.enabled': false,
      'media.gmp-manager.updateEnabled': false,
      'media.gmp-manager.url': ''
    }).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));

    firefox = spawn(process.env.FIREFOX_PATH || 'firefox',
      ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '--width', '1280', '--height', '900'], {
        detached: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        // Without this Firefox won't let a test use its menus, or open an extension's own page.
        env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' }
      });
    let said = '';
    firefox.stderr.on('data', data => { said += data; });
    firefox.once('error', e => { said += e.message; });
    const address = await until('Firefox has started', () => {
      const m = said.match(/WebDriver BiDi listening on (ws:\S+)/);
      if (!m) throw new Error(said.slice(-300) || 'nothing yet');
      return m[1];
    }, 60000);

    socket = new WebSocket(address + '/session');
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('No connection to Firefox')); });
    const waiting = new Map();
    let count = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'event') return;
      const { done, fail } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.type === 'error') fail(new Error(`${message.error}: ${message.message}`));
      else done(message.result);
    };
    const send = (method, params = {}) => new Promise((done, fail) => {
      waiting.set(++count, { done, fail });
      socket.send(JSON.stringify({ id: count, method, params }));
    });

    // Runs a function in a page (or in Firefox's own window) and gives back what it returns.
    async function run(context, fn, ...args) {
      const r = await send('script.evaluate', {
        expression: `(async () => JSON.stringify(await (${fn})(...${JSON.stringify(args)})))()`,
        target: { context }, awaitPromise: true, resultOwnership: 'none'
      });
      if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
      return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
    }

    const { capabilities } = await send('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
    const { extension } = await send('webExtension.install', { extensionData: { type: 'archivePath', path: PACKAGE } });
    const { contexts: [chromeWindow] } = await send('browsingContext.getTree', { 'moz:scope': 'chrome' });
    const inFirefox = (fn, ...args) => run(chromeWindow.context, fn, ...args);
    if (!await inFirefox(() => typeof gBrowser === 'object')) throw new Error(`Firefox ${capabilities.browserVersion} doesn't let a test use its menus`);

    const middleOf = (tab, selector) => run(tab, s => {
      const el = document.querySelector(s);
      el.scrollIntoView({ block: 'center' });
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    }, selector);

    // A real press of a mouse button in the middle of an element of a web page.
    async function press(tab, selector, button = 0) {
      await send('browsingContext.activate', { context: tab });
      const at = await middleOf(tab, selector);
      await send('input.performActions', {
        context: tab,
        actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', ...at }, { type: 'pointerDown', button }, { type: 'pointerUp', button }] }]
      });
    }
    // The same on one of the extension's own pages, where BiDi's mouse isn't allowed: from Firefox's own window. A
    // plain click() isn't enough, because Firefox asks for site access only after a real one.
    async function pressOwn(tab, selector) {
      const url = await run(tab, () => location.href);
      await inFirefox(async (url, at) => {
        gBrowser.selectedTab = [...gBrowser.tabs].reverse().find(t => t.linkedBrowser.currentURI.spec === url);
        await new Promise(done => setTimeout(done, 200));
        const box = gBrowser.selectedBrowser.getBoundingClientRect();
        for (const event of ['mousedown', 'mouseup']) window.synthesizeMouseEvent(event, box.x + at.x, box.y + at.y, { button: 0, clickCount: 1 }, { isDOMEventSynthesized: false });
      }, url, await middleOf(tab, selector));
    }
    const type = (tab, keys) => send('input.performActions', {
      context: tab, actions: [{ type: 'key', id: 'keys', actions: [...keys].flatMap(value => [{ type: 'keyDown', value }, { type: 'keyUp', value }]) }]
    });

    // Right-clicks an element, then chooses the item from Firefox's own menu.
    // In another window than the first, `within` runs a function in that window.
    async function rightClick(tab, selector, label, within) {
      await press(tab, selector, 2);
      await choose('contentAreaContextMenu', label, within);
    }
    // What an open menu of Firefox's offers.
    const offers = (id, within = inFirefox) => until('the right-click menu opens', () => within(id => {
      const menu = document.getElementById(id);
      return menu.state === 'open' ? [...menu.querySelectorAll('menuitem')].filter(i => !i.hidden).map(i => i.label) : null;
    }, id));
    async function choose(id, label, within = inFirefox) {
      const shown = await offers(id, within);
      if (!shown.includes(label)) throw new Error(`"${label}" isn't in the menu: ${shown.join(', ')}`);
      await within((id, text) => {
        const menu = document.getElementById(id);
        menu.activateItem([...menu.querySelectorAll('menuitem')].find(i => i.label === text));
      }, id, label);
    }

    // Right-clicks the toolbar button itself, and chooses from its own menu.
    async function buttonMenu(label) {
      await inFirefox(async id => {
        const widget = id.replace(/[^a-z0-9_-]/gi, '_') + '-browser-action';
        CustomizableUI.addWidgetToArea(widget, 'nav-bar');
        const node = await CustomizableUI.getWidget(widget).forWindow(window).node;
        const b = node.querySelector('.unified-extensions-item-action-button').getBoundingClientRect();
        for (const event of ['mousedown', 'contextmenu', 'mouseup']) window.synthesizeMouseEvent(event, b.x + b.width / 2, b.y + b.height / 2, { button: 2, clickCount: 1 }, { isDOMEventSynthesized: false });
      }, ID);
      await choose('toolbar-context-menu', label);
    }

    // Allows or forbids private windows, as the switch in Firefox's add-on settings does.
    const allowPrivate = on => inFirefox(async (id, on) => {
      const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
      const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs');
      await ExtensionPermissions[on ? 'add' : 'remove'](id, { permissions: ['internal:privateBrowsingAllowed'], origins: [] });
      await (await AddonManager.getAddonByID(id)).reload();
      await WebExtensionPolicy.getByID(id).readyPromise;
    }, ID, on);
    // Opens a private window: { tab, within, close }.
    async function privateWindow(url) {
      const tree = async scope => (await send('browsingContext.getTree', scope ? { 'moz:scope': scope } : {})).contexts.map(c => c.context);
      const windows = await tree('chrome'), tabs = await tree();
      await inFirefox(() => { OpenBrowserWindow({ private: true }); });
      const added = (scope, before) => until('the private window opens', async () => (await tree(scope)).find(c => !before.includes(c)));
      const win = await added('chrome', windows), tab = await added('', tabs);
      const within = (fn, ...args) => run(win, fn, ...args);
      await until('it is ready', () => within(() => typeof gBrowser === 'object' && PrivateBrowsingUtils.isWindowPrivate(window) && gBrowserInit.delayedStartupFinished));
      await send('browsingContext.navigate', { context: tab, url, wait: 'complete' });
      return { tab, within, close: () => within(() => { setTimeout(() => window.close(), 0); }) };
    }
    const setting = (name, value) => inFirefox((name, value) => { Services.prefs.setBoolPref(name, value); }, name, value);

    // Clicks the extension's toolbar button, which Firefox first puts in its Extensions panel.
    async function toolbar(tab) {
      await send('browsingContext.activate', { context: tab });
      await inFirefox(async id => {
        const widget = id.replace(/[^a-z0-9_-]/gi, '_') + '-browser-action';
        CustomizableUI.addWidgetToArea(widget, 'nav-bar');
        const node = await CustomizableUI.getWidget(widget).forWindow(window).node;
        node.querySelector('.unified-extensions-item-action-button').click();
      }, ID);
    }

    const saved = () => fs.readdirSync(downloads, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
      .map(f => path.relative(downloads, path.join(f.parentPath, f.name)).split(path.sep).join('/')).sort();

    return {
      version: capabilities.browserVersion, extension, web, downloads, close, send, run, press, pressOwn, type, rightClick, toolbar, buttonMenu, offers, allowPrivate, privateWindow, setting, inFirefox, saved,
      read: name => fs.readFileSync(path.join(downloads, name)),
      async visit(url) {
        const { context } = await send('browsingContext.create', { type: 'tab' });
        await send('browsingContext.navigate', { context, url, wait: 'complete' });
        return context;
      },
      // Firefox itself asks Mozilla for things now and then. Those don't count.
      strays: () => [...web.strays].filter(a => !/^https?:\/\/([^/]*\.)?(mozilla\.(org|com|net)|firefox\.com)\//.test(a)),
      extensionPage(name) { return this.visit(`moz-extension://${UUID}/${name}`); },
      // Whether the background page is open, or closed because nothing happened for a while.
      background: () => inFirefox(id => WebExtensionPolicy.getByID(id).extension.backgroundState, ID),
      // What is on the clipboard of this headless Firefox, which isn't the computer's own.
      clipboard: () => inFirefox(async () => {
        const [item] = await navigator.clipboard.read();
        const get = async t => (item.types.includes(t) ? (await item.getType(t)).text() : '');
        return { text: await get('text/plain'), html: await get('text/html') };
      })
    };
  } catch (e) {
    await close();
    throw e;
  }
}

module.exports = { open, until, ID, IDLE_MS, version };
