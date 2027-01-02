/* global IAL, IALEmbed, importScripts */
importScripts('capture.js', 'embed.js');

// The folder inside Downloads that captures are saved to, the article they are
// for (a folder inside that one; none means no folder), and the format of the
// copied credit. Nothing has to be set up: a fresh install works as it is.
var DEFAULTS = { folder: IAL.DEFAULT_FOLDER, article: '', creditFormat: IAL.DEFAULT_CREDIT_FORMAT, embedCredit: false };

// When CreditLine is removed, the browser opens this page, which asks why. The
// address is the same for everyone and says nothing about them. Set at install,
// at each update and at each browser start.
function askWhyWhenRemoved() {
  chrome.runtime.setUninstallURL('https://owensappliedthinking.com/tools/creditline/goodbye/');
}
chrome.runtime.onStartup.addListener(askWhyWhenRemoved);

chrome.runtime.onInstalled.addListener(function () {
  askWhyWhenRemoved();
  chrome.contextMenus.create({ id: 'log-image', title: 'Log this image', contexts: ['image'] });
  chrome.contextMenus.create({ id: 'log-page', title: "Log this page's image", contexts: ['page'] });
  // On the toolbar button's own right-click menu; a plain click still saves.
  chrome.contextMenus.create({ id: 'credits', title: 'Credits list and current article', contexts: ['action'] });
});

// Site access for the "write the credit into the image file" option, taken away
// in Chrome's settings: the option goes off with it.
var EMBED_SITES = { origins: ['https://*/*'] };
chrome.permissions.onRemoved.addListener(function () { canEmbed(true); });

// Whether to embed: the option is on and Chrome still allows it.
function canEmbed(on) {
  if (on !== true) return Promise.resolve(false);
  return chrome.permissions.contains(EMBED_SITES).then(function (allowed) {
    return allowed || chrome.storage.local.set({ embedCredit: false }).then(function () { return false; });
  }).catch(function () { return false; });
}

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === 'credits') {
    chrome.tabs.create({ url: chrome.runtime.getURL('credits.html') });
    return;
  }
  capture(tab, info.menuItemId === 'log-image' ? info.srcUrl : '');
});

chrome.action.onClicked.addListener(function (tab) { capture(tab, ''); });

