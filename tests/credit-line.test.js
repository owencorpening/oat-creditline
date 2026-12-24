const { JSDOM } = require('jsdom');
const IAL = require('../extension/capture.js');

const stock = (site, extra) => ({
  title: 'Harbor at dusk', url: `https://${site}/photos/harbor-1`, photographer: 'Ann Lee', creatorUrl: '', licenseUrl: '',
  license: IAL.detectLicense(`https://${site}/`), ...extra,
});
const CC = {
  title: 'Belle Tout', url: 'https://museum.example/b', photographer: 'Kim Lee', creatorUrl: '',
  license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};
const all = cap => ['text', 'markdown', 'html'].map(f => IAL.creditLine(cap, f));

describe('creditLine', () => {
  test.each([['unsplash.com', 'Unsplash'], ['www.pexels.com', 'Pexels'], ['pixabay.com', 'Pixabay']])('%s: Photo by NAME on SITE', (host, name) => {
    const url = `https://${host}/photos/harbor-1`;
    expect(all(stock(host))).toEqual([
      `Photo by Ann Lee on ${name} (${url})`, `Photo by Ann Lee on [${name}](${url})`, `Photo by Ann Lee on <a href="${url}">${name}</a>`,
    ]);
  });

  test('the photographer\'s profile is linked, except in plain text', () => {
    const cap = stock('unsplash.com', { creatorUrl: 'https://unsplash.com/@ann' });
    expect(IAL.creditLine(cap, 'markdown')).toBe('Photo by [Ann Lee](https://unsplash.com/@ann) on [Unsplash](https://unsplash.com/photos/harbor-1)');
    expect(IAL.creditLine(cap, 'text')).not.toContain('@ann');
  });

  test('CC BY: title, creator, source link, and the license with its link', () => {
    expect(all(CC)).toEqual([
      'Belle Tout (https://museum.example/b) by Kim Lee, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)',
      '[Belle Tout](https://museum.example/b) by Kim Lee, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)',
      '<a href="https://museum.example/b">Belle Tout</a> by Kim Lee, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
    ]);
  });

  test('CC0, and a license typed without its link', () => {
    expect(IAL.creditLine({ ...CC, license: 'CC0 1.0', licenseUrl: '' }, 'markdown')).toMatch(/, \[CC0 1\.0\]\(https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/\)$/);
    expect(IAL.creditLine({ ...CC, license: 'CC BY-SA 2.0', licenseUrl: '' }, 'text')).toMatch(/, CC BY-SA 2\.0 \(https:\/\/creativecommons\.org\/licenses\/by-sa\/2\.0\/\)$/);
    expect(IAL.creditLine({ ...CC, license: 'Used with permission', licenseUrl: '' }, 'text')).toMatch(/ by Kim Lee, Used with permission$/);
  });

  test.each(['', 'UNKNOWN', undefined])('no creator (%p): left out', photographer => {
    expect(IAL.creditLine(stock('unsplash.com', { photographer }), 'text')).toBe('Photo from Unsplash (https://unsplash.com/photos/harbor-1)');
    all({ ...CC, photographer }).forEach(s => expect(s).not.toMatch(/UNKNOWN|undefined| by /));
  });

  test('an unknown license is never claimed', () => {
    ['MANUAL CHECK REQUIRED', ''].forEach(license =>
      expect(IAL.creditLine({ ...CC, license, licenseUrl: '' }, 'text')).toBe('Belle Tout (https://museum.example/b) by Kim Lee'));
  });

  test('Unsplash+: never the free Unsplash License', () => {
    all(stock('unsplash.com', { imageSrc: 'https://plus.unsplash.com/premium_photo-1' })).forEach(s => expect(s).not.toMatch(/license/i));
    expect(IAL.creditLine(stock('unsplash.com', { license: 'Unsplash+ License' }), 'text')).toMatch(/, Unsplash\+ License$/);
  });

  test('a Wikimedia Commons page title becomes the picture\'s title', () => {
    expect(IAL.creditLine({ ...CC, title: 'File:Harbor at dusk.jpg - Wikimedia Commons' }, 'text')).toMatch(/^Harbor at dusk \(/);
    expect(IAL.creditLine({ ...CC, title: '' }, 'text')).toMatch(/^Image \(/);
  });

  test('page text can\'t break out of the HTML or the Markdown', () => {
    const cap = { ...CC, title: '</a><img src=x onerror="alert(1)">\n](javascript:alert(1)) *b*', photographer: '<script>x</script> [y](z)', license: '"><b>L</b>',
      licenseUrl: 'javascript:alert(1)', creatorUrl: 'data:text/html,x', url: 'https://museum.example/a_(b)"><i>' };
    const doc = new JSDOM(IAL.creditLine(cap, 'html')).window.document;
    expect([...doc.body.querySelectorAll('*')].map(e => e.tagName)).toEqual(['A']);
    expect(doc.querySelector('a').protocol).toBe('https:');
    expect(doc.body.textContent).toContain('<script>x</script> [y](z)');
    const md = IAL.creditLine(cap, 'markdown');
    expect(md).toBe('[\\</a\\>\\<img src=x onerror="alert(1)"\\> \\](javascript:alert(1)) \\*b\\*](https://museum.example/a_%28b%29%22%3E%3Ci%3E)' +
      ' by \\<script\\>x\\</script\\> \\[y\\](z), "\\>\\<b\\>L\\</b\\>');
  });

  test('what is copied: rich text carries plain text too', () => {
    expect(IAL.creditToCopy(CC, 'rich')).toEqual({ text: IAL.creditLine(CC, 'text'), html: IAL.creditLine(CC, 'html') });
    expect(IAL.creditToCopy(CC, 'html')).toEqual({ text: IAL.creditLine(CC, 'html'), html: '' });
    expect(IAL.creditToCopy(CC, undefined).html).not.toBe('');
  });
});
