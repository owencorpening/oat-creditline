/* global IAL, SIGNED */
// The credits page. Everything a web page supplied (titles, names, addresses)
// is put in with textContent, never as HTML.
var $ = function (id) { return document.getElementById(id); };
var ALL = 'all';
var rows = [];
// The open edit form, if any: { key, was (the row as it was when opened), form,
// inputs, gone }. The form is one element that every redraw puts back, so a
// capture or another credits page can't wipe what is being typed.
var editing = null;

function el(tag, text, className) {
  var e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}

// text, linked when the address is http or https. act: which of the row's links it is.
function linkTo(text, url, r, act) {
  var href = IAL.webLink(url);
  if (!href) return document.createTextNode(text);
  var a = el('a', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dataset.key = r.key;
  a.dataset.act = act;
  return a;
}

function articleName(article) { return article || 'No article'; }

// "Show" values: 'all', or 'a:' and the article.
function shownRows() {
  var show = $('show').value;
  return show === ALL ? rows : rows.filter(function (r) { return 'a:' + (r.article || '') === show; });
}

function drawChoices() {
  var before = $('show').value || ALL;
  $('show').textContent = '';
  var add = function (value, text) { var o = el('option', text); o.value = value; $('show').appendChild(o); };
  add(ALL, 'All articles (' + rows.length + ')');
  IAL.byArticle(rows).forEach(function (g) { add('a:' + g.article, articleName(g.article) + ' (' + g.rows.length + ')'); });
  $('show').value = before;
  if (!$('show').value) $('show').value = ALL;
}

function note(text, bad) {
  $('note').textContent = text;
  $('note').className = bad ? 'bad' : '';
}

function button(r, act, text, label, onClick) {
  var b = el('button', text, 'quiet small');
  b.type = 'button';
  b.dataset.key = r.key;
  b.dataset.act = act;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

function focusOn(key, act) {
  var b = Array.prototype.filter.call($('list').querySelectorAll('[data-act]'), function (x) { return x.dataset.key === key && x.dataset.act === act; })[0];
  if (b) b.focus();
  return !!b;
}

// --- Editing a row ---

var FIELDS = [['title', 'Title'], ['creator', 'Creator'], ['creatorUrl', 'Creator link'],
  ['license', 'License'], ['licenseUrl', 'License link'], ['sourceUrl', 'Source page']];

function typed() {
  var out = {};
  FIELDS.forEach(function (f) { out[f[0]] = editing.inputs[f[0]].value; });
  return out;
}

function openEdit(r) {
  if (editing && editing.key !== r.key && FIELDS.some(function (f) { return editing.inputs[f[0]].value !== (editing.was[f[0]] || ''); })) {
    note('Save or cancel the edit that is open first.', true);
    editing.inputs.title.focus();
    return;
  }
  note('');
  var form = el('form', '', 'edit'), grid = el('div', '', 'fields'), inputs = {};
  form.noValidate = true;
  form.setAttribute('aria-label', 'Edit the credit of ' + (r.file || 'this image'));
  FIELDS.forEach(function (f) {
    var box = el('div'), label = el('label', f[1]), input = el('input'), error = el('div', '', 'bad');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.id = 'edit-' + f[0];
    input.value = r[f[0]] || '';
    label.htmlFor = input.id;
    error.id = input.id + '-error';
    input.setAttribute('aria-describedby', error.id);
    [label, input, error].forEach(function (e) { box.appendChild(e); });
    if (f[0] === 'license') box.appendChild(el('div', 'Empty means unknown. You can paste a Creative Commons link here.', 'hint'));
    grid.appendChild(box);
    inputs[f[0]] = input;
  });
  var message = el('div', '', 'bad'), buttons = el('div', '', 'buttons');
  message.setAttribute('role', 'alert');
  var save = el('button', 'Save'), cancel = el('button', 'Cancel', 'quiet');
  save.type = 'submit';
  cancel.type = 'button';
  buttons.appendChild(save);
  buttons.appendChild(cancel);
  [grid, message, buttons].forEach(function (e) { form.appendChild(e); });
  cancel.addEventListener('click', closeEdit);
  form.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); closeEdit(); } });
  form.addEventListener('submit', function (e) { e.preventDefault(); saveEdit(); });
  editing = { key: r.key, was: r, form: form, inputs: inputs, message: message, save: save };
  draw();
  inputs.title.focus();
}