// Runs inside the page. Must stay self-contained: it is serialized by
// chrome.scripting, so it can't use anything from this file.
function scrapePage(clickedSrc) {
  function bestImage() {
    var DIRECT_RE = /\.(jpe?g|png|webp|gif)(\?|$)/i;
    var imgs = Array.from(document.querySelectorAll('img'));
    var cdnSrc = '', bestArea = 0;
    imgs.forEach(function (img) {
      [img.getAttribute('data-src'), img.currentSrc || img.src,
       (img.getAttribute('srcset') || '').split(',')[0].trim().split(' ')[0]].forEach(function (s) {
        if (!s) return;
        if (/(images|plus)\.unsplash\.com|images\.pexels\.com/.test(s)) {
          var area = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0);
          if (area > bestArea) { bestArea = area; cdnSrc = s; }
        }
      });
    });
    if (cdnSrc) return cdnSrc;
    var og = document.querySelector('meta[property="og:image"]');
    if (og && og.getAttribute('content')) return og.getAttribute('content');
    var best = '', area = 0;
    imgs.forEach(function (img) {
      if (!DIRECT_RE.test(img.src)) return;
      var a = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0);
      if (a > area) { area = a; best = img.src; }
    });
    return best;
  }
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
  // The photographer's profile page on Unsplash or Pexels (a /@handle link),
  // for Draftsman's credit line. Empty anywhere else.
  function profileUrl(el) {
    if (!/(^|\.)(unsplash|pexels)\.com$/.test(location.hostname)) return '';
    var a = el && el.closest ? el.closest('a[href*="/@"]') : null;
    if (!a) return '';
    var u = new URL(a.getAttribute('href'), location.href);
    return /(^|\.)(unsplash|pexels)\.com$/.test(u.hostname) ? u.origin + u.pathname : '';
  }
  // On a photo page: the profile link whose text is the photographer's name.
  function profileLinkFor(name) {
    if (!name) return '';
    var links = document.querySelectorAll('a[href*="/@"]');
    for (var i = 0; i < links.length; i++) {
      var t = (links[i].innerText || links[i].textContent || '').trim().split('\n')[0].trim();
      if (t === name) return profileUrl(links[i]);
    }
    return '';
  }
  // True on the page of an Unsplash+ photo, whose preview image is an Unsplash+ one.
  function isPlusPage() {
    var og = document.querySelector('meta[property="og:image"]');
    return /(^|\.)unsplash\.com$/.test(location.hostname) && !!og &&
      /plus\.unsplash\.com|premium_photo/.test(og.getAttribute('content') || '');
  }
  function imageShowing(src) {
    return src ? Array.from(document.images).filter(function (i) {
      return i.currentSrc === src || i.src === src;
    })[0] : null;
  }
  // The other sizes the page gives for the clicked image: its own srcset, the
  // sources of its own <picture>, and on a Wikimedia Commons file page the
  // original file. largestVersion in capture.js chooses.
  function offeredVersions(src) {
    var img = imageShowing(src);
    var sets = [];
    if (img) {
      var pic = img.parentElement;
      if (pic && pic.tagName === 'PICTURE') {
        Array.from(pic.children).forEach(function (s) {
          if (s.tagName === 'SOURCE') {
            sets.push({ srcset: s.getAttribute('srcset') || '', media: s.getAttribute('media') || '', type: s.getAttribute('type') || '' });
          }
        });
      }
      sets.push({ srcset: img.getAttribute('srcset') || '', img: true });
    }
    var original = '';
    if (/^commons\.(m\.)?wikimedia\.org$/.test(location.hostname)) {
      var link = document.querySelector('.fullMedia a.internal') || document.querySelector('#file > a[href]');
      original = link ? link.href : '';
    }
    return { base: document.baseURI, src: img ? img.getAttribute('src') || '' : '', sets: sets, original: original };
  }
  // A right-clicked image that links to its own photo page (a search or
  // collection grid) describes that photo, not the page around it: its alt
  // text is the name, the link is the source, and the credit is the author
  // link inside the same card. Never borrow the first credit on the page,
  // which belongs to another photo.
  function gridCard(src) {
    var img = imageShowing(src);
    var link = img && img.closest('a[href*="/photos/"], a[href*="/photo/"]');
    if (!link || link.href.split(/[?#]/)[0] === location.href.split(/[?#]/)[0]) return null;
    var photoLinks = function (el) {
      var seen = {};
      el.querySelectorAll('a[href*="/photos/"], a[href*="/photo/"]').forEach(function (a) {
        seen[a.href.split(/[?#]/)[0]] = true;
      });
      return Object.keys(seen).length;
    };
    var credit = '', creditUrl = '';
    for (var el = link.parentElement; el && el !== document.body && photoLinks(el) <= 1; el = el.parentElement) {
      var authors = el.querySelectorAll('a[href*="/@"], a[rel="author"], [data-testid*="photographer"]');
      for (var i = 0; i < authors.length && !credit; i++) {
        credit = (authors[i].innerText || authors[i].textContent || '').trim().split('\n')[0].trim();
        if (credit) creditUrl = profileUrl(authors[i]);
      }
      if (credit) break;
    }
    return { title: (img.alt || '').trim() || document.title, url: link.href, photographer: credit,
      creatorUrl: creditUrl, imageSrc: src };
  }
  // Some grids (Unsplash's search results) show the credit only in an
  // overlay, so the card can hold no name. The photo's own page says who took
  // it and is on the same site, so read the credit there. Any failure leaves
  // the credit empty, and it is saved without a photographer.
  function creditFromPhotoPage(href) {
    if (new URL(href, location.href).origin !== location.origin || typeof fetch !== 'function') {
      return Promise.resolve('');
    }
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 5000) : 0;
    return fetch(href, ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (html) {
        return html ? findPhotographer(new DOMParser().parseFromString(html, 'text/html')) : '';
      })
      .catch(function () { return ''; })
      .then(function (name) { clearTimeout(timer); return name; });
  }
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
  var offered = offeredVersions(clickedSrc);
  var card = gridCard(clickedSrc);
  if (card) card.offered = offered;
  if (card && !card.photographer) {
    return creditFromPhotoPage(card.url).then(function (name) { card.photographer = name; return card; });
  }
  if (card) return Promise.resolve(card);
  var who = findPhotographer(document);
  return Promise.resolve({
    title: document.title, url: location.href, photographer: who, creatorUrl: profileLinkFor(who), imageSrc: bestImage(),
    credit: readPageCredit(document), offered: offered, plusPage: isPlusPage()
  });
}

// Runs inside the page: a small toast in the corner, gone after 6 s. After a
// save it also has a button that copies the credit ({ text, html, label }), and
// stays 20 s, or as long as the pointer or the keyboard is on it. It never takes
// the focus. The first Tab goes to the button, unless you're in a text field, and
// the next one goes on from where you were. Escape closes the toast.
function showToast(lines, ok, credit) {
  var id = 'ial-toast';
  var old = document.getElementById(id);
  if (old) old.remove();
  var box = document.createElement('div');
  box.id = id;
  box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:360px;overflow-wrap:anywhere;' +
    'padding:12px 14px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;white-space:pre-line;opacity:0;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.25);color:#F4F1EA;background:' + (ok ? '#2D4E36' : '#7A2E2E');
  var message = document.createElement('div');
  message.setAttribute('role', 'status');
  box.appendChild(message);
  document.documentElement.appendChild(box);
  // A screen reader announces what changes inside a status that is already there,
  // so the words come a moment after it. The box isn't seen before that.
  setTimeout(function () { message.textContent = lines.join('\n'); box.style.opacity = '1'; }, 100);

  var before = null; // where the keyboard was when it came to the button
  var timer = 0;
  var button = null;
  function goBack() { if (before && before.isConnected) before.focus({ preventScroll: true }); }
  function close() {
    clearTimeout(timer);
    window.removeEventListener('keydown', onKey, true);
    var hadFocus = box.contains(document.activeElement);
    box.remove();
    if (hadFocus) goBack();
  }
  function isField(e) { return !!e && (/^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(e.tagName) || e.isContentEditable); }
  var tabComes = !!credit && !isField(document.activeElement);
  // The page keeps every other key, and Escape too.
  function onKey(e) {
    if (!box.isConnected) return window.removeEventListener('keydown', onKey, true); // a newer toast took its place
    if (e.isComposing || box.contains(document.activeElement)) return;
    if (e.key === 'Escape') return close();
    if (e.key !== 'Tab' || !tabComes || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || isField(document.activeElement)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    button.focus({ preventScroll: true });
  }
  window.addEventListener('keydown', onKey, true);
  if (!credit) {
    closeIn(6000);
    return;
  }

  function closeIn(ms) { clearTimeout(timer); timer = setTimeout(close, ms); }

  function closeSoon() {
    if (document.activeElement !== button && !box.matches(':hover')) closeIn(8000);
  }

  button = document.createElement('button');
  button.type = 'button';
  button.textContent = credit.label;
  // !important on each, so the page's own button styles can't hide or change it.
  button.style.cssText = ('all:initial;display:inline-block;box-sizing:border-box;margin-top:10px;padding:7px 12px;border-radius:6px;' +
    'background:#F4F1EA;color:#1E2A22;font:600 14px/1.4 system-ui,sans-serif;cursor:pointer;').replace(/;/g, ' !important;') + 'outline-offset:2px';
  button.addEventListener('focus', function (e) {
    clearTimeout(timer);
    tabComes = false;
    before = e.relatedTarget;
    button.style.setProperty('outline', '3px solid #D9A93A', 'important');
  });
  button.addEventListener('blur', function () { button.style.setProperty('outline', 'none', 'important'); closeSoon(); });
  box.addEventListener('mouseenter', function () { clearTimeout(timer); });
  box.addEventListener('mouseleave', closeSoon);
  box.addEventListener('keydown', function (e) {
    // The page's own shortcuts shouldn't react to keys meant for the toast.
    e.stopPropagation();
    if (e.key === 'Escape') close();
    // The toast is last in the page, so Tab would leave it. Going back first makes Tab go on from there.
    if (e.key === 'Tab' && before && before.isConnected) {
      goBack();
      if (e.shiftKey) e.preventDefault();
    }
  });

  // Pages without https have no navigator.clipboard; the older copy command
  // works there. Both need only the click.
  function copyOldWay() {
    var put = false;
    function onCopy(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.clipboardData.setData('text/plain', credit.text);
      if (credit.html) e.clipboardData.setData('text/html', credit.html);
      put = true;
    }
    window.addEventListener('copy', onCopy, true);
    try { document.execCommand('copy'); } catch (e) { put = false; }
    window.removeEventListener('copy', onCopy, true);
    return put;
  }
  function copy() {
    if (!navigator.clipboard) return Promise.resolve(copyOldWay());
    var done = credit.html && typeof ClipboardItem === 'function'
      ? navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([credit.text], { type: 'text/plain' }),
        'text/html': new Blob([credit.html], { type: 'text/html' })
      })])
      : navigator.clipboard.writeText(credit.text);
    return done.then(function () { return true; }, copyOldWay);
  }
  button.addEventListener('click', function () {
    copy().then(function (copied) {
      message.textContent = copied ? '\u2713 Credit copied' : 'The credit couldn\u2019t be copied. Here it is:\n' + credit.text;
      var hadFocus = document.activeElement === button;
      tabComes = false;
      button.remove();
      if (hadFocus) goBack();
      closeIn(copied ? 3000 : 30000);
    });
  });
  box.appendChild(button);

  closeIn(20000);
}

// Runs inside the page: shows what was found and lets the author correct it
// before anything is saved. Resolves to the edited fields, or null if they
// cancel. Self-contained, like scrapePage; a shadow root keeps the page's own
// styles out. Tab stays inside it, and closing it gives the focus back.
function reviewCredit(found) {
  return new Promise(function (resolve) {
    var old = document.getElementById('ial-review');
    if (old) old.remove();
    var before = document.activeElement;
    var host = document.createElement('div');
    host.id = 'ial-review';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    var root = host.attachShadow({ mode: 'closed' });
    var wrap = document.createElement('div');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'ial-h');
    wrap.setAttribute('aria-describedby', 'ial-note');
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
    note.id = 'ial-note';
    note.textContent = found.note;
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
    function done(value) {
      host.remove();
      if (before && before.isConnected) before.focus({ preventScroll: true });
      resolve(value);
    }
    // A click beside the box would otherwise take the keyboard back to the page behind it.
    bg.addEventListener('mousedown', function (e) { if (e.target === bg) e.preventDefault(); });
    save.addEventListener('click', function () {
      done({ photographer: inputs.photographer.value, license: inputs.license.value || 'MANUAL CHECK REQUIRED', url: inputs.url.value });
    });
    cancel.addEventListener('click', function () { done(null); });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); done(null); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save.click(); }
      if (e.key === 'Tab') {
        var first = inputs.photographer, at = root.activeElement;
        if (at !== (e.shiftKey ? first : save)) return;
        e.preventDefault();
        (e.shiftKey ? save : first).focus();
      }
    });
    inputs.license.focus();
  });
}

