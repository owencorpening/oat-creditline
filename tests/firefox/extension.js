// The Firefox package in a real, headless Firefox: npm run test:firefox. See browser.js for how it stays on this
// computer. Unlike the Chromium tests it uses the browser's own right-click menu.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, afterEach, before, test } = require('node:test');
const IALEmbed = require('../../extension/embed');
const { open, until, ID, IDLE_MS, version } = require('./browser');

let firefox;
const images = {};
const check = (name, run) => test(name, { timeout: 60000 }, run);
const WAVE = 'https://images.unsplash.com/photo-1?w=800';
const PHOTO = 'https://unsplash.com/photos/blue-wave';
const page = (title, body, head = '') => ({ type: 'text/html; charset=utf-8', body: `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}</body></html>` });

before(async () => {
  firefox = await open();
  console.log(`Firefox ${firefox.version}`);
  const put = (address, file) => firefox.web.files.set(address.replace('https://', ''), file);
  put('https://draw.example/', page('Draw', ''));
  const tab = await firefox.visit('https://draw.example/');
  for (const [name, type, width] of [['wave', 'image/jpeg', 400], ['small', 'image/jpeg', 200], ['large', 'image/jpeg', 800], ['chart', 'image/png', 260]]) {
    const body = await firefox.run(tab, async (type, width) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = width / 2;
      const g = c.getContext('2d'), fill = g.createLinearGradient(0, 0, width, 0);
      fill.addColorStop(0, `hsl(${width} 80% 40%)`);
      fill.addColorStop(1, `hsl(${width + 90} 80% 70%)`);
      g.fillStyle = fill;
      g.fillRect(0, 0, width, width / 2);
      const blob = await new Promise(done => c.toBlob(done, type, 0.9));
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    }, type, width);
    images[name] = { type, body: Buffer.from(body, 'base64') };
  }
  await firefox.send('browsingContext.close', { context: tab });
  put(PHOTO, page('Blue wave', `<a href="/@ann">Ann Lee</a><br><img id="wave" alt="Blue wave" src="${WAVE}">`,
    '<meta property="og:title" content="Photo by Ann Lee on Unsplash">'));
  put('https://unsplash.com/s/photos/boats', page('Boats', `<figure><a href="/photos/boat"><img id="boat" alt="Boat"
    src="https://images.unsplash.com/photo-2?w=200" srcset="https://images.unsplash.com/photo-2?w=200 200w, https://images.unsplash.com/photo-2?w=2000 2000w" sizes="200px"></a>
    <a href="/@bo">Bo Chen</a></figure>`));
  put('https://photos.example/chart', page('A chart', '<p id="words">Words</p><img id="chart" src="https://photos.example/chart.png">'));
  put('https://photos.example/words', page('Words', '<p>Only words here.</p>'));
  put(WAVE, images.wave);
  put('https://images.unsplash.com/photo-2?w=200', images.small);
  put('https://images.unsplash.com/photo-2?w=2000', images.large);
  put('https://photos.example/chart.png', images.chart);
}, { timeout: 90000 });

after(() => firefox && firefox.close());

const toastText = tab => firefox.run(tab, () => (document.querySelector('#ial-toast') || { innerText: '' }).innerText);
const toast = async (tab, words) => {
  await until(`the message says "${words}"`, async () => {
    const text = await toastText(tab);
    if (!text.includes(words)) throw new Error(text || 'no message');
    return true;
  });
  return toastText(tab);
};
const arrives = end => until(`a file that ends in ${end}`, () => {
  const names = firefox.saved();
  return !names.some(n => n.endsWith('.part')) && names.find(n => n.endsWith(end) && firefox.read(n).length > 0);
});
const json = name => JSON.parse(firefox.read(name).toString('utf8'));
// The form is closed off from the page, but the cursor is in it, so the keyboard reaches it.
const formOpens = tab => until('the form opens', () => firefox.run(tab, () => !!document.querySelector('#ial-review')));
const ENTER = '\uE007';

// Every test starts with no saved files, no list and no settings.
afterEach(async () => {
  if (!firefox) return;
  const own = await firefox.extensionPage('options.html');
  await firefox.run(own, async () => { await browser.storage.local.clear(); await browser.permissions.remove({ origins: ['https://*/*'] }); });
  const { contexts } = await firefox.send('browsingContext.getTree');
  for (const { context } of contexts.slice(1)) await firefox.send('browsingContext.close', { context });
  for (const name of firefox.saved()) fs.rmSync(path.join(firefox.downloads, name));
});

check('it installs with the ID in its manifest', async () => assert.equal(firefox.extension, ID));