function closeEdit() {
  var key = editing.key;
  editing = null;
  note('');
  draw();
  if (!focusOn(key, 'edit')) $('list').focus();
}

function saveEdit() {
  var open = editing;
  if (open.gone) return;
  var checked = IAL.editRow(open.was, typed());
  var errors = checked.errors || {}, first = null;
  FIELDS.forEach(function (f) {
    var input = open.inputs[f[0]], text = errors[f[0]] || '';
    $(input.id + '-error').textContent = text;
    input.setAttribute('aria-invalid', String(!!text));
    if (text && !first) first = input;
  });
  open.message.textContent = '';
  if (first) return first.focus();
  open.save.disabled = true;
  return IAL.withList(function () {
    return chrome.storage.local.get(open.key).then(function (stored) {
      var now = stored[open.key];
      if (!now) return 'gone';
      if (!IAL.sameCredit(now, open.was)) { open.was = now; return 'changed'; }
      // The row as it is now, so a new save's file and date aren't undone.
      var result = IAL.editRow(now, typed());
      if (!result.changed) return 'same';
      delete result.row.key;
      var put = {};
      put[open.key] = result.row;
      return chrome.storage.local.set(put).then(function () { return 'saved'; });
    });
  }).then(function (done) {
    open.save.disabled = false;
    if (editing !== open) return;
    if (done === 'saved' || done === 'same') editing = null;
    return load().then(function () {
      if (done === 'changed') {
        open.message.textContent = 'This credit was changed somewhere else while you were editing. The row above shows it as it is now. Save again to replace it with what you typed, or Cancel to keep it.';
        open.save.focus();
      }
      if (editing) return;
      var shown = focusOn(open.key, 'edit');
      if (!shown) $('unknown').focus();
      note(done === 'same' ? 'Nothing was changed.' : shown ? 'Saved.' : 'Saved. It has a license now, so it isn\u2019t among the unknown ones.');
    });
  }).catch(function (e) {
    open.save.disabled = false;
    open.message.textContent = 'It couldn\u2019t be saved (' + e.message + ').';
  });
}

// --- Copying a credit, and the corrected .json ---

function copyCredit(r) {
  return chrome.storage.local.get({ creditFormat: IAL.DEFAULT_CREDIT_FORMAT }).then(function (s) {
    var credit = IAL.creditToCopy(IAL.captureFromRow(r), s.creditFormat);
    var write = function () {
      return credit.html
        ? navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([credit.text], { type: 'text/plain' }),
          'text/html': new Blob([credit.html], { type: 'text/html' })
        })])
        : navigator.clipboard.writeText(credit.text);
    };
    return Promise.resolve().then(write).then(function () {
      note('Credit copied: ' + credit.text + (r.license ? '' : ' (license unknown)'));
    }, function () { note('The credit couldn\u2019t be copied. Here it is: ' + credit.text, true); });
  });
}

function saveJson(r) {
  var made = IAL.sidecarFromRow(r, chrome.runtime.getManifest().version);
  var url = URL.createObjectURL(new Blob([JSON.stringify(made.json, null, 2) + '\n'], { type: 'application/json' }));
  return chrome.downloads.download({ url: url, filename: made.filename, conflictAction: 'overwrite', saveAs: false }).then(IAL.downloadEnd).then(function (item) {
    if (!item || item.state !== 'complete') throw new Error(item && item.error || 'it didn\u2019t finish');
    return r.missing ? recordIsThere(r.key) : undefined;
  }).then(function () {
    note('Saved to Downloads/' + made.filename + '. It replaces the one there. If you moved the image, move this file beside it.');
  }).catch(function (e) { note('The .json couldn\u2019t be saved (' + e.message + ').', true); }).then(function () {
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  });
}

