const fs = require('fs');
const path = require('path');
const vm = require('vm');
const IAL = require('../extension/capture');
const lib = require('../lib');

const ext = f => path.join(__dirname, '..', 'extension', f);

describe('extension capture helpers', () => {
  test('names match the bookmarklet helpers', () => {
    ['Blue Ocean Wave | Unsplash', 'Free Stock Photo of Water · Pexels'].forEach(t =>
      expect(IAL.toCamelCase(t)).toBe(lib.toCamelCase(t)));
  });

  test('each stock site gets its own license, matched by hostname', () => {
    expect(IAL.detectLicense('https://unsplash.com/photos/a')).toBe('Unsplash License');
    expect(IAL.detectLicense('https://images.unsplash.com/p?fm=jpg')).toBe('Unsplash License');
    expect(IAL.detectLicense('https://www.pexels.com/photo/x-1')).toBe('Pexels License');
    expect(IAL.detectLicense('https://pixabay.com/x')).toBe('Pixabay Content License');
    expect(IAL.detectLicense('https://example.com/?ref=unsplash.com')).toBe('MANUAL CHECK REQUIRED');
  });

  test('a right-clicked image wins over the page guess', () => {
    const cap = IAL.buildCapture(
      { title: 'Blue Ocean Wave | Unsplash', url: 'https://unsplash.com/photos/abc', photographer: '', imageSrc: 'https://images.unsplash.com/og?fm=jpg' },
      'https://images.unsplash.com/clicked.png', ' Part IX ');
    expect(cap).toEqual({
      name: 'blueOceanWaveUnsplash', url: 'https://unsplash.com/photos/abc', photographer: 'UNKNOWN',
      license: 'Unsplash License', licenseUrl: '', licenseFrom: 'site', postTitle: 'Part IX', imageSrc: 'https://images.unsplash.com/clicked.png',
      filename: 'blueOceanWaveUnsplash.png',
    });
  });

  test('extension and fm= parameter', () => {
    expect(IAL.getExt('https://images.unsplash.com/photo-1?ixid=1&fm=jpg&q=80')).toBe('.jpg');
    expect(IAL.getExt('https://x.com/a.JPEG')).toBe('.jpg');
    expect(IAL.getExt('https://x.com/a.webp?w=2')).toBe('.webp');
    expect(IAL.getExt('')).toBe('.jpg');
  });

  test('only Apps Script /exec URLs are accepted', () => {
    expect(IAL.isWebAppUrl('https://script.google.com/macros/s/AKfy_cb-1/exec')).toBe(true);
    expect(IAL.isWebAppUrl('https://script.google.com/macros/s/AKfy/dev')).toBe(false);
    expect(IAL.isWebAppUrl('https://evil.example/macros/s/x/exec')).toBe(false);
  });

  test('request carries every Code.gs parameter', () => {
    const cap = IAL.buildCapture({ title: 'T', url: 'https://pexels.com/photo/x-1', photographer: 'Jo', imageSrc: '' }, '', '');
    const u = new URL(IAL.buildRequestUrl('https://script.google.com/macros/s/ID/exec', 'tok', cap));
    ['name', 'url', 'photographer', 'license', 'postTitle', 'imageSrc', 'token'].forEach(k => expect(u.searchParams.has(k)).toBe(true));
    expect(u.searchParams.get('token')).toBe('tok');
  });

  test('reads the web app reply honestly', () => {
    expect(IAL.parseResult(200, 'Success').ok).toBe(true);
    expect(IAL.parseResult(200, 'Unauthorized')).toEqual({ ok: false, message: expect.stringContaining('token') });
    expect(IAL.parseResult(200, '<html>login</html>').ok).toBe(false);
    expect(IAL.parseResult(500, '').ok).toBe(false);
  });

  test('.meta.json keeps a known license as the Sheet has it', () => {
    const cap = IAL.buildCapture({ title: 'Blue Wave', url: 'https://unsplash.com/photos/a', photographer: 'Ann', imageSrc: 'https://images.unsplash.com/a?fm=jpg' }, '', '');
    expect(JSON.parse(IAL.metaJson(cap))).toEqual({
      name: 'blueWave', url: 'https://unsplash.com/photos/a', photographer: 'Ann', license: 'Unsplash License', imageSrc: 'https://images.unsplash.com/a?fm=jpg'
    });
  });

  test('.meta.json says "unknown", with why, where the Sheet says MANUAL CHECK REQUIRED, and keeps both addresses', () => {
    const cap = IAL.buildCapture({ title: 'Harbor Story', url: 'https://www.news.example/harbor', photographer: '', imageSrc: 'https://cdn.news.example/h.jpg' }, '', '');
    expect(cap.license).toBe('MANUAL CHECK REQUIRED');
    const meta = JSON.parse(IAL.metaJson(cap));
    expect(meta.license).toBe('unknown');
    expect(meta.licenseReason).toMatch(/^CreditLine reads a license only from Unsplash, Pexels and Pixabay; news\.example isn’t one of them/);
    expect(meta.url).toBe('https://www.news.example/harbor');
    expect(meta.imageSrc).toBe('https://cdn.news.example/h.jpg');
    expect(meta.photographer).toBe('UNKNOWN');
    expect(Object.keys(meta)).toEqual(['name', 'url', 'photographer', 'license', 'licenseReason', 'imageSrc']);
  });

  test('the bookmarklet writes the same "unknown" and reason as the extension', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'bookmarklet.js'), 'utf8');
    expect(src).toContain("license: known ? imageLicense : 'unknown'");
    // Same wording before and after the host, which each fills in its own way.
    expect(IAL.unknownLicenseReason('https://news.example/x')).toMatch(/^CreditLine reads a license only from Unsplash, Pexels and Pixabay; news\.example isn’t one of them, and its license wasn’t read from the page\. Check the page\.$/);
    expect(src).toContain("'CreditLine reads a license only from Unsplash, Pexels and Pixabay; ' + host +");
    expect(src).toContain("' isn\\u2019t one of them, and its license wasn\\u2019t read from the page. Check the page.'");
  });

  test('the options page shows the .meta.json as on until it is turned off, as the service worker does', () => {
    const bg = fs.readFileSync(ext('background.js'), 'utf8');
    const opts = fs.readFileSync(ext('options.js'), 'utf8');
    expect(bg).toMatch(/saveMeta: true,/);
    expect(opts).toMatch(/saveMeta: true,/);
  });

  test('a page whose address can’t be read gets its own reason', () => {
    expect(IAL.unknownLicenseReason('')).toMatch(/page address couldn’t be read/);
  });
});