// Shows the review dialog when the license isn't a stock site's; resolves to the
// capture to save, or null if the author cancelled. A page Chrome won't let the
// dialog into keeps what was found.
function review(tabId, cap) {
  if (!IAL.needsReview(cap)) return Promise.resolve(cap);
  var found = { photographer: cap.photographer, license: cap.license === 'MANUAL CHECK REQUIRED' ? '' : cap.license,
    url: cap.url, licenseFrom: cap.licenseFrom, note: IAL.reviewNote(cap) };
  return chrome.scripting.executeScript({ target: { tabId: tabId }, func: reviewCredit, args: [found] })
    .then(function (results) {
      var edited = results && results[0] ? results[0].result : undefined;
      if (edited === null) return null;
      return edited ? IAL.applyReview(cap, edited) : cap;
    })
    .catch(function () { return cap; });
}

function notify(tabId, lines, ok, credit) {
  chrome.action.setBadgeBackgroundColor({ color: ok ? '#3F6B4A' : '#B03A2E', tabId: tabId });
  chrome.action.setBadgeText({ text: ok ? '✓' : '!', tabId: tabId });
  chrome.action.setTitle({ title: lines.join('\n'), tabId: tabId });
  chrome.scripting.executeScript({ target: { tabId: tabId }, func: showToast, args: [lines, ok, credit || null] })
    .catch(function () { /* chrome:// or store pages: the badge and its tooltip still say it */ });
}

