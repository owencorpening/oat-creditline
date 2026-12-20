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

  function isWebAppUrl(url) {
    return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(url || '').trim());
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
  // into the capture the web app expects.
  function buildCapture(page, clickedSrc, postTitle) {
    var name = toCamelCase(page.title) || 'newImage';
    var imageSrc = clickedSrc || page.imageSrc || '';
    var lic = chooseLicense(page.url, page.credit);
    var creator = page.photographer || (page.credit && page.credit.creator) || '';
    return {
      name: name,
      url: page.url,
      photographer: creator || 'UNKNOWN',
      license: lic.license,
      licenseUrl: lic.licenseUrl,
      licenseFrom: lic.from,
      postTitle: (postTitle || '').trim(),
      imageSrc: imageSrc,
      filename: name + getExt(imageSrc)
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

  // The token as Apps Script stores it. Takes a pasted .credentials line
  // ("SECRET_TOKEN=abc") or a quoted value as well as the bare token.
  function cleanToken(token) {
    return String(token || '').trim().replace(/^SECRET_TOKEN\s*=\s*/i, '').replace(/^(['"])(.*)\1$/, '$2').trim();
  }

  function buildRequestUrl(webAppUrl, token, capture) {
    var params = new URLSearchParams({
      name: capture.name,
      url: capture.url,
      photographer: capture.photographer,
      license: capture.license,
      postTitle: capture.postTitle,
      imageSrc: capture.imageSrc,
      token: cleanToken(token)
    });
    return webAppUrl.trim() + '?' + params.toString();
  }

  // Code.gs answers "Success" or "Unauthorized" as plain text.
  function parseResult(status, body) {
    var text = String(body || '').trim();
    if (status >= 200 && status < 300 && text === 'Success') return { ok: true, message: 'Logged to your Sheet' };
    if (text === 'Unauthorized') return { ok: false, message: 'Your web app rejected the token. Check it in the options.' };
    if (status >= 400) return { ok: false, message: 'Your web app answered HTTP ' + status + '.' };
    return { ok: false, message: 'Unexpected reply from your web app. Is the URL the /exec one?' };
  }

  // Why a capture's license is unknown, for tools and people reading the .meta.json.
  function unknownLicenseReason(url) {
    var host = hostOf(url);
    if (!host) return 'The page address couldn\u2019t be read, so where the image came from is unknown.';
    return 'CreditLine reads a license only from Unsplash, Pexels and Pixabay; ' + host +
      ' isn\u2019t one of them, and its license wasn\u2019t read from the page. Check the page.';
  }

  // The provenance sidecar. The Sheet says MANUAL CHECK REQUIRED for a license it
  // can't tell; here it is "unknown" with the reason, so other tools (Draftsman)
  // read it without knowing CreditLine's wording. The page (url) and the image's own
  // address (imageSrc) stay, so the original can be followed back.
  function metaJson(capture) {
    var known = !!capture.license && capture.license !== 'MANUAL CHECK REQUIRED';
    var meta = {
      name: capture.name,
      url: capture.url,
      photographer: capture.photographer,
      license: known ? capture.license : 'unknown'
    };
    if (!known) meta.licenseReason = unknownLicenseReason(capture.url);
    if (known && capture.licenseUrl) meta.licenseUrl = capture.licenseUrl;
    if (known && capture.licenseFrom && capture.licenseFrom !== 'site') meta.licenseFrom = capture.licenseFrom;
    meta.imageSrc = capture.imageSrc;
    return JSON.stringify(meta, null, 2);
  }

  var api = {
    LICENSES: LICENSES,
    toCamelCase: toCamelCase,
    detectLicense: detectLicense,
    getExt: getExt,
    isWebAppUrl: isWebAppUrl,
    cleanToken: cleanToken,
    buildCapture: buildCapture,
    buildRequestUrl: buildRequestUrl,
    parseResult: parseResult,
    metaJson: metaJson,
    ccLicenseName: ccLicenseName,
    chooseLicense: chooseLicense,
    needsReview: needsReview,
    applyReview: applyReview,
    unknownLicenseReason: unknownLicenseReason
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IAL = api;
})(typeof self !== 'undefined' ? self : this);
