// The packed extension in a real Chromium: npm run test:chrome. See browser.js for how it stays on this computer.
// The pages below are small copies of what the extension reads on each site. The images are drawn by the browser.
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { after, afterEach, before, test } = require('node:test');
const { embedCredit } = require('../../extension/embed');
const { open, until, ROOT } = require('./browser');

let chrome, images;
const HTML = 'text/html; charset=utf-8';
const check = (name, run) => test(name, { timeout: 60000 }, run);

// Different pictures, as { type, body }: a gradient with a number of its own, so two are never the same.
async function draw(ctx) {
  const page = await ctx.newPage();
  const one = async (type, width, seed) => ({
    type,
    body: Buffer.from(await page.evaluate(async ([type, width, seed]) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = width / 2;
      const g = c.getContext('2d'), fill = g.createLinearGradient(0, 0, width, 0);
      fill.addColorStop(0, `hsl(${seed} 80% 40%)`);
      fill.addColorStop(1, `hsl(${seed + 90} 80% 70%)`);
      g.fillStyle = fill;
      g.fillRect(0, 0, width, width / 2);
      const blob = await new Promise(done => c.toBlob(done, type, 0.9));
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    }, [type, width, seed]), 'base64')
  });
  const made = {
    wave: await one('image/jpeg', 400, 10), small: await one('image/jpeg', 200, 50), large: await one('image/jpeg', 800, 50),
    other: await one('image/jpeg', 300, 120), original: await one('image/jpeg', 900, 200), plus: await one('image/jpeg', 320, 280),
    png: await one('image/png', 260, 330)
  };
  await page.close();
  return made;
}

const WAVE = 'https://images.unsplash.com/photo-1?w=800';
const card = (n, name, srcset = '') => `<figure><a href="/photos/${name}"><img alt="${name} photo" src="https://images.unsplash.com/photo-${n}?w=200" ${srcset}></a>`;
const plain = (body, head = '<title>Old harbor</title>') => ({ type: HTML, body: `<!doctype html><html><head>${head}</head><body>${body}</body></html>` });

const PAGES = {
  // A photo page, as on Unsplash.
  'unsplash.com/photos/blue-wave': plain(`<a href="/@ann">Ann Lee</a><img alt="Blue wave" src="${WAVE}">`,
    '<title>Blue wave</title><meta property="og:title" content="Photo by Ann Lee on Unsplash">'),
  'unsplash.com/photos/markdown': plain('<a href="/@bo">Bo Chen</a><img src="https://images.unsplash.com/photo-5">',
    '<title>Red door</title><meta property="og:title" content="Photo by Bo Chen on Unsplash">'),
  // A search grid: one card names its photographer, the other only does so on its own page.
  'unsplash.com/s/photos/boats': plain('', '<title>Boats</title>'),
  'unsplash.com/photos/rocks': plain('', '<title>Rocks</title><meta property="og:title" content="Photo by Cy Diaz on Unsplash">'),
  'unsplash.com/photos/pool': plain('<img alt="Pool" src="https://plus.unsplash.com/premium_photo-9">',
    '<title>Pool</title><meta property="og:title" content="Photo by Dee Park on Unsplash">'),
  'commons.wikimedia.org/wiki/File:Peak.jpg': plain(`
    <div class="fullImageLink" id="file"><a href="https://upload.wikimedia.org/wikipedia/commons/3/3f/Peak.jpg"><img alt="Peak"
      src="https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/Peak.jpg/200px-Peak.jpg"></a></div>
    <div class="fullMedia"><a class="internal" href="https://upload.wikimedia.org/wikipedia/commons/3/3f/Peak.jpg">Original file</a></div>
    <table><tr><td id="fileinfotpl_aut">Author</td><td>Kim Lee</td></tr></table>
    <div class="licensetpl" style="display:none"><span class="licensetpl_link">https://creativecommons.org/licenses/by-sa/4.0</span><span class="licensetpl_short">CC BY-SA 4.0</span></div>`,
  '<title>File:Peak.jpg - Wikimedia Commons</title><meta property="og:image" content="https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/Peak.jpg/200px-Peak.jpg">'),
  // A title that makes a file name wider than the message.
  'www.pexels.com/photo/long-name-7/': plain(`<img src="${WAVE}">`, '<title>Red Lighthouse on Top of Hills Beside Sea Under a Cloudy Sky</title>'),
  // No license anywhere, and a title that a spreadsheet would run as a formula.
  'photos.example/formula': plain('<img src="https://photos.example/chart.png">', '<title>=1+1 "sum", né</title>'),
  'photos.example/text': plain('<p>Only words here.</p>', '<title>Words</title>')
};

before(async () => {
  chrome = await open();
  console.log(`Chromium ${chrome.version}`);
  images = await draw(chrome.ctx);
  putPages(chrome);
}, { timeout: 60000 });

