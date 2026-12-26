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
  made('=1+1 مرفأ 🌅 \u2028 \ud800', 'Иван'),
  made('Dunes', 'Smith, "Bo"\r\nمريم 👩‍👩‍👧 O\'Neil')
]);

let keys, other, text, otherList; // otherList: signed with the same key
beforeAll(async () => {
  [keys, other] = await Promise.all([SIGNED.makeKeys(), SIGNED.makeKeys()]);
  text = await SIGNED.signList(ROWS, keys, NOW);
  otherList = await SIGNED.signList(ROWS.slice(1), keys, NOW);
});
const lines = () => text.split('\n');
const swapLine = (t, name, from) => t.replace(new RegExp(`^  "${name}": .*$`, 'm'), () => from.match(new RegExp(`^  "${name}": .*$`, 'm'))[0]);

test('an untouched list is unchanged, in any language', async () => {
  const print = await SIGNED.keyFingerprint(keys);
  expect(print).toMatch(/^([0-9a-f]{4} ){3}[0-9a-f]{4}$/);
  expect(await check(text)).toEqual({ result: 'unchanged', fingerprint: print, exportedAt: '2026-12-24T18:00:00.000Z', count: 4 });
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

const CHANGES = {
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
    'a cut signature': () => text.replace(/("signature": ".{40}).*"/, '$1"'),
    'rows after the signature, which a reader would take': () => text.replace(/"\n\}\n$/, '"\n  ,"rows": [{"Title": "Forged"}]\n}\n'),
    'rows on the signature\'s own line': () => text.replace(/"\n\}\n$/, '", "rows": [{"Title": "Forged"}], "z": "z"\n}\n'),
    'a signature from another list': () => swapLine(text, 'signature', otherList)
};

describe('changed', () => {
  test.each(Object.entries(CHANGES))('%s', async (name, change) => {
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

const have = names => names.every(t => !spawnSync('sh', ['-c', `command -v ${t}`]).status);
describe('the commands in docs/signed-list.md, as written', () => {
  const it = have(['sh', 'sed', 'cmp', 'openssl', 'sha256sum']) ? test : test.skip;
  const commands = file('docs/signed-list.md').match(/```bash\n([\s\S]*?)```/)[1];
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-list-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true }); });
  const run = t => {
    fs.writeFileSync(path.join(dir, 'list.json'), t);
    const r = spawnSync('sh', ['-c', commands], { cwd: dir, encoding: 'utf8' });
    return r.stdout + r.stderr;
  };

  it('an untouched list passes, with the fingerprint the page shows', async () => {
    const answer = run(text);
    expect(answer).toMatch(/^Verified OK$/m);
    expect(answer.trim().split('\n').pop()).toBe((await SIGNED.keyFingerprint(keys)).replace(/ /g, ''));
  });

  // In the folder of a list that passed, so files left from that one can't help.
  it.each(Object.entries(CHANGES))('%s', async (name, change) => {
    expect(run(text)).toMatch(/Verified OK/);
    const now = change();
    expect(run(now)).not.toMatch(/Verified OK/);
    expect((await check(now)).result).not.toBe('unchanged');
  });

  (have(['soffice']) ? it : test.skip)('opened and saved by LibreOffice', async () => {
    const list = path.join(dir, 'opened.json'), out = path.join(dir, 'out');
    fs.writeFileSync(list, text);
    execFileSync('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--infilter=Text (encoded):UTF8',
      '--convert-to', 'txt:Text (encoded):UTF8', '--outdir', out, list], { stdio: 'ignore', timeout: 50000 });
    const saved = fs.readFileSync(path.join(out, 'opened.txt'));
    expect(saved.toString('utf8')).toContain('Zoë Ångström'); // it is the list
    expect(run(saved)).not.toMatch(/Verified OK/);
    expect((await check(saved)).result).toBe('changed');
  }, 60000);
});

test('a key whose halves don\'t belong together never gives a list', async () => {
  await expect(SIGNED.signList(ROWS, { privateKey: keys.privateKey, publicKey: other.publicKey }, NOW)).rejects.toThrow(/key/);
});

test('nothing on the page says proof, verified or legal, and nothing is sent', () => {
  for (const f of ['extension/credits.html', 'extension/credits.js', 'extension/signed.js']) {
    expect(file(f)).not.toMatch(/\bproof|\bprove|verified|\blegal/i);
    expect(file(f)).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  }
});
