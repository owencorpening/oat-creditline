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

  // Turns what was scraped from the page (plus a right-clicked image, if any)
  // into the capture the web app expects.
  function buildCapture(page, clickedSrc, postTitle) {
    var name = toCamelCase(page.title) || 'newImage';
    var imageSrc = clickedSrc || page.imageSrc || '';
    return {
      name: name,
      url: page.url,
      photographer: page.photographer || 'UNKNOWN',
      license: detectLicense(page.url),
      postTitle: (postTitle || '').trim(),
      imageSrc: imageSrc,
      filename: name + getExt(imageSrc)
    };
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
    unknownLicenseReason: unknownLicenseReason
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IAL = api;
})(typeof self !== 'undefined' ? self : this);
