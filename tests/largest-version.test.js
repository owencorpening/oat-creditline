const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const IAL = require('../extension/capture.js');

const bgSrc = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');

// The whole way from a page to the address saved: scrapePage in the page, then
// buildCapture. jsdom has no currentSrc, so the image being shown gets one.
async function saved(html, pageUrl, clicked) {
  const start = bgSrc.indexOf('function scrapePage(');
  const fn = bgSrc.slice(start, bgSrc.indexOf('\n}\n', start) + 2);
  const { window } = new JSDOM(html, { url: pageUrl, runScripts: 'outside-only' });
  window.fetch = () => Promise.reject(new Error('offline'));
  const img = window.document.querySelector('[data-shown]');
  if (img) Object.defineProperty(img, 'currentSrc', { value: clicked });
  const page = await window.eval('(' + fn + ')')(clicked);
  return IAL.buildCapture(page, clicked);
}
const PAGE = 'https://news.example/story';
const src = async (html, clicked, url = PAGE) => (await saved(html, url, clicked)).imageSrc;

describe('parseSrcset', () => {
  test('widths, densities, commas inside addresses, and no size', () => {
    expect(IAL.parseSrcset('a.jpg?auto=compress,format 400w, b.jpg 800w')).toEqual([
      { url: 'a.jpg?auto=compress,format', kind: 'w', size: 400 }, { url: 'b.jpg', kind: 'w', size: 800 }]);
    expect(IAL.parseSrcset('a.jpg, b.jpg 1.5x,\n c.jpg 2x')).toEqual([
      { url: 'a.jpg', kind: 'x', size: 1 }, { url: 'b.jpg', kind: 'x', size: 1.5 }, { url: 'c.jpg', kind: 'x', size: 2 }]);
    expect(IAL.parseSrcset('a.jpg huge, b.jpg 2x')).toEqual([{ url: 'b.jpg', kind: 'x', size: 2 }]);
    expect(IAL.parseSrcset('')).toEqual([]);
    expect(IAL.parseSrcset(null)).toEqual([]);
  });
});

describe('the largest version of the clicked image', () => {
  test('srcset by width', async () => {
    const html = '<img data-shown src="/s.jpg" srcset="/m.jpg 800w, /l.jpg 2000w, /s.jpg 400w">';
    expect(await src(html, 'https://news.example/m.jpg')).toBe('https://news.example/l.jpg');
    expect((await saved(html, PAGE, 'https://news.example/m.jpg')).shownSrc).toBe('https://news.example/m.jpg');
  });

  test('srcset by density, where src is the 1x version', async () => {
    const html = '<img data-shown src="/1.jpg" srcset="/15.jpg 1.5x, /2.jpg 2x">';
    expect(await src(html, 'https://news.example/1.jpg')).toBe('https://news.example/2.jpg');
  });

  test('already the largest: nothing changes', async () => {
    const cap = await saved('<img data-shown src="/s.jpg" srcset="/s.jpg 400w, /l.jpg 2000w">', PAGE, 'https://news.example/l.jpg');
    expect(cap.imageSrc).toBe('https://news.example/l.jpg');
    expect(cap).not.toHaveProperty('shownSrc');
  });

  test('<picture>: other formats of the same picture count, AVIF isn\'t switched to', async () => {
    const html = `<picture><source type="image/avif" srcset="/a.avif 3000w"><source type="image/webp" srcset="/a.webp 800w, /b.webp 1600w">
      <img data-shown src="/a.jpg" srcset="/a.jpg 800w, /b.jpg 1200w"></picture>`;
    expect(await src(html, 'https://news.example/a.webp')).toBe('https://news.example/b.webp');
  });

  test('<picture>: a source for another screen can be another picture, so it\'s left alone', async () => {
    const html = `<picture><source media="(max-width: 600px)" srcset="/crop.jpg 3000w">
      <img data-shown src="/wide.jpg" srcset="/wide.jpg 800w, /wide2.jpg 1600w"></picture>`;
    expect(await src(html, 'https://news.example/wide.jpg')).toBe('https://news.example/wide2.jpg');
    expect(await src(html, 'https://news.example/crop.jpg')).toBe('https://news.example/crop.jpg');
  });

  test.each([
    ['the shown copy isn\'t in the srcset', '<img data-shown src="/s.jpg" srcset="/l.jpg 2000w">', 'https://news.example/s.jpg'],
    ['no srcset', '<img data-shown src="/s.jpg">', 'https://news.example/s.jpg'],
    ['the image isn\'t on the page', '<img src="/x.jpg" srcset="/x.jpg 400w, /y.jpg 800w">', 'https://news.example/z.jpg'],
    ['widths and densities can\'t be compared', '<picture><source srcset="/big.webp 3000w"><img data-shown src="/s.jpg" srcset="/s.jpg 1x"></picture>', 'https://news.example/s.jpg'],
    ['the larger one isn\'t a web address', '<img data-shown src="/s.jpg" srcset="/s.jpg 400w, data:image/png;base64,AAAA 900w">', 'https://news.example/s.jpg'],
  ])('unsure, so the shown copy stays: %s', async (_, html, clicked) => {
    const cap = await saved(html, PAGE, clicked);
    expect(cap.imageSrc).toBe(clicked);
    expect(cap).not.toHaveProperty('shownSrc');
  });

  test('another image\'s sizes are never used', async () => {
    const html = '<img src="/other.jpg" srcset="/other.jpg 400w, /other-l.jpg 4000w"><img data-shown src="/s.jpg" srcset="/s.jpg 400w, /l.jpg 800w">';
    expect(await src(html, 'https://news.example/s.jpg')).toBe('https://news.example/l.jpg');
  });
});