function putPages({ web }) {
  const put = (address, file) => web.files.set(address.replace('https://', ''), file);
  Object.entries(PAGES).forEach(([address, file]) => put(address, file));
  put(WAVE, images.wave);
  put('https://images.unsplash.com/photo-2?w=200', images.small);
  put('https://images.unsplash.com/photo-2?w=2000', images.large);
  put('https://images.unsplash.com/photo-3?w=200', images.other);
  put('https://images.unsplash.com/photo-3?w=2000', { type: 'text/html', body: 'gone', status: 500 });
  put('https://images.unsplash.com/photo-5', images.other);
  put('https://plus.unsplash.com/premium_photo-9', images.plus);
  put('https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/Peak.jpg/200px-Peak.jpg', images.small);
  put('https://upload.wikimedia.org/wikipedia/commons/3/3f/Peak.jpg', images.original);
  put('https://photos.example/chart.png', images.png);
}

after(() => chrome && chrome.close());

// Every test starts with no saved files, no list and no settings.
afterEach(async () => {
  if (!chrome) return;
  for (const page of chrome.ctx.pages().slice(1)) await page.close();
  await chrome.storage(() => chrome.storage.local.clear());
  fs.rmSync(chrome.downloads, { recursive: true, force: true });
  fs.mkdirSync(chrome.downloads);
});

const toast = async (page, words) => {
  await until(`the message says "${words}"`, async () => (await page.locator('#ial-toast').innerText({ timeout: 500 })).includes(words));
  return page.locator('#ial-toast').innerText();
};
const json = (b, name) => JSON.parse(b.read(name).toString('utf8'));

// Clicks the toolbar button and waits for both files. Answers { page, image, record }.
async function save(address, b = chrome, then = async () => {}) {
  const page = await b.visit(address);
  const before = b.saved();
  await b.toolbar(page);
  await then(page);
  await toast(page, 'Saved to Downloads/');
  const fresh = end => n => end.test(n) && !before.includes(n);
  const image = await b.arrives('the image', fresh(/\.(jpg|png)$/));
  const record = await b.arrives('its record', fresh(/\.json$/));
  return { page, image, record };
}

const formOpens = page => page.locator('#ial-review').waitFor({ state: 'attached' });
// The form is closed off from the page, so its words are read the way the developer tools do.
async function formText(page) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const words = n => (n.nodeName === 'STYLE' ? '' : (n.nodeType === 3 ? n.nodeValue + '\n' : '') + [...(n.children || []), ...(n.shadowRoots || [])].map(words).join(''));
  const find = n => ((n.attributes || []).includes('ial-review') ? n : (n.children || []).map(find).find(Boolean));
  await cdp.detach();
  return words(find(root));
}

// What pasting gives: { text, html }.
async function paste(page) {
  const box = await page.context().newPage();
  await box.setContent('<textarea></textarea>');
  await box.evaluate(() => {
    window.addEventListener('paste', e => { window.pasted = { text: e.clipboardData.getData('text/plain'), html: e.clipboardData.getData('text/html') }; });
  });
  await box.bringToFront();
  await box.locator('textarea').click();
  await box.keyboard.press('ControlOrMeta+V');
  const pasted = await until('something is pasted', () => box.evaluate(() => window.pasted));
  await box.close();
  return pasted;
}

check('the toolbar button saves the image and its record, and saving again replaces both', async () => {
  const { page, image, record } = await save('https://unsplash.com/photos/blue-wave');
  assert.match(image, /^CreditLine\/blueWave-[0-9a-f]{6}\.jpg$/);
  assert.equal(record, image.replace('.jpg', '.json'));
  assert.ok(chrome.read(image).equals(images.wave.body), 'the image is the one on the page');
  const { capturedAt, ...rest } = json(chrome, record);
  assert.ok(Math.abs(Date.now() - new Date(capturedAt)) < 60000);
  assert.deepEqual(rest, {
    license: 'unsplash', title: 'Blue wave', creator: 'Ann Lee', creatorUrl: 'https://unsplash.com/@ann',
    sourceUrl: 'https://unsplash.com/photos/blue-wave', imageUrl: WAVE,
    capturedWith: `CreditLine ${JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8')).version}`
  });

  await page.locator('#ial-toast').evaluate(box => box.remove());
  await chrome.toolbar(page);
  await toast(page, 'Saved to Downloads/CreditLine');
  await until('the record is newer', () => json(chrome, record).capturedAt > capturedAt);
  assert.deepEqual(chrome.saved(), [image, record]);
});

check('a long file name stays inside the message', async () => {
  const { page, image } = await save('https://www.pexels.com/photo/long-name-7/');
  assert.ok(image.length > 50, `${image} is long enough to need a second line`);
  const [words, room] = await page.locator('#ial-toast').evaluate(box => [box.scrollWidth, box.clientWidth]);
  assert.ok(words <= room, `the words are ${words} px wide, and the message ${room} px`);
});

check('Copy credit on the message copies rich text, and plain text beside it', async () => {
  const { page } = await save('https://unsplash.com/photos/blue-wave');
  await page.locator('#ial-toast button', { hasText: 'Copy credit' }).click();
  await toast(page, 'Credit copied');
  const { text, html } = await paste(page);
  assert.equal(text, 'Photo by Ann Lee on Unsplash (https://unsplash.com/photos/blue-wave)');
  assert.match(html, /Photo by <a href="https:\/\/unsplash\.com\/@ann"[^>]*>Ann Lee<\/a> on <a href="https:\/\/unsplash\.com\/photos\/blue-wave"[^>]*>Unsplash<\/a>/);
});

