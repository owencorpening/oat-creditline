// The credits list: article folders, rows, CSV, and the credits page itself.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const IAL = require('../extension/capture');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8');

const FILES = { image: 'CreditLine/One/harbor-a1b2c3.jpg' };
const cap = (over) => ({ title: 'Harbor', photographer: 'Ann', license: 'CC BY 4.0', licenseUrl: '', url: 'https://x.example/p',
  imageSrc: 'https://x.example/i.jpg', ...over });
const row = (over, article = 'One') => IAL.creditRow(cap(over), article, 'CreditLine/One', FILES, new Date('2026-12-24T18:00:00Z'));

describe('an article name as a folder', () => {
  test('becomes one safe folder', () => {
    expect(IAL.articleFolder('Water Part XI')).toBe('Water Part XI');
    expect(IAL.articleFolder("  What's next: CNG or diesel?  ")).toBe('Whats next CNG or diesel');
    expect(IAL.articleFolder('Café/Zürich')).toBe('Cafe Zurich');
    expect(IAL.articleFolder('v1.2 draft...')).toBe('v1.2 draft');
    expect(IAL.articleFolder('CON')).toBe('Article CON');
    expect(IAL.articleFolder('x'.repeat(300))).toHaveLength(80);
  });
  test('can\'t climb out of the CreditLine folder', () => {
    for (const bad of ['../../etc', '..\\..\\x', '/abs', 'a/../../b', '. . /x', '.hidden', 'C:\\x']) {
      const f = IAL.articleFolder(bad);
      expect(f).not.toMatch(/[\\/:]|^\.|\.$/);
      expect(IAL.captureFolder('CreditLine', bad)).toMatch(/^CreditLine\/[A-Za-z0-9][^/]*$/);
    }
  });
  test('nothing usable is refused; none at all means the main folder', () => {
    for (const bad of ['..', '///', '日本', '- _']) expect(IAL.articleFolder(bad)).toBeNull();
    for (const none of ['', '  ', undefined, null]) expect(IAL.captureFolder('My images/credit', none)).toBe('My images/credit');
  });
});

describe('rows', () => {
  test('hold what the page shows; unknown and unsafe values are blank', () => {
    expect(row()).toEqual({ article: 'One', folder: 'CreditLine/One', file: 'harbor-a1b2c3.jpg', title: 'Harbor', creator: 'Ann',
      license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://x.example/p',
      imageUrl: 'https://x.example/i.jpg', savedAt: '2026-12-24T18:00:00.000Z' });
    expect(row({ photographer: 'UNKNOWN', license: 'MANUAL CHECK REQUIRED', url: 'javascript:alert(1)', imageSrc: 'data:image/png;base64,AA', licenseUrl: 'file:///etc' }))
      .toMatchObject({ creator: '', license: '', licenseUrl: '', sourceUrl: '', imageUrl: '' });
  });
  test('one key per image and article', async () => {
    const a = await IAL.rowKey('One', 'https://x/i.jpg');
    expect(await IAL.rowKey('One', 'https://x/i.jpg')).toBe(a);
    expect(await IAL.rowKey('Two', 'https://x/i.jpg')).not.toBe(a);
    expect(await IAL.rowKey('One', 'https://x/j.jpg')).not.toBe(a);
  });
  test('settings aren\'t rows; articles come by name with "no article" last', () => {
    const rows = IAL.rowsFrom({ folder: 'CreditLine', article: 'B', 'credit:/1': row({}, ''), 'credit:B/1': row({}, 'B'), 'credit:A/1': row({}, 'A') });
    expect(rows).toHaveLength(3);
    expect(IAL.byArticle(rows).map(g => g.article)).toEqual(['A', 'B', '']);
  });
});

