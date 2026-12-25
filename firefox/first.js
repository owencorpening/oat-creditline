// Only in the Firefox package, where it is loaded before the other background
// scripts. scripts/package-firefox.sh adds it; docs/firefox-port.md says why.
// background.js is written for Chrome's service worker. Two things differ here.
/* global chrome */
(function () {
  // 1. The manifest loads capture.js and embed.js, so background.js needn't.
  self.importScripts = function () {};

  // Firefox closes this page after 30 seconds without an event, also while
  // someone is still filling in the "Check the credit" form or a large image is
  // on its way, and the capture would be lost. Any call to the browser starts
  // the 30 seconds again.
  var working = 0;
  var beat = 0;
  function stayOpen(until) {
    working++;
    if (!beat) beat = setInterval(function () { chrome.runtime.getPlatformInfo(); }, 5000);
    until.then(done, done);
    function done() {
      working--;
      if (working === 0) { clearInterval(beat); beat = 0; }
    }
  }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  var executeScript = chrome.scripting.executeScript;
  chrome.scripting.executeScript = function (injection) {
    var result = executeScript.call(chrome.scripting, injection);
    stayOpen(result);
    return result;
  };

  // 2. Firefox doesn't download data: addresses, which background.js uses for the
  // record and for an image with its credit inside. This page can make a blob:
  // address, which a service worker can't.
  // The longest wait for a download in background.js is two minutes.
  var LONGEST_DOWNLOAD_MS = 130000;
  var download = chrome.downloads.download;
  chrome.downloads.download = function (options) {
    stayOpen(wait(LONGEST_DOWNLOAD_MS));
    if (!/^data:/.test(options.url)) return download.call(chrome.downloads, options);
    return fetch(options.url).then(function (res) { return res.blob(); }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      wait(LONGEST_DOWNLOAD_MS).then(function () { URL.revokeObjectURL(url); });
      return download.call(chrome.downloads, Object.assign({}, options, { url: url }));
    });
  };
})();