check('Wikimedia Commons: the form shows the credit, Escape saves nothing, Enter saves', async () => {
  const page = await chrome.visit('https://commons.wikimedia.org/wiki/File:Peak.jpg');
  await chrome.toolbar(page);
  await formOpens(page);
  assert.match(await formText(page), /Check the credit before saving\s+Found in the Wikimedia Commons license box/);
  await page.keyboard.press('Escape');
  await page.locator('#ial-review').waitFor({ state: 'detached' });
  await page.close();

  const { image, record } = await save('https://commons.wikimedia.org/wiki/File:Peak.jpg', chrome, async page => {
    await formOpens(page);
    await page.keyboard.press('Enter');
  });
  assert.deepEqual(chrome.saved(), [image, record], 'nothing is left from the cancelled one');
  assert.partialDeepStrictEqual(json(chrome, record), {
    license: 'cc-by-sa', licenseVersion: '4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', creator: 'Kim Lee'
  });
});

check('an Unsplash+ image is never saved without the form, and says what it is', async () => {
  const { record } = await save('https://unsplash.com/photos/pool', chrome, async page => {
    await formOpens(page);
    assert.match(await formText(page), /needs an Unsplash\+ subscription/);
    await page.keyboard.press('Enter');
  });
  assert.equal(json(chrome, record).license, 'unsplash-plus');
});

check('a page without a license: left empty it is unknown, typed it is kept', async () => {
  const first = await save('https://photos.example/formula', chrome, async page => {
    await formOpens(page);
    assert.match(await formText(page), /doesn’t state a license/);
    await page.keyboard.press('Enter');
  });
  assert.equal(json(chrome, first.record).license, 'unknown');
  assert.match(await toast(first.page, 'License unknown'), /Copy credit \(license unknown\)/);
  await first.page.close();

  const page = await chrome.visit('https://photos.example/formula');
  await chrome.toolbar(page);
  await formOpens(page);
  await page.keyboard.type('https://creativecommons.org/licenses/by/4.0/');
  await page.keyboard.press('Enter');
  await toast(page, 'License: CC BY 4.0');
  await until('the record has the typed license', () => json(chrome, first.record).license === 'cc-by');
});

check('a page without an image says so at once, and saves nothing', async () => {
  const page = await chrome.visit('https://photos.example/text');
  await chrome.toolbar(page);
  await toast(page, 'No image found on this page');
  assert.deepEqual(chrome.saved(), []);
});

// --- The image and its record always match ---

const BLUE = 'https://unsplash.com/photos/blue-wave';
const putWave = (file, b = chrome) => b.web.files.set(WAVE.replace('https://', ''), file);
const rowsOf = b => b.storage(async () => IAL.rowsFrom(await chrome.storage.local.get(null)).map(({ file, missing }) => ({ file, missing })));
const notes = b => b.storage(async () => Object.keys((await chrome.storage.local.get('saving')).saving || {}).length);
async function click(b = chrome) {
  const page = await b.visit(BLUE);
  await b.toolbar(page);
  return page;
}

check('an image that doesn\'t come, or isn\'t one: nothing is left and nothing is listed', async () => {
  try {
    for (const [file, why] of [
      [{ ...images.wave, status: 404 }, 'the website didn’t give it'],
      [{ type: HTML, body: '<p>Sign in</p>' }, 'what came isn’t an image'],
      [{ type: 'image/jpeg', body: '' }, 'what came isn’t an image']
    ]) {
      const page = await chrome.visit(BLUE);
      putWave(file);
      await chrome.toolbar(page);
      const words = await toast(page, why);
      assert.doesNotMatch(words, /✓|Copy credit/);
      assert.deepEqual(chrome.saved(), []);
      assert.deepEqual(await rowsOf(chrome), []);
      await page.close();
      putWave(images.wave);
    }
  } finally {
    putWave(images.wave);
  }
});

check('something else has the folder\'s name: the message says so', async () => {
  fs.writeFileSync(path.join(chrome.downloads, 'CreditLine'), 'mine');
  await toast(await click(), 'something else may have the same name');
  assert.deepEqual(chrome.saved(), ['CreditLine']);
  assert.equal(chrome.read('CreditLine').toString(), 'mine');
});

check('the folder is renamed between two saves: a new pair, in a new folder', async () => {
  const first = await save(BLUE);
  await first.page.close();
  fs.renameSync(path.join(chrome.downloads, 'CreditLine'), path.join(chrome.downloads, 'Mine'));
  const { image, record } = await save(BLUE);
  assert.deepEqual(chrome.saved(), [image, record, image.replace('CreditLine', 'Mine'), record.replace('CreditLine', 'Mine')]);
  assert.equal((await rowsOf(chrome)).length, 1);
});

check('a WebP whose address says nothing of it: the message and the list have the name it got', async () => {
  putWave({ type: 'image/webp', body: fs.readFileSync(path.join(ROOT, 'tests/fixtures/lossy.webp')) });
  try {
    const page = await click();
    const words = await toast(page, 'Saved to Downloads/');
    const [image, record] = chrome.saved().sort((a, b) => /json$/.test(a) - /json$/.test(b));
    assert.ok(words.includes(`File: ${image.slice('CreditLine/'.length)}`), `${image} is in: ${words}`);
    assert.equal(record, image.replace(/\.\w+$/, '.json'));
    assert.equal((await rowsOf(chrome))[0].file, image.slice('CreditLine/'.length));
  } finally {
    putWave(images.wave);
  }
});

