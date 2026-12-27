// Keyboard, names and contrast in a real Chromium: part of npm run test:chrome. See browser.js for how it stays on
// this computer. It reads what Chromium tells screen readers; no screen reader runs here.
const assert = require('node:assert/strict');
const { after, afterEach, before, test } = require('node:test');
const { open, until } = require('./browser');

let chrome;
const check = (name, run) => test(name, { timeout: 60000 }, run);
const PHOTO = 'https://unsplash.com/photos/blue-wave', OTHER = 'https://photos.example/page';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const page = (title, image) => ({ type: 'text/html; charset=utf-8', body: `<!doctype html><title>${title}</title>
  <a id="one" href="#1">One</a><a id="two" href="#2">Two</a><input id="search" aria-label="Search"><a id="three" href="#3">Three</a>
  <img alt="${title}" width="300" height="200" src="${image}">` });

before(async () => {
  chrome = await open();
  const put = (address, file) => chrome.web.files.set(address.replace('https://', ''), file);
  put(PHOTO, page('Blue wave', 'https://images.unsplash.com/photo-1'));
  put(OTHER, page('Harbor', 'https://photos.example/harbor.png'));
  for (const image of ['https://images.unsplash.com/photo-1', 'https://photos.example/harbor.png']) put(image, { type: 'image/png', body: PIXEL });
}, { timeout: 60000 });
after(() => chrome && chrome.close());
afterEach(async () => {
  if (!chrome) return;
  for (const p of chrome.ctx.pages().slice(1)) await p.close();
  await chrome.storage(() => chrome.storage.local.clear());
});

// Three images in two articles: one edited, one with an unknown license.
async function credits() {
  await chrome.storage(() => {
    const row = (n, over) => ({ article: 'Water', folder: 'CreditLine/Water', file: `boat-${n}.jpg`, title: `Boat ${n}`, creator: 'Ann Lee',
      creatorUrl: 'https://photos.example/ann', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'https://photos.example/page', imageUrl: `https://photos.example/${n}.jpg`, savedAt: `2026-12-2${9 - n}T12:00:00.000Z`, ...over });
    return chrome.storage.local.set({ article: 'Water', 'credit:Water/1': row(1, { editedAt: '2026-12-28T12:00:00.000Z' }),
      'credit:Water/2': row(2, { license: '', licenseUrl: '', creator: '' }), 'credit:/3': row(3, { article: '', folder: 'CreditLine' }) });
  });
  const list = await chrome.extensionPage('credits.html');
  await until('three are listed', async () => (await list.locator('#list tr:has([data-act="delete"])').count()) === 3);
  return list;
}

const focused = p => p.evaluate(() => {
  const e = document.activeElement;
  return e.id || (e.dataset.act ? `${e.dataset.act} ${e.dataset.key}` : e.getAttribute('aria-label') || e.textContent.trim());
});

// Presses Tab from the top until everything was reached. Fails on a control that is skipped, out of order, hidden, or
// reached without a visible outline.
async function tabThrough(p) {
  const all = await p.evaluate(() => {
    window.wanted = [...document.querySelectorAll('a[href], button, input, select, textarea')].filter(e => !e.disabled && e.checkVisibility());
    // Tab goes on from the last focus, even one that is gone: here, the top.
    const top = document.createElement('span');
    top.tabIndex = -1;
    document.body.prepend(top);
    top.focus();
    top.remove();
    return window.wanted.length;
  });
  assert.ok(all > 3, `only ${all} controls`);
  for (let i = 0; i < all; i++) {
    await p.keyboard.press('Tab');
    const at = await p.evaluate(i => {
      const e = document.activeElement, want = window.wanted[i], css = getComputedStyle(e), box = e.getBoundingClientRect();
      const seen = parseFloat(css.outlineWidth) >= 2 && css.outlineStyle !== 'none' && box.width > 0 && box.bottom > 0 && box.top < innerHeight && box.left >= 0 && box.right <= innerWidth;
      return { right: e === want, seen, is: e.outerHTML.slice(0, 150), want: want.outerHTML.slice(0, 150) };
    }, i);
    assert.ok(at.right, `Tab ${i + 1} should reach ${at.want}, and is on ${at.is}`);
    assert.ok(at.seen, `the focus can't be seen on ${at.is}`);
  }
  return all;
}

