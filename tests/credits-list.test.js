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
    expect(row()).toEqual({ article: 'One', folder: 'CreditLine/One', file: 'harbor-a1b2c3.jpg', title: 'Harbor', creator: 'Ann', creatorUrl: '',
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
    expect(lines[0]).toBe('\ufeffArticle,File,Title,Creator,License,License link,Source page,Image address,Saved,Creator link,Edited');
    expect(lines[1]).toBe('One,harbor-a1b2c3.jpg,Café,Ann,unknown,,https://x.example/p,https://x.example/i.jpg,2026-12-24T18:00:00.000Z,,');
    expect(lines).toHaveLength(3);
  });
});

describe('the credits page', () => {
  // listeners: shared by pages that are open on the same stored list.
  // Closed after each test: a page's own timers would keep Jest waiting.
  const windows = [];
  afterEach(() => { windows.splice(0).forEach(w => w.close()); });
  async function open(stored, { confirm = true, listeners = [], downloads, signed } = {}) {
    const errors = [];
    const dom = new JSDOM(src('credits.html'), { url: 'https://ext.example/credits.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole().on('jsdomError', e => errors.push(e)) });
    const w = dom.window;
    windows.push(w);
    const calls = [];
    w.confirm = (m) => { calls.push(['confirm', m]); return confirm; };
    w.TextEncoder = TextEncoder;
    w.ClipboardItem = function (parts) { this.parts = parts; };
    w.Blob = function (parts, o) { this.text = parts.join(''); this.type = o.type; };
    w.URL.createObjectURL = b => { calls.push(['blob', b]); return 'blob:x'; };
    w.URL.revokeObjectURL = () => {};
    Object.defineProperty(w.navigator, 'clipboard', { value: {
      writeText: async t => { calls.push(['copy', { 'text/plain': t }]); },
      write: async ([item]) => { calls.push(['copy', Object.fromEntries(Object.entries(item.parts).map(([k, b]) => [k, b.text]))]); },
    } });
    const changed = (keys) => listeners.forEach(f => f(Object.fromEntries(keys.map(k => [k, {}]))));
    w.chrome = {
      runtime: { getManifest: () => ({ version: '2.0.0' }) },
      storage: {
        local: {
          get: async d => JSON.parse(JSON.stringify({ ...(d && typeof d === 'object' ? d : {}), ...stored })),
          set: async (o) => { Object.assign(stored, JSON.parse(JSON.stringify(o))); changed(Object.keys(o)); },
          remove: async (k) => { [].concat(k).forEach(x => delete stored[x]); changed([].concat(k)); },
        },
        onChanged: { addListener(f) { listeners.push(f); } },
      },
      get downloads() { if (downloads) return downloads; throw new Error('the page must not touch downloads'); },
    };
    w.eval(src('capture.js'));
    w.SIGNED = signed;
    w.eval(src('credits.js'));
    const settle = () => new Promise(r => setTimeout(r, 10));
    await settle();
    const $ = id => w.document.getElementById(id);
    const fire = (e, type) => { e.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true })); return settle(); };
    return { w, $, stored, calls, errors, fire, text: () => $('list').textContent, trs: () => [...$('list').querySelectorAll('tbody tr')],
      btn: (i, act) => $('list').querySelectorAll(`[data-act=${act}]`)[i],
      act: (i, act) => { const b = $('list').querySelectorAll(`[data-act=${act}]`)[i]; b.focus(); b.click(); return settle(); },
      type: (values) => Object.entries(values).forEach(([k, v]) => { $('edit-' + k).value = v; }),
      save: () => fire($('list').querySelector('form'), 'submit'),
      note: () => $('note').textContent, focus: () => w.document.activeElement };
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

  test('damaged and half-written entries say so, can be deleted, and the rest opens as before', async () => {
    const { file, ...noFile } = row();
    const bad = {
      'credit:One/a': 'half', 'credit:One/b': null, 'credit:One/c': 7, 'credit:One/d': [], 'credit:One/e': {}, 'credit:One/f': noFile,
      'credit:One/g': { ...row(), title: { x: 1 } }, 'credit:One/h': { ...row(), savedAt: 'yesterday' }, 'credit:One/i': { ...row(), article: 5 }, 'credit:': 1, 'credit:x': true,
    };
    const p = await open({ ...bad, ...three(), 'credit:One/z': { ...row({ title: 'Stopped' }), missing: 'image' } });
    expect(p.errors).toEqual([]);
    expect(p.trs()).toHaveLength(15);
    const said = p.trs().map(tr => tr.cells[0].querySelector('.unknown')?.textContent || '');
    expect(said.filter(s => s === '⚠ Damaged entry')).toHaveLength(11);
    expect(said.filter(s => s === '⚠ Not saved')).toHaveLength(1);
    expect(said.filter(s => !s)).toHaveLength(3);
    expect(p.$('list').querySelectorAll('[data-act=delete]')).toHaveLength(15);
    expect(p.$('list').querySelectorAll('[data-act=edit]')).toHaveLength(3);
    expect([...p.$('list').querySelectorAll('h2')].map(h => h.textContent)).toEqual(['One', 'No article']);

    p.$('export').click();
    const csv = p.calls.pop()[1].text;
    expect(csv).not.toMatch(/Stopped|undefined|\[object/);
    expect(csv).toMatch(/Mystery/);
    while (p.btn(0, 'delete')) await p.act(0, 'delete');
    expect(p.stored).toEqual({});
  });

  test('a save under way doesn\'t redraw the list', async () => {
    const p = await open(three()), before = p.trs()[0];
    await p.w.chrome.storage.local.set({ saving: { x: {} } });
    expect(p.trs()[0]).toBe(before);
    await p.w.chrome.storage.local.set({ 'credit:/9': row({}, '') });
    expect(p.trs()).toHaveLength(4);
  });

  test('the signed list: export covers "Show", and a check says what it found', async () => {
    const SIGNED = require('../extension/signed');
    const keys = await SIGNED.makeKeys(), print = await SIGNED.keyFingerprint(keys);
    let own = null;
    const p = await open(three(), { signed: { ...SIGNED, browserKeys: async () => (own = keys), savedKeys: async () => own } });
    const until = async (re) => { for (let i = 0; i < 200 && !re.test(p.note()); i++) await new Promise(r => setTimeout(r, 10)); expect(p.note()).toMatch(re); };
    const pick = (text, name = 'list.json') => {
      Object.defineProperty(p.$('check-file'), 'files', { configurable: true, value: [{ name, arrayBuffer: async () => new TextEncoder().encode(text) }] });
      return p.fire(p.$('check-file'), 'change');
    };
    p.$('show').value = 'a:One';
    await p.fire(p.$('show'), 'change');
    p.$('export-signed').click();
    await until(/^Exported 2 images, signed with this browser’s key /);
    expect(p.note()).toContain(print);
    const text = p.calls.find(c => c[0] === 'blob')[1].text;
    expect(JSON.parse(text).rows.map(r => r.Article)).toEqual(['One', 'One']);

    await pick(text);
    await until(/^“list.json” is unchanged since export: 2 images/);
    expect(p.note()).toContain(print + ', this browser’s own.');
    own = null;
    await pick(text);
    await until(/not this browser’s/);
    await pick(text.replace('Mystery', 'Solved'));
    await until(/^“list.json” was changed after it was exported\. The key it names is ([0-9a-f]{4} ?){4}\.$/);
    expect(p.$('note').className).toBe('bad');
    await pick('{}', '<b>x</b>.json');
    await until(/^“<b>x<\/b>.json” isn’t a signed list/);
    expect(p.$('note').children).toHaveLength(0);
  });

  test('the signed list: a new key is said, and nothing is exported without one', async () => {
    const SIGNED = require('../extension/signed');
    const [first, second] = await Promise.all([SIGNED.makeKeys(), SIGNED.makeKeys()]);
    const [was, now] = await Promise.all([first, second].map(SIGNED.keyFingerprint));
    let give = async () => first;
    const p = await open(three(), { signed: { ...SIGNED, browserKeys: () => give(), savedKeys: async () => { throw new Error('no'); } } });
    const exported = async (re) => {
      p.$('export-signed').click();
      for (let i = 0; i < 200 && !re.test(p.note()); i++) await new Promise(r => setTimeout(r, 10));
      expect(p.note()).toMatch(re);
    };
    const files = () => p.calls.filter(c => c[0] === 'blob').length;
    await exported(/signed with this browser’s key/);
    give = async () => second;
    await exported(/a new key/);
    expect(p.note()).toContain(`signed with a new key ${now}. This browser’s earlier key ${was} is lost or damaged.`);
    await exported(/this browser’s key/); // said once
    expect(files()).toBe(3);

    // No key, or one that can't sign: no file, and the page says so.
    const full = Object.assign(new Error('Encountered full disk'), { name: 'QuotaExceededError' });
    for (const [bad, says] of [[async () => { throw full; }, /nothing was exported \(there’s no space left to keep its key: free some/],
      [async () => { throw null; }, /nothing was exported \(the key couldn’t be read or saved\)/],
      [async () => ({ privateKey: first.privateKey, publicKey: second.publicKey }), /nothing was exported \(the key doesn’t work\)/]]) {
      give = bad;
      await exported(says);
      expect(p.$('note').className).toBe('bad');
    }
    expect(files()).toBe(3);

    // The browser's own key can't be read: the page doesn't claim it is another's.
    const text = await SIGNED.signList([], first);
    Object.defineProperty(p.$('check-file'), 'files', { configurable: true, value: [{ name: 'a.json', arrayBuffer: async () => new TextEncoder().encode(text) }] });
    await p.fire(p.$('check-file'), 'change');
    for (let i = 0; i < 200 && !/unchanged/.test(p.note()); i++) await new Promise(r => setTimeout(r, 10));
    expect(p.note()).toMatch(/This browser’s own key couldn’t be read\. Compare it with the key you expect\.$/);
    expect(p.note()).not.toMatch(/not this browser’s/);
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
    p.btn(0, 'delete').click();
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

  describe('editing', () => {
    const one = () => ({ 'credit:One/1': row({ creatorUrl: 'https://x.example/ann' }) });
    const saved = p => p.stored['credit:One/1'];

    test('every field can be changed, and the row, the CSV and the copied credit follow', async () => {
      const p = await open({ ...one(), creditFormat: 'text' });
      await p.act(0, 'edit');
      expect(p.focus().id).toBe('edit-title');
      expect(p.$('edit-creatorUrl').value).toBe('https://x.example/ann');
      p.type({ title: ' Pier ', creator: 'Bo', creatorUrl: 'https://b.example/', license: 'CC BY-SA 4.0', licenseUrl: 'https://l.example/', sourceUrl: 'http://s.example/p' });
      await p.save();
      expect(saved(p)).toMatchObject({ title: 'Pier', creator: 'Bo', creatorUrl: 'https://b.example/', license: 'CC BY-SA 4.0',
        licenseUrl: 'https://l.example/', sourceUrl: 'http://s.example/p', file: 'harbor-a1b2c3.jpg', savedAt: '2026-12-24T18:00:00.000Z' });
      expect(saved(p).editedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
      expect(saved(p).key).toBeUndefined();
      expect(p.text()).toMatch(/Edited \d/);
      expect(p.$('list').querySelector('form')).toBeNull();
      expect([p.focus().dataset.act, p.note()]).toEqual(['edit', 'Saved.']);
      const line = IAL.toCsv([saved(p)]).split('\r\n')[1];
      expect(line).toBe('One,harbor-a1b2c3.jpg,Pier,Bo,CC BY-SA 4.0,https://l.example/,http://s.example/p,https://x.example/i.jpg,2026-12-24T18:00:00.000Z,https://b.example/,' + saved(p).editedAt);
      await p.act(0, 'copy');
      expect(p.calls.pop()).toEqual(['copy', { 'text/plain': 'Pier (http://s.example/p) by Bo, CC BY-SA 4.0 (https://l.example/)' }]);
    });

    test('Cancel and Escape change nothing and give the focus back', async () => {
      const p = await open(one()), before = JSON.stringify(p.stored);
      for (const leave of [
        () => p.$('list').querySelector('form button.quiet').click(),
        () => p.focus().dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
      ]) {
        await p.act(0, 'edit');
        p.type({ title: 'Nope' });
        leave();
        expect(p.$('list').querySelector('form')).toBeNull();
        expect(p.focus().dataset.act).toBe('edit');
      }
      await p.act(0, 'edit');
      await p.save(); // nothing typed: not an edit
      expect(JSON.stringify(p.stored)).toBe(before);
      expect(p.note()).toBe('Nothing was changed.');
    });

    test('links must be http or https', async () => {
      const p = await open(one()), before = JSON.stringify(p.stored);
      await p.act(0, 'edit');
      for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'x.example', '//x.example']) {
        for (const f of ['creatorUrl', 'licenseUrl', 'sourceUrl']) {
          p.type({ creatorUrl: '', licenseUrl: '', sourceUrl: '', [f]: bad });
          await p.save();
          expect([f, p.focus().id, p.focus().getAttribute('aria-invalid')]).toEqual([f, 'edit-' + f, 'true']);
          expect(p.$('edit-' + f + '-error').textContent).toMatch(/https:\/\//);
        }
      }
      expect(JSON.stringify(p.stored)).toBe(before);
    });

    test('an emptied license is unknown, with its warning; what is typed is never HTML', async () => {
      const p = await open(one());
      await p.act(0, 'edit');
      p.type({ license: '  ', title: '<img src=x onerror=alert(1)>', creator: '<b>x</b>' });
      await p.save();
      expect(saved(p)).toMatchObject({ license: '', licenseUrl: '' });
      expect(p.$('list').querySelector('.unknown').textContent).toBe('⚠ Unknown');
      expect(p.$('list').querySelector('img, b')).toBeNull();
      expect(IAL.toCsv([saved(p)])).toContain(',unknown,');
      await p.act(0, 'copy');
      const c = p.calls.pop()[1];
      expect(c['text/html']).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(c['text/html']).not.toMatch(/<img|<b>/);
      expect(p.note()).toMatch(/license unknown/);
      await p.act(0, 'edit');
      expect(p.$('edit-title').value).toBe('<img src=x onerror=alert(1)>');
    });

    test('giving an unknown row a license under "Only unknown": it leaves, and focus stays on the page', async () => {
      const p = await open(three());
      p.$('unknown').checked = true;
      await p.fire(p.$('unknown'), 'change');
      await p.act(0, 'edit');
      p.type({ license: 'CC0 1.0' });
      await p.save();
      expect(p.trs()).toHaveLength(0);
      expect(p.focus().id).toBe('unknown');
      expect(p.note()).toMatch(/^Saved\. It has a license now/);
    });

    test('two pages: a half-typed edit survives the other page, and neither overwrites the other silently', async () => {
      const stored = three(), listeners = [];
      const a = await open(stored, { listeners }), b = await open(stored, { listeners });
      await a.act(0, 'edit');
      await b.act(0, 'edit');
      a.type({ title: 'From A' });
      a.$('edit-title').setSelectionRange(2, 4);
      b.type({ title: 'From B' });
      await b.save();
      expect(stored['credit:One/1'].title).toBe('From B');
      expect(a.$('edit-title').value).toBe('From A');
      expect([a.focus().id, a.focus().selectionStart, a.focus().selectionEnd]).toEqual(['edit-title', 2, 4]);
      expect(a.text()).toContain('From B');
      await a.save();
      expect(stored['credit:One/1'].title).toBe('From B');
      expect(a.text()).toMatch(/changed somewhere else/);
      await a.save(); // told, and saved again
      expect(stored['credit:One/1'].title).toBe('From A');
      expect(b.text()).toContain('From A');
      // different rows don't get in each other's way
      await a.act(1, 'edit');
      await b.act(2, 'edit');
      a.type({ title: 'A2' });
      b.type({ title: 'B3' });
      await a.save();
      await b.save();
      expect(Object.values(stored).map(r => r.title).sort()).toEqual(['A2', 'B3', 'From A']);
    });

    test('two pages: a row deleted in one can\'t be brought back by the other', async () => {
      const stored = one(), listeners = [];
      const a = await open(stored, { listeners }), b = await open(stored, { listeners });
      await a.act(0, 'edit');
      a.type({ title: 'Long text' });
      await b.act(0, 'delete');
      expect(a.text()).toMatch(/deleted from the list somewhere else/);
      expect(a.$('edit-title').value).toBe('Long text');
      await a.save();
      expect(stored).toEqual({});
    });

    test('opening another row doesn\'t drop what was typed', async () => {
      const p = await open(three());
      await p.act(0, 'edit');
      await p.act(1, 'edit'); // nothing typed: moves
      expect(p.$('edit-title').value).toBe('Mystery');
      p.type({ title: 'Half' });
      await p.act(0, 'edit');
      expect(p.$('edit-title').value).toBe('Half');
      expect(p.note()).toMatch(/Save or cancel/);
    });

    // Chrome's downloads, which all end like this. got: what was asked for.
    const ends = (item, got = []) => ({ download: async o => got.push(o), search: async ({ id }) => [{ id, ...item }], onChanged: { addListener() {}, removeListener() {} } });

    test('an image without its record says so, and its .json can be saved from here', async () => {
      const half = () => ({ 'credit:One/1': { ...row(), missing: 'record' } });
      const broken = await open(half(), { downloads: ends({ state: 'interrupted', error: 'FILE_NO_SPACE' }) });
      expect(broken.text()).toMatch(/No record/);
      expect(broken.btn(0, 'json').textContent).toBe('Save .json');
      await broken.act(0, 'json');
      expect(broken.note()).toBe('The .json couldn’t be saved (FILE_NO_SPACE).');
      expect(broken.text()).toMatch(/No record/);

      const got = [];
      const p = await open(half(), { downloads: ends({ state: 'complete' }, got) });
      await p.act(0, 'json');
      expect(got[0].filename).toBe('CreditLine/One/harbor-a1b2c3.json');
      expect(p.note()).toMatch(/^Saved to Downloads/);
      expect(p.text()).not.toMatch(/No record/);
      expect(p.stored['credit:One/1']).toEqual(row());
    });

    test('a corrected .json, only for an edited row and only when asked', async () => {
      const got = [];
      const p = await open(one(), { downloads: ends({ state: 'complete' }, got) });
      expect(p.btn(0, 'json')).toBeUndefined();
      await p.act(0, 'edit');
      p.type({ creator: 'Bo', license: 'CC BY-SA 4.0' });
      await p.save();
      expect(got).toEqual([]);
      await p.act(0, 'json');
      expect(got).toEqual([{ url: 'blob:x', filename: 'CreditLine/One/harbor-a1b2c3.json', conflictAction: 'overwrite', saveAs: false }]);
      expect(JSON.parse(p.calls.pop()[1].text)).toEqual({ license: 'cc-by-sa', licenseVersion: '4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        title: 'Harbor', creator: 'Bo', creatorUrl: 'https://x.example/ann', sourceUrl: 'https://x.example/p', imageUrl: 'https://x.example/i.jpg',
        capturedAt: '2026-12-24T18:00:00.000Z', capturedWith: 'CreditLine 2.0.0', editedAt: saved(p).editedAt });
      expect(src('credits.html')).toMatch(/doesn't change the \.json beside the image, or a credit already written into the image file/);
    });
  });
});

describe('editRow', () => {
  const base = () => row({ creatorUrl: 'https://x.example/ann' });
  const change = (over, from = base()) => IAL.editRow(from, { ...from, ...over }).row;
  test('a license\'s own link doesn\'t outlive the license', () => {
    expect(change({ license: 'CC BY-ND 4.0' }).licenseUrl).toBe('https://creativecommons.org/licenses/by-nd/4.0/');
    expect(change({ license: 'All rights reserved' }).licenseUrl).toBe('');
    expect(change({ license: 'All rights reserved', licenseUrl: 'https://r.example/' }).licenseUrl).toBe('https://r.example/');
    expect(change({ license: 'https://creativecommons.org/licenses/by-nc/3.0/us/' }))
      .toMatchObject({ license: 'CC BY-NC 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-nc/3.0/us/' });
    expect(change({ license: 'Unknown' })).toMatchObject({ license: '', licenseUrl: '' });
    expect(change({ creator: '' }).creatorUrl).toBe('');
  });
  test('a row from before creator links were kept still edits, and copies as before', () => {
    const { creatorUrl, ...old } = base();
    expect('creatorUrl' in change({ title: 'New', creatorUrl: '' }, old)).toBe(false);
    expect(IAL.editRow(old, { ...old, creatorUrl: '' }).changed).toBe(false);
  });
  test('a row copies the same credit as the button after saving, in every format', () => {
    for (const over of [{}, { license: 'MANUAL CHECK REQUIRED', photographer: 'UNKNOWN' }, { url: 'https://unsplash.com/photos/x', license: 'Unsplash License' },
      { url: 'https://www.pexels.com/photo/x-1/', license: 'Pexels License' }, { license: 'Unsplash+ License', url: 'https://unsplash.com/photos/y' }]) {
      const c = cap({ creatorUrl: 'https://x.example/ann', ...over });
      for (const f of IAL.CREDIT_FORMATS) expect(IAL.creditToCopy(IAL.captureFromRow(row({ creatorUrl: c.creatorUrl, ...over })), f)).toEqual(IAL.creditToCopy(c, f));
    }
  });
});
