/* global IAL */
var FIELDS = { webAppUrl: '', token: '', downloadImage: true, saveMeta: true, useTitleServer: false };
var $ = function (id) { return document.getElementById(id); };

chrome.storage.local.get(FIELDS).then(function (s) {
  Object.keys(FIELDS).forEach(function (k) {
    if (typeof FIELDS[k] === 'boolean') $(k).checked = s[k]; else $(k).value = s[k];
  });
});

function say(text, bad) {
  $('status').textContent = text;
  $('status').className = bad ? 'bad' : '';
}

$('save').addEventListener('click', function () {
  var s = {};
  Object.keys(FIELDS).forEach(function (k) {
    s[k] = typeof FIELDS[k] === 'boolean' ? $(k).checked : $(k).value.trim();
  });
  s.token = IAL.cleanToken(s.token);
  $('token').value = s.token;
  if (!IAL.isWebAppUrl(s.webAppUrl)) return say('That isn’t an Apps Script /exec URL.', true);
  if (!s.token) return say('Add your secret token.', true);
  var ask = s.useTitleServer
    ? chrome.permissions.request({ origins: ['http://localhost:9876/*'] })
    : Promise.resolve(true);
  ask.then(function (granted) {
    if (!granted) s.useTitleServer = false;
    $('useTitleServer').checked = s.useTitleServer;
    return chrome.storage.local.set(s);
  }).then(function () { say('Saved.'); });
});
