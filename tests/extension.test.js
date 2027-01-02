const fs = require('fs');
const path = require('path');
const vm = require('vm');
const IAL = require('../extension/capture');

const ext = f => path.join(__dirname, '..', 'extension', f);

describe('extension capture helpers', () => {
  test('camelCase names', () => {
    expect(IAL.toCamelCase('Blue Ocean Wave | Unsplash')).toBe('blueOceanWaveUnsplash');
    expect(IAL.toCamelCase('Free Stock Photo of Water · Pexels')).toBe('freeStockPhotoOfWaterPexels');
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
      { title: ' Blue Ocean  Wave | Unsplash ', url: 'https://unsplash.com/photos/abc', photographer: '', imageSrc: 'https://images.unsplash.com/og?fm=jpg' },
      'https://images.unsplash.com/clicked.png');
    expect(cap).toEqual({
      name: 'blueOceanWaveUnsplash', title: 'Blue Ocean Wave | Unsplash', url: 'https://unsplash.com/photos/abc', photographer: 'UNKNOWN',
      creatorUrl: '', license: 'Unsplash License', licenseUrl: '', licenseFrom: 'site', imageSrc: 'https://images.unsplash.com/clicked.png',
    });
  });

  test('extension and fm= parameter', () => {
    expect(IAL.getExt('https://images.unsplash.com/photo-1?ixid=1&fm=jpg&q=80')).toBe('.jpg');
    expect(IAL.getExt('https://x.com/a.JPEG')).toBe('.jpg');
    expect(IAL.getExt('https://x.com/a.webp?w=2')).toBe('.webp');
    expect(IAL.getExt('')).toBe('.jpg');
  });
});

describe('the license, as Draftsman reads it', () => {
  const lic = (license, licenseUrl = '') => IAL.licenseFields({ license, licenseUrl });

  test('stock sites get their short ids', () => {
    expect(lic('Unsplash License')).toEqual({ license: 'unsplash' });
    expect(lic('Pexels License')).toEqual({ license: 'pexels' });
    expect(lic('Pixabay Content License')).toEqual({ license: 'pixabay' });
  });

  test('a Creative Commons license read from the page keeps its version and link', () => {
    const url = 'https://creativecommons.org/licenses/by-sa/4.0';
    expect(lic('CC BY-SA 4.0', url)).toEqual({ license: 'cc-by-sa', licenseVersion: '4.0', licenseUrl: url });
    expect(lic('CC BY 2.0')).toEqual({ license: 'cc-by', licenseVersion: '2.0' });
    expect(lic('CC BY-NC-ND 3.0')).toEqual({ license: 'cc-by-nc-nd', licenseVersion: '3.0' });
    expect(lic('CC0 1.0')).toEqual({ license: 'cc0', licenseVersion: '1.0' });
    expect(lic('Public Domain Mark 1.0')).toEqual({ license: 'pdm', licenseVersion: '1.0' });
  });

  test('nobody could tell: unknown', () => {
    expect(lic('MANUAL CHECK REQUIRED')).toEqual({ license: 'unknown' });
    expect(lic('')).toEqual({ license: 'unknown' });
    expect(IAL.isUnknown({ license: 'MANUAL CHECK REQUIRED' })).toBe(true);
    expect(IAL.isUnknown({ license: 'Pexels License' })).toBe(false);
  });

  test('anything else the author typed is kept as typed', () => {
    expect(lic('Own work')).toEqual({ license: 'Own work' });
  });
});

