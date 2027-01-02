const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const IAL = require('../extension/capture.js');

const bgSrc = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');

// scrapePage runs inside the page, so run it inside a jsdom page.
// pages maps a URL to the HTML that fetch() returns for it; anything else fails.
function scrapeIn(html, pageUrl, clickedSrc, pages) {
  const start = bgSrc.indexOf('function scrapePage(');
  const fn = bgSrc.slice(start, bgSrc.indexOf('\n}\n', start) + 2);
  const dom = new JSDOM(html, { url: pageUrl, runScripts: 'outside-only' });
  const fetched = [];
  dom.window.fetch = (url) => {
    fetched.push(String(url));
    const body = pages && pages[String(url)];
    return body === undefined ? Promise.reject(new Error('offline'))
      : Promise.resolve({ ok: true, text: () => Promise.resolve(body) });
  };
  return dom.window.eval('(' + fn + ')')(clickedSrc).then((page) => Object.assign({ fetched }, page));
}

const IMG = 'https://images.unsplash.com/photo-1?w=800';
const GRID = `<html><head><title>500+ Hot Bikini Pictures | Download Free Images on Unsplash</title></head><body>
  <figure><a href="/@first">First Person</a><a href="/photos/one-AAA"><img src="https://images.unsplash.com/photo-0?w=800" alt="a beach"></a></figure>
  <figure><div><a href="/@garin"><img src="https://images.unsplash.com/profile-1" alt=""></a><a href="/@garin">Garin Chadwick</a></div>
    <a href="/photos/a-woman-by-a-pool-BBB"><img src="${IMG}" alt="a woman in a garment by a pool"></a></figure>
  <figure><a href="/photos/no-credit-CCC"><img src="https://images.unsplash.com/photo-2?w=800" alt="rocks"></a></figure>
</body></html>`;

describe('right-clicking an image on a search grid', () => {
  test('names, sources and credits the clicked photo, not the page', async () => {
    const page = await scrapeIn(GRID, 'https://unsplash.com/s/photos/bikini', IMG);
    expect(page.url).toBe('https://unsplash.com/photos/a-woman-by-a-pool-BBB');
    expect(IAL.toCamelCase(page.title)).toBe('aWomanInAGarmentByAPool');
    expect(page.photographer).toBe('Garin Chadwick');
    expect(page.imageSrc).toBe(IMG);
    expect(page.fetched).toEqual([]);
  });

  test('a card with no credit takes it from the photo\'s own page', async () => {
    const photoPage = '<html><head><meta property="og:title" content="Photo by Anna Tarazevich on Unsplash"></head>' +
      '<body><a href="/@someone-else">Someone Else</a></body></html>';
    const page = await scrapeIn(GRID, 'https://unsplash.com/s/photos/bikini', 'https://images.unsplash.com/photo-2?w=800',
      { 'https://unsplash.com/photos/no-credit-CCC': photoPage });
    expect(page.url).toBe('https://unsplash.com/photos/no-credit-CCC');
    expect(page.photographer).toBe('Anna Tarazevich');
  });

  test('if the photo page can\'t be read, the credit stays empty, not the first one on the page', async () => {
    const page = await scrapeIn(GRID, 'https://unsplash.com/s/photos/bikini', 'https://images.unsplash.com/photo-2?w=800');
    expect(page.fetched).toEqual(['https://unsplash.com/photos/no-credit-CCC']);
    expect(page.photographer).toBe('');
  });

  test('a photo link on another site is never fetched', async () => {
    const html = `<html><body><figure><a href="https://elsewhere.example/photos/x-1"><img src="${IMG}" alt="x"></a></figure></body></html>`;
    const page = await scrapeIn(html, 'https://unsplash.com/s/photos/x', IMG);
    expect(page.url).toBe('https://elsewhere.example/photos/x-1');
    expect(page.fetched).toEqual([]);
    expect(page.photographer).toBe('');
  });

  test('on a single photo page the page itself still describes the photo', async () => {
    const html = `<html><head><title>A woman by a pool - Free Photo on Unsplash</title>
      <meta property="og:title" content="Photo by Garin Chadwick on Unsplash"></head>
      <body><img src="${IMG}" alt="a woman"></body></html>`;
    const page = await scrapeIn(html, 'https://unsplash.com/photos/a-woman-by-a-pool-BBB', IMG);
    expect(page.url).toBe('https://unsplash.com/photos/a-woman-by-a-pool-BBB');
    expect(page.title).toBe('A woman by a pool - Free Photo on Unsplash');
    expect(page.photographer).toBe('Garin Chadwick');
    expect(page.fetched).toEqual([]);
  });
});

describe('the photographer\'s profile link', () => {
  test('from a grid card, the author link of that card', async () => {
    const page = await scrapeIn(GRID, 'https://unsplash.com/s/photos/bikini', IMG);
    expect(page.creatorUrl).toBe('https://unsplash.com/@garin');
  });

  test('on a photo page, the /@ link whose text is the photographer', async () => {
    const html = `<html><head><meta property="og:title" content="Photo by Garin Chadwick on Unsplash"></head>
      <body><a href="/@someone">Someone Else</a><a href="/@garin?utm=x">Garin Chadwick</a><img src="${IMG}"></body></html>`;
    const page = await scrapeIn(html, 'https://unsplash.com/photos/a-BBB', IMG);
    expect(page.photographer).toBe('Garin Chadwick');
    expect(page.creatorUrl).toBe('https://unsplash.com/@garin');
  });

  test('none on other sites', async () => {
    const html = `<html><head><meta property="og:title" content="Photo by Kim on Somewhere"></head>
      <body><a href="/@kim">Kim</a><img src="${IMG}"></body></html>`;
    const page = await scrapeIn(html, 'https://photos.example/p/1', IMG);
    expect(page.creatorUrl).toBe('');
  });
});

