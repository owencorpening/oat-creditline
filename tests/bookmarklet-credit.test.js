// The bookmarklet carries copies of the extension's page reader, review dialog
// and license naming. These tests keep the copies the same, and run the whole
// bookmarklet on a page that states its license.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const bookmarklet = read('bookmarklet.js');
const background = read('extension/background.js');
const capture = read('extension/capture.js');

/** A function's text, from "function NAME" to the closing brace at the given indent. */
function fnText(src, name, indent) {
  const start = src.indexOf('function ' + name);
  if (start < 0) throw new Error(name + ' not found');
  return src.slice(start, src.indexOf('\n' + indent + '}\n', start) + indent.length + 2);
}
const dedent = text => text.split('\n').map(l => l.replace(/^ {2}/, '')).join('\n');

describe('the bookmarklet’s copies match the extension', () => {
  test('readPageCredit', () => {
    expect(fnText(bookmarklet, 'readPageCredit', '  ')).toBe(fnText(background, 'readPageCredit', '  '));
  });
  test('ccLicenseName', () => {
    expect(fnText(bookmarklet, 'ccLicenseName', '  ')).toBe(fnText(capture, 'ccLicenseName', '  '));
  });
  test('reviewCredit', () => {
    expect(dedent(fnText(bookmarklet, 'reviewCredit', '  '))).toBe(fnText(background, 'reviewCredit', ''));
  });
});

describe('the bookmarklet on a page that states its license', () => {
  const COMMONS = `<html><head><title>File:Harbor light.jpg - Wikimedia Commons</title></head><body>
    <img src="https://upload.wikimedia.org/h.jpg" width="800" height="600">
    <table><tr><td id="fileinfotpl_aut">Author</td><td>Kim Lee</td></tr></table>
    <div class="licensetpl"><span class="licensetpl_link">https://creativecommons.org/licenses/by-sa/2.0</span>
    <span class="licensetpl_short">CC BY-SA 2.0</span></div></body></html>`;

  // Runs the bookmarklet in a jsdom page, answering the review dialog with `answer`
  // (edits to type into fields, then 'save' or 'cancel').
  function run(html, url, answer) {
    const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    const sent = [];
    const saved = [];
    const alerts = [];
    let dialogSeen = null;
    // Open the dialog's shadow root so the test can reach its buttons.
    const attach = w.Element.prototype.attachShadow;
    w.Element.prototype.attachShadow = function () { return attach.call(this, { mode: 'open' }); };
    w.fetch = u => {
      if (String(u).startsWith('http://localhost:9876')) return Promise.reject(new Error('no title server'));
      if (String(u).startsWith('YOUR_WEB_APP_URL_HERE')) { sent.push(new URLSearchParams(String(u).split('?')[1])); return Promise.resolve({}); }
      return Promise.resolve({ ok: true, blob: () => Promise.resolve(new w.Blob(['img'])) });
    };
    w.Blob = function (parts) { this.parts = parts; };
    w.URL.createObjectURL = b => { saved.push(b); return 'blob:x'; };
    w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = function () { saved[saved.length - 1].name = this.download; };
    w.alert = m => alerts.push(m);
    w.console.log = () => {};
    const observer = new w.MutationObserver(() => {
      const host = w.document.getElementById('ial-review');
      if (!host || dialogSeen) return;
      const root = host.shadowRoot;
      const inputs = root.querySelectorAll('input');
      dialogSeen = { photographer: inputs[0].value, license: inputs[1].value, url: inputs[2].value, note: root.querySelector('p').textContent };
      Object.entries(answer.edits || {}).forEach(([i, v]) => { inputs[i].value = v; });
      root.querySelector(answer.button === 'cancel' ? '.cancel' : '.save').click();
    });
    observer.observe(w.document.documentElement, { childList: true });
    w.eval(bookmarklet.split('\n').slice(3).join('\n'));
    return new Promise(r => setTimeout(r, 50)).then(() => ({ sent, saved, alerts, dialogSeen }));
  }

  const metaOf = saved => JSON.parse(saved.find(b => b.name && b.name.endsWith('.meta.json')).parts[0]);

  test('shows what it found, then logs and records the page’s license', () =>
    run(COMMONS, 'https://commons.wikimedia.org/wiki/File:Harbor_light.jpg', { button: 'save' }).then(({ sent, saved, alerts, dialogSeen }) => {
      expect(dialogSeen).toEqual({ photographer: 'Kim Lee', license: 'CC BY-SA 2.0', url: 'https://commons.wikimedia.org/wiki/File:Harbor_light.jpg',
        note: 'Found in the Wikimedia Commons license box. Correct anything that isn’t right.' });
      expect(sent[0].get('license')).toBe('CC BY-SA 2.0');
      expect(sent[0].get('photographer')).toBe('Kim Lee');
      expect(metaOf(saved)).toMatchObject({ license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', licenseFrom: 'the Wikimedia Commons license box' });
      expect(alerts[0]).toMatch(/License: CC BY-SA 2\.0/);
    }));

  test('saves the author’s corrections', () =>
    run(COMMONS, 'https://commons.wikimedia.org/wiki/File:Harbor_light.jpg', { edits: { 0: 'K. Lee', 1: 'https://creativecommons.org/licenses/by/3.0/' }, button: 'save' })
      .then(({ sent, saved }) => {
        expect(sent[0].get('photographer')).toBe('K. Lee');
        expect(sent[0].get('license')).toBe('CC BY 3.0');
        expect(metaOf(saved)).toMatchObject({ license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/', licenseFrom: 'entered by you' });
      }));

  test('cancelling sends and saves nothing', () =>
    run(COMMONS, 'https://commons.wikimedia.org/wiki/File:Harbor_light.jpg', { button: 'cancel' }).then(({ sent, saved, alerts }) => {
      expect(sent).toEqual([]);
      expect(saved).toEqual([]);
      expect(alerts).toEqual([]);
    }));

  test('a stock site saves without asking', () =>
    run('<html><head><title>Photo by Ann on Unsplash</title></head><body></body></html>', 'https://unsplash.com/photos/a', { button: 'cancel' })
      .then(({ sent, dialogSeen }) => {
        expect(dialogSeen).toBeNull();
        expect(sent[0].get('license')).toBe('Unsplash License');
      }));
});
