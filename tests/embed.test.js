// Writing the credit into JPEG, PNG and WebP files (extension/embed.js), and how
// background.js uses it. The exiftool tests are skipped where it isn't installed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync, execFileSync } = require('child_process');
const IAL = require('../extension/capture');
const { embedCredit, imageKind, dataUrl } = require('../extension/embed');

const fixture = f => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', f)));
const JPG = fixture('plain.jpg');
const PNG = fixture('plain.png');
// Small WebP files made with Pillow, one of each kind. Animated and lossy-alpha have the extended header.
const WEBP = Object.fromEntries(['lossy', 'lossless', 'lossless-alpha', 'lossy-alpha', 'animated'].map(k => [k, fixture(k + '.webp')]));
const cat = (...parts) => new Uint8Array(Buffer.concat(parts.map(p => Buffer.from(p))));
const text = b => Buffer.from(b).toString('utf8');
const CREDIT = { creator: 'Zoë Lindström 李', title: 'Harbor <b>& "dusk"</b>', credit: 'Photo by Zoë', source: 'https://x.example/p?a=1&b=2', webStatement: 'https://creativecommons.org/licenses/by/4.0/' };

// A JPEG segment put after the start marker, and a PNG chunk put after the header chunk.
const seg = (marker, data) => cat([0xff, marker, (Buffer.from(data).length + 2) >> 8, (Buffer.from(data).length + 2) & 255], data);
const jpgWith = (...segs) => cat(JPG.subarray(0, 2), ...segs, JPG.subarray(2));
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), Buffer.from(data)]);
  const n = Buffer.alloc(4); n.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(body) : crc32(body));
  return Buffer.concat([n, body, crc]);
};
function crc32(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }
const pngWith = (...chunks) => cat(PNG.subarray(0, 33), ...chunks, PNG.subarray(33));

// The chunks of a WebP file, as [type, data], and a file made of chunks.
const chunksOf = b => {
  const out = [], v = Buffer.from(b);
  for (let i = 12; i < v.length;) { const n = v.readUInt32LE(i + 4); out.push([v.toString('latin1', i, i + 4), v.subarray(i + 8, i + 8 + n)]); i += 8 + n + (n % 2); }
  return out;
};
const webpOf = chunks => {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks.flatMap(([type, data]) => {
    const d = Buffer.from(data), n = Buffer.alloc(4); n.writeUInt32LE(d.length);
    return [Buffer.from(type), n, d, Buffer.alloc(d.length % 2)];
  })]);
  const n = Buffer.alloc(4); n.writeUInt32LE(body.length);
  return new Uint8Array(Buffer.concat([Buffer.from('RIFF'), n, body]));
};
const webpWith = (...more) => webpOf([...chunksOf(WEBP['lossy-alpha']), ...more]);
const isPicture = ([type]) => /^(VP8[ L]|ALPH|ANIM|ANMF|ICCP)$/.test(type);

const packet = inner => `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="uuid:7" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:q="http://ns.adobe.com/xap/1.0/rights/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="4">${inner}</rdf:Description></rdf:RDF></x:xmpmeta>`;
const xmpSeg = inner => seg(0xe1, 'http://ns.adobe.com/xap/1.0/\0' + packet(inner));
const xmpWebp = inner => ['XMP ', packet(inner)];
const xmpChunk = inner => chunk('iTXt', 'XML:com.adobe.xmp\0\0\0\0\0' + packet(inner));
// EXIF with one text tag in its first directory.
const exif = (tag, value) => {
  const v = Buffer.from(value + '\0'), b = Buffer.alloc(26);
  b.write('MM\0*', 0, 'latin1'); b.writeUInt32BE(8, 4); b.writeUInt16BE(1, 8);
  b.writeUInt16BE(tag, 10); b.writeUInt16BE(2, 12); b.writeUInt32BE(v.length, 14);
  if (v.length > 4) b.writeUInt32BE(26, 18); else v.copy(b, 18);
  return v.length > 4 ? Buffer.concat([b, v]) : b;
};
const exifSeg = (tag, value) => seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), exif(tag, value)]));
const iptcSeg = (id, value) => {
  const v = Buffer.from(value), rec = Buffer.concat([Buffer.from([0x1c, 2, id, 0, v.length]), v]);
  return seg(0xed, Buffer.concat([Buffer.from('Photoshop 3.0\x008BIM\x04\x04\0\0\0\0\0', 'latin1'), Buffer.from([rec.length]), rec, Buffer.alloc(rec.length % 2)]));
};
// The compressed picture itself: from start-of-scan on, or the IDAT chunks.
const picture = b => {
  if (imageKind(b) === 'jpeg') { let i = 2; while (b[i + 1] !== 0xda) i += 2 + (b[i + 2] << 8 | b[i + 3]); return Buffer.from(b.subarray(i)).toString('hex'); }
  if (imageKind(b) === 'webp') return chunksOf(b).filter(isPicture).map(([type, data]) => type + data.toString('hex')).join();
  let out = '';
  for (let i = 8; i < b.length;) { const n = Buffer.from(b).readUInt32BE(i); if (text(b.subarray(i + 4, i + 8)) === 'IDAT') out += Buffer.from(b.subarray(i, i + 12 + n)).toString('hex'); i += 12 + n; }
  return out;
};