// The credit for the toast's button, which says so when the license is unknown.
function creditButton(cap, format) {
  var credit = IAL.creditToCopy(cap, format);
  credit.label = IAL.isUnknown(cap) ? 'Copy credit (license unknown)' : 'Copy credit';
  return credit;
}

// The toast's lines for a saved capture. places: where the two files went, when that isn't the folder.
function savedLines(folder, files, cap, places) {
  var lines = [places.length ? '\u2713 Saved, but in another place: ' + places.join(' and ') : '\u2713 Saved to Downloads/' + folder, 'File: ' + files.image.slice(folder.length + 1),
    'Photographer: ' + (cap.photographer === 'UNKNOWN' ? 'not found on the page' : cap.photographer)];
  if (IAL.isUnknown(cap)) lines.push('License unknown: Draftsman will ask you before using it');
  else lines.push('License: ' + cap.license);
  return lines;
}

// Reads the page. Right after a click, Chrome now and then refuses the first
// time, because the access that the click gives hasn't reached the page yet. So
// that refusal is asked once more.
function readPage(tabId, clickedSrc) {
  var read = function () {
    return chrome.scripting.executeScript({ target: { tabId: tabId }, func: scrapePage, args: [clickedSrc || ''] });
  };
  return read().catch(function (err) {
    if (!/Cannot access contents of the page/.test(err.message)) throw err;
    return new Promise(function (done) { setTimeout(done, 200); }).then(read);
  });
}

