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

describe('token', () => {
  test('a pasted .credentials line or quotes still send the bare token', () => {
    ['abc123', ' abc123 \n', 'SECRET_TOKEN=abc123', 'secret_token = "abc123"', "'abc123'"]
      .forEach(t => expect(IAL.cleanToken(t)).toBe('abc123'));
    const url = IAL.buildRequestUrl('https://script.google.com/macros/s/X/exec', 'SECRET_TOKEN=abc123',
      { name: 'n', url: 'u', photographer: 'p', license: 'l', postTitle: '', imageSrc: '' });
    expect(new URL(url).searchParams.get('token')).toBe('abc123');
  });
});

describe('capture', () => {
  // Runs background.js's capture() with stubbed chrome.* and fetch.
  // stored: what chrome.storage holds; get(defaults) fills in the rest, as Chrome does.
  // page: what scrapePage finds; answer: what the review dialog resolves to (null = cancel).
  const UNSPLASH_PAGE = { title: 'Blue wave', url: 'https://unsplash.com/photos/x', photographer: 'Ann', imageSrc: IMG };
  function run(reply, stored = {}, { page = UNSPLASH_PAGE, answer } = {}) {
    const downloads = [];
    const sent = [];
    const metas = [];
    let notified;
    let reviewed = null;
    const sandbox = {
      URLSearchParams, btoa, unescape, encodeURIComponent, Promise, console,
      fetch: url => { sent.push(new URL(url).searchParams); return Promise.resolve({ status: 200, text: () => Promise.resolve(reply) }); },
      chrome: {
        runtime: { onInstalled: { addListener() {} }, openOptionsPage() {} },
        contextMenus: { onClicked: { addListener() {} }, create() {} },
        action: { onClicked: { addListener() {} }, setBadgeBackgroundColor() {}, setBadgeText() {},
          setTitle: o => { notified = o.title; } },
        storage: { local: { get: defaults => Promise.resolve({ ...defaults,
          webAppUrl: 'https://script.google.com/macros/s/X/exec', token: 't', ...stored }) } },
        scripting: { executeScript: o => {
          if (o.func === sandbox.scrapePage) return Promise.resolve([{ result: page }]);
          if (o.func === sandbox.reviewCredit) { reviewed = o.args[0]; return Promise.resolve([{ result: answer }]); }
          return Promise.resolve([]);
        } },
        downloads: { download: o => {
          downloads.push(o.filename);
          if (o.filename.endsWith('.meta.json')) metas.push(JSON.parse(Buffer.from(o.url.split(',')[1], 'base64').toString('utf8')));
          return Promise.resolve(1);
        } },
      },
    };
    sandbox.self = sandbox;
    sandbox.importScripts = f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8'), sandbox);
    vm.createContext(sandbox);
    vm.runInContext(bgSrc, sandbox);
    sandbox.capture({ id: 1, title: 'Blue wave', url: 'https://unsplash.com/photos/x' }, IMG);
    return new Promise(r => setTimeout(r, 20)).then(() => ({ downloads, notified, sent, metas, reviewed }));
  }

  test('a logged row downloads the image and its .meta.json, which is on for an install that never changed it', () =>
    run('Success').then(({ downloads, notified }) => {
      expect(downloads.sort()).toEqual(['blueWave.jpg', 'blueWave.meta.json']);
      expect(notified).toMatch(/^✓ Logged/);
    }));

  test('turned off in the options, only the image is saved', () =>
    run('Success', { saveMeta: false }).then(({ downloads }) => {
      expect(downloads).toEqual(['blueWave.jpg']);
    }));

  test('a stock site’s license is saved without asking', () =>
    run('Success').then(({ reviewed, sent }) => {
      expect(reviewed).toBeNull();
      expect(sent[0].get('license')).toBe('Unsplash License');
    }));

  const COMMONS = {
    title: 'Harbor light', url: 'https://commons.wikimedia.org/wiki/File:Harbor.jpg', photographer: '', imageSrc: IMG,
    credit: { licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', licenseText: 'CC BY-SA 4.0', creator: 'Kim Lee', how: 'the Wikimedia Commons license box' },
  };

  test('a page that states its license is shown for checking, and saved as found', () =>
    run('Success', {}, { page: COMMONS, answer: { photographer: 'Kim Lee', license: 'CC BY-SA 4.0', url: COMMONS.url } })
      .then(({ reviewed, sent, metas }) => {
        expect(reviewed).toEqual({ photographer: 'Kim Lee', license: 'CC BY-SA 4.0', url: COMMONS.url, licenseFrom: 'the Wikimedia Commons license box' });
        expect(sent[0].get('license')).toBe('CC BY-SA 4.0');
        expect(sent[0].get('photographer')).toBe('Kim Lee');
        expect(metas[0]).toMatchObject({ license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', licenseFrom: 'the Wikimedia Commons license box', photographer: 'Kim Lee' });
      }));

  test('the author’s corrections are what is saved', () =>
    run('Success', {}, { page: COMMONS, answer: { photographer: 'K. Lee', license: 'CC BY 2.0', url: COMMONS.url } })
      .then(({ sent, metas }) => {
        expect(sent[0].get('license')).toBe('CC BY 2.0');
        expect(sent[0].get('photographer')).toBe('K. Lee');
        expect(metas[0]).toMatchObject({ license: 'CC BY 2.0', licenseFrom: 'entered by you' });
        expect(metas[0].licenseUrl).toBeUndefined();
      }));

  test('cancelling saves nothing', () =>
    run('Success', {}, { page: COMMONS, answer: null }).then(({ sent, downloads }) => {
      expect(sent).toEqual([]);
      expect(downloads).toEqual([]);
    }));

  test('a page that says nothing is shown too, and saved as license unknown when left blank', () =>
    run('Success', {}, { page: { title: 'Harbor', url: 'https://news.example/h', photographer: '', imageSrc: IMG, credit: { licenseUrl: '', licenseText: '', creator: '', how: '' } },
      answer: { photographer: '', license: 'MANUAL CHECK REQUIRED', url: 'https://news.example/h' } })
      .then(({ reviewed, sent, metas }) => {
        expect(reviewed.licenseFrom).toBe('');
        expect(reviewed.license).toBe('');
        expect(sent[0].get('license')).toBe('MANUAL CHECK REQUIRED');
        expect(metas[0]).toMatchObject({ license: 'unknown', photographer: 'UNKNOWN' });
      }));

  test('a rejected token downloads nothing', () =>
    run('Unauthorized').then(({ downloads, notified }) => {
      expect(downloads).toEqual([]);
      expect(notified).toMatch(/rejected the token/);
      expect(notified).toMatch(/Nothing downloaded/);
    }));
});
