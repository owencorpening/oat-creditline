// Pure capture helpers shared by the service worker and the Jest tests.
// No chrome.* calls here.
(function (root) {
  // Each free stock site has its own license; none of them is CC0.
  var LICENSES = {
    'unsplash.com': 'Unsplash License',
    'pexels.com':   'Pexels License',
    'pixabay.com':  'Pixabay Content License'
  };

  function toCamelCase(str) {
    str = String(str || '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
    if (!str) return '';
    return str.split(/\s+/).map(function (w, i) {
      return i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join('');
  }

  function hostOf(url) {
    var m = String(url || '').match(/^(?:https?:\/\/)?([^\/?#:]+)/i);
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }

  function detectLicense(url) {
    var host = hostOf(url);
    for (var site in LICENSES) {
      if (host === site || host.slice(-(site.length + 1)) === '.' + site) return LICENSES[site];
    }
    return 'MANUAL CHECK REQUIRED';
  }

  // Unsplash+ images need a subscription and have their own license. Unsplash
  // serves them from plus.unsplash.com, under names that start premium_photo.
  var UNSPLASH_PLUS = 'Unsplash+ License';
  var UNSPLASH_PLUS_URL = 'https://help.unsplash.com/en/articles/6604652-what-is-the-unsplash-license';
  function isUnsplashPlus(imageSrc) {
    var host = hostOf(imageSrc);
    return host === 'plus.unsplash.com' || (/(^|\.)unsplash\.com$/.test(host) && /premium_photo/.test(imageSrc));
  }
  // An image from the address Unsplash's free photos use.
  function isUnsplashFree(imageSrc) {
    return hostOf(imageSrc) === 'images.unsplash.com' && !isUnsplashPlus(imageSrc);
  }

  // Unsplash serves images without an extension in the path but exposes fm= in the query.
  function getExt(url) {
    if (!url) return '.jpg';
    var path = String(url).split('?')[0].split('#')[0];
    var m = path.match(/\.(jpe?g|png|webp|gif)$/i);
    if (m) return '.' + m[1].toLowerCase().replace('jpeg', 'jpg');
    var fm = String(url).match(/[?&]fm=(jpe?g|png|webp|gif)/i);
    if (fm) return '.' + fm[1].toLowerCase().replace('jpeg', 'jpg');
    return '.jpg';
  }

  // A Creative Commons license's name from its link: CC BY-SA 4.0, CC0 1.0,
  // Public Domain Mark 1.0. Empty for anything else.
  function ccLicenseName(url) {
    var m = String(url || '').match(/creativecommons\.org\/licenses\/(by(?:-nc)?(?:-sa|-nd)?)\/(\d+(?:\.\d+)?)/i);
    if (m) return 'CC ' + m[1].toUpperCase() + ' ' + m[2];
    m = String(url || '').match(/creativecommons\.org\/publicdomain\/(zero|mark)\/(\d+(?:\.\d+)?)/i);
    if (m) return (m[1].toLowerCase() === 'zero' ? 'CC0 ' : 'Public Domain Mark ') + m[2];
    return '';
  }

  // The license, and where it came from: Unsplash+ by the image's address; else
  // the stock site's own license by the page's address; else what the page states
  // (credit, from readPageCredit); else MANUAL CHECK REQUIRED. On Unsplash, an
  // image that isn't clearly a free one is left to the author: plusPage is true
  // on the page of an Unsplash+ photo.
  function chooseLicense(url, credit, imageSrc, plusPage) {
    if (isUnsplashPlus(imageSrc)) return { license: UNSPLASH_PLUS, licenseUrl: UNSPLASH_PLUS_URL, from: 'the image\u2019s address' };
    var bySite = detectLicense(url);
    if (bySite === 'Unsplash License' && imageSrc && (plusPage || !isUnsplashFree(imageSrc))) {
      return { license: 'MANUAL CHECK REQUIRED', licenseUrl: '', from: '' };
    }
    if (bySite !== 'MANUAL CHECK REQUIRED') return { license: bySite, licenseUrl: '', from: 'site' };
    credit = credit || {};
    var name = ccLicenseName(credit.licenseUrl) || ccLicenseName(credit.licenseText) || String(credit.licenseText || '').trim();
    if (!name && credit.licenseUrl) name = credit.licenseUrl;
    if (name) return { license: name, licenseUrl: credit.licenseUrl || '', from: credit.how || 'the page' };
    return { license: 'MANUAL CHECK REQUIRED', licenseUrl: '', from: '' };
  }

  // The entries of a srcset, as [{ url, kind: 'w' or 'x', size }]. Addresses can
  // hold commas (auto=compress,format), so an address ends at a space.
  function parseSrcset(srcset) {
    var out = [], rest = String(srcset || ''), m;
    while ((m = rest.match(/^[\s,]*([^\s,]\S*)([\s\S]*)$/))) {
      var url = m[1], size = '';
      rest = m[2];
      if (/,$/.test(url)) url = url.replace(/,+$/, '');
      else {
        var end = rest.indexOf(',');
        size = (end === -1 ? rest : rest.slice(0, end)).trim();
        rest = end === -1 ? '' : rest.slice(end + 1);
      }
      var d = size === '' ? ['', '1', 'x'] : size.match(/^(\d+(?:\.\d+)?)(w|x)(?:\s+\d+h)?$/);
      if (d) out.push({ url: url, kind: d[2], size: parseFloat(d[1]) });
    }
    return out;
  }

  function resolve(url, base) {
    try {
      var u = new URL(url, base);
      return /^https?:$/.test(u.protocol) ? u.href : '';
    } catch (e) { return ''; }
  }

  // Formats CreditLine names correctly. Others (AVIF, TIFF, SVG) aren't switched to.
  function usableFormat(url, type) {
    if (type && !/^image\/(jpe?g|png|webp|gif)$/i.test(type)) return false;
    return !/\.(avif|heic|jxl|svg|tiff?|pdf|djvu|webm|og[gv]|stl|xcf)$/i.test(url.split(/[?#]/)[0]);
  }

  // True when a Wikimedia address is a preview of this original: the preview's
  // path is .../thumb/3/3f/Name.jpg/960px-Name.jpg, the original's .../3/3f/Name.jpg.
  function isWikimediaPreview(shown, original) {
    try {
      var s = new URL(shown), o = new URL(original);
      if (!/\.wikimedia\.org$/.test(s.hostname) || !/\.wikimedia\.org$/.test(o.hostname)) return false;
      return s.pathname.indexOf('/thumb/') !== -1 &&
        decodeURIComponent(s.pathname).replace('/thumb/', '/').replace(/\/[^\/]+$/, '') === decodeURIComponent(o.pathname);
    } catch (e) { return false; }
  }

  // The largest version the page offers of the image it is showing, or the shown
  // address itself. offered is what scrapePage found on that one image:
  //   base: the page's address; src: the img's src;
  //   sets: [{ srcset, media, type, img }], its <picture> sources and its own srcset;
  //   original: on a Commons file page, the original file it links to.
  // Every answer is an address the page gave. When the shown copy isn't in the
  // lists there is no telling how they relate, so it stays.
  function largestVersion(shown, offered) {
    if (!shown || !offered) return shown;
    // Unsplash+ previews are watermarked; larger ones are for subscribers.
    if (isUnsplashPlus(shown)) return shown;
    var original = resolve(offered.original, offered.base);
    if (original && usableFormat(original) && isWikimediaPreview(shown, original)) return original;

    var sets = (offered.sets || []).map(function (s) {
      var list = parseSrcset(s.srcset).map(function (c) { return { url: resolve(c.url, offered.base), kind: c.kind, size: c.size }; });
      // With densities, the img's src is the 1x version.
      if (s.img && offered.src && !list.some(function (c) { return c.kind === 'w'; })) {
        list.push({ url: resolve(offered.src, offered.base), kind: 'x', size: 1 });
      }
      return { list: list.filter(function (c) { return c.url; }), media: s.media || '', type: s.type || '' };
    });
    var here = null, media = '';
    sets.forEach(function (s) {
      s.list.forEach(function (c) { if (!here && c.url === shown) { here = c; media = s.media; } });
    });
    if (!here) return shown;
    var best = here;
    sets.forEach(function (s) {
      // A <source> for another screen can be a different crop, or another picture.
      if (s.media !== media) return;
      s.list.forEach(function (c) {
        if (c.kind === here.kind && c.size > best.size && usableFormat(c.url, s.type)) best = c;
      });
    });
    return best.url;
  }

  // Turns what was scraped from the page (plus a right-clicked image, if any)
  // into a capture: what the review dialog shows and the sidecar is made from.
  function buildCapture(page, clickedSrc) {
    var title = String(page.title || '').replace(/\s+/g, ' ').trim();
    var name = toCamelCase(title) || 'newImage';
    var shown = clickedSrc || page.imageSrc || '';
    var imageSrc = largestVersion(shown, page.offered);
    var lic = chooseLicense(page.url, page.credit, imageSrc, page.plusPage);
    var creator = page.photographer || (page.credit && page.credit.creator) || '';
    var cap = {
      name: name,
      title: title,
      url: page.url,
      photographer: creator || 'UNKNOWN',
      creatorUrl: page.creatorUrl || '',
      license: lic.license,
      licenseUrl: lic.licenseUrl,
      licenseFrom: lic.from,
      imageSrc: imageSrc
    };
    // Saved instead if the larger version can't be downloaded.
    if (imageSrc !== shown) cap.shownSrc = shown;
    return cap;
  }

  // The same capture with the copy the page was showing.
  function shownCopy(capture) {
    var out = {};
    Object.keys(capture).forEach(function (k) { if (k !== 'shownSrc') out[k] = capture[k]; });
    out.imageSrc = capture.shownSrc;
    return out;
  }

  // Only a stock site's license is known for certain; anything else is shown to
  // the author to check or correct before it is saved.
  function needsReview(capture) {
    return capture.licenseFrom !== 'site';
  }

  // What the review dialog says above its fields.
  function reviewNote(capture) {
    if (capture.license === UNSPLASH_PLUS) {
      return 'This is an Unsplash+ image. Using it needs an Unsplash+ subscription; the free Unsplash License doesn\u2019t cover it.';
    }
    if (capture.licenseFrom) return 'Found in ' + capture.licenseFrom + '. Correct anything that isn\u2019t right.';
    if (detectLicense(capture.url) === 'Unsplash License') {
      return 'CreditLine can\u2019t tell whether this image is free or Unsplash+, which needs a subscription. ' +
        'Type the license if you know it; left as it is, it\u2019s saved as license unknown.';
    }
    return 'The page doesn\u2019t state a license. Type it if you know it; left as it is, it\u2019s saved as license unknown.';
  }

  // The author's corrections from the review dialog, applied to a capture. A
  // license they changed is theirs: its link is dropped unless they pasted a
  // Creative Commons link, which is turned into its name. Emptied, it is unknown.
  function applyReview(capture, edited) {
    var out = {};
    Object.keys(capture).forEach(function (k) { out[k] = capture[k]; });
    var creator = String(edited.photographer || '').trim();
    out.photographer = creator || 'UNKNOWN';
    var url = String(edited.url || '').trim();
    if (url) out.url = url;
    var license = String(edited.license || '').trim();
    if (license !== capture.license) {
      var cc = ccLicenseName(license);
      if (cc) {
        out.license = cc;
        out.licenseUrl = /^https?:/i.test(license) ? license : '';
      } else if (license && license !== 'MANUAL CHECK REQUIRED') {
        out.license = license;
        out.licenseUrl = '';
      } else {
        out.license = 'MANUAL CHECK REQUIRED';
        out.licenseUrl = '';
      }
      out.licenseFrom = out.license === 'MANUAL CHECK REQUIRED' ? '' : 'entered by you';
    }
    return out;
  }

  // The license as Draftsman's local folder reads it: a short id, plus the
  // version and link of a Creative Commons license. unknown when nobody could
  // tell; text the author typed that isn't one of these is kept as typed, and
  // Draftsman asks before using it.
  var SITE_IDS = { 'Unsplash License': 'unsplash', 'Pexels License': 'pexels', 'Pixabay Content License': 'pixabay' };
  function licenseFields(capture) {
    var name = String(capture.license || '').trim();
    var out = {};
    if (!name || name === 'MANUAL CHECK REQUIRED') return { license: 'unknown' };
    if (SITE_IDS[name]) return { license: SITE_IDS[name] };
    if (name === UNSPLASH_PLUS) return { license: 'unsplash-plus', licenseUrl: UNSPLASH_PLUS_URL };
    var m = name.match(/^CC (BY(?:-NC)?(?:-SA|-ND)?) (\d+(?:\.\d+)?)$/i) ||
            name.match(/^(CC0) (\d+(?:\.\d+)?)$/i) ||
            name.match(/^(Public Domain Mark) (\d+(?:\.\d+)?)$/i);
    if (m) {
      var id = m[1].toLowerCase();
      out.license = id === 'cc0' ? 'cc0' : id === 'public domain mark' ? 'pdm' : 'cc-' + id;
      out.licenseVersion = m[2];
    } else {
      out.license = name;
    }
    if (capture.licenseUrl) out.licenseUrl = capture.licenseUrl;
    return out;
  }

  function isUnknown(capture) {
    return licenseFields(capture).license === 'unknown';
  }

  // The sidecar saved beside each image, <image>.json, in the format
  // Draftsman's local folder reads (license, title, creator, creatorUrl,
  // sourceUrl), plus three it doesn't need: imageUrl, capturedAt, capturedWith.
  function sidecar(capture, version, now) {
    var out = licenseFields(capture);
    var lic = { license: out.license };
    if (out.licenseVersion) lic.licenseVersion = out.licenseVersion;
    if (out.licenseUrl) lic.licenseUrl = out.licenseUrl;
    if (capture.title) lic.title = capture.title;
    var creator = String(capture.photographer || '').trim();
    if (creator && creator !== 'UNKNOWN') lic.creator = creator;
    if (capture.creatorUrl) lic.creatorUrl = capture.creatorUrl;
    lic.sourceUrl = capture.url;
    lic.imageUrl = capture.imageSrc;
    lic.capturedAt = (now || new Date()).toISOString();
    lic.capturedWith = 'CreditLine ' + version;
    return lic;
  }

  // The credit's formats, for the options page. rich is HTML for an editor,
  // with plain text beside it for anywhere else.
  var CREDIT_FORMATS = ['rich', 'html', 'markdown', 'text'];
  var DEFAULT_CREDIT_FORMAT = 'rich';
  function creditFormat(format) {
    return CREDIT_FORMATS.indexOf(format) === -1 ? DEFAULT_CREDIT_FORMAT : format;
  }

  function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escapeMarkdown(text) {
    return text.replace(/[\\`*_[\]<>#|]/g, '\\$&'); // the same set as Draftsman's
  }

  // text, linked to url when that is a web address. format: html, markdown or text.
  function linked(text, url, format) {
    var href = resolve(String(url || ''));
    if (format === 'html') return href ? '<a href="' + escapeHtml(href) + '">' + escapeHtml(text) + '</a>' : escapeHtml(text);
    if (format === 'markdown') {
      return href ? '[' + escapeMarkdown(text) + '](' + href.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')' : escapeMarkdown(text);
    }
    return href && format !== 'words' ? text + ' (' + href + ')' : text;
  }

  // A Creative Commons license's own page, when only its name is known.
  function ccLicenseLink(name) {
    var m = name.match(/^CC (BY(?:-NC)?(?:-SA|-ND)?) (\d+(?:\.\d+)?)$/i);
    if (m) return 'https://creativecommons.org/licenses/' + m[1].toLowerCase() + '/' + m[2] + '/';
    m = name.match(/^(CC0|Public Domain Mark) (\d+(?:\.\d+)?)$/i);
    return m ? 'https://creativecommons.org/publicdomain/' + (/^cc0$/i.test(m[1]) ? 'zero' : 'mark') + '/' + m[2] + '/' : '';
  }

  // The credit to paste under the image, worded as Draftsman words it:
  // "Photo by NAME on SITE" for the stock sites, which names no license (an
  // Unsplash+ image isn't under the free one); "TITLE by NAME, LICENSE"
  // elsewhere. What isn't known is left out.
  // format 'words' is the text without any address.
  function creditLine(capture, format) {
    if (format !== 'words') format = creditFormat(format);
    if (format === 'rich') format = 'html';
    var one = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
    var creator = one(capture.photographer);
    if (creator === 'UNKNOWN') creator = '';
    // In plain text the person's own link would only be clutter.
    var by = creator && linked(creator, format === 'text' || format === 'words' ? '' : capture.creatorUrl, format);
    var license = isUnknown(capture) ? '' : one(capture.license);
    var own = detectLicense(capture.url);
    if (own !== 'MANUAL CHECK REQUIRED') {
      var site = linked({ 'Unsplash License': 'Unsplash', 'Pexels License': 'Pexels', 'Pixabay Content License': 'Pixabay' }[own], capture.url, format);
      var other = license && license !== own ? ', ' + linked(license, capture.licenseUrl, format) : '';
      return (by ? 'Photo by ' + by + ' on ' : 'Photo from ') + site + other;
    }
    // Wikimedia Commons titles its pages "File:Harbor at dusk.jpg - Wikimedia Commons".
    var title = one(capture.title).replace(/^File:(.+?)(?:\.\w{2,5})? - Wikimedia Commons$/, '$1');
    return linked(title || 'Image', capture.url, format) + (by ? ' by ' + by : '') +
      (license ? ', ' + linked(license, capture.licenseUrl || ccLicenseLink(license), format) : '');
  }

  // The credit written into the image file (embed.js), blank for what isn't
  // known. The stock sites' license pages are linked, but Unsplash's only for an
  // image from the address its free photos use: an Unsplash+ image isn't under
  // that license.
  var LICENSE_PAGES = {
    'Unsplash License': 'https://unsplash.com/license',
    'Pexels License': 'https://www.pexels.com/license/',
    'Pixabay Content License': 'https://pixabay.com/service/license-summary/'
  };
  function licenseLink(capture) {
    if (isUnknown(capture)) return '';
    var license = String(capture.license).trim();
    if (license === 'Unsplash License') {
      return isUnsplashFree(capture.imageSrc) ? LICENSE_PAGES[license] : '';
    }
    return webLink(capture.licenseUrl) || ccLicenseLink(license) || LICENSE_PAGES[license] || '';
  }
  function embeddedCredit(capture) {
    var creator = String(capture.photographer || '').trim();
    if (creator === 'UNKNOWN') creator = '';
    return {
      creator: creator,
      title: String(capture.title || '').trim(),
      credit: creator ? creditLine(capture, 'words') : '',
      source: webLink(capture.url),
      webStatement: licenseLink(capture)
    };
  }

  // What the toast's button copies: { text, html }, html only for rich text.
  function creditToCopy(capture, format) {
    format = creditFormat(format);
    if (format !== 'rich') return { text: creditLine(capture, format), html: '' };
    return { text: creditLine(capture, 'text'), html: creditLine(capture, 'html') };
  }

  // The folder inside Downloads that captures go to: plain names only, so
  // Chrome takes it and nothing can climb out of Downloads. Empty means the
  // default; null means it can't be used.
  var DEFAULT_FOLDER = 'CreditLine';
  function cleanFolder(folder) {
    var parts = String(folder == null ? '' : folder).replace(/\\/g, '/').split('/')
      .map(function (p) { return p.trim(); }).filter(Boolean);
    if (!parts.length) return DEFAULT_FOLDER;
    for (var i = 0; i < parts.length; i++) {
      if (!/^[A-Za-z0-9 _-][A-Za-z0-9 ._-]*$/.test(parts[i]) || /\.$/.test(parts[i])) return null;
    }
    return parts.join('/');
  }

  // The first 6 hex characters of the SHA-256 of text (the image's address),
  // so a file's name tells captures apart and the same image saved again
  // replaces itself.
  function shortHash(text) {
    return fullHash(text).then(function (hex) { return hex.slice(0, 6); });
  }
  function fullHash(text) {
    var c = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : require('crypto').webcrypto;
    return c.subtle.digest('SHA-256', new TextEncoder().encode(String(text))).then(function (buf) {
      return Array.from(new Uint8Array(buf))
        .map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    });
  }

  // Where the image and its sidecar go, inside Downloads.
  function filesFor(capture, folder, hash) {
    var stem = capture.name + '-' + hash;
    return {
      stem: stem,
      image: folder + '/' + stem + getExt(capture.imageSrc),
      sidecar: folder + '/' + stem + '.json'
    };
  }

  // --- The credits list ---

  // An article's name as the one subfolder its captures go to: '' for no
  // article, null when nothing in the name can be used. A slash becomes a
  // space, so a name is never more than one folder and can't climb out.
  function articleFolder(name) {
    var typed = String(name == null ? '' : name).trim();
    if (!typed) return '';
    var safe = typed.normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '')
      .replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ')
      .replace(/^[ .]+/, '').slice(0, 80).replace(/[ .]+$/, '');
    if (!/[A-Za-z0-9]/.test(safe)) return null;
    // Names Windows keeps for itself.
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe)) safe = 'Article ' + safe;
    return cleanFolder(safe);
  }

  // The folder for a capture, inside Downloads. With no article it is the main
  // folder itself.
  function captureFolder(folder, article) {
    var sub = articleFolder(article);
    return sub ? folder + '/' + sub : folder;
  }

  // Each row has its own storage key, made from the article and the image's
  // address. So the same image saved again replaces its row, and two saves at
  // the same moment can't overwrite each other's.
  var ROW_PREFIX = 'credit:';
  function rowKey(article, imageUrl) {
    return fullHash(imageUrl).then(function (hex) { return ROW_PREFIX + (article || '') + '/' + hex; });
  }

  // One row of the list. files and folder are what the capture was saved as.
  function creditRow(capture, article, folder, files, now) {
    var creator = String(capture.photographer || '').trim();
    return {
      article: article || '',
      folder: folder,
      file: files.image.slice(folder.length + 1),
      title: capture.title || '',
      creator: creator === 'UNKNOWN' ? '' : creator,
      creatorUrl: webLink(capture.creatorUrl),
      license: isUnknown(capture) ? '' : String(capture.license).trim(),
      licenseUrl: webLink(capture.licenseUrl || ccLicenseLink(String(capture.license || ''))),
      sourceUrl: webLink(capture.url),
      imageUrl: webLink(capture.imageSrc),
      savedAt: (now || new Date()).toISOString()
    };
  }

  // --- Correcting a row ---

  // What the credits page lets you change. Rows from before creatorUrl was kept
  // don't have it: undefined there means "never recorded", '' means none.
  var EDITABLE = ['title', 'creator', 'creatorUrl', 'license', 'licenseUrl', 'sourceUrl'];
  var LINK_ERROR = 'Use a full address that starts with https:// or http://, or leave it empty.';

  // Whether two versions of a row give the same credit.
  function sameCredit(a, b) {
    return EDITABLE.every(function (f) { return (a[f] || '') === (b[f] || ''); });
  }

  // The row with what was typed. { errors: { field: message } } when a link
  // isn't http or https; else { row, changed }. A license link that was left as
  // it was goes when the license changes, since it is the old license's; a
  // Creative Commons license gets its own. The same for a creator emptied.
  function editRow(row, typed, now) {
    var next = {}, errors = {};
    Object.keys(row).forEach(function (k) { next[k] = row[k]; });
    ['title', 'creator', 'license'].forEach(function (f) { next[f] = String(typed[f] || '').replace(/\s+/g, ' ').trim(); });
    ['creatorUrl', 'licenseUrl', 'sourceUrl'].forEach(function (f) {
      var text = String(typed[f] || '').trim();
      next[f] = webLink(text);
      if (text && !next[f]) errors[f] = LINK_ERROR;
    });
    if (Object.keys(errors).length) return { errors: errors };

    if (/^(unknown|manual check required)$/i.test(next.license)) next.license = '';
    var pasted = ccLicenseName(next.license);
    var kept = next.licenseUrl === (row.licenseUrl || '');
    if (next.license !== (row.license || '') && kept) next.licenseUrl = pasted ? webLink(next.license) : '';
    if (pasted) next.license = pasted;
    if (!next.licenseUrl) next.licenseUrl = ccLicenseLink(next.license);
    if (!next.creator && row.creator && next.creatorUrl === (row.creatorUrl || '')) next.creatorUrl = '';
    if (!next.creatorUrl && row.creatorUrl === undefined) delete next.creatorUrl;

    if (sameCredit(row, next)) return { row: row, changed: false };
    next.editedAt = (now || new Date()).toISOString();
    return { row: next, changed: true };
  }

  // A row as a capture, for creditToCopy and sidecar.
  function captureFromRow(row) {
    return {
      title: row.title || '', photographer: row.creator || 'UNKNOWN', creatorUrl: row.creatorUrl || '',
      license: row.license || 'MANUAL CHECK REQUIRED', licenseUrl: row.licenseUrl || '',
      url: row.sourceUrl || '', imageSrc: row.imageUrl || ''
    };
  }

  // A new capture of an image whose row was edited: the edit wins over what the
  // page says. The name, and so the files' names, stays the page's.
  function keepEdit(capture, row) {
    var edit = captureFromRow(row), out = {};
    Object.keys(capture).forEach(function (k) { out[k] = capture[k]; });
    if (row.creatorUrl === undefined && row.creator === capture.photographer) edit.creatorUrl = capture.creatorUrl;
    ['title', 'photographer', 'creatorUrl', 'license', 'licenseUrl'].forEach(function (k) { out[k] = edit[k]; });
    if (edit.url) out.url = edit.url;
    if (capture.licenseFrom !== 'site') out.licenseFrom = row.license ? 'your edit in the credits list' : '';
    out.editedAt = row.editedAt;
    return out;
  }

  // The new row for a capture, given the row it replaces. An edit made while the
  // image was being saved isn't in the capture, so it is carried over here.
  function replaceRow(old, row, capture) {
    var editedAt = (old && old.editedAt) || capture.editedAt;
    if (old && old.editedAt && old.editedAt !== capture.editedAt) EDITABLE.forEach(function (f) { row[f] = old[f]; });
    if (editedAt) row.editedAt = editedAt;
    return row;
  }

  // The corrected .json for a row: { filename (inside Downloads), json }.
  function sidecarFromRow(row, version) {
    var json = sidecar(captureFromRow(row), version, new Date(row.savedAt));
    if (row.editedAt) json.editedAt = row.editedAt;
    return { filename: row.folder + '/' + row.file.replace(/\.[^.]*$/, '') + '.json', json: json };
  }

  // Runs change() while no other credits page or save is changing the list, so
  // reading a row and writing it back can't undo someone else's change.
  function withList(change) {
    var locks = typeof navigator !== 'undefined' && navigator.locks;
    return locks ? locks.request('credits-list', change) : Promise.resolve().then(change);
  }

  // The address if it is http or https, else ''.
  function webLink(url) {
    return resolve(String(url || ''));
  }

  // A stored row as the credits page can use it: every value is text. damaged when
  // something isn't, or when what every row has is missing. The article is in the key too.
  var ROW_FIELDS = EDITABLE.concat('article', 'folder', 'file', 'imageUrl', 'savedAt', 'editedAt', 'missing');
  function readRow(key, value) {
    var row = { key: key }, sound = !!value && typeof value === 'object' && !Array.isArray(value);
    ROW_FIELDS.forEach(function (f) {
      var v = sound ? value[f] : undefined;
      if (v === undefined) return;
      if (typeof v !== 'string') row.damaged = true;
      else if (/edAt$/.test(f) && isNaN(new Date(v))) row.damaged = true;
      else row[f] = v;
    });
    if (!sound || !row.file || !row.savedAt) row.damaged = true;
    if (row.damaged) row.article = key.slice(ROW_PREFIX.length, Math.max(ROW_PREFIX.length, key.lastIndexOf('/')));
    return row;
  }
  // The same without its key, or null when it is damaged or not there.
  function soundRow(key, value) {
    var row = readRow(key, value);
    delete row.key;
    return row.damaged ? null : row;
  }

  // The rows in everything chrome.storage.local holds, newest first, each with its key.
  function rowsFrom(stored) {
    return Object.keys(stored || {}).filter(function (k) { return k.indexOf(ROW_PREFIX) === 0; })
      .map(function (k) { return readRow(k, stored[k]); })
      .sort(function (a, b) { return a.savedAt === b.savedAt ? 0 : (a.savedAt || '') < (b.savedAt || '') ? 1 : -1; });
  }

  // A download once it has ended, or as it is after longest ms; undefined when Chrome
  // no longer knows it. Asking every 20 seconds also keeps Chrome from stopping the
  // worker, which it does after 30 quiet ones.
  function downloadEnd(id, longest) {
    return new Promise(function (resolve) {
      var said = '';
      var again = setInterval(look, 20000);
      var timer = longest ? setTimeout(function () { look(true); }, longest) : 0;
      function look(now) {
        return chrome.downloads.search({ id: id }).then(function (items) { return items[0]; }, function () { return undefined; }).then(function (item) {
          // Some people have their list of downloads emptied at once.
          if (!item && said) item = { id: id, state: said };
          if (item && item.state === 'in_progress' && now !== true) return;
          clearInterval(again);
          clearTimeout(timer);
          chrome.downloads.onChanged.removeListener(changed);
          resolve(item);
        });
      }
      function changed(delta) {
        if (delta.id !== id || !delta.state || delta.state.current === 'in_progress') return;
        said = delta.state.current;
        look();
      }
      chrome.downloads.onChanged.addListener(changed);
      look(); // it may have ended already
    });
  }

  // The rows by article: [{ article, rows }], articles by name, "no article" last.
  function byArticle(rows) {
    var groups = {};
    rows.forEach(function (r) {
      var k = 'a:' + (r.article || '');
      (groups[k] = groups[k] || { article: r.article || '', rows: [] }).rows.push(r);
    });
    return Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) {
      return !a.article - !b.article || a.article.localeCompare(b.article);
    });
  }

  // A CSV cell. Excel, LibreOffice and the like run a cell that starts with = + - or @ (or a tab
  // or return before one) as a formula; an apostrophe in front makes it text.
  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
    return /[",;\t\r\n]|^\s|\s$/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  var CSV_COLUMNS = [['Article', 'article'], ['File', 'file'], ['Title', 'title'], ['Creator', 'creator'],
    ['License', 'license'], ['License link', 'licenseUrl'], ['Source page', 'sourceUrl'], ['Image address', 'imageUrl'], ['Saved', 'savedAt'],
    // Added later, so at the end: existing columns don't move.
    ['Creator link', 'creatorUrl'], ['Edited', 'editedAt']];
  function cells(row) {
    return CSV_COLUMNS.map(function (c) { return c[1] === 'license' ? row.license || 'unknown' : row[c[1]]; });
  }
  // The rows as objects with the CSV's columns, all text, for the signed list.
  function exportRows(rows) {
    return rows.map(function (r) {
      var out = {};
      cells(r).forEach(function (value, i) { out[CSV_COLUMNS[i][0]] = String(value == null ? '' : value); });
      return out;
    });
  }

  // Starts with a byte order mark, so accents are read as UTF-8.
  function toCsv(rows) {
    return '\ufeff' + [CSV_COLUMNS.map(function (c) { return c[0]; })].concat(rows.map(cells)).map(function (line) { return line.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  var api = {
    LICENSES: LICENSES,
    DEFAULT_FOLDER: DEFAULT_FOLDER,
    toCamelCase: toCamelCase,
    detectLicense: detectLicense,
    getExt: getExt,
    parseSrcset: parseSrcset,
    largestVersion: largestVersion,
    buildCapture: buildCapture,
    shownCopy: shownCopy,
    ccLicenseName: ccLicenseName,
    chooseLicense: chooseLicense,
    needsReview: needsReview,
    reviewNote: reviewNote,
    applyReview: applyReview,
    licenseFields: licenseFields,
    isUnknown: isUnknown,
    sidecar: sidecar,
    CREDIT_FORMATS: CREDIT_FORMATS,
    DEFAULT_CREDIT_FORMAT: DEFAULT_CREDIT_FORMAT,
    creditFormat: creditFormat,
    creditLine: creditLine,
    creditToCopy: creditToCopy,
    embeddedCredit: embeddedCredit,
    cleanFolder: cleanFolder,
    shortHash: shortHash,
    filesFor: filesFor,
    ROW_PREFIX: ROW_PREFIX,
    articleFolder: articleFolder,
    captureFolder: captureFolder,
    rowKey: rowKey,
    creditRow: creditRow,
    webLink: webLink,
    EDITABLE: EDITABLE,
    sameCredit: sameCredit,
    editRow: editRow,
    captureFromRow: captureFromRow,
    keepEdit: keepEdit,
    replaceRow: replaceRow,
    sidecarFromRow: sidecarFromRow,
    withList: withList,
    rowsFrom: rowsFrom,
    soundRow: soundRow,
    downloadEnd: downloadEnd,
    byArticle: byArticle,
    csvCell: csvCell,
    exportRows: exportRows,
    toCsv: toCsv
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IAL = api;
})(typeof self !== 'undefined' ? self : this);