describe.each([['JPEG', JPG, jpgWith, xmpSeg], ['PNG', PNG, pngWith, xmpChunk], ['WebP', WEBP['lossy-alpha'], webpWith, xmpWebp]])('%s', (name, plain, withMeta, xmpBlock) => {
  test('all five fields go in, escaped, and the picture data is the same bytes', () => {
    const out = embedCredit(plain, CREDIT);
    const s = text(out.bytes);
    expect(out.type).toBe('image/' + name.toLowerCase());
    for (const want of ['<rdf:li>Zoë Lindström 李</rdf:li>', 'Harbor &lt;b&gt;&amp; &quot;dusk&quot;&lt;/b&gt;', '<photoshop:Credit>Photo by Zoë<', '<dc:source>https://x.example/p?a=1&amp;b=2<', '<xmpRights:WebStatement>https://creativecommons.org/']) expect(s).toContain(want);
    expect(picture(out.bytes)).toBe(picture(plain));
    expect(picture(plain).length).toBeGreaterThan(20);
  });

  test('what isn\'t known is left out', () => {
    const s = text(embedCredit(plain, { creator: '', title: 'T', credit: '', source: 'https://x.example/', webStatement: '' }).bytes);
    expect(s).not.toMatch(/dc:creator>|photoshop:Credit>|WebStatement>/);
  });

  test('the file\'s own XMP is kept and wins, under any prefix', () => {
    const out = embedCredit(withMeta(xmpBlock('<dc:creator><rdf:Seq><rdf:li>Real Author</rdf:li></rdf:Seq></dc:creator><q:Marked>True</q:Marked>')), CREDIT);
    const s = text(out.bytes);
    expect(s).toContain('Real Author');
    expect(s).toContain('xmp:Rating="4"');
    expect(s).not.toMatch(/Zoë|WebStatement>/);
    expect(s).toContain('<dc:source>');
    expect(s.match(/<\/rdf:RDF>/g)).toHaveLength(1);
    expect(s.match(/rdf:about="uuid:7"/g)).toHaveLength(2);
  });

  test('a second save adds nothing', () => {
    expect(embedCredit(embedCredit(plain, CREDIT).bytes, CREDIT)).toEqual({ reason: 'already' });
  });

  test('damaged or cut-off files are refused at every length, and never thrown on', () => {
    for (let n = 0; n < plain.length; n++) expect(embedCredit(plain.subarray(0, n), CREDIT).reason).toBeTruthy();
    for (let i = 8; i < plain.length; i++) { const bad = plain.slice(); bad[i] ^= 0xff; expect(() => embedCredit(bad, CREDIT)).not.toThrow(); }
  });

  test('XMP that is too unfamiliar to edit safely is refused', () => {
    expect(embedCredit(withMeta(xmpBlock('<!-- </rdf:RDF> -->')), CREDIT)).toEqual({ reason: 'unfamiliar' });
    expect(embedCredit(withMeta(xmpBlock(''), xmpBlock('')), CREDIT)).toEqual({ reason: 'unfamiliar' });
  });
});