check('right-click, Log this image: the image and its record are saved, the credit is copied, and it is in the credits list', async () => {
  const tab = await firefox.visit(PHOTO);
  await firefox.rightClick(tab, '#wave', 'Log this image');
  assert.match(await toast(tab, 'Saved to Downloads/CreditLine'), /Photographer: Ann Lee/);
  const image = await arrives('.jpg');
  const record = await arrives('.json');
  assert.match(image, /^CreditLine\/blueWave-[0-9a-f]{6}\.jpg$/);
  assert.equal(record, image.replace('.jpg', '.json'));
  assert.ok(firefox.read(image).equals(images.wave.body), 'the image is the one on the page');
  const { capturedAt, ...rest } = json(record);
  assert.ok(Math.abs(Date.now() - new Date(capturedAt)) < 60000);
  assert.deepEqual(rest, { license: 'unsplash', title: 'Blue wave', creator: 'Ann Lee', creatorUrl: 'https://unsplash.com/@ann',
    sourceUrl: PHOTO, imageUrl: WAVE, capturedWith: `CreditLine ${version}` });

  await firefox.press(tab, '#ial-toast button');
  await toast(tab, 'Credit copied');
  const { text, html } = await firefox.clipboard();
  assert.equal(text, `Photo by Ann Lee on Unsplash (${PHOTO})`);
  assert.match(html, /Photo by <a href="https:\/\/unsplash\.com\/@ann"[^>]*>Ann Lee<\/a> on <a [^>]*>Unsplash<\/a>/);

  const list = await firefox.extensionPage('credits.html');
  const row = await until('the image is in the list', () => firefox.run(list, () => { const cell = document.querySelector('#list td'); return cell && cell.parentElement.innerText; }));
  assert.match(row, /Blue wave/);
  assert.match(row, /Ann Lee/);

  // Again: both files are replaced, not copied as "(1)".
  await firefox.rightClick(tab, '#wave', 'Log this image');
  await until('the record is newer', () => json(record).capturedAt > capturedAt);
  assert.deepEqual(firefox.saved(), [image, record]);
});

check('the toolbar button saves the page\'s image', async () => {
  const tab = await firefox.visit(PHOTO);
  await firefox.toolbar(tab);
  await toast(tab, 'Saved to Downloads/CreditLine');
  assert.ok(firefox.read(await arrives('.jpg')).equals(images.wave.body));
  assert.equal(json(await arrives('.json')).creator, 'Ann Lee');
});

check('a right-click in a grid saves the larger version', async () => {
  const tab = await firefox.visit('https://unsplash.com/s/photos/boats');
  await firefox.rightClick(tab, '#boat', 'Log this image');
  await toast(tab, 'Photographer: Bo Chen');
  assert.ok(firefox.read(await arrives('.jpg')).equals(images.large.body), 'the larger file');
});

check('a larger version that isn\'t there: the one on the page is saved', async () => {
  const { files } = firefox.web;
  files.set('images.unsplash.com/photo-2?w=2000', { type: 'text/html', body: 'gone', status: 500 });
  try {
    const tab = await firefox.visit('https://unsplash.com/s/photos/boats');
    await firefox.rightClick(tab, '#boat', 'Log this image');
    await toast(tab, 'so this is the size on the page');
    assert.ok(firefox.read(await arrives('.jpg')).equals(images.small.body));
    await arrives('.json');
    assert.equal(firefox.saved().length, 2);
  } finally { files.set('images.unsplash.com/photo-2?w=2000', images.large); }
});

check('the form can stay open longer than Firefox keeps an idle background page', async () => {
  const tab = await firefox.visit('https://photos.example/chart');
  await firefox.rightClick(tab, '#words', "Log this page's image");
  await formOpens(tab);
  await new Promise(done => setTimeout(done, IDLE_MS + 5000));
  await firefox.type(tab, 'CC0' + ENTER);
  await toast(tab, 'Saved to Downloads/CreditLine');
  assert.ok(firefox.read(await arrives('.png')).equals(images.chart.body));
  assert.match(JSON.stringify(json(await arrives('.json'))), /cc0/i);
});

check('after the background page has closed, the menu still works', async () => {
  const tab = await firefox.visit(PHOTO);
  await firefox.inFirefox(id => WebExtensionPolicy.getByID(id).extension.terminateBackground(), ID);
  assert.equal(await firefox.background(), 'stopped');
  await firefox.rightClick(tab, '#wave', 'Log this image');
  await toast(tab, 'Saved to Downloads/CreditLine');
  await arrives('.json');
});

check('a page without an image says so', async () => {
  const tab = await firefox.visit('https://photos.example/words');
  await firefox.toolbar(tab);
  await toast(tab, 'No image found');
  assert.deepEqual(firefox.saved(), []);
});

