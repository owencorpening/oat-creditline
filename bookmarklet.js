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

  // The three functions below are copies of the extension's (readPageCredit and
  // reviewCredit in extension/background.js, ccLicenseName in extension/capture.js);
  // tests/bookmarklet-credit.test.js keeps them the same.
  // What the page itself says about the image's license and creator, for pages
  // other than the three stock sites: Wikimedia Commons' license box, schema.org
  // data (JSON-LD or markup), a license link inside a "license" block (Flickr),
  // a rel="license" link, then Dublin Core tags. Returns the raw license link
  // and text; capture.js turns them into a license name. `how` says where it was
  // found, for the author to judge: a rel="license" link in the body can still
  // be the license of the page's text rather than of the image.
  function readPageCredit(doc) {
    function text(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
    function attr(el, name) { return el ? (el.getAttribute(name) || '').trim() : ''; }
    function meta(names) {
      for (var i = 0; i < names.length; i++) {
        var all = doc.querySelectorAll('meta[name],meta[property]');
        for (var j = 0; j < all.length; j++) {
          var n = (all[j].getAttribute('name') || all[j].getAttribute('property') || '').toLowerCase();
          if (n === names[i] && attr(all[j], 'content')) return attr(all[j], 'content');
        }
      }
      return '';
    }
    function nameOf(v) {
      if (!v) return '';
      if (typeof v === 'string') return v.trim();
      if (Array.isArray(v)) return v.map(nameOf).filter(Boolean).join(', ');
      return String(v.name || v.legalName || '').trim();
    }
    function urlOf(v) {
      if (!v) return '';
      if (typeof v === 'string') return v.trim();
      if (Array.isArray(v)) return urlOf(v[0]);
      return String(v.url || v['@id'] || '').trim();
    }
    // A license link in the page's footer is the license of the site's text
    // (Wikipedia's CC BY-SA), not of an image on it.
    function inFooter(el) {
      for (; el && el.tagName; el = el.parentElement) {
        var tag = el.tagName.toLowerCase();
        var id = String(el.id || '').toLowerCase();
        var cls = String(el.getAttribute('class') || '').toLowerCase();
        if (tag === 'footer' || id.indexOf('footer') !== -1 || cls.indexOf('footer') !== -1) return true;
      }
      return false;
    }
    function firstOutsideFooter(sel) {
      var all = doc.querySelectorAll(sel);
      for (var i = 0; i < all.length; i++) if (!inFooter(all[i])) return all[i];
      return null;
    }
    var creatorMeta = meta(['dc.creator', 'dcterms.creator', 'author']);

    // Wikimedia Commons: the hidden license template and the Author row.
    var tpl = doc.querySelector('.licensetpl');
    if (tpl) {
      var aut = doc.querySelector('#fileinfotpl_aut');
      var autCell = aut && aut.parentElement ? aut.parentElement.querySelector('td:not(#fileinfotpl_aut)') : null;
      return {
        licenseUrl: text(tpl.querySelector('.licensetpl_link')),
        licenseText: text(tpl.querySelector('.licensetpl_short')),
        creator: text(autCell) || text(tpl.querySelector('.licensetpl_attr')) || text(tpl.querySelector('.licensetpl_aut')),
        how: 'the Wikimedia Commons license box'
      };
    }

    // schema.org JSON-LD: an object with a license, an image one first.
    var found = [];
    function walk(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v.license || v.acquireLicensePage) found.push(v);
      if (v['@graph']) walk(v['@graph']);
      if (v.image && typeof v.image === 'object') walk(v.image);
      if (v.associatedMedia) walk(v.associatedMedia);
    }
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(function (sc) {
      try { walk(JSON.parse(sc.textContent)); } catch (e) { /* not JSON */ }
    });
    var isImage = function (o) { return /ImageObject|Photograph/.test(String(o['@type'] || '')); };
    var ld = found.filter(isImage)[0] || found[0];
    if (ld && urlOf(ld.license)) {
      var lic = urlOf(ld.license);
      return {
        licenseUrl: /^https?:/i.test(lic) ? lic : '',
        licenseText: /^https?:/i.test(lic) ? '' : lic,
        creator: nameOf(ld.creator) || nameOf(ld.author) || nameOf(ld.copyrightHolder) || creatorMeta,
        how: 'the page\u2019s schema.org data'
      };
    }

    // schema.org markup.
    var item = doc.querySelector('[itemprop="license"]');
    if (item && (attr(item, 'href') || attr(item, 'content') || text(item))) {
      var who = doc.querySelector('[itemprop="creator"],[itemprop="author"],[itemprop="copyrightHolder"]');
      var whoName = who ? (text(who.querySelector('[itemprop="name"]')) || attr(who, 'content') || text(who)) : '';
      var v = attr(item, 'href') || attr(item, 'content') || text(item);
      return {
        licenseUrl: /^https?:/i.test(v) ? v : '',
        licenseText: /^https?:/i.test(v) ? '' : v,
        creator: whoName || creatorMeta,
        how: 'the page\u2019s schema.org markup'
      };
    }

    // A Creative Commons link inside a block about the license (Flickr's photo pages).
    var cc = firstOutsideFooter('[class*="license"] a[href*="creativecommons.org/"]');
    if (cc) {
      return {
        licenseUrl: cc.href,
        licenseText: text(cc),
        creator: text(doc.querySelector('a.owner-name, [class*="owner-name"]')) || creatorMeta,
        how: 'the license link on the page'
      };
    }

    // rel="license", then Dublin Core.
    // Only a link in the body: a <link rel="license"> in the head licenses the
    // whole page, which on Wikipedia is its text.
    var rel = firstOutsideFooter('a[rel~="license"]');
    if (rel && rel.href) return { licenseUrl: rel.href, licenseText: '', creator: creatorMeta, how: 'the page\u2019s rel="license" link' };
    var dc = meta(['dcterms.license', 'dc.rights', 'dcterms.rights']);
    if (dc) {
      return {
        licenseUrl: /^https?:/i.test(dc) ? dc : '',
        licenseText: /^https?:/i.test(dc) ? '' : dc,
        creator: creatorMeta,
        how: 'the page\u2019s Dublin Core tags'
      };
    }
    return { licenseUrl: '', licenseText: '', creator: creatorMeta, how: '' };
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
  // Runs inside the page: shows what was found and lets the author correct it
  // before anything is saved. Resolves to the edited fields, or null if they
  // cancel. Self-contained, like scrapePage; a shadow root keeps the page's own
  // styles out. bookmarklet.js carries a copy (tests keep the two the same), so
  // no "%" here: a javascript: bookmark would read it as an escape.
  function reviewCredit(found) {
    return new Promise(function (resolve) {
      var old = document.getElementById('ial-review');
      if (old) old.remove();
      var host = document.createElement('div');
      host.id = 'ial-review';
      host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
      var root = host.attachShadow({ mode: 'closed' });
      var wrap = document.createElement('div');
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', 'ial-h');
      root.innerHTML = '<style>' +
        '.bg{position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center}' +
        '.box{width:min(440px,92vw);background:#F4F1EA;color:#1E2A22;border-radius:10px;padding:18px 20px;' +
        'font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.3)}' +
        'h2{font-size:16px;margin:0 0 4px}p{margin:0 0 12px;color:#4A5A50}' +
        'label{display:flex;flex-direction:column;gap:3px;font-weight:600;margin:10px 0 0}' +
        'input{box-sizing:border-box;padding:7px 8px;border:1px solid #9AA69E;border-radius:6px;font:inherit;font-weight:400;background:#fff;color:#1E2A22}' +
        '.row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}' +
        'button{font:inherit;padding:7px 14px;border-radius:6px;border:1px solid #2D4E36;cursor:pointer}' +
        '.save{background:#2D4E36;color:#F4F1EA}.cancel{background:transparent;color:#2D4E36}' +
        '</style>';
      var bg = document.createElement('div');
      bg.className = 'bg';
      var box = document.createElement('div');
      box.className = 'box';
      var h = document.createElement('h2');
      h.id = 'ial-h';
      h.textContent = 'Check the credit before saving';
      var note = document.createElement('p');
      note.textContent = found.licenseFrom
        ? 'Found in ' + found.licenseFrom + '. Correct anything that isn\u2019t right.'
        : 'The page doesn\u2019t state a license. Type it if you know it; left as it is, it\u2019s saved as license unknown.';
      box.appendChild(h);
      box.appendChild(note);
      var inputs = {};
      [['photographer', 'Photographer or creator'], ['license', 'License'], ['url', 'Source page']].forEach(function (f) {
        var label = document.createElement('label');
        label.textContent = f[1];
        var input = document.createElement('input');
        input.value = found[f[0]] === 'UNKNOWN' ? '' : (found[f[0]] || '');
        if (f[0] === 'license' && !found.licenseFrom) input.placeholder = 'MANUAL CHECK REQUIRED';
        label.appendChild(input);
        box.appendChild(label);
        inputs[f[0]] = input;
      });
      var row = document.createElement('div');
      row.className = 'row';
      var cancel = document.createElement('button');
      cancel.className = 'cancel';
      cancel.textContent = 'Cancel';
      var save = document.createElement('button');
      save.className = 'save';
      save.textContent = 'Save';
      row.appendChild(cancel);
      row.appendChild(save);
      box.appendChild(row);
      bg.appendChild(box);
      wrap.appendChild(bg);
      root.appendChild(wrap);
      document.documentElement.appendChild(host);
      function done(value) { host.remove(); resolve(value); }
      save.addEventListener('click', function () {
        done({ photographer: inputs.photographer.value, license: inputs.license.value || 'MANUAL CHECK REQUIRED', url: inputs.url.value });
      });
      cancel.addEventListener('click', function () { done(null); });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); done(null); }
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save.click(); }
      });
      inputs.license.focus();
    });
  }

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

  // Anywhere else, the license and creator the page states, if it states them,
  // as the extension reads them; licenseFrom says where (or 'site').
  var MANUAL = 'MANUAL CHECK REQUIRED';
  var licenseUrl = '';
  var licenseFrom = imageLicense !== MANUAL ? 'site' : '';
  if (!licenseFrom) {
    var credit = readPageCredit(document);
    var stated = ccLicenseName(credit.licenseUrl) || ccLicenseName(credit.licenseText) || credit.licenseText || credit.licenseUrl;
    if (stated) {
      imageLicense = stated;
      licenseUrl = credit.licenseUrl;
      licenseFrom = credit.how || 'the page';
    }
    if (photographer === 'UNKNOWN' && credit.creator) photographer = credit.creator;
  }

  // Off the three stock sites, show what was found before saving, as the
  // extension does. Resolves to false if the author cancels. A changed license
  // is theirs: a pasted Creative Commons link becomes its name; emptied, it's unknown.
  function review() {
    if (licenseFrom === 'site') return Promise.resolve(true);
    return reviewCredit({ photographer: photographer, license: imageLicense === MANUAL ? '' : imageLicense, url: pageURL, licenseFrom: licenseFrom })
      .then(function (edited) {
        if (!edited) return false;
        photographer = String(edited.photographer || '').trim() || 'UNKNOWN';
        if (String(edited.url || '').trim()) pageURL = String(edited.url).trim();
        var lic = String(edited.license || '').trim();
        if (lic !== imageLicense) {
          var named = ccLicenseName(lic);
          imageLicense = named || (lic && lic !== MANUAL ? lic : MANUAL);
          licenseUrl = named && /^https?:/i.test(lic) ? lic : '';
          licenseFrom = imageLicense === MANUAL ? '' : 'entered by you';
        }
        return true;
      });
  }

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
    if (known && licenseUrl) record.licenseUrl = licenseUrl;
    if (known && licenseFrom && licenseFrom !== 'site') record.licenseFrom = licenseFrom;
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

  review().then(function (ok) {
  if (!ok) return;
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
        'License: '      + imageLicense + '\n' +
        'Source: '       + pageURL
      );
    })
    .catch(function (error) {
      alert('❌ Error sending data to Google Sheet. Check console.');
      console.error('Fetch error:', error);
    });
  });

})());
