/* global IAL */
var $ = function (id) { return document.getElementById(id); };

function showPath(folder) {
  $('path').textContent = '~/Downloads/' + folder;
}

// Site access for writing the credit into image files: asked for when the option
// is turned on, given back when it is turned off.
var SITES = { origins: ['https://*/*'] };

chrome.permissions.contains(SITES).then(function (allowed) {
  return chrome.storage.local.get({ embedCredit: false }).then(function (s) { $('embedCredit').checked = allowed && s.embedCredit === true; });
});

chrome.storage.local.get({ folder: IAL.DEFAULT_FOLDER, creditFormat: IAL.DEFAULT_CREDIT_FORMAT }).then(function (s) {
  var folder = IAL.cleanFolder(s.folder) || IAL.DEFAULT_FOLDER;
  $('folder').value = folder;
  showPath(folder);
  $('creditFormat').value = IAL.creditFormat(s.creditFormat);
});

function say(text, bad) {
  $('status').textContent = text;
  $('status').className = bad ? 'bad' : '';
}

$('save').addEventListener('click', function () {
  var folder = IAL.cleanFolder($('folder').value);
  $('folder').setAttribute('aria-invalid', String(!folder));
  if (!folder) {
    say('Use letters, numbers, spaces, - and _ only, with / between folders.', true);
    return $('folder').focus();
  }
  $('folder').value = folder;
  var wanted = $('embedCredit').checked;
  // Asked first thing in the click: Chrome allows it only then. It answers yes
  // without asking when the access is already there.
  var access = wanted ? chrome.permissions.request(SITES) : chrome.permissions.remove(SITES).then(function () { return false; });
  access.catch(function () { return false; }).then(function (allowed) {
    $('embedCredit').checked = wanted && allowed;
    return chrome.storage.local.set({ folder: folder, creditFormat: IAL.creditFormat($('creditFormat').value), embedCredit: wanted && allowed })
      .then(function () {
        showPath(folder);
        if (wanted && !allowed) say('Saved, but credits won\u2019t be written into image files without that access.', true);
        else say('Saved.');
      });
  });
});