describe('capture', () => {
  // Runs background.js's capture() with stubbed chrome.*.
  // stored: what chrome.storage holds; get(defaults) fills in the rest, as Chrome does.
  // page: what scrapePage finds; answer: what the review dialog resolves to (null = cancel).
  // failImage: chrome.downloads refuses the image.
  const UNSPLASH_PAGE = { title: 'Blue wave', url: 'https://unsplash.com/photos/x', photographer: 'Ann', creatorUrl: 'https://unsplash.com/@ann', imageSrc: IMG };
  // also: more images clicked at the same moment; again: the same one twice.
  // record: how the record's download ends. left: a download from before this worker started.
  // hold: the download at which the browser closes. embed: instead of embedCredit.
  // refusals: what Chrome says, in turn, instead of letting the page be read.
  // failUrl: Chrome refuses that one address. items: what chrome.downloads.search
  // says about an address once it has been fetched.
  function run(stored = {}, { page = UNSPLASH_PAGE, answer, failImage = false, clicked = IMG, failUrl = '', items = {}, failList = false, also = [], again = false, hold, embed, record = {}, left, sites = false, body, refusals = [] } = {}) {
    const downloads = [];
    const sidecars = [];
    const removed = [];
    const ids = [];
    let toast = null;
    let toastOk = null;
    let credit = null;
    let reviewed = null;
    let fetched = 0;
    let finished = 0; // every save ends by setting the button's title
    const sandbox = {
      setTimeout, clearTimeout, setInterval, clearInterval, URL,
      btoa, unescape, encodeURIComponent, Promise, console, TextEncoder, Uint8Array, Array,
      crypto: require('crypto').webcrypto,
      AbortController, Response,
      fetch: () => { fetched++; return body ? Promise.resolve(new Response(body.bytes || body, { status: body.status || 200, headers: body.headers || {} })) : Promise.reject(new Error('no network')); },
      chrome: {
        runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getManifest: () => ({ version: '2.0.0' }) },
        permissions: { onRemoved: { addListener(fn) { stored.onRemoved = fn; } }, contains: () => Promise.resolve(sites) },
        contextMenus: { onClicked: { addListener() {} }, create() {} },
        action: { onClicked: { addListener() {} }, setBadgeBackgroundColor() {}, setBadgeText() {}, setTitle() { finished++; } },
        storage: { local: { 
          get: defaults => Promise.resolve({ ...defaults, ...structuredClone(Object.fromEntries(Object.entries(stored).filter(([, v]) => typeof v !== 'function'))) }),
          set: o => (failList ? Promise.reject(new Error('QUOTA_BYTES')) : Promise.resolve(Object.assign(stored, o))),
        } },
        scripting: { executeScript: o => {
          if (o.func === sandbox.scrapePage) return refusals.length ? Promise.reject(new Error(refusals.shift())) : Promise.resolve([{ result: page }]);
          if (o.func === sandbox.reviewCredit) { reviewed = o.args[0]; return Promise.resolve([{ result: answer }]); }
          if (o.func === sandbox.showToast) { toast = o.args[0]; toastOk = o.args[1]; credit = o.args[2]; }
          return Promise.resolve([]);
        } },
        downloads: { download: o => {
          if (failImage && !o.url.startsWith('data:')) return Promise.reject(new Error('Invalid URL'));
          if (o.url === failUrl) return Promise.reject(new Error('SERVER_FORBIDDEN'));
          downloads.push(o);
          if (hold && hold(o)) return new Promise(() => {}); // the browser closes here
          if (o.filename.endsWith('.json')) sidecars.push(JSON.parse(Buffer.from(o.url.split(',')[1], 'base64').toString('utf8')));
          return Promise.resolve(ids.push(o.url));
        },
        onChanged: { addListener() {}, removeListener() {} },
        search: ({ id }) => Promise.resolve(ids[id - 1] === undefined ? (left ? [{ id, ...left }] : [])
          : [{ id, state: 'complete', mime: 'image/jpeg', fileSize: 9, ...(ids[id - 1].startsWith('data:application/json') ? record : items[ids[id - 1]]) }]),
        removeFile: id => { removed.push(ids[id - 1]); return Promise.resolve(); },
        cancel: id => { removed.push(ids[id - 1]); return Promise.resolve(); },
        erase: () => Promise.resolve([]) },
      },
    };
    sandbox.self = sandbox;
    sandbox.importScripts = (...files) => files.forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8'), sandbox));
    vm.createContext(sandbox);
    vm.runInContext(bgSrc, sandbox);
    if (embed) sandbox.IALEmbed.embedCredit = embed;
    const clicks = clicked === null ? [] : [clicked, ...also, ...(again ? [clicked] : [])];
    clicks.forEach(src => sandbox.capture({ id: 1, title: 'Blue wave', url: 'https://unsplash.com/photos/x' }, src));
    const done = async () => {
      for (let i = 0; i < (hold ? 10 : 400) && (finished < clicks.length || (!clicks.length && Object.keys(stored.saving).length)); i++) await new Promise(r => setTimeout(r, 10));
      await new Promise(r => setTimeout(r, 10));
    };
    return done().then(() => ({
      files: downloads.map(d => d.filename), downloads, toast, toastOk, sidecars, reviewed, fetched, removed, credit, rows: IAL.rowsFrom(stored),
    }));
  }
  const HASH = require('crypto').createHash('sha256').update(IMG).digest('hex').slice(0, 6);

  describe('saving an image again after its credit was edited', () => {
    const KEY = 'credit:/' + require('crypto').createHash('sha256').update(IMG).digest('hex');
    const edited = (over = {}) => ({ article: '', folder: 'CreditLine', file: 'x.jpg', title: 'My title', creator: 'Bo', creatorUrl: 'https://b.example/', license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://unsplash.com/photos/x', imageUrl: IMG, savedAt: '2026-01-01T00:00:00.000Z', editedAt: '2026-01-02T00:00:00.000Z', ...over });

    test('the edit goes into the list, the .json and the copied credit, and the toast says so', async () => {
      const r = await run({ [KEY]: edited(), creditFormat: 'text' });
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0]).toMatchObject({ title: 'My title', creator: 'Bo', creatorUrl: 'https://b.example/', license: 'CC BY 4.0', editedAt: '2026-01-02T00:00:00.000Z', file: `blueWave-${HASH}.jpg` });
      expect(r.rows[0].savedAt).not.toBe('2026-01-01T00:00:00.000Z');
      expect(r.sidecars[0]).toMatchObject({ title: 'My title', creator: 'Bo', license: 'cc-by', licenseVersion: '4.0' });
      expect(r.files[0]).toBe(`CreditLine/blueWave-${HASH}.jpg`); // the same file as before the edit
      expect(r.credit.text).toBe('Photo by Bo on Unsplash (https://unsplash.com/photos/x), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)');
      expect(r.toast).toContain('Your edit in the credits list was kept');
    });

    test('the check before saving starts from the edit, and what you change there wins', async () => {
      const page = { title: 'P', url: 'https://x.example/p', photographer: 'Ann', imageSrc: IMG };
      const r = await run({ [KEY]: edited({ sourceUrl: 'https://x.example/p' }) }, { page, answer: { photographer: 'Cy', license: 'CC BY 4.0', url: 'https://x.example/p' } });
      expect(r.reviewed).toMatchObject({ photographer: 'Bo', license: 'CC BY 4.0', note: expect.stringMatching(/your edit in the credits list/) });
      expect(r.rows[0]).toMatchObject({ creator: 'Cy', title: 'My title', editedAt: '2026-01-02T00:00:00.000Z' });
    });

    test('an edit made while the image is being saved is kept in the list', () => {
      const old = edited(), now = IAL.creditRow({ title: 'P', url: 'https://x/', imageSrc: IMG, license: '' }, '', 'CreditLine', { image: 'CreditLine/n.jpg' }, new Date());
      expect(IAL.replaceRow(old, { ...now }, {})).toMatchObject({ title: 'My title', creator: 'Bo', file: 'n.jpg', editedAt: old.editedAt });
    });

    test('a row that wasn\'t edited is updated from the page, as before', async () => {
      const { editedAt, ...plain } = edited();
      const r = await run({ [KEY]: plain });
      expect(r.rows[0]).toMatchObject({ title: 'Blue wave', creator: 'Ann', license: 'Unsplash License' });
      expect(r.rows[0].editedAt).toBeUndefined();
      expect(r.toast.join()).not.toMatch(/Your edit/);
    });
  });

  test('a fresh install saves the image and its sidecar into Downloads/CreditLine, with no setup', () =>
    run().then(({ files, downloads, toast, toastOk, fetched }) => {
      expect(files).toEqual([`CreditLine/blueWave-${HASH}.jpg`, `CreditLine/blueWave-${HASH}.json`]);
      downloads.forEach(d => expect(d).toMatchObject({ conflictAction: 'overwrite', saveAs: false }));
      expect(downloads[0].url).toBe(IMG);
      expect(toastOk).toBe(true);
      expect(toast).toEqual(['✓ Saved to Downloads/CreditLine', `File: blueWave-${HASH}.jpg`, 'Photographer: Ann', 'License: Unsplash License']);
      expect(fetched).toBe(0);
    }));

  test('the sidecar is Draftsman\'s format', () =>
    run().then(({ sidecars }) => {
      expect(sidecars).toHaveLength(1);
      expect(sidecars[0]).toMatchObject({
        license: 'unsplash', title: 'Blue wave', creator: 'Ann', creatorUrl: 'https://unsplash.com/@ann',
        sourceUrl: 'https://unsplash.com/photos/x', imageUrl: IMG, capturedWith: 'CreditLine 2.0.0',
      });
      expect(new Date(sidecars[0].capturedAt).toISOString()).toBe(sidecars[0].capturedAt);
    }));

  test('the folder from the options', () =>
    run({ folder: 'Images/credit' }).then(({ files, toast }) => {
      expect(files[0]).toBe(`Images/credit/blueWave-${HASH}.jpg`);
      expect(toast[0]).toBe('✓ Saved to Downloads/Images/credit');
    }));

  test('a stored folder that can\'t be used falls back to CreditLine', () =>
    run({ folder: '../elsewhere' }).then(({ files }) => {
      expect(files[0]).toMatch(/^CreditLine\//);
    }));

  describe('writing the credit into the file', () => {
    const JPG = fs.readFileSync(path.join(__dirname, 'fixtures', 'plain.jpg'));
    const on = { embedCredit: true };
    const image = r => r.downloads[0];
    const file = `CreditLine/blueWave-${HASH}.jpg`;

    test('off: nothing is fetched, and Chrome downloads the address as before', async () => {
      const r = await run({}, { sites: true, body: JPG });
      expect(r.fetched).toBe(0);
      expect(image(r).url).toBe(IMG);
    });
    test('on: the edited file is saved under the same name, with the same record', async () => {
      const r = await run({ ...on }, { sites: true, body: JPG });
      expect(r.files).toEqual([file, file.replace('.jpg', '.json')]);
      expect(image(r).url).toMatch(/^data:image\/jpeg;base64,/);
      expect(Buffer.from(image(r).url.split(',')[1], 'base64').toString('utf8')).toContain('<rdf:li>Ann</rdf:li>');
      expect(r.toast).toContain('Credit written into the file');
      expect(r.sidecars[0].imageUrl).toBe(IMG);
    });
    test('a WebP gets it too', async () => {
      const r = await run({ ...on }, { sites: true, body: fs.readFileSync(path.join(__dirname, 'fixtures', 'lossy.webp')) });
      expect(image(r).url).toMatch(/^data:image\/webp;base64,/);
      expect(Buffer.from(image(r).url.split(',')[1], 'base64').toString('utf8')).toContain('<rdf:li>Ann</rdf:li>');
      expect(r.toast).toContain('Credit written into the file');
    });
    test.each([
      ['can\'t be read', undefined, /couldn’t be read/],
      ['is refused', { bytes: 'no', status: 403 }, /couldn’t be read/],
      ['is a GIF', Buffer.from('GIF89a'), /GIF files are saved as they are/],
      ['is a WebP cut off', fs.readFileSync(path.join(__dirname, 'fixtures', 'lossy.webp')).subarray(0, 60), /looks damaged/],
      ['is cut off', JPG.subarray(0, 200), /looks damaged/],
      ['says it is too big', { bytes: JPG, headers: { 'content-length': '10485761' } }, /over 10 MB/],
      ['turns out too big', Buffer.alloc(10485761), /over 10 MB/],
    ])('when the image %s, the original is saved and the toast says so', async (_, body, why) => {
      const r = await run({ ...on }, { sites: true, body });
      expect(image(r).url).toBe(IMG);
      expect(r.files).toHaveLength(2);
      expect(r.toastOk).toBe(true);
      expect(r.toast.at(-1)).toMatch(/^The credit wasn’t written into the file: /);
      expect(r.toast.at(-1)).toMatch(why);
    });
    test('access taken away: the option goes off, and saving works', async () => {
      const stored = { ...on };
      const r = await run(stored, { sites: false, body: JPG });
      expect(r.fetched).toBe(0);
      expect(image(r).url).toBe(IMG);
      expect(stored.embedCredit).toBe(false);
      stored.embedCredit = true;
      stored.onRemoved({ origins: ['https://*/*'] });
      await new Promise(done => setTimeout(done, 10));
      expect(stored.embedCredit).toBe(false);
    });
    test('a larger version that can\'t be had falls back to the shown copy, which gets the credit', async () => {
      const big = 'https://x.example/big.jpg';
      const page = { ...UNSPLASH_PAGE, imageSrc: IMG, offered: { base: 'https://unsplash.com/', src: '', sets: [{ srcset: `${IMG} 800w, ${big} 1600w`, img: true }], original: '' } };
      const r = await run({ ...on }, { sites: true, page, failUrl: big });
      expect(r.downloads[0].url).toBe(IMG);
      expect(r.toast.join('\n')).toMatch(/larger version couldn’t be downloaded[\s\S]*wasn’t written/);
    });
  });

  test('with an article, both files go to its subfolder and the list gets a row', () =>
    run({ article: 'Water Part XI' }).then(({ files, toast, rows }) => {
      expect(files).toEqual([`CreditLine/Water Part XI/blueWave-${HASH}.jpg`, `CreditLine/Water Part XI/blueWave-${HASH}.json`]);
      expect(toast.slice(0, 2)).toEqual(['✓ Saved to Downloads/CreditLine/Water Part XI', `File: blueWave-${HASH}.jpg`]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ article: 'Water Part XI', file: `blueWave-${HASH}.jpg`, title: 'Blue wave', creator: 'Ann',
        license: 'Unsplash License', sourceUrl: 'https://unsplash.com/photos/x' });
    }));

  test('a stored article that tries to climb out stays inside the folder', () =>
    run({ article: '../../elsewhere' }).then(({ files }) => {
      expect(files[0]).toBe(`CreditLine/elsewhere/blueWave-${HASH}.jpg`);
    }));

  test('the same image twice in an article is one row; in another article it is another', async () => {
    const stored = { article: 'One' };
    await run(stored);
    const first = (await run(stored, { page: { ...UNSPLASH_PAGE, photographer: 'Ann Lee' } })).rows;
    expect(first).toHaveLength(1);
    expect(first[0].creator).toBe('Ann Lee');
    stored.article = 'Two';
    expect((await run(stored)).rows.map(r => r.article).sort()).toEqual(['One', 'Two']);
  });

  test('two saves at the same moment both get their row', async () => {
    const stored = {};
    const other = 'https://images.unsplash.com/photo-9';
    await run(stored, { also: [other] });
    expect(IAL.rowsFrom(stored).map(r => r.imageUrl).sort()).toEqual([IMG, other].sort());
  });

  test('nothing saved, nothing listed; a list that can\'t be written is said, and the files stay', async () => {
    expect((await run({}, { failImage: true })).rows).toEqual([]);
    const full = await run({}, { failList: true });
    expect(full.files).toHaveLength(2);
    expect(full.toastOk).toBe(true);
    expect(full.toast.at(-1)).toMatch(/couldn’t be added to your credits list/);
  });

  test('a stock site\'s license is saved without asking', () =>
    run().then(({ reviewed }) => {
      expect(reviewed).toBeNull();
    }));

  const COMMONS = {
    title: 'Harbor light', url: 'https://commons.wikimedia.org/wiki/File:Harbor.jpg', photographer: '', imageSrc: IMG,
    credit: { licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', licenseText: 'CC BY-SA 4.0', creator: 'Kim Lee', how: 'the Wikimedia Commons license box' },
  };

  test('a page that states its license is shown for checking, and saved as found', () =>
    run({}, { page: COMMONS, answer: { photographer: 'Kim Lee', license: 'CC BY-SA 4.0', url: COMMONS.url } })
      .then(({ reviewed, sidecars, toast }) => {
        expect(reviewed).toEqual({ photographer: 'Kim Lee', license: 'CC BY-SA 4.0', url: COMMONS.url, licenseFrom: 'the Wikimedia Commons license box',
          note: 'Found in the Wikimedia Commons license box. Correct anything that isn\u2019t right.' });
        expect(sidecars[0]).toMatchObject({ license: 'cc-by-sa', licenseVersion: '4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', creator: 'Kim Lee', sourceUrl: COMMONS.url });
        expect(toast).toContain('License: CC BY-SA 4.0');
      }));

  test('the author\'s corrections are what is saved', () =>
    run({}, { page: COMMONS, answer: { photographer: 'K. Lee', license: 'CC BY 2.0', url: COMMONS.url } })
      .then(({ sidecars }) => {
        expect(sidecars[0]).toMatchObject({ license: 'cc-by', licenseVersion: '2.0', creator: 'K. Lee' });
        expect(sidecars[0].licenseUrl).toBeUndefined();
      }));

  test('cancelling saves nothing', () =>
    run({}, { page: COMMONS, answer: null }).then(({ files, toast }) => {
      expect(files).toEqual([]);
      expect(toast).toBeNull();
    }));

  test('a page that says nothing: saved as license unknown, and the toast says Draftsman will ask', () =>
    run({}, { page: { title: 'Harbor', url: 'https://news.example/h', photographer: '', imageSrc: IMG, credit: { licenseUrl: '', licenseText: '', creator: '', how: '' } },
      answer: { photographer: '', license: 'MANUAL CHECK REQUIRED', url: 'https://news.example/h' } })
      .then(({ reviewed, sidecars, toast }) => {
        expect(reviewed.licenseFrom).toBe('');
        expect(reviewed.license).toBe('');
        expect(sidecars[0].license).toBe('unknown');
        expect(sidecars[0]).not.toHaveProperty('creator');
        expect(toast).toContain('Photographer: not found on the page');
        expect(toast).toContain('License unknown: Draftsman will ask you before using it');
      }));

  test('an image Chrome won\'t save: no sidecar, and the toast says so', () =>
    run({}, { failImage: true }).then(({ files, toast, toastOk }) => {
      expect(files).toEqual([]);
      expect(toastOk).toBe(false);
      expect(toast[0]).toMatch(/^✗ Chrome couldn’t save the image \(Invalid URL\)/);
    }));

  describe('the image and its record always match', () => {
    const file = `CreditLine/blueWave-${HASH}.jpg`, record = file.replace('.jpg', '.json');
    const words = r => r.toast.join('\n');

    test.each([
      ['breaks off', { state: 'interrupted', error: 'NETWORK_DISCONNECTED' }, /the connection was lost/],
      ['isn\'t given by the website', { state: 'interrupted', error: 'SERVER_BAD_CONTENT' }, /the website didn’t give it/],
      ['finds the disk full', { state: 'interrupted', error: 'FILE_NO_SPACE' }, /the disk is full/],
      ['is a web page', { mime: 'text/html' }, /what came isn’t an image/],
      ['is empty', { fileSize: 0 }, /what came isn’t an image/],
    ])('an image that %s: no record, no row, nothing left, and the toast says so', async (_, item, why) => {
      const stored = {}, r = await run(stored, { items: { [IMG]: item } });
      expect(r.files).toEqual([file]);
      expect(r.removed).toEqual([IMG]);
      expect(r.toastOk).toBe(false);
      expect(r.credit).toBeNull();
      expect(words(r)).toMatch(/^✗ Chrome couldn’t save the image/);
      expect(words(r)).toMatch(why);
      expect(r.rows).toEqual([]);
      expect(stored.saving).toEqual({});
    });

    test('an image whose download is cancelled: the same, and nothing else is tried', async () => {
      const r = await run({}, { items: { [IMG]: { state: 'interrupted', error: 'USER_CANCELED' } } });
      expect(r.files).toEqual([file]);
      expect(r.toast[0]).toBe('✗ Chrome couldn’t save the image (cancelled).');
      expect(r.rows).toEqual([]);
    });

    test.each([['FILE_NO_SPACE', 'the disk is full'], ['USER_CANCELED', 'cancelled']])('a record that fails (%s): not "saved", the image is named, and the row says what is missing', async (error, why) => {
      const r = await run({}, { record: { state: 'interrupted', error } });
      expect(r.toastOk).toBe(false);
      expect(r.credit).toBeNull();
      expect(r.toast).toEqual([`✗ Only half saved: the image is there, but its record isn’t (${why}).`, `Image without a record: Downloads/${file}`,
        'The credits list shows it, with a button that saves the record.']);
      expect(r.rows).toMatchObject([{ file: `blueWave-${HASH}.jpg`, missing: 'record' }]);
      const again = await run({ [r.rows[0].key]: { ...r.rows[0], key: undefined } });
      expect(again.toastOk).toBe(true);
      expect(again.rows[0]).not.toHaveProperty('missing');
    });

    test('a record that fails when the list can\'t be written either: the toast says what to do', async () => {
      const r = await run({}, { record: { state: 'interrupted', error: 'FILE_NO_SPACE' }, failList: true });
      expect(r.toastOk).toBe(false);
      expect(r.toast[2]).toBe('Save the image again, or delete that file.');
    });

    test('files that went elsewhere, or got another ending, are named as they are', async () => {
      const webp = await run({}, { items: { [IMG]: { filename: `C:\\Users\\a\\Downloads\\CreditLine\\blueWave-${HASH}.webp` } } });
      expect(webp.toast.slice(0, 2)).toEqual(['✓ Saved to Downloads/CreditLine', `File: blueWave-${HASH}.webp`]);
      expect(webp.rows[0].file).toBe(`blueWave-${HASH}.webp`);
      const moved = await run({}, { items: { [IMG]: { filename: '/home/a/Desktop/x.jpg' } } });
      expect(moved.toast[0]).toBe('✓ Saved, but in another place: /home/a/Desktop/x.jpg');
    });

    test('the same image clicked twice: one after the other, and one row', async () => {
      const stored = {}, r = await run(stored, { again: true });
      expect(r.files).toEqual([file, record, file, record]);
      expect(r.rows).toHaveLength(1);
      expect(stored.saving).toEqual({});
    });

    test('a folder that isn\'t allowed in Chrome\'s eyes is said', async () => {
      const r = await run({}, { failUrl: IMG });
      expect(r.toast[0]).toBe('✗ Chrome couldn’t save the image (SERVER_FORBIDDEN).');
      expect(r.files).toEqual([]);
    });

    test('writing the credit in breaks: the file is saved as it was', async () => {
      const body = fs.readFileSync(path.join(__dirname, 'fixtures', 'plain.jpg'));
      for (const options of [{ embed: () => { throw new Error('bug'); } }, { embed: (bytes) => ({ bytes, type: 'image/jpeg' }), items: { [`data:image/jpeg;base64,${body.toString('base64')}`]: { state: 'interrupted', error: 'FILE_FAILED' } } }]) {
        const r = await run({ embedCredit: true }, { sites: true, body, ...options });
        expect(r.toastOk).toBe(true);
        expect(r.toast.at(-1)).toMatch(/^The credit wasn’t written into the file: /);
        expect(r.downloads.at(-2).url).toBe(IMG);
      }
    });

    describe('the browser closes in the middle', () => {
      const closed = async (hold, stored = {}) => { await run(stored, { hold }); expect(Object.keys(stored.saving)).toEqual([file]); return stored; };
      const next = (stored, left) => run(stored, { clicked: null, left });

      test('with the image there, the record is saved at the next start', async () => {
        const stored = await closed(o => o.filename === record);
        const r = await next(stored, { state: 'complete', mime: 'image/jpeg', fileSize: 9 });
        expect(r.files).toEqual([record]);
        expect(r.sidecars[0]).toMatchObject({ creator: 'Ann', imageUrl: IMG });
        expect(r.rows).toMatchObject([{ file: `blueWave-${HASH}.jpg` }]);
        expect(r.rows[0]).not.toHaveProperty('missing');
        expect(stored.saving).toEqual({});
      });

      test.each([['broke off', { state: 'interrupted', error: 'USER_SHUTDOWN' }], ['is gone', { state: 'complete', exists: false }], ['isn\'t known any more', undefined]])(
        'with an image that %s, the list says it wasn\'t saved', async (_, left) => {
          const stored = await closed(o => o.filename === record);
          const r = await next(stored, left);
          expect(r.files).toEqual([]);
          expect(r.rows).toMatchObject([{ missing: 'image', title: 'Blue wave' }]);
          expect(stored.saving).toEqual({});
        });

      test('before Chrome even answered: the same; but an image that was already saved keeps its row', async () => {
        expect((await next(await closed(o => o.filename === file))).rows).toMatchObject([{ missing: 'image' }]);
        const stored = {};
        const { rows } = await run(stored);
        await closed(o => o.filename === file, stored);
        expect((await next(stored)).rows).toEqual(rows);
      });

      test('a damaged note is dropped, and saving works', async () => {
        for (const saving of ['x', [1], { a: null }, { a: { files: {} } }]) {
          const stored = { saving };
          expect((await run(stored)).toastOk).toBe(true);
          expect(stored.saving).toEqual({});
        }
      });
    });
  });

  describe('the Copy credit button', () => {
    test('rich text unless another format was chosen', () =>
      Promise.all([run(), run({ creditFormat: 'markdown' }), run({ creditFormat: 'nonsense' })]).then(([rich, md, odd]) => {
        expect(rich.credit).toEqual({
          label: 'Copy credit', text: 'Photo by Ann on Unsplash (https://unsplash.com/photos/x)',
          html: 'Photo by <a href="https://unsplash.com/@ann">Ann</a> on <a href="https://unsplash.com/photos/x">Unsplash</a>',
        });
        expect(md.credit).toEqual({ label: 'Copy credit', html: '', text: 'Photo by [Ann](https://unsplash.com/@ann) on [Unsplash](https://unsplash.com/photos/x)' });
        expect(odd.credit).toEqual(rich.credit);
      }));

    test('says so when the license is unknown', () =>
      run({}, { page: { title: 'Harbor', url: 'https://news.example/h', photographer: '', imageSrc: IMG } }).then(({ credit }) => {
        expect(credit.label).toBe('Copy credit (license unknown)');
        expect(credit.text).toBe('Harbor (https://news.example/h)');
      }));

    test('uses the author\'s corrections', () =>
      run({}, { page: COMMONS, answer: { photographer: 'K. Lee', license: 'CC BY 2.0', url: COMMONS.url } })
        .then(({ credit }) => expect(credit.text).toBe(`Harbor light (${COMMONS.url}) by K. Lee, CC BY 2.0 (https://creativecommons.org/licenses/by/2.0/)`)));

    test('not after a failure', () => run({}, { failImage: true }).then(({ credit }) => expect(credit).toBeNull()));
  });

  describe('a larger version on the page', () => {
    const BIG = 'https://images.unsplash.com/photo-1?w=2400';
    const page = { ...UNSPLASH_PAGE, offered: { base: UNSPLASH_PAGE.url, src: IMG, sets: [{ srcset: `${IMG} 800w, ${BIG} 2400w`, img: true }] } };
    const bigHash = require('crypto').createHash('sha256').update(BIG).digest('hex').slice(0, 6);

    test('is what gets saved, and imageUrl and the file names are its own', () =>
      run({}, { page }).then(({ files, downloads, sidecars, toast }) => {
        expect(downloads[0].url).toBe(BIG);
        expect(files).toEqual([`CreditLine/blueWave-${bigHash}.jpg`, `CreditLine/blueWave-${bigHash}.json`]);
        expect(sidecars[0].imageUrl).toBe(BIG);
        expect(sidecars[0]).not.toHaveProperty('shownSrc');
        expect(toast).toHaveLength(4);
      }));

    test('saved again from another size, it replaces the same files', () =>
      Promise.all([run({}, { page }), run({}, { page: { ...page, offered: { ...page.offered, sets: [{ srcset: `https://images.unsplash.com/photo-1?w=400 400w, ${BIG} 2400w`, img: true }] } }, clicked: 'https://images.unsplash.com/photo-1?w=400' })])
        .then(([a, b]) => expect(a.files).toEqual(b.files)));

    test.each([
      ['Chrome refuses it', { failUrl: BIG }, []],
      ['it breaks off', { items: { [BIG]: { state: 'interrupted' } } }, [BIG]],
      ['a web page comes back instead (a login page)', { items: { [BIG]: { mime: 'text/html' } } }, [BIG]],
      ['it is empty', { items: { [BIG]: { fileSize: 0 } } }, [BIG]],
    ])('if %s, the shown copy is saved', (_, options, gone) =>
      run({}, { page, ...options }).then(({ downloads, sidecars, toast, toastOk, removed }) => {
        const kept = downloads.filter(d => !gone.includes(d.url));
        expect(kept.map(d => d.filename)).toEqual([`CreditLine/blueWave-${HASH}.jpg`, `CreditLine/blueWave-${HASH}.json`]);
        expect(kept[0].url).toBe(IMG);
        expect(sidecars).toHaveLength(1);
        expect(sidecars[0].imageUrl).toBe(IMG);
        expect(removed).toEqual(gone);
        expect(toastOk).toBe(true);
        expect(toast[toast.length - 1]).toMatch(/larger version couldn’t be downloaded/);
      }));
  });

  test('cancelled in Chrome\'s own save dialog: the shown copy isn\'t tried', () => {
    const big = 'https://images.unsplash.com/photo-1?w=2400';
    return run({}, { page: { ...UNSPLASH_PAGE, offered: { base: UNSPLASH_PAGE.url, src: IMG, sets: [{ srcset: `${IMG} 800w, ${big} 2400w`, img: true }] } },
      items: { [big]: { state: 'interrupted', error: 'USER_CANCELED' } } }).then(({ downloads, toastOk }) => {
      expect(downloads.map(d => d.url)).toEqual([big]);
      expect(toastOk).toBe(false);
    });
  });

  test('a page with no image saves nothing', () =>
    run({}, { page: { title: 'Text only', url: 'https://unsplash.com/about', photographer: '', imageSrc: '' }, clicked: '' })
      .then(({ files, toast, toastOk }) => {
        expect(files).toEqual([]);
        expect(toastOk).toBe(false);
        expect(toast[0]).toMatch(/No image found/);
      }));

  const LATE = 'Cannot access contents of the page. Extension manifest must request permission to access the respective host.';
  test('a page Chrome refuses once, just after the click, is read again', () =>
    run({}, { refusals: [LATE] }).then(({ files, toastOk }) => {
      expect(files).toHaveLength(2);
      expect(toastOk).toBe(true);
    }));

  test.each([['twice', [LATE, LATE]], ['for another reason', ['Cannot access a chrome:// URL']]])('a page Chrome refuses %s is reported', (_, refusals) =>
    run({}, { refusals }).then(({ files, toast, toastOk }) => {
      expect(files).toEqual([]);
      expect(toastOk).toBe(false);
      expect(toast[0]).toMatch(/can\u2019t be read \(Cannot access/);
      expect(refusals).toEqual([]);
    }));

  test('a page with no image and no license isn\'t asked about first', () =>
    run({}, { page: { title: 'Text only', url: 'https://a.example/', photographer: '', imageSrc: '' }, clicked: '', answer: null })
      .then(({ reviewed, toast }) => {
        expect(reviewed).toBeNull();
        expect(toast[0]).toMatch(/No image found/);
      }));
});

// The page markup below is made up around the image addresses, not copied from
// Unsplash: docs/unsplash-plus.md says what is still to be confirmed there.
describe('Unsplash+ images', () => {
  const PLUS = 'https://plus.unsplash.com/premium_photo-1?w=800';
  const FREE = 'https://images.unsplash.com/photo-7?w=800';
  const PHOTO = 'https://unsplash.com/photos/pool-PPP';
  const GRID_URL = 'https://unsplash.com/s/photos/pool';
  const photoPage = (main, more = '') => `<html><head><title>Pool</title><meta property="og:image" content="${main}">
    <meta property="og:title" content="Photo by Ann Lee on Unsplash"></head><body><img src="${main}" width="800" height="600">${more}</body></html>`;
  const related = `<figure><a href="/photos/other-QQQ"><img src="${FREE}" alt="other" width="200" height="100"></a><a href="/@bo">Bo</a></figure>`;
  const grid = `<html><head><title>Pools</title></head><body>
    <figure><a href="/photos/pool-PPP"><img src="${PLUS}" alt="pool"></a><a href="/@ann">Ann Lee</a></figure>${related}</body></html>`;
  const found = async (html, url, clicked) => IAL.buildCapture(await scrapeIn(html, url, clicked), clicked);
  const id = cap => IAL.licenseFields(cap).license;

  test.each([
    ['photo page, right-click', () => found(photoPage(PLUS, related), PHOTO, PLUS)],
    ['photo page, toolbar button', () => found(photoPage(PLUS, related), PHOTO, '')],
    ['search grid, right-click', () => found(grid, GRID_URL, PLUS)],
  ])('%s: unsplash-plus, checked first', async (_, get) => {
    const cap = await get();
    expect(cap.imageSrc).toBe(PLUS);
    expect(id(cap)).toBe('unsplash-plus');
    expect(IAL.needsReview(cap)).toBe(true);
    expect(IAL.reviewNote(cap)).toMatch(/needs an Unsplash\+ subscription/);
  });

  test.each([
    ['photo page, right-click', () => found(photoPage(FREE), PHOTO, FREE)],
    ['photo page, toolbar button', () => found(photoPage(FREE), PHOTO, '')],
    ['search grid, right-click', () => found(grid, GRID_URL, FREE)],
    ['a free photo among the related ones on an Unsplash+ page', () => found(photoPage(PLUS, related), PHOTO, FREE)],
  ])('free, %s: unsplash, in one click', async (_, get) => {
    const cap = await get();
    expect(id(cap)).toBe('unsplash');
    expect(IAL.needsReview(cap)).toBe(false);
  });

  test.each([
    ['an address free photos don\u2019t use', () => found(photoPage('https://cdn.example/x.jpg'), PHOTO, 'https://cdn.example/x.jpg')],
    ['another picture on the page of an Unsplash+ photo', () => found(photoPage(PLUS, `<img src="${FREE}">`), PHOTO, FREE)],
  ])('unclear, %s: asks, and never says free', async (_, get) => {
    const cap = await get();
    expect(id(cap)).toBe('unknown');
    expect(IAL.needsReview(cap)).toBe(true);
    expect(IAL.reviewNote(cap)).toMatch(/can\u2019t tell whether this image is free or Unsplash\+/);
  });

  test('premium_photo on the free host is Unsplash+ too, and a look-alike host isn\u2019t', () => {
    expect(IAL.chooseLicense(PHOTO, null, 'https://images.unsplash.com/premium_photo-1').license).toBe('Unsplash+ License');
    expect(IAL.chooseLicense('https://a.example/', null, 'https://notunsplash.com/premium_photo-1').license).toBe('MANUAL CHECK REQUIRED');
  });

  test('saved without a change in the check: the record and the credit name Unsplash+', async () => {
    const cap = await found(photoPage(PLUS), PHOTO, PLUS);
    const saved = IAL.applyReview(cap, { photographer: cap.photographer, license: cap.license, url: cap.url });
    expect(IAL.sidecar(saved, '2.0.0', new Date())).toMatchObject({ license: 'unsplash-plus', licenseUrl: expect.stringContaining('unsplash.com'), creator: 'Ann Lee' });
    expect(IAL.creditLine(saved, 'words')).toBe('Photo by Ann Lee on Unsplash, Unsplash+ License');
  });

  test('the dialog shows the note', () => {
    const start = bgSrc.indexOf('function reviewCredit(');
    const fn = bgSrc.slice(start, bgSrc.indexOf('\n}\n', start) + 2).replace("mode: 'closed'", "mode: 'open'");
    const dom = new JSDOM('<body></body>', { url: PHOTO, runScripts: 'outside-only' });
    dom.window.eval('(' + fn + ')')({ photographer: '', license: 'Unsplash+ License', url: PHOTO, licenseFrom: 'x', note: 'Needs a subscription.' });
    expect(dom.window.document.getElementById('ial-review').shadowRoot.querySelector('p').textContent).toBe('Needs a subscription.');
  });
});
