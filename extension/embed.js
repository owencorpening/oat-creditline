// Writes a credit into an image file as XMP (#48). Pure functions on bytes: no
// chrome.*, nothing decoded or saved again. The picture data is copied as it is.
//
// The rule throughout: when anything is damaged or unfamiliar, change nothing.
// embedCredit then returns { reason } and the caller saves the original.
(function (root) {
  'use strict';

  var NS = {
    dc: 'http://purl.org/dc/elements/1.1/',
    photoshop: 'http://ns.adobe.com/photoshop/1.0/',
    xmpRights: 'http://ns.adobe.com/xap/1.0/rights/',
    tiff: 'http://ns.adobe.com/tiff/1.0/',
    cc: 'http://creativecommons.org/ns#',
    plus: 'http://ns.useplus.org/ldf/xmp/1.0/',
    iptcExt: 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/',
    xmpNote: 'http://ns.adobe.com/xmp/note/'
  };
  var RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
  var XMP_JPEG = 'http://ns.adobe.com/xap/1.0/\0';
  var XMP_JPEG_MORE = 'http://ns.adobe.com/xmp/extension/\0';
  var XMP_PNG = 'XML:com.adobe.xmp';
  var SEGMENT_MAX = 65533; // a JPEG segment's length field counts its own 2 bytes

  function Unusable(reason) { this.reason = reason; }
  function stop(reason) { throw new Unusable(reason); }

  // --- bytes ---
  function ascii(b, from, to) {
    var s = '';
    for (var i = from; i < to; i++) s += String.fromCharCode(b[i]);
    return s;
  }
  function bytesOf(s) { return new TextEncoder().encode(s); }
  function startsWith(b, at, end, text) { return at + text.length <= end && ascii(b, at, at + text.length) === text; }
  function utf8(b) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return stop('damaged'); }
  }
  function u32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
  function join(parts) {
    var n = 0, at = 0;
    parts.forEach(function (p) { n += p.length; });
    var out = new Uint8Array(n);
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }

  // What kind of image the bytes are, whatever the address or server says.
  function imageKind(b) {
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
    if (startsWith(b, 0, b.length, '\x89PNG\r\n\x1a\n')) return 'png';
    if (startsWith(b, 0, b.length, 'RIFF') && startsWith(b, 8, b.length, 'WEBP')) return 'webp';
    if (startsWith(b, 0, b.length, 'GIF8')) return 'gif';
    return '';
  }

  // --- what the file already says ---
  // has: { creator, rights, title, source }, true when the file has that already.

  // EXIF: Artist, XPAuthor and Copyright in the first directory.
  function readExif(b, from, end, has) {
    var le = b[from] === 0x49;
    if (end - from < 8 || b[from] !== b[from + 1] || (!le && b[from] !== 0x4d)) stop('damaged');
    var n16 = function (i) { if (i + 2 > end) stop('damaged'); return le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]; };
    var n32 = function (i) { return le ? (n16(i) + n16(i + 2) * 65536) : (n16(i) * 65536 + n16(i + 2)); };
    if (n16(from + 2) !== 42) stop('damaged');
    var dir = from + n32(from + 4);
    for (var i = 0, n = n16(dir); i < n; i++) {
      var at = dir + 2 + i * 12, tag = n16(at);
      if (tag !== 0x013b && tag !== 0x9c9d && tag !== 0x8298) continue;
      var size = n32(at + 4), start = size > 4 ? from + n32(at + 8) : at + 8;
      if (start + size > end) stop('damaged');
      if (/[^\0\s]/.test(ascii(b, start, start + size))) has[tag === 0x8298 ? 'rights' : 'creator'] = true;
    }
  }

  // IPTC inside Photoshop's block: by-line and credit, copyright, title.
  function readPhotoshop(b, has) {
    for (var i = 0; i + 12 <= b.length && startsWith(b, i, b.length, '8BIM');) {
      var id = (b[i + 4] << 8) | b[i + 5];
      var at = i + 6 + b[i + 6] + 1;
      if ((at - i) % 2) at++;
      var size = u32(b, at);
      at += 4;
      if (at + size > b.length) stop('damaged');
      if (id === 0x0404) readIptc(b, at, at + size, has);
      i = at + size + (size % 2);
    }
  }
  function readIptc(b, i, end, has) {
    var FIELDS = { 80: 'creator', 110: 'creator', 116: 'rights', 5: 'title' };
    while (i + 5 <= end && b[i] === 0x1c) {
      var size = (b[i + 3] << 8) | b[i + 4];
      if (size > 32767 || i + 5 + size > end) stop('damaged');
      if (b[i + 1] === 2 && FIELDS[b[i + 2]] && ascii(b, i + 5, i + 5 + size).trim()) has[FIELDS[b[i + 2]]] = true;
      i += 5 + size;
    }
  }

  // Whether an XMP packet has a property, under whatever prefix it uses.
  function hasProperty(xmp, ns, name) {
    var re = /xmlns:([\w.-]+)\s*=\s*["']([^"']*)["']/g, m;
    while ((m = re.exec(xmp))) {
      if (m[2] !== ns) continue;
      if (new RegExp('[<\\s]' + m[1].replace(/[.-]/g, '\\$&') + ':' + name + '[\\s=>/]').test(xmp)) return true;
    }
    return false;
  }
  function readXmp(xmp, has) {
    var any = function (list) { return list.some(function (p) { return hasProperty(xmp, NS[p[0]], p[1]); }); };
    if (any([['dc', 'creator'], ['photoshop', 'Credit'], ['tiff', 'Artist'], ['cc', 'attributionName'], ['plus', 'ImageCreator'], ['iptcExt', 'AOCreator']])) has.creator = true;
    if (any([['dc', 'rights'], ['xmpRights', '\\w+'], ['tiff', 'Copyright'], ['cc', 'license'], ['plus', '\\w+']])) has.rights = true;
    if (any([['dc', 'title']])) has.title = true;
    if (any([['dc', 'source']])) has.source = true;
  }

  // --- the credit as XMP ---
  function xml(text) {
    return String(text).replace(/[^\t\n\r\u0020-\uD7FF\uD800-\uDFFF\uE000-\uFFFD]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // The fields to add: those with a value that the file doesn't have already.
  // Its creator wins over our creator and credit; its rights over our license.
  function fieldsToAdd(credit, has) {
    var out = [];
    var add = function (value, there, open, close) { if (value && !there) out.push(open + xml(value) + close); };
    add(credit.creator, has.creator, '<dc:creator><rdf:Seq><rdf:li>', '</rdf:li></rdf:Seq></dc:creator>');
    add(credit.credit, has.creator, '<photoshop:Credit>', '</photoshop:Credit>');
    add(credit.title, has.title, '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">', '</rdf:li></rdf:Alt></dc:title>');
    add(credit.source, has.source, '<dc:source>', '</dc:source>');
    add(credit.webStatement, has.rights, '<xmpRights:WebStatement>', '</xmpRights:WebStatement>');
    return out;
  }
  function description(fields, about) {
    return '<rdf:Description xmlns:rdf="' + RDF + '" rdf:about="' + about + '" xmlns:dc="' + NS.dc + '" xmlns:photoshop="' + NS.photoshop +
      '" xmlns:xmpRights="' + NS.xmpRights + '">' + fields.join('') + '</rdf:Description>';
  }
  // A new packet, or the file's own with ours added at the end of it.
  function packet(fields, existing) {
    if (existing === null) {
      return '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="' + RDF + '">' +
        description(fields, '') + '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
    }
    var ends = existing.match(/<\/[\w.-]+:RDF\s*>/g);
    if (!ends || ends.length !== 1 || /<!--|<!\[CDATA\[|<!DOCTYPE/i.test(existing)) stop('unfamiliar');
    var about = existing.match(/\s[\w.-]+:about\s*=\s*"([^"<]*)"/) || existing.match(/\s[\w.-]+:about\s*=\s*'([^'"<]*)'/);
    var at = existing.indexOf(ends[0]);
    return existing.slice(0, at) + description(fields, about ? about[1] : '') + existing.slice(at);
  }

  // --- JPEG ---
  function embedJpeg(b, credit) {
    var has = {}, xmpAt = null, xmp = null, insertAt = 2, leading = true, photoshop = [], frame = false, i = 2;
    for (;;) {
      if (b[i] !== 0xff) stop('damaged');
      while (b[i + 1] === 0xff) i++;
      var marker = b[i + 1], size = (b[i + 2] << 8) | b[i + 3], data = i + 4, end = i + 2 + size;
      if (i + 4 > b.length || size < 2 || end > b.length || marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd9)) stop('damaged');
      if (marker === 0xda) break;
      if (marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) frame = true;
      var isExif = marker === 0xe1 && startsWith(b, data, end, 'Exif\0');
      if (isExif) readExif(b, data + 6, end, has);
      if (marker === 0xe1 && startsWith(b, data, end, XMP_JPEG)) {
        if (xmp !== null) stop('unfamiliar');
        xmp = utf8(b.subarray(data + XMP_JPEG.length, end));
        xmpAt = [i, end];
      }
      // Metadata split over several blocks; several pictures in one file, found
      // by their position; a signature over the file, which a change would break.
      if (marker === 0xe1 && startsWith(b, data, end, XMP_JPEG_MORE)) stop('unfamiliar');
      if (marker === 0xe2 && startsWith(b, data, end, 'MPF\0')) stop('unfamiliar');
      if (marker === 0xeb) stop('signed');
      if (marker === 0xed && startsWith(b, data, end, 'Photoshop 3.0\0')) photoshop.push(b.subarray(data + 14, end));
      if (leading && (marker === 0xe0 || isExif)) insertAt = end;
      else leading = false;
      i = end;
    }
    if (!frame) stop('damaged');
    // Cut off: no end-of-image marker after the picture data began.
    for (var e = b.length - 2; e > i && !(b[e] === 0xff && b[e + 1] === 0xd9);) e--;
    if (e <= i) stop('damaged');

    readPhotoshop(join(photoshop), has);
    if (xmp !== null) readXmp(xmp, has);
    var fields = fieldsToAdd(credit, has);
    if (!fields.length) stop('already');
    var body = bytesOf(XMP_JPEG + packet(fields, xmp));
    if (body.length + 2 > SEGMENT_MAX) stop('unfamiliar');
    var head = new Uint8Array([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]);
    var at = xmpAt || [insertAt, insertAt];
    return join([b.subarray(0, at[0]), head, body, b.subarray(at[1])]);
  }

  // --- PNG ---
  var CRC = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function crc32(b, from, end) {
    var v = 0xffffffff;
    for (var i = from; i < end; i++) v = CRC[(v ^ b[i]) & 255] ^ (v >>> 8);
    return (v ^ 0xffffffff) >>> 0;
  }
  function number(v) { return new Uint8Array([v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]); }
  function chunk(type, data) {
    var body = join([bytesOf(type), data]);
    return join([number(data.length), body, number(crc32(body, 0, body.length))]);
  }

  function embedPng(b, credit) {
    var has = {}, xmp = null, xmpAt = null, insertAt = 0, pixels = false, ended = false;
    var TEXT = { author: 'creator', artist: 'creator', copyright: 'rights', title: 'title' };
    for (var i = 8; i < b.length && !ended;) {
      if (i + 12 > b.length) stop('damaged');
      var size = u32(b, i), type = ascii(b, i + 4, i + 8), data = i + 8, end = data + size;
      if (end + 4 > b.length || crc32(b, i + 4, end) !== u32(b, end)) stop('damaged');
      if ((i === 8) !== (type === 'IHDR')) stop('damaged');
      if (type === 'IHDR') insertAt = end + 4;
      if (type === 'IDAT') pixels = true;
      if (type === 'IEND') ended = true;
      if (type === 'caBX') stop('signed');
      if (type === 'eXIf') readExif(b, data, end, has);
      if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
        var zero = b.indexOf(0, data);
        if (zero < 0 || zero >= end) stop('damaged');
        var key = ascii(b, data, zero);
        if (/^Raw profile type/i.test(key)) stop('unfamiliar'); // EXIF, IPTC or XMP packed as text
        if (TEXT[key.toLowerCase()] && zero + 1 < end) has[TEXT[key.toLowerCase()]] = true;
        if (type === 'iTXt' && key === XMP_PNG) {
          if (xmp !== null || b[zero + 1] !== 0) stop('unfamiliar'); // two packets, or a compressed one
          var lang = b.indexOf(0, zero + 3), translated = lang < 0 ? -1 : b.indexOf(0, lang + 1);
          if (translated < 0 || translated >= end) stop('damaged');
          xmp = utf8(b.subarray(translated + 1, end));
          xmpAt = [i, end + 4];
        }
      }
      i = end + 4;
    }
    if (!pixels || !ended) stop('damaged');
    if (xmp !== null) readXmp(xmp, has);
    var fields = fieldsToAdd(credit, has);
    if (!fields.length) stop('already');
    var made = chunk('iTXt', bytesOf(XMP_PNG + '\0\0\0\0\0' + packet(fields, xmp)));
    var at = xmpAt || [insertAt, insertAt];
    return join([b.subarray(0, at[0]), made, b.subarray(at[1])]);
  }

  // --- WebP ---
  // Chunks in a RIFF container, sizes little-endian, each padded to an even length:
  // https://developers.google.com/speed/webp/docs/riff_container
  var VP8X_ALPHA = 0x10, VP8X_XMP = 0x04, VP8X_ANIMATION = 0x02;
  function le(b, i, count) {
    var v = 0;
    while (count--) v = v * 256 + b[i + count];
    return v;
  }
  function leBytes(v, count) {
    var out = new Uint8Array(count);
    for (var i = 0; i < count; i++) { out[i] = v % 256; v = Math.floor(v / 256); }
    return out;
  }
  function riffChunk(type, data) {
    return join([bytesOf(type), leBytes(data.length, 4), data, new Uint8Array(data.length % 2)]);
  }

  // A picture's own size, and whether it says it has transparency.
  function webpPicture(b, type, data, end) {
    var out;
    if (type === 'VP8 ') {
      if (end - data < 10 || (b[data] & 1) || !startsWith(b, data + 3, end, '\x9d\x01\x2a')) stop('damaged');
      out = { width: le(b, data + 6, 2) & 0x3fff, height: le(b, data + 8, 2) & 0x3fff, alpha: false };
    } else {
      if (end - data < 5 || b[data] !== 0x2f || b[data + 4] >> 5) stop('damaged');
      var bits = le(b, data + 1, 4);
      out = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!((bits >>> 28) & 1) };
    }
    if (!out.width || !out.height) stop('damaged');
    return out;
  }

  function embedWebp(b, credit) {
    // Bytes missing at the end, or some after it that the file doesn't count.
    var length = b.length < 12 ? -1 : le(b, 4, 4) + 8;
    if (length !== b.length) stop(length > b.length || length < 0 ? 'damaged' : 'unfamiliar');
    var has = {}, header = -1, picture = null, frames = 0, animation = false, others = false, xmp = null, xmpAt = null, insertAt = 0;
    for (var i = 12; i < b.length;) {
      if (i + 8 > b.length) stop('damaged');
      var type = ascii(b, i, i + 4), size = le(b, i + 4, 4), data = i + 8, end = data + size, next = end + (size % 2);
      if (next > b.length) stop('damaged');
      if (type === 'C2PA') stop('signed');
      if (type === 'VP8X') {
        if (i !== 12 || size < 10) stop('damaged');
        header = data;
      } else if (type === 'VP8 ' || type === 'VP8L') {
        if (picture) stop('damaged');
        picture = webpPicture(b, type, data, end);
      } else {
        others = true;
        if (type === 'ANIM') animation = true;
        if (type === 'ANMF') {
          if (size < 24) stop('damaged');
          frames++;
        }
        // Some programs put JPEG's 'Exif' heading before the EXIF.
        if (type === 'EXIF') readExif(b, data + (startsWith(b, data, end, 'Exif\0\0') ? 6 : 0), end, has);
        if (type === 'XMP ') {
          if (xmp !== null) stop('unfamiliar');
          xmp = utf8(b.subarray(data, end));
          xmpAt = [i, next];
        }
      }
      // XMP belongs after the picture and the EXIF, before chunks of other programs.
      if (/^(VP8[ LX]|ICCP|ANIM|ANMF|ALPH|EXIF)$/.test(type)) insertAt = next;
      i = next;
    }

    var start;
    if (header < 0) {
      // A plain file is one picture and nothing else. XMP needs the extended header.
      if (!picture) stop('damaged');
      if (others) stop('unfamiliar');
      start = riffChunk('VP8X', join([new Uint8Array([VP8X_XMP | (picture.alpha ? VP8X_ALPHA : 0), 0, 0, 0]),
        leBytes(picture.width - 1, 3), leBytes(picture.height - 1, 3)]));
    } else {
      if (b[header] & VP8X_ANIMATION) {
        if (!animation || !frames || picture) stop('damaged');
      } else if (!picture || picture.width !== le(b, header + 4, 3) + 1 || picture.height !== le(b, header + 7, 3) + 1) stop('damaged');
      start = b.slice(12, header + 10);
      start[8] |= VP8X_XMP;
    }
    if (xmp !== null) readXmp(xmp, has);
    var fields = fieldsToAdd(credit, has);
    if (!fields.length) stop('already');
    var at = xmpAt || [insertAt, insertAt];
    var body = join([bytesOf('WEBP'), start, b.subarray(header < 0 ? 12 : header + 10, at[0]),
      riffChunk('XMP ', bytesOf(packet(fields, xmp))), b.subarray(at[1])]);
    return join([bytesOf('RIFF'), leBytes(body.length, 4), body]);
  }

  var EMBED = { jpeg: embedJpeg, png: embedPng, webp: embedWebp };

  // bytes: Uint8Array. credit: { creator, title, credit, source, webStatement },
  // blank for what isn't known. Returns { bytes, type } with the credit in the
  // file, or { reason } and the original is to be used: 'gif', 'type',
  // 'damaged', 'unfamiliar', 'signed', 'already' (the file has its own).
  function embedCredit(bytes, credit) {
    try {
      var kind = imageKind(bytes);
      if (!EMBED[kind]) return { reason: kind || 'type' };
      return { bytes: EMBED[kind](bytes, credit), type: 'image/' + kind };
    } catch (e) {
      return { reason: e instanceof Unusable ? e.reason : 'damaged' };
    }
  }

  // The bytes as an address chrome.downloads takes. A service worker can't make
  // a blob: address.
  function dataUrl(bytes, type) {
    var parts = [];
    for (var i = 0; i < bytes.length; i += 32766) parts.push(btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + 32766))));
    return 'data:' + type + ';base64,' + parts.join('');
  }

  var api = { embedCredit: embedCredit, imageKind: imageKind, dataUrl: dataUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IALEmbed = api;
})(typeof self !== 'undefined' ? self : this);
