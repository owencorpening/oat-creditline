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

  // The license, and where it came from: the stock site's own license by its
  // address; else what the page states (credit, from readPageCredit); else
  // MANUAL CHECK REQUIRED.
  function chooseLicense(url, credit) {
    var bySite = detectLicense(url);
    if (bySite !== 'MANUAL CHECK REQUIRED') return { license: bySite, licenseUrl: '', from: 'site' };
    credit = credit || {};
    var name = ccLicenseName(credit.licenseUrl) || ccLicenseName(credit.licenseText) || String(credit.licenseText || '').trim();
    if (!name && credit.licenseUrl) name = credit.licenseUrl;
    if (name) return { license: name, licenseUrl: credit.licenseUrl || '', from: credit.how || 'the page' };
    return { license: 'MANUAL CHECK REQUIRED', licenseUrl: '', from: '' };
  }

  // Turns what was scraped from the page (plus a right-clicked image, if any)
  // into a capture: what the review dialog shows and the sidecar is made from.
  function buildCapture(page, clickedSrc) {
    var title = String(page.title || '').replace(/\s+/g, ' ').trim();
    var name = toCamelCase(title) || 'newImage';
    var imageSrc = clickedSrc || page.imageSrc || '';
    var lic = chooseLicense(page.url, page.credit);
    var creator = page.photographer || (page.credit && page.credit.creator) || '';
    return {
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
  }

  // Only a stock site's license is known for certain; anything else is shown to
  // the author to check or correct before it is saved.
  function needsReview(capture) {
    return capture.licenseFrom !== 'site';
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
    var c = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : require('crypto').webcrypto;
    return c.subtle.digest('SHA-256', new TextEncoder().encode(String(text))).then(function (buf) {
      return Array.from(new Uint8Array(buf)).slice(0, 3)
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

  var api = {
    LICENSES: LICENSES,
    DEFAULT_FOLDER: DEFAULT_FOLDER,
    toCamelCase: toCamelCase,
    detectLicense: detectLicense,
    getExt: getExt,
    buildCapture: buildCapture,
    ccLicenseName: ccLicenseName,
    chooseLicense: chooseLicense,
    needsReview: needsReview,
    applyReview: applyReview,
    licenseFields: licenseFields,
    isUnknown: isUnknown,
    sidecar: sidecar,
    cleanFolder: cleanFolder,
    shortHash: shortHash,
    filesFor: filesFor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IAL = api;
})(typeof self !== 'undefined' ? self : this);