describe('WebP', () => {
  const flags = b => chunksOf(b)[0][1][0];
  const size = b => { const h = chunksOf(b)[0][1]; return [h.readUIntLE(4, 3) + 1, h.readUIntLE(7, 3) + 1]; };

  test.each([
    ['lossy', ['VP8X', 'VP8 ', 'XMP '], 0x04],
    ['lossless', ['VP8X', 'VP8L', 'XMP '], 0x04],
    ['lossless-alpha', ['VP8X', 'VP8L', 'XMP '], 0x14],
    ['lossy-alpha', ['VP8X', 'ALPH', 'VP8 ', 'XMP '], 0x14],
    ['animated', ['VP8X', 'ANIM', 'ANMF', 'ANMF', 'ANMF', 'XMP '], 0x06]
  ])('%s: the chunks, the flags, the size and the picture', (kind, types, flag) => {
    const { bytes, type } = embedCredit(WEBP[kind], CREDIT);
    expect(type).toBe('image/webp');
    expect(chunksOf(bytes).map(c => c[0])).toEqual(types);
    expect(flags(bytes)).toBe(flag);
    expect(size(bytes)).toEqual([21, 14]);
    expect(Buffer.from(bytes).readUInt32LE(4)).toBe(bytes.length - 8);
    expect(bytes.length % 2).toBe(0);
    expect(picture(bytes)).toBe(picture(WEBP[kind]));
    expect(embedCredit(bytes, CREDIT)).toEqual({ reason: 'already' });
  });

  test.each(Object.keys(WEBP))('%s: cut short at any length, it is refused', kind => {
    for (let n = 0; n < WEBP[kind].length; n++) expect(embedCredit(WEBP[kind].subarray(0, n), CREDIT).reason).toBeTruthy();
    expect(embedCredit(WEBP[kind].subarray(0, -2), CREDIT)).toEqual({ reason: 'damaged' });
  });

  test('the file given is not written to', () => {
    const before = WEBP.animated.slice();
    embedCredit(WEBP.animated, CREDIT);
    expect(WEBP.animated).toEqual(before);
  });

  test('chunks of other programs stay, after the XMP, and XMP already there stays in its place', () => {
    const types = b => chunksOf(embedCredit(b, CREDIT).bytes).map(c => c[0]).slice(3);
    expect(types(webpWith(['EXIF', exif(0x010f, 'Camera')], ['ABCD', 'odd']))).toEqual(['EXIF', 'XMP ', 'ABCD']);
    expect(types(webpWith(xmpWebp(''), ['ABCD', 'odd']))).toEqual(['XMP ', 'ABCD']);
  });

  test('EXIF Artist and Copyright win, with and without the heading JPEG puts before them', () => {
    for (const heading of ['', 'Exif\0\0']) {
      const made = (tag, value) => text(embedCredit(webpWith(['EXIF', cat(Buffer.from(heading), exif(tag, value))]), CREDIT).bytes);
      expect(made(0x013b, 'Real Author')).not.toMatch(/<dc:creator>|<photoshop:Credit>/);
      expect(made(0x013b, 'Real Author')).toContain('WebStatement>');
      expect(made(0x8298, 'Me')).toContain('<dc:creator>');
      expect(made(0x8298, 'Me')).not.toContain('WebStatement>');
    }
  });

  test('signed, damaged and unfamiliar files are refused', () => {
    const [header, alpha, pixels] = chunksOf(WEBP['lossy-alpha']);
    const [, anim, frame] = chunksOf(WEBP.animated);
    const plain = chunksOf(WEBP.lossy)[0];
    const larger = Buffer.from(header[1]); larger[4]++;
    const why = b => embedCredit(b, CREDIT).reason;
    expect(why(webpWith(['C2PA', 'jumb']))).toBe('signed');
    expect(why(webpOf([plain, ['C2PA', 'jumb']]))).toBe('signed');
    expect(why(webpWith(['EXIF', 'not EXIF at all']))).toBe('damaged');
    expect(why(webpOf([header]))).toBe('damaged');
    expect(why(webpOf([header, pixels, pixels]))).toBe('damaged');
    expect(why(webpOf([['VP8X', larger], alpha, pixels]))).toBe('damaged');
    expect(why(webpOf([chunksOf(WEBP.animated)[0], anim]))).toBe('damaged');
    expect(why(webpOf([chunksOf(WEBP.animated)[0], frame]))).toBe('damaged');
    expect(why(webpOf([]))).toBe('damaged');
    expect(why(webpOf([['VP8 ', Buffer.alloc(20)]]))).toBe('damaged');
    expect(why(webpOf([['VP8L', Buffer.alloc(20)]]))).toBe('damaged');
    expect(why(webpOf([plain, xmpWebp('')]))).toBe('unfamiliar'); // XMP without the extended header
    expect(why(cat(WEBP.lossy, Buffer.from('more')))).toBe('unfamiliar');
  });
});