check('the record can\'t be saved: the image is named, and the credits list saves the record later', async () => {
  const first = await save(BLUE);
  await first.page.close();
  await chrome.storage(() => chrome.storage.local.clear());
  fs.rmSync(path.join(chrome.downloads, 'CreditLine'), { recursive: true });
  fs.mkdirSync(path.join(chrome.downloads, first.record), { recursive: true }); // a folder is in its way
  const words = await toast(await click(), 'Only half saved');
  assert.match(words, new RegExp(`Image without a record: .*${first.image}`));
  assert.doesNotMatch(words, /✓|Copy credit/);
  assert.deepEqual(chrome.saved(), [first.image]);

  fs.rmdirSync(path.join(chrome.downloads, first.record));
  const list = await chrome.extensionPage('credits.html');
  await until('the list says so', async () => (await list.textContent('#list')).includes('No record'));
  await list.click('button[data-act="json"]');
  await until('the list no longer says so', async () => !(await list.textContent('#list')).includes('No record'));
  assert.equal(json(chrome, first.record).creator, 'Ann Lee');
});

check('a download cancelled in Chrome: nothing is left, and the message says cancelled', async () => {
  const page = await chrome.visit(BLUE);
  putWave({ ...images.wave, body: images.wave.body.subarray(0, 500), stuck: true });
  try {
    await chrome.toolbar(page);
    const id = await until('it is on its way', () => chrome.storage(async () => (await chrome.downloads.search({ state: 'in_progress' }))[0]?.id));
    assert.equal(await page.locator('#ial-toast').count(), 0, 'nothing is said yet');
    await chrome.storage(id => chrome.downloads.cancel(id), id);
    assert.match(await toast(page, 'couldn’t save the image'), /\(cancelled\)/);
    assert.deepEqual(chrome.saved(), []);
    assert.deepEqual(await rowsOf(chrome), []);
  } finally {
    putWave(images.wave);
  }
});

check('two quick clicks: one pair, one row', async () => {
  const page = await chrome.visit(BLUE);
  await chrome.toolbar(page);
  await chrome.toolbar(page);
  await toast(page, 'Saved to Downloads/');
  await until('both are done', async () => (await notes(chrome)) === 0 && (await chrome.storage(async () => (await chrome.downloads.search({ state: 'complete', filenameRegex: 'blueWave.*json' })).length)) >= 2);
  assert.equal(chrome.saved().length, 2);
  assert.equal((await rowsOf(chrome)).length, 1);
});

check('the browser closes in the middle: the next start finishes the pair, or says it wasn\'t saved', async () => {
  const b = await open();
  try {
    putPages(b);
    const page = await b.visit(BLUE);
    putWave({ ...images.wave, body: images.wave.body.subarray(0, 500), stuck: true }, b);
    await b.toolbar(page);
    await until('it is on its way', () => b.storage(async () => (await chrome.downloads.search({ state: 'in_progress' })).length));
    await b.reopen();
    await until('it is settled', async () => (await notes(b)) === 0);
    const [row] = await rowsOf(b);
    assert.equal(row.missing, 'image');
    assert.deepEqual(b.saved(), [], 'no half file is left');
    const list = await b.extensionPage('credits.html');
    await until('the list says so', async () => (await list.textContent('#list')).includes('Not saved'));

    // Now the image is there, and only its record was still to come.
    putWave(images.wave, b);
    const { image, record } = await save(BLUE, b);
    await b.storage(async () => {
      const [item] = await chrome.downloads.search({ filenameRegex: 'blueWave.*jpg', state: 'complete' });
      const cap = { title: 'Blue wave', name: 'blueWave', photographer: 'Ann Lee', license: 'Unsplash License', url: 'https://unsplash.com/photos/blue-wave', imageSrc: item.url };
      const files = IAL.filesFor(cap, 'CreditLine', await IAL.shortHash(item.url));
      await chrome.storage.local.clear();
      await chrome.storage.local.set({ saving: { [files.image]: { cap, article: '', folder: 'CreditLine', files, at: new Date().toISOString(), image: item.id } } });
    });
    fs.rmSync(path.join(b.downloads, record));
    await b.reopen();
    await until('the record is there', () => b.saved().includes(record));
    await until('it is listed', async () => (await rowsOf(b)).length === 1 && (await notes(b)) === 0);
    assert.deepEqual(b.saved(), [image, record]);
    assert.equal(json(b, record).creator, 'Ann Lee');
  } finally {
    await b.close();
  }
});