check('settings: a new folder, and the credit written into the JPEG and the PNG', async () => {
  const options = await firefox.extensionPage('options.html');
  await firefox.run(options, () => { document.querySelector('#folder').value = 'Pictures'; });
  await firefox.pressOwn(options, '#embedCredit');
  await firefox.pressOwn(options, '#save');
  await until('it is saved', () => firefox.run(options, () => document.querySelector('#status').textContent === 'Saved.'));
  assert.equal(await firefox.run(options, async () => (await browser.storage.local.get('embedCredit')).embedCredit), true);

  const photo = await firefox.visit(PHOTO);
  await firefox.rightClick(photo, '#wave', 'Log this image');
  await toast(photo, 'Credit written into the file');
  const jpeg = firefox.read(await arrives('.jpg'));
  assert.match(firefox.saved()[0], /^Pictures\//);
  assert.ok(jpeg.length > images.wave.body.length && jpeg.includes('Ann Lee'));
  assert.equal(IALEmbed.imageKind(new Uint8Array(jpeg)), 'jpeg');

  const chart = await firefox.visit('https://photos.example/chart');
  await firefox.rightClick(chart, '#chart', 'Log this image');
  await formOpens(chart);
  await firefox.type(chart, 'CC0' + ENTER);
  await toast(chart, 'Credit written into the file');
  const png = firefox.read(await arrives('.png'));
  assert.ok(png.length > images.chart.body.length && png.includes('photos.example/chart'));
});

check('the credits list: the CSV, the signed list and one record are saved', async () => {
  const tab = await firefox.visit(PHOTO);
  await firefox.rightClick(tab, '#wave', 'Log this image');
  await toast(tab, 'Saved to Downloads/CreditLine');
  const record = await arrives('.json');
  const list = await firefox.extensionPage('credits.html');
  await until('the list is there', () => firefox.run(list, () => !!document.querySelector('#list td')));
  await firefox.pressOwn(list, '#list button[aria-label^="Copy credit of"]');
  await until('its credit is copied', () => firefox.run(list, () => document.querySelector('#note').textContent.startsWith('Credit copied')));
  assert.match((await firefox.clipboard()).html, /Ann Lee<\/a>/);
  await firefox.pressOwn(list, '#export');
  assert.match(firefox.read(await arrives('.csv')).toString('utf8'), /Ann Lee/);
  await firefox.pressOwn(list, '#export-signed');
  const signed = await until('the signed list', async () => {
    const name = firefox.saved().find(n => n.endsWith('.json') && n !== record && firefox.read(n).length);
    if (!name) throw new Error('the page says: ' + await firefox.run(list, () => document.querySelector('#note').textContent));
    return name;
  });
  assert.match(firefox.read(signed).toString('utf8'), /signature/i);
});

check('Credits list and current article, in the toolbar button\'s own menu, opens the list', async () => {
  await firefox.visit(PHOTO);
  await firefox.buttonMenu('Credits list and current article');
  await until('the list opens', async () => (await firefox.send('browsingContext.getTree')).contexts.some(c => /^moz-extension:.*\/credits\.html$/.test(c.url)));
  assert.deepEqual(firefox.saved(), [], 'the click on the menu saved nothing');
});

check('"Always ask you where to save files": the files are saved without a question', async () => {
  await firefox.setting('browser.download.useDownloadDir', false);
  try {
    const tab = await firefox.visit(PHOTO);
    await firefox.rightClick(tab, '#wave', 'Log this image');
    await toast(tab, 'Saved to Downloads/CreditLine');
    assert.match(await arrives('.jpg'), /^CreditLine\//);
    await arrives('.json');
    // The larger version is downloaded another way.
    const grid = await firefox.visit('https://unsplash.com/s/photos/boats');
    await firefox.rightClick(grid, '#boat', 'Log this image');
    await toast(grid, 'Photographer: Bo Chen');
    await until('all four files', () => firefox.saved().length === 4);
  } finally { await firefox.setting('browser.download.useDownloadDir', true); }
});

// An Unsplash page with one image, whose credit needs no checking.
async function showing(name, file) {
  const src = `https://images.unsplash.com/${name}`;
  firefox.web.files.set(src.replace('https://', ''), file);
  firefox.web.files.set(`unsplash.com/photos/${name}`, page('Photo', `<a href="/@ann">Ann Lee</a><br><img id="it" width="200" alt="${name}" src="${src}">`,
    '<meta property="og:title" content="Photo by Ann Lee on Unsplash">'));
  return firefox.visit(`https://unsplash.com/photos/${name}`);
}
async function writeCredits() {
  const options = await firefox.extensionPage('options.html');
  await firefox.pressOwn(options, '#embedCredit');
  await firefox.pressOwn(options, '#save');
  await until('it is saved', () => firefox.run(options, () => document.querySelector('#status').textContent === 'Saved.'));
}
const fixture = name => fs.readFileSync(path.join(__dirname, '../fixtures', name));
// A JPEG of this many bytes: comments are added before its picture.
function jpegOf(size) {
  const { body } = images.wave, parts = [body.subarray(0, 2)];
  for (let left = size - body.length; left > 0;) {
    const n = left > 65537 ? Math.min(65537, left - 4) : left; // the last one needs 4 bytes at least
    const comment = Buffer.alloc(n, 0x20);
    comment.writeUInt16BE(0xfffe, 0);
    comment.writeUInt16BE(n - 2, 2);
    parts.push(comment);
    left -= n;
  }
  return Buffer.concat([...parts, body.subarray(2)]);
}
const MB = 1024 * 1024;

check('an image over 10 MB is saved as it is, and just under it the credit is written into it', async () => {
  await writeCredits();
  const big = jpegOf(11 * MB), nearly = jpegOf(10 * MB - 5000);
  const tab = await showing('big.jpg', { type: 'image/jpeg', body: big });
  await firefox.rightClick(tab, '#it', 'Log this image');
  await toast(tab, 'the file is over 10 MB');
  await until('the whole file', async () => firefox.read(await arrives('.jpg')).equals(big));
  const first = await arrives('.jpg');

  const other = await showing('nearly.jpg', { type: 'image/jpeg', body: nearly });
  await firefox.rightClick(other, '#it', 'Log this image');
  await toast(other, 'Credit written into the file');
  const name = await until('the second file', () => firefox.saved().find(n => n.endsWith('.jpg') && n !== first));
  await until('the whole file', () => firefox.read(name).length > nearly.length);
  const saved = firefox.read(name);
  assert.ok(saved.includes('Ann Lee'));
  assert.ok(saved.subarray(-images.wave.body.length + 1000).equals(nearly.subarray(-images.wave.body.length + 1000)), 'the picture is unchanged');
});

for (const kind of ['lossy', 'animated']) check(`WebP (${kind}): saved with the credit in it, and Firefox still shows it`, async () => {
  await writeCredits();
  const was = fixture(`${kind}.webp`);
  const tab = await showing(`${kind}.webp`, { type: 'image/webp', body: was });
  await firefox.rightClick(tab, '#it', 'Log this image');
  await toast(tab, 'Credit written into the file');
  const saved = firefox.read(await arrives('.webp'));
  assert.ok(saved.length > was.length && saved.includes('Ann Lee'));
  assert.equal(json(await arrives('.json')).creator, 'Ann Lee');
  // The pixels of the first picture, and how many pictures there are.
  const look = bytes => firefox.run(tab, async data => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    c.drawImage(bitmap, 0, 0);
    const { data: pixels } = c.getImageData(0, 0, bitmap.width, bitmap.height);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
    return [bitmap.width, bitmap.height, [...hash].join()];
  }, bytes.toString('base64'));
  assert.deepEqual(await look(saved), await look(was));
  const frames = b => b.toString('latin1').split('ANMF').length;
  assert.equal(frames(saved), frames(was));
});

check('GIF: saved as it is, and the message says why there is no credit in it', async () => {
  await writeCredits();
  const gif = Buffer.from('R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAkQBADs=', 'base64');
  const tab = await showing('dot.gif', { type: 'image/gif', body: gif });
  await firefox.rightClick(tab, '#it', 'Log this image');
  await toast(tab, 'GIF files are saved as they are');
  assert.ok(firefox.read(await arrives('.gif')).equals(gif));
  assert.equal(json(await arrives('.json')).creator, 'Ann Lee');
});

check('private windows: not there until it is allowed, and then it works', async () => {
  const shut = await firefox.privateWindow(PHOTO);
  await firefox.press(shut.tab, '#wave', 2);
  const shown = await firefox.offers('contentAreaContextMenu', shut.within);
  assert.ok(shown.length > 3 && !shown.includes('Log this image'), shown.join(', '));
  await shut.close();

  await firefox.allowPrivate(true);
  try {
    const open = await firefox.privateWindow(PHOTO);
    await firefox.rightClick(open.tab, '#wave', 'Log this image', open.within);
    await toast(open.tab, 'Saved to Downloads/CreditLine');
    assert.ok(firefox.read(await arrives('.jpg')).equals(images.wave.body));
    assert.equal(json(await arrives('.json')).creator, 'Ann Lee');
    await open.close();
    const list = await firefox.extensionPage('credits.html');
    await until('it is in the list', () => firefox.run(list, () => /Blue wave/.test((document.querySelector('#list td') || { parentElement: { innerText: '' } }).parentElement.innerText)));
  } finally { await firefox.allowPrivate(false); }
});

check('nothing was asked for that isn\'t part of the test', async () => assert.deepEqual(firefox.strays(), []));