// The row isn't half saved any more.
function recordIsThere(key) {
  return IAL.withList(function () {
    return chrome.storage.local.get(key).then(function (stored) {
      if (!stored[key] || stored[key].missing !== 'record') return;
      delete stored[key].missing;
      var put = {};
      put[key] = stored[key];
      return chrome.storage.local.set(put);
    });
  }).then(load);
}

// What is wrong with a row, for its first cell: the words in the box, and what to do. Null when nothing is.
function trouble(r) {
  if (r.damaged) return ['Damaged entry', 'Part of it can\u2019t be read. Save the image again, or delete this.'];
  if (r.missing === 'image') return ['Not saved', 'The save was stopped before the image was there. Save it again, or delete this.'];
  if (r.missing === 'record') return ['No record', 'The image was saved without its .json. \u201cSave .json\u201d puts it beside the image.'];
  return null;
}

// One of each for the whole list: toLocaleDateString makes a new one for every date.
var DATE = new Intl.DateTimeFormat();

function drawRow(r) {
  var tr = el('tr');
  var cell = function (child) { var td = el('td'); td.appendChild(child); tr.appendChild(td); };
  var file = el('th', r.file || '');
  file.scope = 'row';
  var wrong = trouble(r);
  if (wrong) {
    if (r.file) file.appendChild(el('br'));
    file.appendChild(el('span', '\u26a0 ' + wrong[0], 'unknown'));
    file.appendChild(el('div', wrong[1], 'hint'));
  }
  tr.appendChild(file);
  cell(document.createTextNode(r.title || ''));
  cell(r.creator ? linkTo(r.creator, r.creatorUrl, r, 'creator') : document.createTextNode('not found'));
  cell(r.license ? linkTo(r.license, r.licenseUrl, r, 'license') : el('span', '\u26a0 Unknown', 'unknown'));
  cell(linkTo(IAL.webLink(r.sourceUrl) ? new URL(r.sourceUrl).hostname.replace(/^www\./, '') : '', r.sourceUrl, r, 'source'));
  var saved = el('div', r.savedAt ? DATE.format(new Date(r.savedAt)) : '');
  if (r.editedAt) {
    var edited = el('div', 'Edited ' + DATE.format(new Date(r.editedAt)), 'edited');
    edited.title = new Date(r.editedAt).toLocaleString();
    saved.appendChild(edited);
  }
  cell(saved);
  // The names start with the words on the buttons, for people who speak them.
  var name = r.file || 'this row', acts = el('div', '', 'acts');
  if (!r.damaged && r.missing !== 'image') {
    acts.appendChild(button(r, 'edit', 'Edit', 'Edit the credit of ' + name, function () { openEdit(r); }));
    acts.appendChild(button(r, 'copy', 'Copy credit', 'Copy credit of ' + name + (r.license ? '' : ' (license unknown)'), function () { copyCredit(r); }));
    var json = r.editedAt ? 'Save corrected .json' : 'Save .json';
    if (r.editedAt || r.missing) acts.appendChild(button(r, 'json', json, json + ' for ' + name, function () { saveJson(r); }));
  }
  acts.appendChild(button(r, 'delete', 'Delete', 'Delete ' + name + ' from the list', function () { remove([r.key]); }));
  cell(acts);
  return tr;
}

function remove(keys) {
  if (editing && keys.indexOf(editing.key) !== -1) editing = null;
  // The next row takes the place of a deleted one, for the keyboard too.
  var buttons = Array.prototype.slice.call($('list').querySelectorAll('[data-act="delete"]'));
  var at = buttons.indexOf(document.activeElement);
  var next = at < 0 ? null : buttons[at + 1] || buttons[at - 1];
  return IAL.withList(function () { return chrome.storage.local.remove(keys); }).then(load).then(function () {
    var now = document.activeElement;
    if (now === document.body || now === $('list') || now.disabled) {
      if (!(next && focusOn(next.dataset.key, 'delete'))) $('list').focus();
    }
    note(keys.length === 1 ? 'Deleted from the list.' : keys.length + ' images deleted from the list.');
  });
}