check('2,000 credits open and filter quickly', async () => {
  await chrome.storage(async () => {
    const put = {};
    for (let i = 0; i < 2000; i++) {
      put[`credit:Article ${i % 20}/${i}`] = { article: `Article ${i % 20}`, folder: `CreditLine/Article ${i % 20}`, file: `harborLight-${i}.jpg`, title: `Harbor light ${i}`,
        creator: 'Ann Lee', creatorUrl: 'https://unsplash.com/@ann', license: i % 9 ? 'Unsplash License' : '', licenseUrl: 'https://unsplash.com/license',
        sourceUrl: `https://unsplash.com/photos/${i}`, imageUrl: `https://images.unsplash.com/${i}`, savedAt: new Date(1.79e12 + i * 1e5).toISOString() };
    }
    await chrome.storage.local.set(put);
  });
  const list = await chrome.extensionPage('credits.html');
  await until('all are listed', async () => (await list.locator('#list tbody tr').count()) === 2000);
  // From the change to the next picture on the screen.
  const timed = act => list.evaluate(async act => {
    const start = performance.now();
    if (act === 'open') await load();
    else if (act === 'unknown') document.getElementById('unknown').click();
    else { document.getElementById('show').value = act; document.getElementById('show').dispatchEvent(new Event('change')); }
    await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
    return Math.round(performance.now() - start);
  }, act);
  const took = { open: await timed('open'), unknown: await timed('unknown'), all: await timed('unknown'), article: await timed('a:Article 3') };
  console.log('2,000 credits, in ms:', JSON.stringify(took));
  // Generous, for a busy computer.
  for (const [what, ms] of Object.entries(took)) assert.ok(ms < 1500, `${what} took ${ms} ms`);
});

// The part after the menu, which Chrome draws itself. The toolbar click gives the access; the page is still empty then.
async function grid(cards) {
  const page = await chrome.visit('https://unsplash.com/s/photos/boats');
  await chrome.toolbar(page);
  await toast(page, 'No image found');
  await page.evaluate(async html => {
    document.body.innerHTML = html;
    await Promise.all([...document.images].map(i => i.decode()));
    document.getElementById('ial-toast')?.remove();
  }, cards);
  return page;
}

check('"Log this image" saves the clicked photo of a grid, in its largest size, with its own credit', async () => {
  const sizes = n => `srcset="https://images.unsplash.com/photo-${n}?w=200 200w, https://images.unsplash.com/photo-${n}?w=2000 2000w" sizes="200px"`;
  const page = await grid(`${card(3, 'rocks', sizes(3))}</figure>${card(2, 'boat', sizes(2))}<a href="/@eve">Eve Fox</a></figure>`);

  await chrome.menu(page, 'log-image', 'https://images.unsplash.com/photo-2?w=200');
  await toast(page, 'Photographer: Eve Fox');
  const boat = await chrome.arrives('the boat', n => /boatPhoto-.*\.jpg$/.test(n));
  assert.ok(chrome.read(boat).equals(images.large.body), 'the larger version');
  const record = json(chrome, await chrome.arrives('its record', n => n === boat.replace('.jpg', '.json')));
  assert.partialDeepStrictEqual(record, { license: 'unsplash', title: 'boat photo', creatorUrl: 'https://unsplash.com/@eve', sourceUrl: 'https://unsplash.com/photos/boat' });

  // This card names nobody, so the photo's own page is read. Its larger version can't be had, so the shown one is saved.
  await chrome.menu(page, 'log-image', 'https://images.unsplash.com/photo-3?w=200');
  assert.match(await toast(page, 'Photographer: Cy Diaz'), /larger version couldn’t be downloaded/);
  const rocks = await chrome.arrives('the rocks', n => /rocksPhoto-.*\.jpg$/.test(n));
  assert.ok(chrome.read(rocks).equals(images.other.body), 'the version on the page');
  await chrome.arrives('its record', n => n === rocks.replace('.jpg', '.json'));
  assert.equal(chrome.saved().length, 4);
});

check('the three menu items are there, and the one on the button opens the credits list', async () => {
  // Chrome refuses to change an item that doesn't exist.
  await chrome.storage(() => Promise.all(['log-image', 'log-page', 'credits'].map(id => chrome.contextMenus.update(id, {}))));
  const page = await chrome.visit('https://photos.example/text');
  const opened = chrome.ctx.waitForEvent('page');
  await chrome.menu(page, 'credits');
  const list = await opened;
  await list.locator('h1', { hasText: 'Credits list' }).waitFor();
});

// The options page fills in its boxes a moment after it opens, the one for writing the credit into files last. Nothing on
// the page tells when, so this asks for the same things: they are answered in order.
const boxesFilled = options => options.evaluate(async () => {
  await chrome.permissions.contains({ origins: ['https://*/*'] });
  await chrome.storage.local.get({ embedCredit: false });
});

// Two articles: one image without an article, two in "Water".
async function fillList() {
  await save('https://unsplash.com/photos/blue-wave').then(({ page }) => page.close());
  const list = await chrome.extensionPage('credits.html');
  // The page fills in the article too, and would empty the box again.
  await until('the page has read the article', async () => (await list.textContent('#path')) === 'Downloads/CreditLine');
  await list.fill('#article', 'Water / Part 1');
  await list.click('#current button');
  await until('the article is saved', async () => (await list.textContent('#path')) === 'Downloads/CreditLine/Water Part 1');
  await save('https://unsplash.com/photos/markdown').then(({ page }) => page.close());
  await save('https://photos.example/formula', chrome, async page => { await formOpens(page); await page.keyboard.press('Enter'); }).then(({ page }) => page.close());
  await list.bringToFront();
  await until('all three are listed', async () => (await list.locator('#list table tr:has(td)').count()) === 3);
  return list;
}