function capture(tab, clickedSrc) {
  chrome.storage.local.get(DEFAULTS).then(function (settings) {
    var article = IAL.articleFolder(settings.article) || '';
    var folder = IAL.captureFolder(IAL.cleanFolder(settings.folder) || IAL.DEFAULT_FOLDER, article);
    return readPage(tab.id, clickedSrc)
      .then(function (results) {
        var page = (results && results[0] && results[0].result) || { title: tab.title, url: tab.url };
        return IAL.buildCapture(page, clickedSrc);
      })
      .then(function (cap) { return withEdit(cap, article); })
      // Without an image there is nothing to save, so nothing to check either.
      .then(function (cap) { return cap.imageSrc ? review(tab.id, cap) : cap; })
      .then(function (cap) {
        if (!cap) {
          // Cancelled: nothing to report as a success or a failure.
          chrome.action.setBadgeText({ text: '', tabId: tab.id });
          chrome.action.setTitle({ title: 'CreditLine: cancelled, nothing saved', tabId: tab.id });
          return;
        }
        if (!cap.imageSrc) {
          notify(tab.id, ['\u2717 No image found on this page, so nothing was saved.'], false);
          return;
        }
        var format = settings.creditFormat;
        return canEmbed(settings.embedCredit).then(function (embed) {
          var how = function (capture, getImage) { return embed ? embedding(capture, getImage) : { get: getImage, lines: [] }; };
          chrome.action.setBadgeText({ text: '\u2026', tabId: tab.id }); // the files can take a while
          if (!cap.shownSrc) return save(tab.id, cap, article, folder, format, how(cap, saveImage), []);
          return save(tab.id, cap, article, folder, format, how(cap, saveLargerImage), []).then(function (saved) {
            var shown = IAL.shownCopy(cap);
            return saved || save(tab.id, shown, article, folder, format, how(shown, saveImage),
              ['The larger version couldn\u2019t be downloaded, so this is the size on the page']);
          });
        });
      });
  }).catch(function (err) {
    notify(tab.id, ['\u2717 This page can\u2019t be read (' + err.message + ').'], false);
  });
}

