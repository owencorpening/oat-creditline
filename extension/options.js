/* global IAL */
var $ = function (id) { return document.getElementById(id); };

function showPath(folder) {
  $('path').textContent = '~/Downloads/' + folder;
}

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
  if (!folder) return say('Use letters, numbers, spaces, - and _ only, with / between folders.', true);
  $('folder').value = folder;
  chrome.storage.local.set({ folder: folder, creditFormat: IAL.creditFormat($('creditFormat').value) }).then(function () {
    showPath(folder);
    say('Saved.');
  });
});