check('the credits list groups images by article, each in its own folder', async () => {
  const list = await fillList();
  const groups = await list.evaluate(() => [...document.querySelectorAll('#list h2')].map(h =>
    [h.textContent, [...h.nextElementSibling.querySelectorAll('tr:has(td)')].map(tr => tr.cells[1].textContent).sort()]));
  assert.deepEqual(groups, [['Water Part 1', ['=1+1 "sum", né', 'Red door']], ['No article', ['Blue wave']]]);
  assert.equal(chrome.saved().filter(n => n.startsWith('CreditLine/Water Part 1/')).length, 4);

  await list.check('#unknown');
  assert.deepEqual(await list.locator('#list td:nth-child(2)').allTextContents(), ['=1+1 "sum", né']);
});

check('an edited credit is copied, exported to a new record, and kept when the image is saved again', async () => {
  const { page, record } = await save('https://unsplash.com/photos/blue-wave');
  const list = await chrome.extensionPage('credits.html');
  await list.click('button[data-act="edit"]');
  await list.fill('#edit-creatorUrl', 'not a link');
  await list.click('form.edit button[type="submit"]');
  await until('the bad link is refused', () => list.textContent('#edit-creatorUrl-error'));
  await list.fill('#edit-creatorUrl', 'https://ann.example/');
  await list.fill('#edit-creator', 'Ann B. Lee');
  await list.fill('#edit-license', 'https://creativecommons.org/licenses/by/4.0/');
  await list.click('form.edit button[type="submit"]');
  await until('it is saved', async () => (await list.textContent('#note')) === 'Saved.');

  await list.click('button[data-act="copy"]');
  await until('it is copied', async () => (await list.textContent('#note')).startsWith('Credit copied'));
  assert.match((await paste(list)).text, /^Photo by Ann B\. Lee .*CC BY 4\.0/);

  assert.equal(json(chrome, record).creator, 'Ann Lee', 'the file isn\'t changed by editing');
  await list.click('button[data-act="json"]');
  await until('the corrected record is there', () => json(chrome, record).creator === 'Ann B. Lee');
  assert.partialDeepStrictEqual(json(chrome, record), { license: 'cc-by', licenseVersion: '4.0', creatorUrl: 'https://ann.example/' });
  assert.equal(chrome.saved().length, 2, 'it replaced the record beside the image');

  await page.locator('#ial-toast').evaluate(box => box.remove());
  await chrome.toolbar(page);
  await toast(page, 'Your edit in the credits list was kept');
});

// A CSV as rows of cells.
function parseCsv(text) {
  const rows = [[]];
  for (const [, quoted, bare, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|$)/g)) {
    rows.at(-1).push(quoted === undefined ? bare : quoted.replace(/""/g, '"'));
    if (end !== ',') { if (end === '') break; rows.push([]); }
  }
  return rows.filter(r => r.length > 1);
}

check('Export CSV has every row, reads as UTF-8, and holds no formula', async () => {
  const list = await fillList();
  await list.click('#export');
  const text = chrome.read(await chrome.arrives('the CSV', n => n === 'credits.csv')).toString('utf8');
  assert.equal(text[0], '\ufeff');
  const [head, ...rows] = parseCsv(text.slice(1));
  const cells = rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  assert.deepEqual(cells.map(c => [c.Article, c.Title, c.Creator, c.License]).sort(), [
    ['', 'Blue wave', 'Ann Lee', 'Unsplash License'],
    ['Water Part 1', '\'=1+1 "sum", né', '', 'unknown'],
    ['Water Part 1', 'Red door', 'Bo Chen', 'Unsplash License']
  ]);

  await list.selectOption('#show', { label: 'Water Part 1 (2)' });
  await list.click('#export');
  const part = chrome.read(await chrome.arrives('the article\'s CSV', n => n === 'credits Water Part 1.csv')).toString('utf8');
  assert.equal(parseCsv(part.slice(1)).length, 3);
});

check('the signed list checks out with openssl and on the page, and a changed copy doesn\'t', async () => {
  const list = await fillList();
  await list.click('#export-signed');
  const name = await chrome.arrives('the signed list', n => n === 'credits signed.json');
  const said = await until('it says so', async () => (await list.textContent('#note')).match(/^Exported 3 images, signed with this browser’s key ([0-9a-f ]{19})\.$/));

  // The commands for anyone who gets a list, as docs/signed-list.md gives them.
  const commands = fs.readFileSync(path.join(ROOT, 'docs/signed-list.md'), 'utf8').match(/```bash\n([\s\S]*?)```/)[1];
  const dir = path.join(chrome.root, 'openssl');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'list.json'), chrome.read(name));
  const answer = execFileSync('sh', ['-c', commands], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  assert.match(answer, /Verified OK/);
  assert.equal(answer.trim().split('\n').pop(), said[1].replace(/ /g, ''), 'the fingerprint');

  const signed = path.join(chrome.downloads, name), changed = path.join(dir, 'changed.json');
  await list.setInputFiles('#check-file', signed);
  await until('unchanged', async () => /unchanged since export: 3 images.*this browser’s own\.$/.test(await list.textContent('#note')));
  fs.writeFileSync(changed, fs.readFileSync(signed, 'utf8').replace('Bo Chen', 'Bo Chan'));
  await list.setInputFiles('#check-file', changed);
  await until('changed', async () => (await list.textContent('#note')).includes('was changed after it was exported'));
});

