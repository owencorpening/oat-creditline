const fs = require('fs');
const { JSDOM } = require('jsdom');
const path = require('path');
const IAL = require('../extension/capture');

// Pull readPageCredit out of scrapePage, as photographer.test.js does for findPhotographer.
const src = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');
const start = src.indexOf('function readPageCredit');
const readPageCredit = new Function(src.slice(start, src.indexOf('\n  }\n', start) + 4) + '; return readPageCredit;')();

const page = (head, body = '') =>
  new JSDOM(`<html><head>${head}</head><body>${body}</body></html>`, { url: 'https://example.org/page' }).window.document;

describe('readPageCredit', () => {
  test('Wikimedia Commons: the license box and the Author row', () => {
    const doc = page('', `<table><tr><td id="fileinfotpl_aut">Author</td><td>Kim <a href="#">Lee</a></td></tr></table>
      <div class="licensetpl" style="display:none"><span class="licensetpl_link">https://creativecommons.org/licenses/by-sa/4.0</span>
      <span class="licensetpl_short">CC BY-SA 4.0</span><span class="licensetpl_attr">Kim Lee</span></div>`);
    expect(readPageCredit(doc)).toEqual({ licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', licenseText: 'CC BY-SA 4.0', creator: 'Kim Lee', how: 'the Wikimedia Commons license box' });
  });

  test('schema.org JSON-LD: an ImageObject’s license and creator, inside @graph', () => {
    const ld = { '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebPage', license: 'https://example.org/site-terms' },
      { '@type': 'ImageObject', license: 'https://creativecommons.org/publicdomain/zero/1.0/', creator: { '@type': 'Person', name: 'Ana Ruiz' } },
    ] };
    expect(readPageCredit(page(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`))).toEqual({
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', licenseText: '', creator: 'Ana Ruiz', how: 'the page’s schema.org data',
    });
  });

  test('schema.org markup', () => {
    const doc = page('', `<div itemscope itemtype="https://schema.org/ImageObject"><a itemprop="license" href="https://creativecommons.org/licenses/by/2.0/">CC BY</a>
      <span itemprop="creator" itemscope><span itemprop="name">Bo Chen</span></span></div>`);
    expect(readPageCredit(doc)).toMatchObject({ licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', creator: 'Bo Chen', how: 'the page’s schema.org markup' });
  });

  test('a CC link in a license block, with Flickr’s owner name', () => {
    const doc = page('', `<a class="owner-name" href="/photos/x">Dee Park</a>
      <div class="photo-license-info"><a href="https://creativecommons.org/licenses/by-nc/2.0/">Some rights reserved</a></div>`);
    expect(readPageCredit(doc)).toEqual({ licenseUrl: 'https://creativecommons.org/licenses/by-nc/2.0/', licenseText: 'Some rights reserved', creator: 'Dee Park', how: 'the license link on the page' });
  });

  test('rel="license", saying where it came from', () => {
    const doc = page('<meta name="author" content="Eli Fox">', '<a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>');
    expect(readPageCredit(doc)).toEqual({ licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', licenseText: '', creator: 'Eli Fox', how: 'the page’s rel="license" link' });
  });

  test('skips license links in the head and the footer: they are the site text’s license (Wikipedia)', () => {
    const doc = page('<link rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/deed.en">', `<figure><img src="a.jpg"></figure>
      <div id="footer"><ul><li id="footer-info-copyright">Text is available under the
      <a rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/deed.en">CC BY-SA 4.0</a></li></ul></div>
      <footer><div class="license"><a href="https://creativecommons.org/licenses/by/4.0/">CC BY</a></div></footer>`);
    expect(readPageCredit(doc)).toEqual({ licenseUrl: '', licenseText: '', creator: '', how: '' });
  });

  test('Dublin Core tags', () => {
    const doc = page('<meta name="DC.rights" content="Public domain"><meta name="DC.creator" content="City Archive">');
    expect(readPageCredit(doc)).toEqual({ licenseUrl: '', licenseText: 'Public domain', creator: 'City Archive', how: 'the page’s Dublin Core tags' });
  });

  test('a page that says nothing', () => {
    expect(readPageCredit(page('<title>News</title>', '<p>Words</p>'))).toEqual({ licenseUrl: '', licenseText: '', creator: '', how: '' });
  });
});

describe('license names and choice', () => {
  test('names Creative Commons licenses from their links', () => {
    expect(IAL.ccLicenseName('https://creativecommons.org/licenses/by-sa/4.0/')).toBe('CC BY-SA 4.0');
    expect(IAL.ccLicenseName('http://creativecommons.org/licenses/by-nc-nd/2.0/deed.en')).toBe('CC BY-NC-ND 2.0');
    expect(IAL.ccLicenseName('https://creativecommons.org/publicdomain/zero/1.0/')).toBe('CC0 1.0');
    expect(IAL.ccLicenseName('https://creativecommons.org/publicdomain/mark/1.0/')).toBe('Public Domain Mark 1.0');
    expect(IAL.ccLicenseName('https://example.org/terms')).toBe('');
  });

  test('a stock site’s own license wins; else the page’s; else MANUAL CHECK REQUIRED', () => {
    const credit = { licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', licenseText: '', creator: '', how: 'x' };
    expect(IAL.chooseLicense('https://unsplash.com/photos/a', credit)).toEqual({ license: 'Unsplash License', licenseUrl: '', from: 'site' });
    expect(IAL.chooseLicense('https://museum.example/obj/1', credit)).toEqual({ license: 'CC BY 4.0', licenseUrl: credit.licenseUrl, from: 'x' });
    expect(IAL.chooseLicense('https://museum.example/obj/1', { licenseText: 'Public domain', how: 'y' })).toEqual({ license: 'Public domain', licenseUrl: '', from: 'y' });
    expect(IAL.chooseLicense('https://news.example/a', undefined)).toEqual({ license: 'MANUAL CHECK REQUIRED', licenseUrl: '', from: '' });
  });

  test('a pasted CC link is turned into its name; an emptied license is unknown', () => {
    const cap = { license: 'CC BY 4.0', licenseUrl: 'u', licenseFrom: 'x', photographer: 'A', url: 'p' };
    expect(IAL.applyReview(cap, { photographer: 'A', license: 'https://creativecommons.org/licenses/by-sa/3.0/', url: 'p' }))
      .toMatchObject({ license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/', licenseFrom: 'entered by you' });
    expect(IAL.applyReview(cap, { photographer: '', license: '', url: 'p' }))
      .toMatchObject({ license: 'MANUAL CHECK REQUIRED', licenseUrl: '', licenseFrom: '', photographer: 'UNKNOWN' });
    expect(IAL.applyReview(cap, { photographer: 'A', license: 'CC BY 4.0', url: 'p' })).toEqual(cap);
  });
});
