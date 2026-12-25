// The signed list: what a change does to the check, and the documented commands.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const IAL = require('../extension/capture');
const SIGNED = require('../extension/signed');

const file = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const bytes = text => new TextEncoder().encode(text);
const check = text => SIGNED.checkList(typeof text === 'string' ? bytes(text) : text);
const NOW = new Date('2026-12-24T18:00:00Z');
const made = (title, creator, license = 'CC BY 4.0') => IAL.creditRow({ title, photographer: creator, license, url: 'https://x.example/p', imageSrc: 'https://x.example/i.jpg' },
  'One', 'CreditLine/One', { image: 'CreditLine/One/a-1.jpg' }, NOW);
const ROWS = IAL.exportRows([
  made('Harbor', 'Ann'),
  made('港の夕暮れ "dusk"\nline two', 'Zoë Ångström', 'MANUAL CHECK REQUIRED'),
  made('=1+1 مرفأ 🌅 \u2028 \ud800', 'Иван')
]);

let keys, other, text;
beforeAll(async () => {
  [keys, other] = await Promise.all([SIGNED.makeKeys(), SIGNED.makeKeys()]);
  text = await SIGNED.signList(ROWS, keys, NOW);
});
const lines = () => text.split('\n');
const swapLine = (t, name, from) => t.replace(new RegExp(`^  "${name}": .*$`, 'm'), () => from.match(new RegExp(`^  "${name}": .*$`, 'm'))[0]);

test('an untouched list is unchanged, in any language', async () => {
  const print = await SIGNED.keyFingerprint(keys);
  expect(print).toMatch(/^([0-9a-f]{4} ){3}[0-9a-f]{4}$/);
  expect(await check(text)).toEqual({ result: 'unchanged', fingerprint: print, exportedAt: '2026-12-24T18:00:00.000Z', count: 3 });
  expect(JSON.parse(text).rows).toEqual(ROWS);
  expect(JSON.parse(text).rows[1]).toMatchObject({ Title: '港の夕暮れ "dusk"\nline two', Creator: 'Zoë Ångström', License: 'unknown' });
  expect(await check(await SIGNED.signList([], keys, NOW))).toMatchObject({ result: 'unchanged', count: 0 });
});

test('the rows have the CSV\'s columns, in order', () => {
  expect('\ufeff' + Object.keys(ROWS[0]).join(',')).toBe(IAL.toCsv([]).trimEnd());
});

test('two lists from one browser have the same fingerprint, another browser\'s differs', async () => {
  const again = await check(await SIGNED.signList(ROWS.slice(1), keys, new Date()));
  const theirs = await check(await SIGNED.signList(ROWS, other, NOW));
  expect([again.result, theirs.result]).toEqual(['unchanged', 'unchanged']);
  expect(again.fingerprint).toBe((await check(text)).fingerprint);
  expect(theirs.fingerprint).not.toBe(again.fingerprint);
});

describe('changed', () => {
  const cases = {
    'a cell': () => text.replace('CC BY 4.0', 'CC BY 3.0'),
    'a letter that looks the same': () => text.replace('Иван', 'Ивaн'),
    'a removed row': () => lines().filter((l, i) => i !== 6).join('\n'),
    'reordered rows': () => { const l = lines(); [l[6], l[7]] = [l[7], l[6]]; return l.join('\n'); },
    'an added row': () => { const l = lines(); l.splice(6, 0, l[6]); return l.join('\n'); },
    'the export time': () => text.replace('T18:00', 'T17:00'),
    'spacing': () => JSON.stringify(JSON.parse(text)),
    'line endings': () => text.replace(/\n/g, '\r\n'),
    'a byte order mark': () => '\ufeff' + text,
    'something after the signature': () => text + '\n',
    'a second set of rows after the signature': () => text.replace(/"\n\}\n$/, '",\n  "rows": []\n}\n'),
    'an emptied signature': () => text.replace(/("signature": ").*"/, '$1"'),
    'a cut signature': () => text.replace(/("signature": ".{40}).*"/, '$1"')
  };
  test.each(Object.entries(cases))('%s', async (name, change) => {
    const now = change();
    expect(now).not.toBe(text);
    expect((await check(now)).result).toBe('changed');
  });

  test('a swapped key, a swapped signature, and a key that isn\'t one', async () => {
    const theirs = await SIGNED.signList(ROWS, other, NOW);
    expect((await check(swapLine(text, 'publicKey', theirs))).result).toBe('changed');
    expect((await check(swapLine(text, 'signature', theirs))).result).toBe('changed');
    expect((await check(text.replace(/("publicKey": ").*"/, '$1AAAA"'))).result).toBe('changed');
  });
});

test('a damaged file, or another kind, is said to be unreadable', async () => {
  const broken = bytes(text);
  broken[broken.indexOf(0xc3)] = 0xff; // half of an accented letter
  const others = [text.slice(0, 400), '', 'null', '[]', '{}', IAL.toCsv([]), JSON.stringify({ license: 'unsplash' }), broken,
    text.replace(/,\n {2}"signature": .*/, ''), text.replace(/("publicKey": ").*"/, '$1%%"')];
  for (const t of others) expect(await check(t)).toEqual({ result: 'unreadable' });
});

test('the private key can\'t be read out', async () => {
  expect(keys.privateKey.extractable).toBe(false);
  await expect(crypto.subtle.exportKey('pkcs8', keys.privateKey)).rejects.toThrow();
  await expect(crypto.subtle.exportKey('jwk', keys.privateKey)).rejects.toThrow();
});

const tools = ['sh', 'sed', 'openssl', 'sha256sum'].every(t => !spawnSync('sh', ['-c', `command -v ${t}`]).status);
(tools ? test : test.skip)('the commands in docs/signed-list.md agree', async () => {
  const commands = file('docs/signed-list.md').match(/```bash\n([\s\S]*?)```/)[1];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-list-'));
  const run = t => {
    fs.writeFileSync(path.join(dir, 'list.json'), t);
    const r = spawnSync('sh', ['-c', commands], { cwd: dir, encoding: 'utf8' });
    return r.stdout + r.stderr;
  };
  try {
    const good = run(text);
    expect(good).toMatch(/Verified OK/);
    expect(good.trim().split('\n').pop()).toBe((await SIGNED.keyFingerprint(keys)).replace(/ /g, ''));
    expect(run(text.replace('CC BY 4.0', 'CC BY 3.0'))).toMatch(/Verification failure/);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('nothing on the page says proof, verified or legal, and nothing is sent', () => {
  for (const f of ['extension/credits.html', 'extension/credits.js', 'extension/signed.js']) {
    expect(file(f)).not.toMatch(/\bproof|\bprove|verified|\blegal/i);
    expect(file(f)).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  }
});