// Saves one capture and shows the result, once both files have arrived or failed.
// Resolves to false, with nothing shown, only when saveLargerImage couldn't get the file.
// how: { get (saveImage, saveLargerImage or embedding's), lines (for the toast, filled in by get) }.
function save(tabId, cap, article, folder, format, how, extraLines) {
  return IAL.shortHash(cap.imageSrc).then(function (hash) {
    var files = IAL.filesFor(cap, folder, hash);
    return inTurn(files.image, function () {
      var job = { cap: cap, article: article, folder: folder, files: files, at: new Date().toISOString() };
      return noteJob(job).then(function () {
        return how.get(cap.imageSrc, files.image, function (id) { job.image = id; return noteJob(job); });
      }).then(function (got) {
        if (got.useShown) return false;
        if (got.why) {
          notify(tabId, ['\u2717 Chrome couldn\u2019t save the image (' + got.why + ').', 'Nothing was saved this time.'], false);
          return true;
        }
        return afterImage(job, got).then(function (done) {
          if (done.why) {
            notify(tabId, ['\u2717 Only half saved: the image is there, but its record isn\u2019t (' + done.why + ').', 'Image without a record: ' + done.imageAt,
              done.listed ? 'The credits list shows it, with a button that saves the record.' : 'Save the image again, or delete that file.'], false);
            return true;
          }
          var lines = savedLines(folder, done.files, cap, done.places).concat(extraLines, how.lines,
            cap.editedAt ? ['Your edit in the credits list was kept'] : [], done.listed ? [] : ['It couldn\u2019t be added to your credits list']);
          notify(tabId, lines, true, creditButton(cap, format));
          return true;
        });
      }).then(function (shown) { return forgetJob(job).then(function () { return shown; }); },
        function (e) { return forgetJob(job).then(function () { throw e; }); });
    });
  });
}

// The image has arrived: its record comes beside it, then the row in the list.
// Resolves to { why ('' when the record was saved), files, imageAt, places, listed }.
function afterImage(job, got) {
  return saveRecord(job).then(function (record) {
    // Chrome changes an ending that doesn't suit the file: a WebP asked for as .jpg becomes .webp.
    var file = got.file.slice(got.file.lastIndexOf('/') + 1) || job.files.image.slice(job.folder.length + 1);
    var files = { image: job.folder + '/' + file, sidecar: job.files.sidecar };
    // Another folder: the browser was told to ask where to save, or another extension decided.
    var places = [got.file, record.file || ''].filter(function (path) {
      return path && !path.slice(0, path.lastIndexOf('/')).endsWith('/' + job.folder);
    });
    return addToList(job.cap, job.article, job.folder, files, job.at, record.why ? 'record' : '').then(function (listed) {
      return { why: record.why || '', files: files, imageAt: places[0] || 'Downloads/' + files.image, places: places, listed: listed };
    });
  });
}

// --- Saves that were stopped halfway ---

// Each save is noted in storage until it is over. The browser can close in the
// middle, and Chrome can stop this worker. Only this worker writes the notes, and
// there is one worker, so what is there when it starts was left by a stopped one.
var jobs = {};
var leftOver = chrome.storage.local.get('saving').then(function (stored) {
  var found = stored.saving;
  if (found && typeof found === 'object' && !Array.isArray(found)) jobs = found;
  return Object.keys(jobs);
}).catch(function () { return []; });
leftOver.then(function (names) {
  names.forEach(function (name) {
    inTurn(name, function () { return finishJob(jobs[name]); }).catch(function () { /* damaged: nothing to go by */ })
      .then(function () { delete jobs[name]; return writeJobs(); });
  });
});

function writeJobs() { return chrome.storage.local.set({ saving: jobs }).catch(function () { /* no room: the save goes on without a note */ }); }
function noteJob(job) { return leftOver.then(function () { jobs[job.files.image] = job; return writeJobs(); }); }
function forgetJob(job) { delete jobs[job.files.image]; return writeJobs(); }

// Goes on with a save that was stopped. With the image there, its record is saved
// and both are listed. Without it, what arrived is removed and the list says so,
// unless it already has this image from an earlier save: that one is untouched.
function finishJob(job) {
  return (job.image === undefined ? Promise.resolve() : IAL.downloadEnd(job.image)).then(function (item) {
    if (item && item.exists === false) item = undefined;
    return item ? arrived(item, isPicture) : { why: 'stopped' };
  }).then(function (got) {
    return got.why ? addToList(job.cap, job.article, job.folder, job.files, job.at, 'image') : afterImage(job, got);
  });
}

// One save at a time for each file, so two clicks can't mix their files.
var turns = {};
function inTurn(name, run) {
  var turn = (turns[name] || Promise.resolve()).then(run, run);
  var over = turn.catch(function () {}).then(function () { if (turns[name] === over) delete turns[name]; });
  turns[name] = over;
  return turn;
}