// Markup from commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg, read signed out on 2026-12-24.
describe('a Wikimedia Commons file page', () => {
  const COMMONS = fs.readFileSync(path.join(__dirname, 'fixtures', 'commons-file.html'), 'utf8');
  const URL_ = 'https://commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg';
  const Q = '?utm_source=commons.wikimedia.org&utm_campaign=index&utm_content=';
  const THUMB = `https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3f/Fronalpstock_big.jpg/960px-Fronalpstock_big.jpg${Q}thumbnail&_=20100826202544`;
  const ORIGINAL = `https://upload.wikimedia.org/wikipedia/commons/3/3f/Fronalpstock_big.jpg${Q}original`;

  test('saves the original the page links to', async () => {
    expect(await src(COMMONS, THUMB, URL_)).toBe(ORIGINAL);
    expect(IAL.getExt(ORIGINAL)).toBe('.jpg');
  });

  test('the toolbar button does the same', async () => {
    expect((await saved(COMMONS, URL_, '')).imageSrc).toBe(ORIGINAL);
  });

  test('another image on that page is not swapped for the original', async () => {
    const other = THUMB.replace(/Fronalpstock_big/g, 'Somewhere_else');
    expect(await src(COMMONS + `<img data-shown src="${other.replace(/&/g, '&amp;')}">`, other, URL_)).toBe(other);
  });

  test('a TIFF original: the largest preview instead', async () => {
    const tiff = COMMONS.replace(/\/3\/3f\/Fronalpstock_big\.jpg/g, '/3/3f/Fronalpstock_big.tif');
    const shown = THUMB.replace('/3/3f/Fronalpstock_big.jpg', '/3/3f/Fronalpstock_big.tif');
    expect(await src(tiff, shown, URL_)).toBe(shown.replace('960px', '1920px'));
  });

  test('on other sites a link like it is ignored', async () => {
    expect(await src(COMMONS, THUMB, 'https://mirror.example/File:X')).toBe(THUMB.replace('960px', '1920px'));
  });
});

// Built by hand: the three sites refused an automated visit (403) on 2026-12-24,
// so these are the structure CreditLine expects, not markup copied from them.
describe('stock grids (hand-built markup)', () => {
  const card = (href, img) => `<figure><a href="/@ann">Ann Lee</a><a href="${href}">${img}</a></figure>`;
  test('Unsplash', async () => {
    const u = w => `https://images.unsplash.com/photo-1?auto=format&fit=crop&w=${w}`;
    const img = `<img data-shown alt="a" src="${u(1000)}" srcset="${u(300)} 300w, ${u(1000)} 1000w, ${u(2000)} 2000w">`;
    const cap = await saved(card('/photos/a-1', img) + card('/photos/b-2', img.replace(/photo-1/g, 'photo-2').replace(/2000/g, '4000').replace('data-shown', '')), 'https://unsplash.com/s/photos/a', u(300));
    expect(cap.imageSrc).toBe(u(2000));
    expect(cap.url).toBe('https://unsplash.com/photos/a-1');
    expect(cap.photographer).toBe('Ann Lee');
  });

  test('Unsplash+ keeps the shown copy', async () => {
    const u = w => `https://plus.unsplash.com/premium_photo-1?w=${w}`;
    expect(await src(card('/photos/a-1', `<img data-shown alt="a" src="${u(300)}" srcset="${u(300)} 300w, ${u(2000)} 2000w">`), u(300), 'https://unsplash.com/s/photos/a')).toBe(u(300));
  });

  test('Pexels, whose addresses hold commas', async () => {
    const u = w => `https://images.pexels.com/photos/1/pexels-photo-1.jpeg?auto=compress,format&w=${w}`;
    expect(await src(card('/photo/a-1/', `<img data-shown alt="a" src="${u(500)}" srcset="${u(300)} 300w, ${u(500)} 500w, ${u(800)} 800w">`), u(500), 'https://www.pexels.com/search/a/')).toBe(u(800));
  });

  test('Pixabay, by density', async () => {
    const u = s => `https://cdn.pixabay.com/photo/2020/01/01/00/00/a-1_${s}.jpg`;
    expect(await src(card('/photos/a-1/', `<img data-shown alt="a" src="${u('_340')}" srcset="${u('_340')} 1x, ${u('_640')} 2x">`), u('_340'), 'https://pixabay.com/photos/search/a/')).toBe(u('_640'));
  });
});
