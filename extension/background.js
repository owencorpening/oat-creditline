/* global IAL, importScripts */
importScripts('capture.js');

var DEFAULTS = {
  webAppUrl: '',
  token: '',
  downloadImage: true,
  saveMeta: true,
  useTitleServer: false
};

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.contextMenus.create({ id: 'log-image', title: 'Log this image', contexts: ['image'] });
  chrome.contextMenus.create({ id: 'log-page', title: "Log this page's image", contexts: ['page'] });
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener(function (info, tab) {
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
        if (s.indexOf('images.unsplash.com') !== -1 || s.indexOf('images.pexels.com') !== -1) {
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
  // A right-clicked image that links to its own photo page (a search or
  // collection grid) describes that photo, not the page around it: its alt
  // text is the name, the link is the source, and the credit is the author
  // link inside the same card. Never borrow the first credit on the page,
  // which belongs to another photo.
  function gridCard(src) {
    if (!src) return null;
    var img = Array.from(document.images).filter(function (i) {
      return i.currentSrc === src || i.src === src;
    })[0];
    var link = img && img.closest('a[href*="/photos/"], a[href*="/photo/"]');
    if (!link || link.href.split(/[?#]/)[0] === location.href.split(/[?#]/)[0]) return null;
    var photoLinks = function (el) {
      var seen = {};
      el.querySelectorAll('a[href*="/photos/"], a[href*="/photo/"]').forEach(function (a) {
        seen[a.href.split(/[?#]/)[0]] = true;
      });
      return Object.keys(seen).length;
    };
    var credit = '';
    for (var el = link.parentElement; el && el !== document.body && photoLinks(el) <= 1; el = el.parentElement) {
      var authors = el.querySelectorAll('a[href*="/@"], a[rel="author"], [data-testid*="photographer"]');
      for (var i = 0; i < authors.length && !credit; i++) {
        credit = (authors[i].innerText || authors[i].textContent || '').trim().split('\n')[0].trim();
      }
      if (credit) break;
    }
    return { title: (img.alt || '').trim() || document.title, url: link.href, photographer: credit, imageSrc: src };
  }
  // Some grids (Unsplash's search results) show the credit only in an
  // overlay, so the card can hold no name. The photo's own page says who took
  // it and is on the same site, so read the credit there. Any failure leaves
  // the credit empty; the web app can still look it up from the photo link.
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
  var card = gridCard(clickedSrc);
  if (card && !card.photographer) {
    return creditFromPhotoPage(card.url).then(function (name) { card.photographer = name; return card; });
  }
  return Promise.resolve(card || {
    title: document.title, url: location.href, photographer: findPhotographer(document), imageSrc: bestImage()
  });
}

// Runs inside the page: a small toast in the corner, gone after 6 s.
function showToast(lines, ok) {
  var id = 'ial-toast';
  var old = document.getElementById(id);
  if (old) old.remove();
  var box = document.createElement('div');
  box.id = id;
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:360px;' +
    'padding:12px 14px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;white-space:pre-line;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.25);color:#F4F1EA;background:' + (ok ? '#2D4E36' : '#7A2E2E');
  box.textContent = lines.join('\n');
  document.documentElement.appendChild(box);
  setTimeout(function () { box.remove(); }, 6000);
}

function notify(tabId, lines, ok) {
  chrome.action.setBadgeBackgroundColor({ color: ok ? '#3F6B4A' : '#B03A2E', tabId: tabId });
  chrome.action.setBadgeText({ text: ok ? '✓' : '!', tabId: tabId });
  chrome.action.setTitle({ title: lines.join('\n'), tabId: tabId });
  chrome.scripting.executeScript({ target: { tabId: tabId }, func: showToast, args: [lines, ok] })
    .catch(function () { /* chrome:// or store pages: the badge and its tooltip still say it */ });
}

function getTitle(settings) {
  if (!settings.useTitleServer) return Promise.resolve('');
  return fetch('http://localhost:9876/').then(function (r) { return r.text(); }).catch(function () { return ''; });
}

function capture(tab, clickedSrc) {
  chrome.storage.local.get(DEFAULTS).then(function (settings) {
    if (!IAL.isWebAppUrl(settings.webAppUrl) || !settings.token) {
      chrome.runtime.openOptionsPage();
      return;
    }
    chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapePage, args: [clickedSrc || ''] })
      .then(function (results) {
        var page = (results && results[0] && results[0].result) || { title: tab.title, url: tab.url };
        return getTitle(settings).then(function (postTitle) {
          return IAL.buildCapture(page, clickedSrc, postTitle);
        });
      })
      .then(function (cap) {
        var logged = fetch(IAL.buildRequestUrl(settings.webAppUrl, settings.token, cap))
          .then(function (r) { return r.text().then(function (t) { return IAL.parseResult(r.status, t); }); })
          .catch(function (err) { return { ok: false, message: 'Could not reach your web app (' + err.message + ').' }; });
        // Files only follow a logged row: a download with no Sheet row is an
        // image whose credit nobody recorded.
        return logged.then(function (result) { return (result.ok ? saveFiles(settings, cap) : Promise.resolve(['Nothing downloaded'])).then(function (saved) {
          var lines = [(result.ok ? '✓ ' : '✗ ') + result.message, 'Name: ' + cap.name,
            'Photographer: ' + cap.photographer, 'License: ' + cap.license].concat(saved);
          notify(tab.id, lines, result.ok);
        }); });
      })
      .catch(function (err) {
        notify(tab.id, ['✗ This page can’t be read (' + err.message + ').'], false);
      });
  });
}

function saveFiles(settings, cap) {
  var notes = [];
  var jobs = [];
  if (settings.saveMeta) {
    var data = 'data:application/json;base64,' + btoa(unescape(encodeURIComponent(IAL.metaJson(cap))));
    jobs.push(chrome.downloads.download({ url: data, filename: cap.name + '.meta.json', conflictAction: 'uniquify' })
      .then(function () { notes.push('Saved ' + cap.name + '.meta.json'); })
      .catch(function () { notes.push('Couldn’t save the .meta.json'); }));
  }
  if (settings.downloadImage) {
    if (!cap.imageSrc) {
      notes.push('No image found to download');
    } else {
      jobs.push(chrome.downloads.download({ url: cap.imageSrc, filename: cap.filename, conflictAction: 'uniquify' })
        .then(function () { notes.push('Downloading ' + cap.filename); })
        .catch(function (e) { notes.push('Image download failed: ' + e.message); }));
    }
  }
  return Promise.all(jobs).then(function () { return notes; });
}