// Redraws, keeping the keyboard where it was.
function draw() {
  var at = document.activeElement, inList = at && at !== $('list') && $('list').contains(at);
  var inForm = editing && editing.form.contains(at);
  var from = inForm && at.tagName === 'INPUT' ? [at.selectionStart, at.selectionEnd] : null;
  var key = inList && at.dataset.key, act = inList && at.dataset.act;
  drawList();
  if (inForm) {
    at.focus({ preventScroll: true });
    if (from) at.setSelectionRange(from[0], from[1]);
  } else if (inList && !(key && focusOn(key, act))) {
    $('list').focus({ preventScroll: true });
  }
}

function drawList() {
  drawChoices();
  var shown = shownRows();
  $('export').disabled = $('export-signed').disabled = $('clear').disabled = !shown.length;
  var visible = $('unknown').checked ? shown.filter(function (r) { return !r.license; }) : shown;
  var list = $('list');
  list.textContent = '';
  if (editing) {
    var row = rows.filter(function (r) { return r.key === editing.key; })[0];
    editing.gone = editing.save.disabled = !row;
    if (!row) {
      editing.message.textContent = 'This row was deleted from the list somewhere else. Copy anything you need, then Cancel.';
      list.appendChild(editing.form);
    } else if (visible.indexOf(row) === -1) {
      visible = [row].concat(visible); // never hide the row being edited
    }
  }
  if (!visible.length) {
    list.appendChild(el('p', rows.length ? 'Nothing here with an unknown license.' : 'Nothing saved yet. Right-click an image and choose \u201cLog this image\u201d.'));
    return;
  }
  IAL.byArticle(visible).forEach(function (g, i) {
    var name = el('h2', articleName(g.article));
    name.id = 'article-' + i;
    list.appendChild(name);
    var table = el('table'), top = el('thead'), head = el('tr'), body = el('tbody');
    table.setAttribute('aria-labelledby', name.id);
    ['File', 'Title', 'Creator', 'License', 'Source', 'Saved', 'Actions'].forEach(function (h) {
      var th = el('th');
      th.appendChild(h === 'Actions' ? el('span', h, 'spoken') : document.createTextNode(h));
      th.scope = 'col';
      head.appendChild(th);
    });
    top.appendChild(head);
    table.appendChild(top);
    table.appendChild(body);
    g.rows.forEach(function (r) {
      body.appendChild(drawRow(r));
      if (!editing || editing.key !== r.key) return;
      var tr = el('tr'), td = el('td');
      td.colSpan = 7;
      td.appendChild(editing.form);
      tr.appendChild(td);
      body.appendChild(tr);
    });
    var scroll = el('div', '', 'scroll');
    scroll.style.containIntrinsicSize = 'auto ' + (40 + 60 * g.rows.length) + 'px'; // about its height, for the scroll bar
    scroll.appendChild(table);
    list.appendChild(scroll);
  });
}

function load() {
  return chrome.storage.local.get(null).then(function (stored) {
    rows = IAL.rowsFrom(stored);
    draw();
    return stored;
  });
}

function showPath(stored) {
  $('path').textContent = 'Downloads/' + IAL.captureFolder(IAL.cleanFolder(stored.folder) || IAL.DEFAULT_FOLDER, stored.article);
}

function say(text, bad) {
  $('status').textContent = text;
  $('status').className = bad ? 'bad' : '';
}

$('current').addEventListener('submit', function (e) {
  e.preventDefault();
  var article = IAL.articleFolder($('article').value);
  $('article').setAttribute('aria-invalid', String(article === null));
  if (article === null) {
    say('Use at least one letter (a to z) or number: the name is also a folder.', true);
    return $('article').focus();
  }
  $('article').value = article;
  chrome.storage.local.set({ article: article }).then(load).then(function (stored) {
    showPath(stored);
    say(article ? 'Saved.' : 'Saved: no article.');
  });
});

$('show').addEventListener('change', draw);
$('unknown').addEventListener('change', draw);

// The name of an export of what "Show" covers.
function exportName(end) {
  var show = $('show').value;
  return 'credits' + (show === ALL ? '' : ' ' + articleName(show.slice(2))) + end;
}

