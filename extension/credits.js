/* global IAL */
// The credits page. Everything a web page supplied (titles, names, addresses)
// is put in with textContent, never as HTML.
var $ = function (id) { return document.getElementById(id); };
var ALL = 'all';
var rows = [];

function el(tag, text, className) {
  var e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}

// text, linked when the address is http or https.
function linkTo(text, url) {
  var href = IAL.webLink(url);
  if (!href) return document.createTextNode(text);
  var a = el('a', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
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

function drawRow(r) {
  var tr = el('tr');
  var cell = function (child) { var td = el('td'); td.appendChild(child); tr.appendChild(td); };
  var file = document.createTextNode(r.file || '');
  cell(file);
  cell(document.createTextNode(r.title || ''));
  cell(document.createTextNode(r.creator || 'not found'));
  cell(r.license ? linkTo(r.license, r.licenseUrl) : el('span', '\u26a0 Unknown', 'unknown'));
  cell(linkTo(IAL.webLink(r.sourceUrl) ? new URL(r.sourceUrl).hostname.replace(/^www\./, '') : '', r.sourceUrl));
  cell(document.createTextNode(r.savedAt ? new Date(r.savedAt).toLocaleDateString() : ''));
  var del = el('button', 'Delete', 'quiet small');
  del.type = 'button';
  del.setAttribute('aria-label', 'Delete ' + (r.file || 'this row') + ' from the list');
  del.addEventListener('click', function () { chrome.storage.local.remove(r.key).then(load); });
  cell(del);
  return tr;
}

function draw() {
  drawChoices();
  var shown = shownRows();
  $('export').disabled = $('clear').disabled = !shown.length;
  var visible = $('unknown').checked ? shown.filter(function (r) { return !r.license; }) : shown;
  var list = $('list');
  list.textContent = '';
  if (!visible.length) {
    list.appendChild(el('p', rows.length ? 'Nothing here with an unknown license.' : 'Nothing saved yet. Right-click an image and choose \u201cLog this image\u201d.'));
    return;
  }
  IAL.byArticle(visible).forEach(function (g) {
    list.appendChild(el('h2', articleName(g.article)));
    var table = el('table'), head = el('tr');
    ['File', 'Title', 'Creator', 'License', 'Source', 'Saved', ''].forEach(function (h) {
      var th = el('th', h);
      th.scope = 'col';
      head.appendChild(th);
    });
    table.appendChild(head);
    g.rows.forEach(function (r) { table.appendChild(drawRow(r)); });
    var scroll = el('div', '', 'scroll');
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
  if (article === null) return say('Use at least one letter (a to z) or number: the name is also a folder.', true);
  $('article').value = article;
  chrome.storage.local.set({ article: article }).then(load).then(function (stored) {
    showPath(stored);
    say(article ? 'Saved.' : 'Saved: no article.');
  });
});

$('show').addEventListener('change', draw);
$('unknown').addEventListener('change', draw);

$('export').addEventListener('click', function () {
  var show = $('show').value;
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([IAL.toCsv(shownRows())], { type: 'text/csv;charset=utf-8' }));
  a.download = 'credits' + (show === ALL ? '' : ' ' + articleName(show.slice(2))) + '.csv';
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
});

$('clear').addEventListener('click', function () {
  var gone = shownRows();
  var what = $('show').value === ALL ? 'the whole list' : '\u201c' + articleName($('show').value.slice(2)) + '\u201d';
  if (!window.confirm('Delete ' + what + ' (' + gone.length + (gone.length === 1 ? ' image' : ' images') + ') from the list? Your saved files stay where they are.')) return;
  chrome.storage.local.remove(gone.map(function (r) { return r.key; })).then(load);
});

// Captures made while this page is open.
chrome.storage.onChanged.addListener(function () { load(); });

load().then(function (stored) {
  $('article').value = IAL.articleFolder(stored.article) || '';
  showPath(stored);
});