describe('the sidecar', () => {
  const NOW = new Date('2027-01-20T15:04:05Z');

  test('a stock photo: exactly the fields Draftsman reads, plus three it ignores', () => {
    const cap = IAL.buildCapture({
      title: 'Harbor light at dusk', url: 'https://unsplash.com/photos/harbor-light-abc123', photographer: 'Ann Lee',
      creatorUrl: 'https://unsplash.com/@annlee', imageUrl: '', imageSrc: 'https://images.unsplash.com/photo-123',
    }, '');
    expect(IAL.sidecar(cap, '2.0.0', NOW)).toEqual({
      license: 'unsplash',
      title: 'Harbor light at dusk',
      creator: 'Ann Lee',
      creatorUrl: 'https://unsplash.com/@annlee',
      sourceUrl: 'https://unsplash.com/photos/harbor-light-abc123',
      imageUrl: 'https://images.unsplash.com/photo-123',
      capturedAt: '2027-01-20T15:04:05.000Z',
      capturedWith: 'CreditLine 2.0.0',
    });
  });

  test('no photographer and no license: no creator, license unknown', () => {
    const cap = IAL.buildCapture({ title: 'Harbor', url: 'https://news.example/h', photographer: '', imageSrc: 'https://cdn.news.example/h.jpg',
      credit: { licenseUrl: '', licenseText: '', creator: '', how: '' } }, '');
    const s = IAL.sidecar(cap, '2.0.0', NOW);
    expect(s.license).toBe('unknown');
    expect(s).not.toHaveProperty('creator');
    expect(s).not.toHaveProperty('creatorUrl');
    expect(Object.keys(s)).toEqual(['license', 'title', 'sourceUrl', 'imageUrl', 'capturedAt', 'capturedWith']);
  });

  test('a license read from the page: id, version and link', () => {
    const cap = IAL.buildCapture({ title: 'Belle Tout', url: 'https://commons.wikimedia.org/wiki/File:B.jpg', photographer: '', imageSrc: 'https://upload.wikimedia.org/b.jpg',
      credit: { licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', licenseText: 'CC BY-SA 4.0', creator: 'Arild Vågen', how: 'the Wikimedia Commons license box' } }, '');
    expect(IAL.sidecar(cap, '2.0.0', NOW)).toMatchObject({
      license: 'cc-by-sa', licenseVersion: '4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', creator: 'Arild Vågen',
    });
  });
});

describe('where captures are saved', () => {
  test('the folder inside Downloads', () => {
    expect(IAL.cleanFolder('')).toBe('CreditLine');
    expect(IAL.cleanFolder(undefined)).toBe('CreditLine');
    expect(IAL.cleanFolder(' My images / credit ')).toBe('My images/credit');
    expect(IAL.cleanFolder('a\\b')).toBe('a/b');
    ['..', '../x', 'a/../b', '.hidden', 'x:y', 'a/b.', 'é'].forEach(f => expect(IAL.cleanFolder(f)).toBeNull());
  });

  test('the short hash is the start of the SHA-256 of the image address', async () => {
    const hash = await IAL.shortHash('https://images.unsplash.com/photo-123');
    expect(hash).toBe(require('crypto').createHash('sha256').update('https://images.unsplash.com/photo-123').digest('hex').slice(0, 6));
  });

  test('the image and its sidecar share a name', () => {
    const f = IAL.filesFor({ name: 'harborLight', imageSrc: 'https://images.unsplash.com/p?fm=webp' }, 'CreditLine', 'a1b2c3');
    expect(f).toEqual({ stem: 'harborLight-a1b2c3', image: 'CreditLine/harborLight-a1b2c3.webp', sidecar: 'CreditLine/harborLight-a1b2c3.json' });
  });
});

describe('no Sheet', () => {
  test('nothing in the extension talks to a web app or a local server', () => {
    ['background.js', 'capture.js', 'options.js', 'options.html', 'credits.js', 'signed.js', 'credits.html'].forEach(f => {
      const src = fs.readFileSync(ext(f), 'utf8');
      expect(src).not.toMatch(/script\.google|webAppUrl|token|localhost|Sheet/i);
    });
  });

  test('the options page and the service worker agree on the default folder', () => {
    const opts = fs.readFileSync(ext('options.js'), 'utf8');
    const bg = fs.readFileSync(ext('background.js'), 'utf8');
    expect(opts).toMatch(/folder: IAL\.DEFAULT_FOLDER/);
    expect(bg).toMatch(/folder: IAL\.DEFAULT_FOLDER/);
  });
});

describe('extension package', () => {
  const manifest = JSON.parse(fs.readFileSync(ext('manifest.json'), 'utf8'));

  test('is a Manifest V3 extension whose files exist', () => {
    expect(manifest.manifest_version).toBe(3);
    [manifest.background.service_worker, manifest.options_ui.page, 'capture.js', 'options.js', 'credits.js', 'signed.js']
      .forEach(f => expect(fs.existsSync(ext(f))).toBe(true));
  });

  test('asks only for the permissions the README explains', () => {
    expect(manifest.permissions.sort()).toEqual(['activeTab', 'contextMenus', 'downloads', 'scripting', 'storage']);
    expect(manifest).not.toHaveProperty('host_permissions');
    // Asked for only when the "write the credit into the image file" option is turned on.
    expect(manifest.optional_host_permissions).toEqual(['https://*/*']);
    expect(manifest).not.toHaveProperty('optional_permissions');
  });

  test('feedback link and goodbye page: fixed addresses, with nothing added', () => {
    const pages = 'https://owensappliedthinking.com/tools/creditline/';
    expect(fs.readFileSync(ext('options.html'), 'utf8')).toContain(`href="${pages}feedback/" target="_blank" rel="noopener">Send feedback</a>`);
    const bg = fs.readFileSync(ext('background.js'), 'utf8');
    expect(bg.match(/setUninstallURL\(.*\)/g)).toEqual([`setUninstallURL('${pages}goodbye/')`]);
    expect(bg).toMatch(/onInstalled\.addListener\(function \(\) \{\s*askWhyWhenRemoved\(\);/);
    expect(bg).toContain('onStartup.addListener(askWhyWhenRemoved)');
  });

  test('the store zip holds every file the extension uses', () => {
    const line = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-extension.sh'), 'utf8').match(/cp -R manifest\.json .*$/m)[0];
    fs.readdirSync(ext('.')).filter(f => f !== 'README.md').forEach(f => expect(line.split(' ')).toContain(f));
  });

  test('the toolbar button still saves; the credits page is on its right-click menu', () => {
    const src = fs.readFileSync(ext('background.js'), 'utf8');
    expect(manifest.action).not.toHaveProperty('default_popup');
    expect(src).toMatch(/action\.onClicked\.addListener\(function \(tab\) \{ capture\(tab, ''\); \}\)/);
    expect(src).toMatch(/id: 'credits'[^}]*contexts: \['action'\]/);
  });

  test('the service worker loads and registers its listeners', () => {
    const listeners = {};
    const on = name => ({ addListener: fn => { listeners[name] = fn; } });
    const sandbox = {
      chrome: {
        runtime: { onInstalled: on('installed'), onStartup: on('startup') },
        contextMenus: { onClicked: on('menu'), create: () => {} },
        action: { onClicked: on('action') },
        permissions: { onRemoved: on('removed') },
        storage: { local: { get: () => Promise.resolve({}), set: () => Promise.resolve() } },
      },
      importScripts: (...fs_) => fs_.forEach(f => vm.runInContext(fs.readFileSync(ext(f), 'utf8'), sandbox)),
      URLSearchParams,
    };
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(ext('background.js'), 'utf8'), sandbox);
    expect(Object.keys(listeners).sort()).toEqual(['action', 'installed', 'menu', 'removed', 'startup']);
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