function saveFile(text, type, name) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type }));
  a.download = name;
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
}

// An image that was never saved has no place in an export.
function exportedRows() { return shownRows().filter(function (r) { return r.missing !== 'image'; }); }

$('export').addEventListener('click', function () {
  saveFile(IAL.toCsv(exportedRows()), 'text/csv;charset=utf-8', exportName('.csv'));
});

// --- The signed list ---

function images(n) { return n + (n === 1 ? ' image' : ' images'); }

$('export-signed').addEventListener('click', function () {
  var out = IAL.exportRows(exportedRows()), name = exportName(' signed.json');
  note('Signing\u2026');
  return SIGNED.browserKeys().then(function (keys) {
    return Promise.all([SIGNED.signList(out, keys), SIGNED.keyFingerprint(keys), chrome.storage.local.get({ signedWith: '' })]);
  }).then(function (done) {
    var print = done[1], before = done[2].signedWith;
    saveFile(done[0], 'application/json', name);
    note('Exported ' + images(out.length) + ', signed with ' + (before && before !== print
      ? 'a new key ' + print + '. This browser\u2019s earlier key ' + before + ' is lost or damaged. Tell anyone who compares the two.'
      : 'this browser\u2019s key ' + print + '.'));
    // The browser can lose the key, when the disk is full for one. This is how the next export notices.
    if (before !== print) return chrome.storage.local.set({ signedWith: print }).catch(function () {});
  }).catch(function (e) {
    note('The signed list couldn\u2019t be made, so nothing was exported (' + (e && e.name === 'QuotaExceededError'
      ? 'there\u2019s no space left to keep its key: free some on this computer, then try again' : e && e.message || 'the key couldn\u2019t be read or saved') + ').', true);
  });
});

$('check').addEventListener('click', function () { $('check-file').click(); });

$('check-file').addEventListener('change', function () {
  var file = $('check-file').files[0];
  if (!file) return;
  return file.arrayBuffer().then(SIGNED.checkList).then(function (found) {
    if (found.result === 'unreadable') {
      return note('\u201c' + file.name + '\u201d isn\u2019t a signed list from CreditLine, or it\u2019s too damaged to check.', true);
    }
    if (found.result === 'changed') {
      return note('\u201c' + file.name + '\u201d was changed after it was exported. The key it names is ' + found.fingerprint + '.', true);
    }
    // No key here yet (null), or no way to read it (undefined): the answer stands without it.
    return SIGNED.savedKeys().then(function (keys) { return keys && SIGNED.keyFingerprint(keys); }).catch(function () {}).then(function (own) {
      var when = new Date(found.exportedAt);
      note('\u201c' + file.name + '\u201d is unchanged since export: ' + images(found.count) + ', exported ' + (isNaN(when) ? found.exportedAt : when.toLocaleString()) +
        ' by that computer\u2019s clock. Signed with key ' + found.fingerprint + (own === found.fingerprint ? ', this browser\u2019s own.'
          : (own === undefined ? '. This browser\u2019s own key couldn\u2019t be read.' : ', not this browser\u2019s.') + ' Compare it with the key you expect.'));
    });
  }).catch(function (e) { note('The file couldn\u2019t be read (' + e.message + ').', true); }).then(function () {
    $('check-file').value = ''; // so the same file can be checked again
  });
});

$('clear').addEventListener('click', function () {
  var gone = shownRows();
  var what = $('show').value === ALL ? 'the whole list' : '\u201c' + articleName($('show').value.slice(2)) + '\u201d';
  if (!window.confirm('Delete ' + what + ' (' + gone.length + (gone.length === 1 ? ' image' : ' images') + ') from the list? Your saved files stay where they are.')) return;
  remove(gone.map(function (r) { return r.key; }));
});

// Captures made while this page is open. A save also notes how far it is, which changes no row.
chrome.storage.onChanged.addListener(function (changes) {
  if (Object.keys(changes).some(function (k) { return k !== 'saving'; })) load();
});

load().then(function (stored) {
  $('article').value = IAL.articleFolder(stored.article) || '';
  showPath(stored);
});