check('the signing key: the same next time, and said when it is lost, damaged or can\'t be saved', async () => {
  let list = await fillList();
  const KEY = '([0-9a-f]{4}(?: [0-9a-f]{4}){3})';
  const files = () => chrome.saved().filter(n => /signed.*\.json$/.test(n)).length;
  // Exports, and gives what the page said, once it matches.
  const exported = async (what, re) => {
    await list.evaluate(() => { document.getElementById('note').textContent = ''; });
    await list.click('#export-signed');
    return until(what, async () => (await list.textContent('#note')).match(re));
  };
  const same = new RegExp(`signed with this browser’s key ${KEY}\\.$`);
  const another = new RegExp(`signed with a new key ${KEY}\\. This browser’s earlier key ${KEY} is lost or damaged`);
  // Puts something else where the key is: half of another key, or no key at all.
  const spoil = how => list.evaluate(how => new Promise((done, fail) => {
    const open = indexedDB.open('creditline-signing', 1);
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('keys', 'readwrite'), store = tx.objectStore('keys');
      store.get('signing').onsuccess = e => {
        store.put(how === 'half' ? { privateKey: e.target.result.privateKey, publicKey: window.extraKeys.publicKey } : { privateKey: 'x' }, 'signing');
      };
      tx.oncomplete = () => { open.result.close(); done(); };
      tx.onabort = () => fail(tx.error);
    };
  }), how);
  const forget = () => list.evaluate(() => new Promise((done, fail) => {
    const gone = indexedDB.deleteDatabase('creditline-signing');
    gone.onsuccess = () => done();
    gone.onerror = gone.onblocked = () => fail(new Error('still there'));
  }));

  let [, print] = await exported('a first key', same);
  await list.close();
  list = await chrome.extensionPage('credits.html');
  assert.equal((await exported('the same key', same))[1], print);

  await list.evaluate(async () => { window.extraKeys = await SIGNED.makeKeys(); });
  const ways = {
    lost: forget,
    'not a key': () => spoil('none'),
    'half of another key': () => spoil('half'),
    'a database without its store': async () => {
      await forget();
      await list.evaluate(() => new Promise(done => {
        const open = indexedDB.open('creditline-signing', 1);
        open.onsuccess = () => { open.result.close(); done(); };
      }));
    }
  };
  for (const [name, damage] of Object.entries(ways)) {
    await damage();
    const [, now, before] = await exported(name, another);
    assert.equal(before, print, name);
    assert.notEqual(now, print, name);
    assert.equal((await exported(name + ', and kept', same))[1], now);
    print = now;
  }

  // The key can't be saved: no file, and no key that is used but not kept. (Chromium doesn't limit an extension's
  // space on request, so the write is stopped here. tests/credits-list.test.js has the words for a full disk.)
  await forget();
  const count = files();
  await list.evaluate(() => {
    window.realPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { this.transaction.abort(); };
  });
  await exported('it can\'t be saved', /nothing was exported \(the key couldn’t be read or saved\)/);
  assert.equal(await list.evaluate(() => SIGNED.savedKeys()), null);
  await list.evaluate(() => { IDBObjectStore.prototype.put = window.realPut; });
  assert.equal(files(), count, 'nothing was exported');
  await exported('it can again', another);

  // Two pages at once keep one key.
  await forget();
  const prints = await list.evaluate(() => Promise.all([SIGNED.browserKeys(), SIGNED.browserKeys()].map(k => k.then(SIGNED.keyFingerprint))));
  assert.equal(prints[0], prints[1]);
});

check('settings: a new folder and credit format are kept and used, and a bad folder is refused', async () => {
  const options = await chrome.extensionPage('options.html');
  await until('the folder is filled in', async () => (await options.inputValue('#folder')) === 'CreditLine');
  await options.fill('#folder', '../outside');
  await options.click('#save');
  await until('it is refused', async () => (await options.textContent('#status')).startsWith('Use letters'));
  await options.fill('#folder', 'Images/Credits');
  await options.selectOption('#creditFormat', 'markdown');
  await options.click('#save');
  await until('it is saved', async () => (await options.textContent('#status')) === 'Saved.');
  await options.reload();
  await until('it is still there', async () => (await options.inputValue('#folder')) === 'Images/Credits');
  assert.equal(await options.inputValue('#creditFormat'), 'markdown');

  const { page, image } = await save('https://unsplash.com/photos/blue-wave');
  assert.match(image, /^Images\/Credits\/blueWave-/);
  await page.locator('#ial-toast button').click();
  await toast(page, 'Credit copied');
  assert.deepEqual(await paste(page), { text: 'Photo by [Ann Lee](https://unsplash.com/@ann) on [Unsplash](https://unsplash.com/photos/blue-wave)', html: '' });
});