describe('creator and rights elsewhere in the file', () => {
  const added = b => { const s = text(embedCredit(b, CREDIT).bytes); return { creator: /<dc:creator>/.test(s), credit: /<photoshop:Credit>/.test(s), rights: /WebStatement>/.test(s), title: /<dc:title>/.test(s) }; };
  test('EXIF Artist and Copyright, in both formats', () => {
    expect(added(jpgWith(exifSeg(0x013b, 'Real Author')))).toMatchObject({ creator: false, credit: false, rights: true });
    expect(added(jpgWith(exifSeg(0x8298, 'Me')))).toMatchObject({ creator: true, rights: false });
    expect(added(jpgWith(exifSeg(0x013b, '  ')))).toMatchObject({ creator: true, rights: true });
    expect(added(pngWith(chunk('eXIf', exif(0x013b, 'Real Author'))))).toMatchObject({ creator: false, rights: true });
  });
  test('IPTC by-line, credit, copyright and title', () => {
    expect(added(jpgWith(iptcSeg(80, 'Real Author')))).toMatchObject({ creator: false, credit: false, rights: true });
    expect(added(jpgWith(iptcSeg(110, 'Agency')))).toMatchObject({ creator: false, credit: false });
    expect(added(jpgWith(iptcSeg(116, '© Someone')))).toMatchObject({ creator: true, rights: false });
    expect(added(jpgWith(iptcSeg(5, 'Name')))).toMatchObject({ title: false, creator: true });
  });
  test('PNG text chunks', () => {
    expect(added(pngWith(chunk('tEXt', 'Author\0Someone')))).toMatchObject({ creator: false, rights: true });
    expect(added(pngWith(chunk('tEXt', 'Copyright\0Someone')))).toMatchObject({ creator: true, rights: false });
  });
  test('files a change would break are left alone', () => {
    expect(embedCredit(jpgWith(seg(0xeb, 'JP\0\x01jumb c2pa')), CREDIT).reason).toBe('signed');
    expect(embedCredit(pngWith(chunk('caBX', 'x')), CREDIT).reason).toBe('signed');
    expect(embedCredit(jpgWith(seg(0xe2, 'MPF\0II*\0')), CREDIT).reason).toBe('unfamiliar');
    expect(embedCredit(jpgWith(seg(0xe1, 'http://ns.adobe.com/xmp/extension/\0abc')), CREDIT).reason).toBe('unfamiliar');
    expect(embedCredit(pngWith(chunk('zTXt', 'Raw profile type iptc\0\0x')), CREDIT).reason).toBe('unfamiliar');
    expect(embedCredit(jpgWith(exifSeg(0x013b, 'Real Author').slice(0, 24)), CREDIT).reason).toBe('damaged');
  });
  test('other kinds, by their bytes', () => {
    expect(embedCredit(Buffer.from('GIF89a'), CREDIT)).toEqual({ reason: 'gif' });
    expect(embedCredit(Buffer.from('<!doctype html>'), CREDIT)).toEqual({ reason: 'type' });
  });
  test('a credit too long for a JPEG block leaves the file alone', () => {
    expect(embedCredit(JPG, { ...CREDIT, title: 'x'.repeat(70000) }).reason).toBe('unfamiliar');
  });
  test('the data address decodes to the same bytes', () => {
    const big = new Uint8Array(100001).map((_, i) => i * 7);
    expect(Buffer.from(dataUrl(big, 'image/png').split(',')[1], 'base64').equals(Buffer.from(big))).toBe(true);
  });
});