// The capture with your corrections, when this image's row in this article was
// edited on the credits page. They go into the new files and the copied credit
// too. The row is under the larger version's address, or the shown one's when
// the larger couldn't be downloaded.
function withEdit(cap, article) {
  if (!cap.imageSrc) return cap;
  return Promise.all([cap.imageSrc, cap.shownSrc || cap.imageSrc].map(function (src) { return IAL.rowKey(article, src); }))
    .then(function (keys) {
      return chrome.storage.local.get(keys).then(function (stored) {
        var row = keys.map(function (k) { return IAL.soundRow(k, stored[k]); }).filter(function (r) { return r && r.editedAt; })[0];
        return row ? IAL.keepEdit(cap, row) : cap;
      });
    }).catch(function () { return cap; });
}

// Adds the capture to the credits list, or updates its row. A list that can't be
// written is reported, not fatal. missing: 'record' or 'image' when that file isn't there.
function addToList(cap, article, folder, files, at, missing) {
  return IAL.rowKey(article, cap.imageSrc).then(function (key) {
    return IAL.withList(function () {
      return chrome.storage.local.get(key).then(function (stored) {
        var old = IAL.soundRow(key, stored[key]), put = {};
        if (missing === 'image' && old && old.missing !== 'image') return;
        put[key] = IAL.replaceRow(old, IAL.creditRow(cap, article, folder, files, new Date(at)), cap);
        if (missing) put[key].missing = missing;
        return chrome.storage.local.set(put);
      });
    });
  }).then(function () { return true; }, function () { return false; });
}

// --- The credit inside the image file (embed.js) ---

// Edited bytes go to Chrome as a data: address, since a service worker can't make
// a blob: one and the offscreen page that could needs a permission at install.
// 10 MB was saved that way in Chrome 151; 25 MB crashed the worker.
var EMBED_MAX_BYTES = 10 * 1024 * 1024;
var EMBED_TIMEOUT_MS = 30000;
var NOT_EMBEDDED = {
  gif: 'GIF files are saved as they are',
  type: 'it isn\u2019t a JPEG, PNG or WebP',
  damaged: 'the file looks damaged',
  unfamiliar: 'the file has metadata CreditLine can\u2019t safely change',
  signed: 'the file is signed, and a change would break that',
  big: 'the file is over 10 MB',
  unread: 'the image couldn\u2019t be read',
  unsaved: 'the changed file couldn\u2019t be saved'
};

// Wraps a way of saving the image: writes the credit into it first when that
// works, and otherwise saves the original exactly that way.
function embedding(cap, getImage) {
  var how = { lines: [] };
  how.get = function (url, filename, started) {
    return readImage(url).then(function (read) {
      return read.reason ? read : IALEmbed.embedCredit(read.bytes, IAL.embeddedCredit(cap));
    }).catch(function () { return { reason: 'damaged' }; }).then(function (made) {
      if (made.reason) return original(made.reason);
      return download({ url: IALEmbed.dataUrl(made.bytes, made.type), filename: filename }, started, isPicture).then(function (got) {
        if (got.why && !got.canceled) return original('unsaved');
        how.lines = ['Credit written into the file'];
        return got;
      });
    });
    function original(reason) {
      how.lines = [reason === 'already' ? 'The file already has its own credit, so nothing was written into it'
        : 'The credit wasn\u2019t written into the file: ' + NOT_EMBEDDED[reason]];
      return getImage(url, filename, started);
    }
  };
  return how;
}

// The image's bytes: { bytes } or { reason }. No cookies are sent.
function readImage(url) {
  var stop = new AbortController();
  var timer = setTimeout(function () { stop.abort(); }, EMBED_TIMEOUT_MS);
  return fetch(url, { credentials: 'omit', signal: stop.signal }).then(function (res) {
    if (!res.ok) return { reason: 'unread' };
    if (Number(res.headers.get('content-length')) > EMBED_MAX_BYTES) return { reason: 'big' };
    var reader = res.body.getReader(), parts = [], size = 0;
    function next() {
      return reader.read().then(function (r) {
        if (r.done) {
          var bytes = new Uint8Array(size), at = 0;
          parts.forEach(function (p) { bytes.set(p, at); at += p.length; });
          return { bytes: bytes };
        }
        size += r.value.length;
        if (size > EMBED_MAX_BYTES) return { reason: 'big' };
        parts.push(r.value);
        return next();
      });
    }
    return next();
  }).catch(function () { return { reason: 'unread' }; }).then(function (out) {
    clearTimeout(timer);
    if (out.reason) stop.abort(); // the rest isn't needed
    return out;
  });
}

