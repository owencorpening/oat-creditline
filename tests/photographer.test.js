const fs = require('fs');
const path = require('path');

// Pull findPhotographer out of each file that carries a copy of it.
function load(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const start = src.indexOf('function findPhotographer');
  const end = src.indexOf('\n  }\n', start) + 4;
  return new Function(src.slice(start, end) + '; return findPhotographer;')();
}

// A minimal stand-in for document: meta tags by name, author-like links in
// DOM order, and an optional "by NAME" element.
function fakeDoc({ meta = {}, links = [], byText = null } = {}) {
  return {
    querySelector(sel) {
      if (sel.startsWith('meta[')) {
        const name = sel.match(/="([^"]+)"/)[1];
        return name in meta ? { getAttribute: () => meta[name] } : null;
      }
      return byText === null ? null : { innerText: byText };
    },
    querySelectorAll() {
      return links.map(t => ({ innerText: t }));
    },
  };
}

describe.each(['extension/background.js'])('findPhotographer in %s', file => {
  const find = load(file);

  test('reads the Unsplash og:title', () => {
    expect(find(fakeDoc({ meta: { 'og:title': 'Photo by Joshua Earle on Unsplash' } }))).toBe('Joshua Earle');
  });

  test('falls back to the description\'s "by NAME (@handle)"', () => {
    const d = 'Download this HD photo of a stand by the sea in United Kingdom by Joshua Earle (@joshuaearle)';
    expect(find(fakeDoc({ meta: { description: d } }))).toBe('Joshua Earle');
  });

  test('skips an author link with no text, such as an avatar', () => {
    expect(find(fakeDoc({ links: ['', 'Jane Smith\nAvailable for hire'] }))).toBe('Jane Smith');
  });

  test('uses a "Photo by NAME" element last', () => {
    expect(find(fakeDoc({ byText: 'Photo by Ana Lopez' }))).toBe('Ana Lopez');
  });

  test('returns empty when the page names no one', () => {
    expect(find(fakeDoc({ meta: { 'og:title': 'Blue ocean wave' }, links: [''] }))).toBe('');
  });
});