check('without the site access, "write the credit into the file" turns itself off and the image is saved as usual', async () => {
  await chrome.storage(() => chrome.storage.local.set({ embedCredit: true }));
  const { image } = await save('https://unsplash.com/photos/blue-wave');
  assert.ok(chrome.read(image).equals(images.wave.body));
  assert.equal((await chrome.storage(() => chrome.storage.local.get('embedCredit'))).embedCredit, false);
  const options = await chrome.extensionPage('options.html');
  await boxesFilled(options);
  assert.equal(await options.isChecked('#embedCredit'), false);
});

check('with the site access, the credit is inside the JPEG and the PNG, and the picture is the same', async () => {
  const b = await open({ siteAccess: true });
  try {
    putPages(b);
    const options = await b.extensionPage('options.html');
    await boxesFilled(options);
    await options.check('#embedCredit');
    await options.click('#save');
    await until('it is saved', async () => (await options.textContent('#status')) === 'Saved.');

    const jpeg = await save('https://unsplash.com/photos/blue-wave', b);
    await toast(jpeg.page, 'Credit written into the file');
    const png = await save('https://photos.example/formula', b, async page => {
      await formOpens(page);
      await page.keyboard.type('https://creativecommons.org/licenses/by/4.0/');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.type('Zoë & Co');
      await page.keyboard.press('Enter');
    });
    await toast(png.page, 'Credit written into the file');

    for (const [name, was, words] of [
      [jpeg.image, images.wave, ['Ann Lee', 'Photo by Ann Lee on Unsplash', 'https://unsplash.com/photos/blue-wave']],
      [png.image, images.png, ['Zoë &amp; Co', 'https://creativecommons.org/licenses/by/4.0/', 'https://photos.example/formula']]
    ]) {
      const now = b.read(name);
      const xmp = now.toString('utf8').match(/<x:xmpmeta[\s\S]*<\/x:xmpmeta>/);
      assert.ok(xmp, `${name} has XMP`);
      for (const w of words) assert.ok(xmp[0].includes(w), `${name} says ${w}`);
      assert.ok(!was.body.includes('xmpmeta'), 'the original had none');
      const same = await options.evaluate(async files => {
        const [a, c] = await Promise.all(files.map(async ([type, data]) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), x => x.charCodeAt(0))], { type }));
          const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          g.drawImage(bitmap, 0, 0);
          return g.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }));
        return a.length === c.length && a.every((v, i) => v === c[i]);
      }, [was.body, now].map(body => [was.type, body.toString('base64')]));
      assert.ok(same, `${name} shows the same picture`);
    }
    assert.deepEqual([...b.web.strays], []);
  } finally {
    await b.close();
  }
});

check('Chromium shows each kind of WebP the same with the credit in it, every frame', async () => {
  const page = await chrome.extensionPage('options.html');
  for (const [kind, frames] of [['lossy', 1], ['lossless', 1], ['lossless-alpha', 1], ['lossy-alpha', 1], ['animated', 3]]) {
    const was = fs.readFileSync(path.join(ROOT, 'tests/fixtures', `${kind}.webp`));
    const now = Buffer.from(embedCredit(new Uint8Array(was), { creator: 'Zoë', title: 'T', credit: 'C', source: 'https://x.example/', webStatement: '' }).bytes);
    assert.ok(now.includes('xmpmeta'), kind);
    const [a, b] = await page.evaluate(files => Promise.all(files.map(async data => {
      const bytes = Uint8Array.from(atob(data), x => x.charCodeAt(0));
      const pixels = (image, width, height) => {
        const g = new OffscreenCanvas(width, height).getContext('2d');
        g.drawImage(image, 0, 0);
        return g.getImageData(0, 0, width, height).data;
      };
      const decoder = new ImageDecoder({ type: 'image/webp', data: bytes });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack.frameCount;
      // Not ImageDecoder for one frame: it hands out a plain lossy file as YUV and an
      // extended one as RGB, so the same picture data differs by a few shades.
      if (count === 1) {
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
        return [pixels(bitmap, bitmap.width, bitmap.height).join()];
      }
      const out = [];
      for (let frameIndex = 0; frameIndex < count; frameIndex++) {
        const { image } = await decoder.decode({ frameIndex });
        out.push([image.duration, ...pixels(image, image.displayWidth, image.displayHeight)].join());
      }
      return out;
    })), [was, now].map(body => body.toString('base64')));
    assert.equal(a.length, frames, kind);
    assert.deepEqual(b, a, kind);
  }
});

check('nothing was asked for that isn\'t part of the test, and a request that is would be noticed', async () => {
  const { strays } = chrome.web;
  assert.deepEqual([...strays], []);
  const page = await chrome.visit('https://photos.example/text');
  await page.evaluate(() => fetch('https://elsewhere.example/page').catch(() => {}));
  // Google's addresses are Chromium's own, except when the extension asks.
  await chrome.storage(() => fetch('https://script.google.com/worker').catch(() => {}));
  await chrome.storage(() => chrome.downloads.download({ url: 'http://elsewhere.example/file' }));
  await until('all three are noticed', () => strays.size === 3);
  assert.deepEqual([...strays].sort(), ['http://elsewhere.example/file', 'https://elsewhere.example/page', 'https://script.google.com/worker']);
});