describe('extension package', () => {
  const manifest = JSON.parse(fs.readFileSync(ext('manifest.json'), 'utf8'));

  test('is a Manifest V3 extension whose files exist', () => {
    expect(manifest.manifest_version).toBe(3);
    [manifest.background.service_worker, manifest.options_ui.page, 'capture.js', 'options.js']
      .forEach(f => expect(fs.existsSync(ext(f))).toBe(true));
  });

  test('asks only for the permissions the README explains', () => {
    expect(manifest.permissions.sort()).toEqual(['activeTab', 'contextMenus', 'downloads', 'scripting', 'storage']);
    expect(manifest.host_permissions.sort()).toEqual(['https://script.google.com/*', 'https://script.googleusercontent.com/*']);
  });

  test('the service worker loads and registers its listeners', () => {
    const listeners = {};
    const on = name => ({ addListener: fn => { listeners[name] = fn; } });
    const sandbox = {
      chrome: {
        runtime: { onInstalled: on('installed'), openOptionsPage: () => {} },
        contextMenus: { onClicked: on('menu'), create: () => {} },
        action: { onClicked: on('action') },
      },
      importScripts: f => vm.runInContext(fs.readFileSync(ext(f), 'utf8'), sandbox),
      URLSearchParams,
    };
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(ext('background.js'), 'utf8'), sandbox);
    expect(Object.keys(listeners).sort()).toEqual(['action', 'installed', 'menu']);
    expect(typeof sandbox.IAL.buildCapture).toBe('function');
  });
});

describe('release packaging', () => {
  const { execFileSync } = require('child_process');
  const script = path.join(__dirname, '..', 'scripts', 'package-extension.sh');

  test('refuses a tag that does not match the manifest version', () => {
    expect(() => execFileSync('sh', [script, 'v0.0.0-nope'], { stdio: 'pipe' })).toThrow();
  });

  test('release notes name the manifest version', () => {
    const version = JSON.parse(fs.readFileSync(ext('manifest.json'), 'utf8')).version;
    expect(fs.readFileSync(path.join(__dirname, '..', 'RELEASE_NOTES.md'), 'utf8')).toContain(version);
  });
});