// --- Files ---

// What Chrome says when a download breaks off, in words. Anything else is shown as it is.
var WHY = [[/^USER_CANCELED$/, 'cancelled'], [/^FILE_NO_SPACE$/, 'the disk is full'], [/^FILE_ACCESS_DENIED$/, 'the folder can\u2019t be written to'],
  [/^FILE_NAME_TOO_LONG$/, 'the name is too long'], [/^FILE_(BLOCKED|VIRUS_INFECTED|SECURITY_CHECK_FAILED)$/, 'the download was blocked'],
  [/^FILE_/, 'the file couldn\u2019t be written: something else may have the same name as the file or its folder'],
  [/^NETWORK_/, 'the connection was lost'], [/^SERVER_/, 'the website didn\u2019t give it'], [/^(USER_SHUTDOWN|CRASH)$/, 'the browser closed']];
function inWords(error) {
  return (WHY.filter(function (w) { return w[0].test(error); })[0] || ['', error || 'it didn\u2019t finish'])[1];
}

// Downloads one file and waits for its end. Resolves to { file (its full path, '' when
// Chrome doesn't say) } or { why, canceled }. started gets the download's id.
// Without longest it waits as long as Chrome does.
function download(options, started, good, longest) {
  return chrome.downloads.download(Object.assign({ conflictAction: 'overwrite', saveAs: false }, options)).then(function (id) {
    if (started) started(id);
    return IAL.downloadEnd(id, longest).then(function (item) { return arrived(item || { id: id }, good); });
  }, function (e) { return { why: /USER_CANCELED/.test(e.message) ? 'cancelled' : e.message, canceled: /USER_CANCELED/.test(e.message) }; });
}

// An ended download as download()'s answer. One that isn't usable is removed, from
// Chrome's list too: "Resume" there would bring an image without a record.
function arrived(item, good) {
  var whole = item.state === 'complete';
  if (whole && good(item)) return Promise.resolve({ file: String(item.filename || '').replace(/\\/g, '/') });
  if (item.error === 'USER_CANCELED') return Promise.resolve({ why: inWords(item.error), canceled: true });
  var quiet = function () { /* already gone */ };
  return (whole ? chrome.downloads.removeFile(item.id) : chrome.downloads.cancel(item.id)).catch(quiet)
    .then(function () { return chrome.downloads.erase({ id: item.id }); }).catch(quiet)
    .then(function () { return { why: whole ? 'what came isn\u2019t an image' : inWords(item.error) }; });
}

// Some sites give images a wrong type, so only a web page or nothing at all is refused.
function isPicture(item) { return item.fileSize !== 0 && !/^(text\/html|application\/xhtml\+xml)\b/i.test(item.mime || ''); }
function isSurelyPicture(item) { return item.fileSize !== 0 && /^(image\/.*|application\/octet-stream|)$/i.test(item.mime || ''); }

function saveImage(url, filename, started) { return download({ url: url, filename: filename }, started, isPicture); }

// A larger version: { useShown: true } when it isn't usable, so the shown copy can
// be saved instead. Cancelled is an answer, so then nothing else is tried.
var LARGER_TIMEOUT_MS = 120000;
function saveLargerImage(url, filename, started) {
  return download({ url: url, filename: filename }, started, isSurelyPicture, LARGER_TIMEOUT_MS).then(function (got) {
    return got.why && !got.canceled ? { useShown: true } : got;
  });
}

// The .json beside the image. Same image again: both are replaced, not copied as "(1)".
function saveRecord(job) {
  var version = chrome.runtime.getManifest().version;
  var json = JSON.stringify(IAL.sidecar(job.cap, version, new Date(job.at)), null, 2) + '\n';
  var data = 'data:application/json;base64,' + btoa(unescape(encodeURIComponent(json)));
  return download({ url: data, filename: job.files.sidecar }, null, function (item) { return item.fileSize !== 0; });
}
