// docs/store/edge/ and the package for Edge Add-ons, against Microsoft's rules. Edge itself isn't used.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DOCS = ['listing.md', 'privacy-answers.md', 'checklist.md'];
const [listing, privacy, checklist] = DOCS.map(f => read('docs/store/edge/' + f));
const manifest = JSON.parse(read('extension/manifest.json'));

const OTHER_BROWSERS = /\b(Chrome|Chromium|Google Chrome|Firefox|Mozilla|Safari|Opera|Brave|Vivaldi)\b/i;
// The text to paste under a heading.
function block(md, heading) {
  const part = md.split(/^#{2,3} /m).find(s => s.split('\n')[0] === heading);
  if (!part) throw new Error(`no heading "${heading}"`);
  return /```text\n([\s\S]*?)\n```/.exec(part)[1];
}
const blocks = md => [...md.matchAll(/```text\n([\s\S]*?)\n```/g)].map(m => m[1]);

describe('the Edge listing', () => {
  test('name and short description are the package\'s', () => {
    expect(block(listing, 'Extension name')).toBe(manifest.name);
    expect(block(listing, 'Short description')).toBe(manifest.description);
  });

  test('the description and the search terms are within the limits', () => {
    const text = block(listing, 'Description');
    expect(text.length).toBeGreaterThanOrEqual(250);
    expect(text.length).toBeLessThanOrEqual(10000);
    const terms = block(listing, 'Search terms').split('\n');
    expect(terms.length).toBeLessThanOrEqual(7);
    expect(new Set(terms).size).toBe(terms.length);
    terms.forEach(t => expect(t.length).toBeLessThanOrEqual(30));
    expect(terms.join(' ').split(/\s+/).length).toBeLessThanOrEqual(21);
  });

  test('nothing to paste names another browser', () => {
    const texts = [listing, privacy, checklist].flatMap(blocks);
    expect(texts.length).toBeGreaterThanOrEqual(12);
    texts.forEach(t => expect(t).not.toMatch(OTHER_BROWSERS));
  });

  test('every permission, and the optional site access, has a reason', () => {
    const asked = [...manifest.permissions, ...manifest.optional_host_permissions.map(h => 'Optional site access: ' + h)];
    asked.forEach(p => expect(block(privacy, p).length).toBeGreaterThan(50));
    const answered = [...privacy.split(/^## /m).find(s => s.startsWith('Permission')).matchAll(/^### (.*)$/gm)].map(m => m[1]);
    expect(answered.sort()).toEqual(asked.sort());
  });

  test('the pictures are PNGs of exactly the size the listing says', () => {
    const sizes = { Logo: [300, 300], 'Small tile': [440, 280], 'Large tile': [1400, 560] };
    Object.entries(sizes).forEach(([what, size]) => {
      const file = new RegExp(`^\\| ${what}[^|]*\\| \`([^\`]+)\``, 'm').exec(listing)[1];
      const png = fs.readFileSync(path.join(ROOT, file));
      expect(png.toString('latin1', 1, 4)).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(size);
    });
  });

  test('the links between the three files lead somewhere', () => {
    const slug = h => h.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-');
    DOCS.forEach(from => [...read('docs/store/edge/' + from).matchAll(/\]\(([\w-]+\.md)?(?:#([\w-]+))?\)/g)].forEach(([, file, part]) => {
      const text = read('docs/store/edge/' + (file || from));
      if (part) expect([...text.matchAll(/^#+ (.*)$/gm)].map(m => slug(m[1]))).toContain(part);
    }));
  });
});

describe('the Edge package', () => {
  let dir;
  const sh = script => execFileSync('sh', [path.join(dir, 'scripts', script)], { stdio: 'pipe' });
  const zip = end => path.join(dir, 'dist', `creditline-${manifest.version}${end}.zip`);
  const inside = file => new Map(execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n').filter(n => n && !n.endsWith('/'))
    .map(n => [n, execFileSync('unzip', ['-p', file, n]).toString('latin1')]));
  const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creditline-edge-'));
    ['extension', 'scripts'].forEach(d => fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true }));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('differs from the Chrome zip in three sentences, and leaves that zip byte for byte as it was', () => {
    sh('package-extension.sh');
    const before = hash(zip(''));
    sh('package-edge.sh');
    expect(hash(zip(''))).toBe(before);
    expect(fs.readdirSync(path.join(dir, 'dist')).sort()).toEqual([`creditline-${manifest.version}-edge.zip`, `creditline-${manifest.version}.zip`]);

    const chrome = inside(zip('')), edge = inside(zip('-edge'));
    expect([...edge.keys()].sort()).toEqual([...chrome.keys()].sort());
    const changed = [...edge.keys()].filter(f => edge.get(f) !== chrome.get(f)).sort();
    expect(changed).toEqual(['background.js', 'options.html']);
    const lines = changed.flatMap(f => {
      const was = chrome.get(f).split('\n');
      return edge.get(f).split('\n').map((now, i) => [was[i], now]).filter(([a, b]) => a !== b);
    });
    expect(lines).toHaveLength(3);
    lines.forEach(([was, now]) => expect(now).toBe(was.replace('Chrome', 'Microsoft Edge')));
  });

  test('shows no other browser\'s name to anyone', () => {
    sh('package-edge.sh');
    for (const [name, text] of inside(zip('-edge'))) {
      if (!/\.(js|html|json)$/.test(name)) continue;
      // Comments may say Chrome; people don't see them.
      const seen = text.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '').replace(/\bchrome\./g, '');
      seen.split('\n').forEach(line => expect([name, line]).not.toEqual([name, expect.stringMatching(OTHER_BROWSERS)]));
    }
  });

  test('stops when a sentence it changes was reworded', () => {
    const file = path.join(dir, 'extension', 'options.html');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Chrome can only save', 'Chrome only saves'));
    expect(() => sh('package-edge.sh')).toThrow(/should say this once/);
    expect(fs.existsSync(path.join(dir, 'dist'))).toBe(false);
  });
});