describe('CSV', () => {
  test('formulas are text', () => {
    for (const f of ['=1+2', '+1', '-1', '@SUM(A1)', ' =1+2', '\t=1', '\r=1', '\n=1', '＝1+2']) {
      expect(IAL.csvCell(f).replace(/^"/, '')).toMatch(/^'/);
    }
    expect(IAL.csvCell('a=b')).toBe('a=b');
  });
  test('quotes, commas and line breaks survive', () => {
    expect(IAL.csvCell('Say "hi", ok\nbye')).toBe('"Say ""hi"", ok\nbye"');
    expect(IAL.csvCell(null)).toBe('');
  });
  test('a header, one line per row, unknown spelled out', () => {
    const lines = IAL.toCsv([row({ title: 'Café', license: 'MANUAL CHECK REQUIRED' })]).split('\r\n');
    expect(lines[0]).toBe('\ufeffArticle,File,Title,Creator,License,License link,Source page,Image address,Saved');
    expect(lines[1]).toBe('One,harbor-a1b2c3.jpg,Café,Ann,unknown,,https://x.example/p,https://x.example/i.jpg,2026-12-24T18:00:00.000Z');
    expect(lines).toHaveLength(3);
  });
});

describe('the credits page', () => {
  async function open(stored, { confirm = true } = {}) {
    const errors = [];
    const dom = new JSDOM(src('credits.html'), { url: 'https://ext.example/credits.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole().on('jsdomError', e => errors.push(e)) });
    const w = dom.window;
    const calls = [];
    w.confirm = (m) => { calls.push(['confirm', m]); return confirm; };
    w.TextEncoder = TextEncoder;
    w.chrome = {
      storage: {
        local: {
          get: async () => ({ ...stored }),
          set: async (o) => { Object.assign(stored, o); },
          remove: async (k) => { [].concat(k).forEach(x => delete stored[x]); },
        },
        onChanged: { addListener() {} },
      },
      get downloads() { throw new Error('the page must not touch downloads'); },
    };
    w.eval(src('capture.js'));
    w.eval(src('credits.js'));
    const settle = () => new Promise(r => setTimeout(r, 10));
    await settle();
    const $ = id => w.document.getElementById(id);
    const fire = (e, type) => { e.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true })); return settle(); };
    return { w, $, stored, calls, errors, fire, text: () => $('list').textContent, trs: () => [...$('list').querySelectorAll('tr:not(:first-child)')] };
  }
  const three = () => ({ 'credit:One/1': row(), 'credit:One/2': row({ license: 'MANUAL CHECK REQUIRED', title: 'Mystery' }), 'credit:/3': row({ title: 'Loose' }, '') });

  test('lists captures by article, with unknown licenses named and filterable', async () => {
    const p = await open(three());
    expect([...p.$('list').querySelectorAll('h2')].map(h => h.textContent)).toEqual(['One', 'No article']);
    expect(p.trs()).toHaveLength(3);
    expect(p.$('list').querySelector('.unknown').textContent).toBe('⚠ Unknown');
    p.$('unknown').checked = true;
    await p.fire(p.$('unknown'), 'change');
    expect(p.trs()).toHaveLength(1);
    expect(p.text()).toMatch(/Mystery/);
  });

  test('page text is never HTML, and only web addresses are links', async () => {
    const evil = { ...row({ title: '<img src=x onerror=alert(1)>', photographer: '<b>x</b>' }), sourceUrl: 'javascript:alert(1)', licenseUrl: 'data:text/html,x' };
    const p = await open({ 'credit:One/1': evil });
    expect(p.$('list').querySelector('img, b, a')).toBeNull();
    expect(p.text()).toContain('<img src=x onerror=alert(1)>');
    expect(p.errors).toEqual([]);
  });

  test('naming the article: cleaned, stored, shown; a useless name changes nothing', async () => {
    const p = await open({ folder: 'Images' });
    expect(p.$('path').textContent).toBe('Downloads/Images');
    p.$('article').value = 'Water: Part XI';
    await p.fire(p.$('current'), 'submit');
    expect(p.stored.article).toBe('Water Part XI');
    expect(p.$('path').textContent).toBe('Downloads/Images/Water Part XI');
    p.$('article').value = '///';
    await p.fire(p.$('current'), 'submit');
    expect(p.stored.article).toBe('Water Part XI');
    expect(p.$('status').textContent).toMatch(/at least one letter/);
    p.$('article').value = '';
    await p.fire(p.$('current'), 'submit');
    expect(p.$('path').textContent).toBe('Downloads/Images');
  });

  test('deletes a row, an article or everything, never a setting or a file', async () => {
    const p = await open({ folder: 'Images', article: 'One', ...three() });
    p.trs()[0].querySelector('button').click();
    await new Promise(r => setTimeout(r, 20));
    expect(p.trs()).toHaveLength(2);
    p.$('show').value = 'a:';
    await p.fire(p.$('show'), 'change');
    p.$('clear').click();
    await new Promise(r => setTimeout(r, 20));
    expect(p.calls[0][1]).toMatch(/“No article” \(1 image\).*saved files stay/);
    expect(p.trs()).toHaveLength(1);
    p.$('clear').click();
    await new Promise(r => setTimeout(r, 20));
    expect(p.stored).toEqual({ folder: 'Images', article: 'One' });
    expect(src('credits.html')).toMatch(/your saved images and their \.json files stay where they are/);
  });

  test('saying no to the question deletes nothing', async () => {
    const p = await open(three(), { confirm: false });
    p.$('clear').click();
    await new Promise(r => setTimeout(r, 20));
    expect(p.trs()).toHaveLength(3);
  });
});
