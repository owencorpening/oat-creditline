// A real Chromium with the packed extension, for extension.mjs. No window opens, and everything is in one temporary
// folder: the profile, the Downloads folder and the extension, unpacked from the zip that goes to the store.
//
// Every address leads to a small server here, so nothing can leave the computer. Anything asked for that the test
// didn't put there is noted, and fails the run.
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const net = require('net');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');

// Asks again until the answer is truthy.
async function until(what, ask, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      last = await ask();
      if (last) return last;
    } catch (e) {
      last = e.message.split('\n')[0];
    }
    if (Date.now() > end) throw new Error(`Waited ${ms / 1000} seconds for this: ${what}. The last answer: ${last}`);
    await new Promise(done => setTimeout(done, 50));
  }
}

// Chromium itself asks Google for things now and then, such as a dictionary. Those don't count, unless a page or the
// extension's worker asks: see "strays" in open().
const CHROMIUM_ITSELF = /^[^/]*\.(google|googleapis|gvt1|gstatic)\.com\//;

async function serve(root) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test',
    '-keyout', path.join(root, 'key.pem'), '-out', path.join(root, 'cert.pem')], { stdio: 'ignore' });
  const files = new Map();   // address without https:// -> { type, body, status, stuck (the rest never comes) }
  const strays = new Set();
  const answer = scheme => (req, res) => {
    const address = req.headers.host + req.url;
    const file = scheme === 'https' && files.get(address);
    if (!file && !CHROMIUM_ITSELF.test(address) && !address.endsWith('/favicon.ico')) strays.add(`${scheme}://${address}`);
    res.writeHead(file ? file.status || 200 : 404, { 'content-type': file ? file.type : 'text/plain' });
    if (file && file.stuck) res.write(file.body);
    else res.end(file ? file.body : '');
  };
  const secure = https.createServer({ key: fs.readFileSync(path.join(root, 'key.pem')), cert: fs.readFileSync(path.join(root, 'cert.pem')) }, answer('https'));
  const open = http.createServer(answer('http'));
  // One port for both, since every address leads to it. A secure connection starts with the byte 22.
  const server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.once('data', data => {
      socket.pause();
      socket.unshift(data);
      (data[0] === 22 ? secure : open).emit('connection', socket);
      process.nextTick(() => socket.resume());
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { server, files, strays, port: server.address().port };
}

// The files the store gets: the packaging script, run on a copy so the zip in dist/ is left alone.
// CREDITLINE_PACKAGE=edge takes the package for Edge Add-ons instead, in the same Chromium: Edge itself isn't used.
function unpackZip(root) {
  const copy = path.join(root, 'copy');
  fs.cpSync(path.join(ROOT, 'extension'), path.join(copy, 'extension'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(copy, 'scripts'), { recursive: true });
  const script = process.env.CREDITLINE_PACKAGE === 'edge' ? 'scripts/package-edge.sh' : 'scripts/package-extension.sh';
  execFileSync('sh', [script], { cwd: copy, stdio: 'ignore' });
  const [zip] = fs.readdirSync(path.join(copy, 'dist'));
  execFileSync('unzip', ['-q', path.join(copy, 'dist', zip), '-d', path.join(root, 'extension')]);
  return path.join(root, 'extension');
}

// siteAccess: the extension already has the access that "write the credit into the image file" asks for. Chrome's
// question can't be answered from a test, so its manifest asks at install instead. Nothing else differs.
async function open({ siteAccess = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'creditline-'));
  const downloads = path.join(root, 'downloads'), profile = path.join(root, 'profile');
  let ctx, web, cdp, id;
  const close = async () => {
    process.off('exit', tidy);
    if (ctx) await ctx.close().catch(() => {});
    if (web) web.server.close();
    tidy();
  };
  const tidy = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  process.on('exit', tidy);
  try {
    web = await serve(root);
    const dir = unpackZip(root);
    if (siteAccess) {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      manifest.host_permissions = manifest.optional_host_permissions;
      delete manifest.optional_host_permissions;
      fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
    }
    fs.mkdirSync(downloads);
    fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
    fs.writeFileSync(path.join(profile, 'Default', 'Preferences'),
      JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false, directory_upgrade: true } }));
    const launch = async () => {
      ctx = await chromium.launchPersistentContext(profile, {
        // The full Chromium: the smaller headless one has no extensions. Never with a window, whose copied text
        // would replace what is on your own clipboard.
        handleSIGINT: false, handleSIGTERM: false, // see below
        channel: 'chromium', headless: true, ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 },
        ignoreDefaultArgs: ['--disable-extensions'],
        args: ['--enable-unsafe-extension-debugging', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${web.port}`]
      });
      // Pages and the worker, whatever the address.
      ctx.on('request', request => {
        const address = request.url();
        if (/^(https?|wss?):/.test(address) && !address.endsWith('/favicon.ico') && !web.files.has(address.replace('https://', ''))) web.strays.add(address);
      });
      cdp = await ctx.browser().newBrowserCDPSession();
      // Playwright gives downloads made-up names in a folder of its own. Back to Chrome's way.
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'default' });
      ({ id } = await cdp.send('Extensions.loadUnpacked', { path: dir }));
      // Everything below needs it, so without it there is no point in going on.
      await until('the extension\'s worker has started', async () => {
        const [w] = ctx.serviceWorkers();
        return w && w.evaluate(() => typeof capture === 'function' && typeof IAL === 'object' && typeof IALEmbed === 'object');
      }, 10000);
    };
    await launch();
    const worker = async () => ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker');

    // A click on the toolbar button, with the access to the page that a real one gives.
    async function toolbar(page) {
      await page.bringToFront();
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const tabs = targetInfos.filter(t => t.url === page.url());
      if (tabs.length !== 1) throw new Error(`${tabs.length} tabs are on ${page.url()}`);
      await cdp.send('Extensions.triggerAction', { id, targetId: tabs[0].targetId });
    }

    // What Chrome tells the extension when a menu item is chosen. The menu itself is Chrome's own and can't be opened
    // from here, and neither can the access to the page that choosing it gives: click the toolbar button first.
    async function menu(page, menuItemId, srcUrl) {
      await page.bringToFront();
      await (await worker()).evaluate(async info => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        chrome.contextMenus.onClicked.dispatch(info, tab);
      }, { menuItemId, srcUrl });
    }

    const saved = () => fs.readdirSync(downloads, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
      .map(f => path.relative(downloads, path.join(f.parentPath, f.name)).split(path.sep).join('/')).sort();

    return {
      get ctx() { return ctx; }, id, web, root, downloads, close,
      // Closes the browser and opens it again, with the same profile.
      reopen: () => ctx.close().then(launch),
      toolbar, menu, saved, version: ctx.browser().version(),
      storage: (fn, arg) => worker().then(w => w.evaluate(fn, arg)),
      read: name => fs.readFileSync(path.join(downloads, name)),
      // A download that has arrived whole: Chrome renames it at the end.
      arrives: (what, test) => until(what, () => {
        const names = saved();
        return !names.some(n => n.endsWith('.crdownload')) && names.find(test);
      }),
      async visit(address) {
        const page = await ctx.newPage();
        await page.goto(address, { waitUntil: 'load' });
        return page;
      },
      extensionPage(name) { return this.visit(`chrome-extension://${id}/${name}`); }
    };
  } catch (e) {
    await close();
    throw e;
  }
}

// Stopped halfway: the exit tidies up, and Playwright ends its browser then.
['SIGINT', 'SIGTERM'].forEach(signal => process.on(signal, () => process.exit(1)));

module.exports = { open, serve, until, ROOT };
