// The options page's "write the credit into the image file" setting.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8');
const wait = () => new Promise(r => setTimeout(r, 10));

async function open(stored, { grants = true, has = false } = {}) {
  const w = new JSDOM(src('options.html'), { runScripts: 'outside-only', url: 'https://ext.example/' }).window;
  const calls = [];
  w.TextEncoder = TextEncoder;
  w.chrome = {
    storage: { local: { get: async d => ({ ...d, ...stored }), set: async o => { Object.assign(stored, o); } } },
    permissions: {
      contains: async () => has,
      request: async o => { calls.push(['request', o.origins]); return grants; },
      remove: async () => { calls.push(['remove']); return true; },
    },
  };
  w.eval(src('capture.js'));
  w.eval(src('options.js'));
  await wait();
  const $ = id => w.document.getElementById(id);
  return { $, calls, stored, save: async () => { $('save').click(); const atOnce = calls.length; await wait(); return atOnce; } };
}

test('off by default, and saving other settings asks for nothing', async () => {
  const p = await open({});
  expect(p.$('embedCredit').checked).toBe(false);
  await p.save();
  expect(p.calls.map(c => c[0])).toEqual(['remove']);
  expect(p.stored.embedCredit).toBe(false);
});
test('turning it on asks for access inside the click, and keeps it only if granted', async () => {
  const yes = await open({});
  yes.$('embedCredit').checked = true;
  expect(await yes.save()).toBe(1);
  expect(yes.calls).toEqual([['request', ['https://*/*']]]);
  expect(yes.stored.embedCredit).toBe(true);
  const no = await open({}, { grants: false });
  no.$('embedCredit').checked = true;
  await no.save();
  expect(no.stored).toMatchObject({ embedCredit: false, folder: 'CreditLine' });
  expect(no.$('embedCredit').checked).toBe(false);
  expect(no.$('status').textContent).toMatch(/won’t be written/);
});
test('shown as off when the access is gone', async () => {
  expect((await open({ embedCredit: true }, { has: false })).$('embedCredit').checked).toBe(false);
  expect((await open({ embedCredit: true }, { has: true })).$('embedCredit').checked).toBe(true);
});