describe('the credit that goes in', () => {
  const cap = over => ({ title: 'Harbor', photographer: 'Ann Lee', creatorUrl: 'https://unsplash.com/@ann', license: 'Unsplash License', licenseUrl: '', url: 'https://unsplash.com/photos/x', imageSrc: 'https://images.unsplash.com/photo-1', ...over });
  test('a stock photo', () => {
    expect(IAL.embeddedCredit(cap())).toEqual({ creator: 'Ann Lee', title: 'Harbor', credit: 'Photo by Ann Lee on Unsplash', source: 'https://unsplash.com/photos/x', webStatement: 'https://unsplash.com/license' });
  });
  test('an Unsplash+ image never gets the free license link', () => {
    for (const imageSrc of ['https://plus.unsplash.com/premium_photo-1', 'https://images.unsplash.com/premium_photo-1', 'https://cdn.example/x.jpg', '']) expect(IAL.embeddedCredit(cap({ imageSrc })).webStatement).toBe('');
  });
  test('Creative Commons by link or by name; unknown license and creator are blank', () => {
    const page = { url: 'https://x.example/p', imageSrc: 'https://x.example/i.jpg' };
    expect(IAL.embeddedCredit(cap({ ...page, license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.en' }))).toMatchObject({ credit: 'Harbor by Ann Lee, CC BY 4.0', webStatement: 'https://creativecommons.org/licenses/by/4.0/deed.en' });
    expect(IAL.embeddedCredit(cap({ ...page, license: 'CC BY-SA 2.0' })).webStatement).toBe('https://creativecommons.org/licenses/by-sa/2.0/');
    expect(IAL.embeddedCredit(cap({ ...page, license: 'Own work' })).webStatement).toBe('');
    expect(IAL.embeddedCredit(cap({ ...page, license: 'MANUAL CHECK REQUIRED', photographer: 'UNKNOWN', licenseUrl: 'https://x.example/terms' }))).toMatchObject({ creator: '', credit: '', webStatement: '' });
  });
});

const hasExiftool = spawnSync('exiftool', ['-ver']).status === 0;
(hasExiftool ? describe : describe.skip)('read back with exiftool', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'creditline-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = (name, bytes) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, bytes);
    return JSON.parse(execFileSync('exiftool', ['-j', '-G1', '-a', '-all:all', '-validate', '-warning', f]).toString())[0];
  };
  test.each([['a.jpg', JPG], ['a.png', PNG], ...Object.entries(WEBP).map(([k, b]) => [k + '.webp', b])])('%s: every field', (name, plain) => {
    const t = read(name, embedCredit(plain, CREDIT).bytes);
    expect(t).toMatchObject({ 'XMP-dc:Creator': CREDIT.creator, 'XMP-dc:Title': CREDIT.title, 'XMP-photoshop:Credit': CREDIT.credit, 'XMP-dc:Source': CREDIT.source, 'XMP-xmpRights:WebStatement': CREDIT.webStatement });
    expect(t['ExifTool:Validate']).toBe('OK');
  });
  test.each([['b.jpg', jpgWith(xmpSeg('<dc:creator><rdf:Seq><rdf:li>Real Author</rdf:li></rdf:Seq></dc:creator>'), exifSeg(0x8298, 'Me'), iptcSeg(5, 'Name'))],
    ['b.png', pngWith(xmpChunk('<dc:creator><rdf:Seq><rdf:li>Real Author</rdf:li></rdf:Seq></dc:creator>'))],
    ['b.webp', webpWith(xmpWebp('<dc:creator><rdf:Seq><rdf:li>Real Author</rdf:li></rdf:Seq></dc:creator>'))]])('%s: with metadata of its own', (name, file) => {
    const t = read(name, embedCredit(file, CREDIT).bytes);
    expect(t).toMatchObject({ 'XMP-dc:Creator': 'Real Author', 'XMP-xmp:Rating': 4, 'XMP-dc:Source': CREDIT.source });
    if (name === 'b.jpg') expect(t).toMatchObject({ 'IFD0:Copyright': 'Me', 'IPTC:ObjectName': 'Name' });
  });
});
