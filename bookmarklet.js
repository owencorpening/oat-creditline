// CreditLine (formerly Image Attribution Logger) — Bookmarklet Source
// Readable version. To install: minify and paste into a Chrome bookmark URL field.

javascript:void((function () {

  function toCamelCase(str) {
    str = str.replace(/[^a-zA-Z0-9 ]/g, '').trim();
    return str.split(/\s+/).map((w, i) =>
      i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    ).join('');
  }

  // Returns the best direct CDN image URL from the page.
  // Priority: Unsplash/Pexels CDN src on <img> → og:image → largest direct-URL <img>
  function getImageSrc() {
    var DIRECT_RE = /\.(jpe?g|png|webp|gif)(\?|$)/i;
    var imgs = Array.from(document.querySelectorAll('img'));

    var cdnSrc = '';
    var bestArea = 0;
    imgs.forEach(function(img) {
      var candidates = [
        img.getAttribute('data-src'),
        img.src,
        (img.getAttribute('srcset') || '').split(',')[0].trim().split(' ')[0]
      ];
      candidates.forEach(function(s) {
        if (!s) return;
        if (s.includes('images.unsplash.com') || s.includes('images.pexels.com')) {
          var area = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0);
          if (area > bestArea) { bestArea = area; cdnSrc = s; }
        }
      });
    });
    if (cdnSrc) return cdnSrc;

    var og = document.querySelector('meta[property="og:image"]');
    if (og) { var ogUrl = og.getAttribute('content') || ''; if (ogUrl) return ogUrl; }

    var bestImg = null; bestArea = 0;
    imgs.forEach(function(img) {
      if (!DIRECT_RE.test(img.src)) return;
      var area = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0);
      if (area > bestArea) { bestArea = area; bestImg = img; }
    });
    return bestImg ? bestImg.src : '';
  }

  var pageTitle     = document.title || 'newImage';
  var suggestedName = toCamelCase(pageTitle);
  var pageURL       = document.location.href;
  // Photographer: the page's own meta tags first (Unsplash puts "Photo by
  // NAME on Unsplash" in og:title and "... by NAME (@handle)" in the
  // description), then the first author-like link that has text. A single
  // querySelector stopped at the first match even when it had no text, such
  // as a link that holds only an avatar image.
  function findPhotographer(doc) {
    function meta(n) {
      var m = doc.querySelector('meta[property="' + n + '"],meta[name="' + n + '"]');
      return m ? (m.getAttribute('content') || '').trim() : '';
    }
    var hit = meta('og:title').match(/^Photo by (.+?) on \S+/i) ||
              meta('twitter:title').match(/^Photo by (.+?) on \S+/i) ||
              (meta('og:description') || meta('description')).match(/.*\bby (.+?) \(@[^)]+\)\s*$/);
    if (hit) return hit[1].trim();
    var els = doc.querySelectorAll(
      'a[rel="author"], a[itemprop="author"] span, [data-testid*="photographer"], a[href^="/@"], a[href*="unsplash.com/@"]'
    );
    for (var i = 0; i < els.length; i++) {
      var t = (els[i].innerText || els[i].textContent || '').trim().split('\n')[0].trim();
      if (t) return t;
    }
    var by = doc.querySelector('[class*="photographer"],[class*="author"]');
    var byText = by ? (by.innerText || by.textContent || '') : '';
    return /\bby\s/i.test(byText) ? byText.replace(/.*\bby\s/i, '').trim() : '';
  }

  var photographer  = findPhotographer(document) || 'UNKNOWN';

  // Each free stock site has its own license (none of them is CC0).
  // Matched on the page's hostname so a URL that merely mentions a site
  // doesn't count. Keep in sync with detectLicense() in lib.js.
  var LICENSES = {
    'unsplash.com': 'Unsplash License',
    'pexels.com':   'Pexels License',
    'pixabay.com':  'Pixabay Content License'
  };
  var imageLicense = 'MANUAL CHECK REQUIRED';
  var host = document.location.hostname.replace(/^www\./, '');
  Object.keys(LICENSES).forEach(function (site) {
    if (host === site || host.slice(-(site.length + 1)) === '.' + site) imageLicense = LICENSES[site];
  });

  var imageSrc = getImageSrc();
  console.log('[OAT bookmarklet] image_src found:', imageSrc || '(none)');

  // Unsplash serves images without an extension in the path but exposes fm= in query params.
  function getExt(url) {
    if (!url) return '.jpg';
    var path = url.split('?')[0].split('#')[0];
    var m = path.match(/\.(jpe?g|png|webp|gif)$/i);
    if (m) return '.' + m[1].toLowerCase();
    var fm = url.match(/[?&]fm=(jpe?g|png|webp|gif)/i);
    if (fm) return '.' + fm[1].toLowerCase();
    return '.jpg';
  }

  function saveBlob(blob, filename) {
    var blobUrl = URL.createObjectURL(blob);
    var a       = document.createElement('a');
    a.href      = blobUrl;
    a.download  = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 1000);
  }

  // Provenance sidecar: watch-images.py turns it into url.txt / license.txt /
  // photographer.txt next to the routed image, then deletes it. A license the
  // Sheet calls MANUAL CHECK REQUIRED is "unknown" here, with the reason, as in
  // the extension's metaJson() (extension/capture.js); keep the two in step.
  function downloadMeta() {
    var known = imageLicense !== 'MANUAL CHECK REQUIRED';
    var record = { name: suggestedName, url: pageURL, photographer: photographer, license: known ? imageLicense : 'unknown' };
    if (!known) {
      record.licenseReason = 'CreditLine reads a license only from Unsplash, Pexels and Pixabay; ' + host +
        ' isn\u2019t one of them, and its license wasn\u2019t read from the page. Check the page.';
    }
    record.imageSrc = imageSrc || '';
    var meta = JSON.stringify(record, null, 2);
    saveBlob(new Blob([meta], { type: 'application/json' }), suggestedName + '.meta.json');
  }

  // Resolves to the saved filename, or '' when there is no image or the
  // image host refuses a cross-origin fetch (CORS).
  function downloadImage() {
    if (!imageSrc) return Promise.resolve('');
    var filename = suggestedName + getExt(imageSrc);
    return fetch(imageSrc)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.blob();
      })
      .then(function (blob) { saveBlob(blob, filename); return filename; })
      .catch(function (err) {
        console.warn('[OAT bookmarklet] image download failed:', err);
        return '';
      });
  }

  var webAppURL = 'YOUR_WEB_APP_URL_HERE';

  fetch('http://localhost:9876/')
    .then(function (r) { return r.text(); })
    .catch(function ()  { return '';      })
    .then(function (postTitle) {
      var finalURL = webAppURL + '?' + new URLSearchParams({
        name:         suggestedName,
        url:          pageURL,
        photographer: photographer,
        license:      imageLicense,
        postTitle:    postTitle.trim(),
        imageSrc:     imageSrc || '',
        token:        'YOUR_SECRET_TOKEN_HERE'
      }).toString();
      return fetch(finalURL, { method: 'GET', mode: 'no-cors' });
    })
    .then(function () {
      downloadMeta();
      return downloadImage();
    })
    .then(function (savedAs) {
      var imageLine = savedAs
        ? 'Image downloaded as: ' + savedAs + ' ✓'
        : (imageSrc
            ? '⚠️ Image download failed (CORS) — save it manually as ' + suggestedName + getExt(imageSrc)
            : '⚠️ No image found on page — save it manually.');
      alert(
        '✅ Logged!\n\n' +
        'Sheet row sent ✓\n' +
        'Meta file downloaded ✓\n' +
        imageLine + '\n\n' +
        'Name: '         + suggestedName + '\n' +
        'Photographer: ' + (photographer === 'UNKNOWN' ? 'UNKNOWN (check sheet)' : photographer) + '\n' +
        'Source: '       + pageURL
      );
    })
    .catch(function (error) {
      alert('❌ Error sending data to Google Sheet. Check console.');
      console.error('Fetch error:', error);
    });

})());