// What Chromium tells a screen reader, without what it leaves out: [{ role, name, description, focused, ... }].
async function spoken(p) {
  const cdp = await p.context().newCDPSession(p);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  return nodes.filter(n => !n.ignored).map(n => ({ role: n.role.value, name: n.name ? n.name.value : '', description: n.description ? n.description.value : '',
    ...Object.fromEntries((n.properties || []).map(x => [x.name, x.value.value])) }));
}
// The page itself counts as focused too.
const focusedOf = nodes => nodes.filter(n => n.focused && n.role !== 'RootWebArea').at(-1);
const NAMED = ['button', 'link', 'textbox', 'combobox', 'checkbox', 'table', 'columnheader', 'rowheader', 'dialog', 'region'];
async function allNamed(p) {
  const nodes = await spoken(p);
  assert.deepEqual(nodes.filter(n => NAMED.includes(n.role) && !n.name.trim()), [], 'these have no name');
  return nodes;
}

// Every piece of text with less contrast than 4.5:1, inside the closed form too. Opacity counts, disabled controls don't.
async function faint(p, inside = 'BODY') {
  const cdp = await p.context().newCDPSession(p);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = n => (n.nodeName === inside || (n.attributes || []).includes(inside) ? n : [...(n.children || []), ...(n.shadowRoots || [])].map(find).find(Boolean));
  const node = find(root);
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: ((node.shadowRoots || [])[0] || node).backendNodeId });
  const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () {
    const parse = c => { const m = c.match(/[\\d.]+/g).map(Number); return { rgb: m.slice(0, 3), a: m[3] === undefined ? 1 : m[3] }; };
    const over = (top, a, under) => top.map((v, i) => v * a + under[i] * (1 - a));
    const light = c => c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    const up = e => e.parentElement || (e.getRootNode().host || null);
    const out = [];
    let count = 0;
    const look = (e, color, words) => {
      const chain = [];
      for (let x = e; x; x = up(x)) chain.unshift(x);
      let back = [255, 255, 255], alpha = 1;
      for (const x of chain) { const c = getComputedStyle(x), b = parse(c.backgroundColor); back = over(b.rgb, b.a, back); alpha *= Number(c.opacity); }
      const c = parse(color), a = light(over(c.rgb, c.a * alpha, back)), b = light(back);
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      count++;
      if (ratio < 4.5) out.push(ratio.toFixed(2) + ' ' + words.trim().slice(0, 60));
    };
    for (const e of [...(this.matches ? [this] : []), ...this.querySelectorAll('*')]) {
      if (/^(SCRIPT|STYLE|OPTION)$/.test(e.tagName) || e.disabled || !e.checkVisibility() || e.closest('.spoken')) continue;
      const words = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('');
      const typed = e.type === 'checkbox' ? '' : e.value;
      if (words.trim() || typed) look(e, getComputedStyle(e).color, words.trim() || typed);
      if (e.placeholder) look(e, getComputedStyle(e, '::placeholder').color, e.placeholder);
    }
    return { out, count };
  }` });
  await cdp.detach();
  if (exceptionDetails) throw new Error(exceptionDetails.exception.description);
  assert.ok(result.value.count > 0, 'there is text to look at');
  return result.value.out;
}
async function readable(p) {
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    assert.deepEqual(await faint(p), [], colorScheme);
  }
}

check('options: every control by Tab, in order and seen; names and explanations; a bad folder takes you back to it', async () => {
  const p = await chrome.extensionPage('options.html');
  assert.equal(await tabThrough(p), 6);
  const nodes = await allNamed(p);
  const box = nodes.find(n => n.role === 'checkbox');
  assert.match(box.description, /asks to let CreditLine read and change your data on all websites/);
  await readable(p);

  await p.fill('#folder', '???');
  await p.focus('#save');
  await p.keyboard.press('Enter');
  await until('the focus is in the field', async () => (await focused(p)) === 'folder');
  const field = focusedOf(await spoken(p));
  assert.equal(field.invalid, 'true');
  assert.match(field.description, /^Use letters, numbers/);
  await readable(p);

  await p.keyboard.press('ControlOrMeta+A');
  await p.keyboard.type('Pictures');
  await p.focus('#save');
  await p.keyboard.press('Space');
  await until('it is saved', async () => (await p.textContent('#status')) === 'Saved.');
  assert.equal(await p.getAttribute('#folder', 'aria-invalid'), 'false');
});

check('credits list: every control by Tab, in order and seen, with the edit form open too', async () => {
  const list = await credits();
  const closed = await tabThrough(list);
  await list.focus('[data-key="credit:Water/1"][data-act="edit"]');
  await list.keyboard.press('Enter');
  assert.equal(await focused(list), 'edit-title');
  assert.equal(await tabThrough(list), closed + 8, 'six fields and two buttons more');
});

check('credits list: each table is named by its article, and each control by its image', async () => {
  const list = await credits();
  const nodes = await allNamed(list), names = role => nodes.filter(n => n.role === role).map(n => n.name);
  assert.deepEqual(names('table'), ['Water', 'No article']);
  assert.deepEqual(names('rowheader'), ['boat-1.jpg', 'boat-2.jpg', 'boat-3.jpg']);
  assert.deepEqual(names('columnheader').slice(0, 7), ['File', 'Title', 'Creator', 'License', 'Source', 'Saved', 'Actions']);
  assert.ok(names('button').includes('Copy credit of boat-2.jpg (license unknown)'));
  // A button's name starts with the words on it, so someone can say them to press it.
  assert.deepEqual(await list.evaluate(() => [...document.querySelectorAll('button[aria-label]')].filter(b => !b.getAttribute('aria-label').startsWith(b.textContent)).map(b => b.textContent)), []);
  assert.equal(nodes.filter(n => n.role === 'status').length, 2);
});

check('credits list: contrast in light and dark, with messages, errors and the edit form', async () => {
  const list = await credits();
  await readable(list);
  await list.fill('#article', '///');
  await list.click('#current button');
  assert.equal(await focused(list), 'article');
  assert.match(focusedOf(await spoken(list)).description, /^Use at least one letter/);
  await list.click('[data-act="edit"]');
  await list.fill('#edit-creatorUrl', 'not a link');
  await list.keyboard.press('Enter');
  await until('the bad link is refused', () => list.textContent('#edit-creatorUrl-error'));
  assert.equal(await focused(list), 'edit-creatorUrl');
  const nodes = await allNamed(list);
  assert.ok(focusedOf(nodes).description, 'the reason is read with the field');
  assert.ok(nodes.some(n => n.role === 'form' && n.name === 'Edit the credit of boat-1.jpg'));
  await readable(list);
});

check('credits list: by keyboard alone, edit, cancel, and delete down to an empty list without losing the focus', async () => {
  const list = await credits();
  await list.focus('[data-key="credit:Water/2"][data-act="edit"]');
  await list.keyboard.press('Enter');
  await list.keyboard.press('Escape');
  assert.equal(await focused(list), 'edit credit:Water/2');
  await list.keyboard.press('Space');
  await list.keyboard.type('Boats, again');
  await list.keyboard.press('Enter');
  await until('it is saved', async () => (await list.textContent('#note')) === 'Saved.');
  assert.equal(await focused(list), 'edit credit:Water/2');

  await list.focus('[data-key="credit:Water/1"][data-act="delete"]');
  for (const next of ['delete credit:Water/2', 'delete credit:/3', 'list']) {
    const rows = await list.locator('#list tr:has([data-act="delete"])').count();
    await list.keyboard.press('Enter');
    await until('the row is gone', async () => (await list.locator('#list tr:has([data-act="delete"])').count()) === rows - 1);
    await until(`the focus is on ${next}`, async () => (await focused(list)) === next);
    assert.notEqual(await list.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none', 'and it can be seen');
  }
});

check('credits list: deleting everything asks first, and leaves the focus on the page', async () => {
  const list = await credits();
  const asked = [];
  list.on('dialog', d => { asked.push(d.message()); return asked.length === 1 ? d.dismiss() : d.accept(); });
  await list.focus('#clear');
  await list.keyboard.press('Enter');
  await until('it asked', () => asked.length === 1);
  assert.equal(await focused(list), 'clear');
  await list.keyboard.press('Enter');
  await until('the list is empty', async () => (await list.locator('#list table').count()) === 0);
  await until('the focus is on the list', async () => (await focused(list)) === 'list');
});

check('credits list: an image saved in another tab leaves the focus on the link where it was', async () => {
  const list = await credits();
  await list.focus('[data-key="credit:Water/1"][data-act="creator"]');
  await chrome.storage(async () => {
    const { 'credit:Water/1': row } = await chrome.storage.local.get('credit:Water/1');
    await chrome.storage.local.set({ 'credit:Water/4': { ...row, file: 'boat-4.jpg', savedAt: '2026-12-29T12:00:00.000Z' } });
  });
  await until('it is listed', async () => (await list.locator('#list tr:has([data-act="delete"])').count()) === 4);
  assert.equal(await focused(list), 'creator credit:Water/1');
});

// --- On the page: the message (toast), and the check before saving ---

// Opens a page that notes each change of the message and of the focus, with the focus on `on`.
async function visit(address, on) {
  const p = await chrome.visit(address);
  if (on) await p.focus(on);
  await p.evaluate(() => {
    window.said = [];
    window.moved = [];
    document.addEventListener('focusin', e => window.moved.push(e.target.id || e.target.tagName));
    new MutationObserver(() => {
      const status = document.querySelector('#ial-toast [role=status]');
      const text = status ? status.textContent : null;
      if (text !== null && text !== window.said.at(-1)) window.said.push(text);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  return p;
}
const said = (p, words) => until(`the message says "${words}"`, async () => ((await p.evaluate(() => window.said.at(-1))) || '').includes(words));
const onButton = p => p.evaluate(() => !!document.activeElement.closest('#ial-toast'));

check('the message is announced once and leaves the focus alone; Tab goes to its button and on from where you were', async () => {
  const p = await visit(PHOTO, '#one');
  await chrome.toolbar(p);
  await said(p, 'Saved to Downloads/');
  assert.deepEqual(await p.evaluate(() => window.moved), [], 'the focus never moved');
  assert.equal(await focused(p), 'one');
  const texts = await p.evaluate(() => window.said);
  assert.equal(texts.length, 2, 'empty first, then the words, once');
  assert.equal(texts[0], '');
  const status = (await spoken(p)).find(n => n.role === 'status');
  assert.equal(status.live, 'polite');
  assert.deepEqual(await faint(p, 'ial-toast'), []);

  await p.keyboard.press('Tab');
  assert.ok(await onButton(p));
  assert.equal(focusedOf(await spoken(p)).name, 'Copy credit');
  assert.match(await p.evaluate(() => document.activeElement.style.outline), /3px/);
  await p.keyboard.press('Shift+Tab');
  assert.equal(await focused(p), 'one', 'back');
  await p.keyboard.press('Tab');
  assert.equal(await focused(p), 'two', 'the button takes Tab only once');
});

check('the message: on from its button with Tab, copy with Enter, close with Escape', async () => {
  let p = await visit(PHOTO, '#one');
  await chrome.toolbar(p);
  await said(p, 'Saved to Downloads/');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Tab');
  assert.equal(await focused(p), 'two');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#ial-toast').count(), 0);
  assert.equal(await focused(p), 'two');
  await p.close();

  p = await visit(PHOTO, '#two');
  await chrome.toolbar(p);
  await said(p, 'Saved to Downloads/');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  await said(p, 'Credit copied');
  assert.equal(await focused(p), 'two', 'the button is gone, so the focus goes back');
});

check('the message takes no Tab from someone in a text field, and none at all without a button', async () => {
  const p = await visit(PHOTO, '#search');
  await chrome.toolbar(p);
  await said(p, 'Saved to Downloads/');
  await p.keyboard.type('boats');
  await p.keyboard.press('Tab');
  assert.equal(await focused(p), 'three');
  assert.equal(await p.inputValue('#search'), 'boats');

  await p.evaluate(() => { document.querySelector('img').remove(); document.getElementById('one').focus(); });
  await chrome.toolbar(p);
  await said(p, 'No image found');
  assert.deepEqual(await faint(p, 'ial-toast'), []);
  await p.keyboard.press('Tab');
  assert.equal(await focused(p), 'two');
});

check('the check before saving: named, Tab stays inside, and the focus goes back when it closes', async () => {
  const p = await visit(OTHER, '#two');
  await chrome.toolbar(p);
  await p.locator('#ial-review').waitFor({ state: 'attached' });
  const nodes = await allNamed(p);
  const dialog = nodes.find(n => n.role === 'dialog');
  assert.equal(dialog.name, 'Check the credit before saving');
  assert.match(dialog.description, /license/);
  assert.equal(dialog.modal, true);
  assert.deepEqual(await faint(p, 'ial-review'), []);

  const at = async () => focusedOf(await spoken(p)).name;
  const seen = [await at()];
  for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); seen.push(await at()); }
  assert.deepEqual(seen, ['License', 'Source page', 'Cancel', 'Save', 'Photographer or creator', 'License']);
  await p.keyboard.press('Shift+Tab');
  await p.keyboard.press('Shift+Tab');
  assert.equal(await at(), 'Save');
  await p.mouse.click(5, 5);
  assert.equal(await at(), 'Save', 'a click beside it changes nothing');

  await p.keyboard.press('Escape');
  await p.locator('#ial-review').waitFor({ state: 'detached' });
  assert.equal(await focused(p), 'two');
});

check('nothing was asked for that isn\'t part of the test', async () => {
  assert.deepEqual([...chrome.web.strays], []);
});
