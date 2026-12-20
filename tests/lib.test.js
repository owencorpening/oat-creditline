const {
  toCamelCase,
  toTitleCase,
  extractUnsplashId,
  extractPexelsId,
  buildAttributionString,
  detectLicense,
  isAuthorized,
} = require('../lib');

// --- toCamelCase ---
describe('toCamelCase', () => {
  test('lowercases first word', () => {
    expect(toCamelCase('Hello World')).toBe('helloWorld');
  });
  test('handles multiple words', () => {
    expect(toCamelCase('free water photo pexels')).toBe('freeWaterPhotoPexels');
  });
  test('strips special characters', () => {
    expect(toCamelCase('Photo by John | Unsplash')).toBe('photoByJohnUnsplash');
  });
  test('handles empty string', () => {
    expect(toCamelCase('')).toBe('');
  });
  test('handles null/undefined', () => {
    expect(toCamelCase(null)).toBe('');
    expect(toCamelCase(undefined)).toBe('');
  });
});

// --- toTitleCase ---
describe('toTitleCase', () => {
  test('expands camelCase to Title Case', () => {
    expect(toTitleCase('helloWorld')).toBe('Hello World');
  });
  test('handles single word', () => {
    expect(toTitleCase('water')).toBe('Water');
  });
  test('handles empty string', () => {
    expect(toTitleCase('')).toBe('');
  });
  test('handles null', () => {
    expect(toTitleCase(null)).toBe('');
  });
});

// --- extractUnsplashId ---
describe('extractUnsplashId', () => {
  test('extracts ID from standard URL', () => {
    expect(extractUnsplashId('https://unsplash.com/photos/abc123xyz')).toBe('abc123xyz');
  });
  test('strips query string', () => {
    expect(extractUnsplashId('https://unsplash.com/photos/abc123xyz?utm_source=foo')).toBe('abc123xyz');
  });
  test('strips hash fragment', () => {
    expect(extractUnsplashId('https://unsplash.com/photos/abc123xyz#section')).toBe('abc123xyz');
  });
  test('returns null for non-Unsplash URL', () => {
    expect(extractUnsplashId('https://pexels.com/photo/some-photo-123')).toBeNull();
  });
  test('returns null for empty string', () => {
    expect(extractUnsplashId('')).toBeNull();
  });
});

// --- extractPexelsId ---
describe('extractPexelsId', () => {
  test('extracts numeric ID from slug URL', () => {
    expect(extractPexelsId('https://www.pexels.com/photo/blue-ocean-wave-1234567')).toBe('1234567');
  });
  test('extracts ID with query string', () => {
    expect(extractPexelsId('https://www.pexels.com/photo/blue-ocean-1234567/?foo=bar')).toBe('1234567');
  });
  test('returns null for non-Pexels URL', () => {
    expect(extractPexelsId('https://unsplash.com/photos/abc123')).toBeNull();
  });
  test('returns null when no numeric ID in slug', () => {
    expect(extractPexelsId('https://www.pexels.com/photo/no-id-here')).toBeNull();
  });
});

// --- buildAttributionString ---
describe('buildAttributionString', () => {
  test('builds correct attribution string', () => {
    const result = buildAttributionString(
      'blueOceanWave',
      'Jane Smith',
      'https://www.pexels.com/photo/blue-ocean-wave-1234567',
      'Pexels License'
    );
    expect(result).toBe(
      'Image: Blue Ocean Wave, by Jane Smith, Source: pexels.com. License: Pexels License.'
    );
  });
  test('handles UNKNOWN photographer', () => {
    const result = buildAttributionString(
      'someImage',
      'UNKNOWN',
      'https://example.com/photo',
      'MANUAL CHECK REQUIRED'
    );
    expect(result).toContain('by UNKNOWN');
    expect(result).toContain('License: MANUAL CHECK REQUIRED');
  });
});

// --- detectLicense ---
describe('detectLicense', () => {
  test('Unsplash gets the Unsplash License', () => {
    expect(detectLicense('https://unsplash.com/photos/abc')).toBe('Unsplash License');
  });
  test('Pexels gets the Pexels License', () => {
    expect(detectLicense('https://www.pexels.com/photo/abc-123')).toBe('Pexels License');
  });
  test('Pixabay gets the Pixabay Content License', () => {
    expect(detectLicense('https://pixabay.com/images/abc')).toBe('Pixabay Content License');
  });
  test('a subdomain of a known site still matches', () => {
    expect(detectLicense('https://images.unsplash.com/photo-1?fm=jpg')).toBe('Unsplash License');
  });
  test('a URL that only mentions a site is not that site', () => {
    expect(detectLicense('https://example.com/?ref=unsplash.com')).toBe('MANUAL CHECK REQUIRED');
    expect(detectLicense('https://notunsplash.com/photos/abc')).toBe('MANUAL CHECK REQUIRED');
  });
  test('nothing is labelled CC0', () => {
    ['https://unsplash.com/x', 'https://pexels.com/x', 'https://pixabay.com/x']
      .forEach(u => expect(detectLicense(u)).not.toMatch(/CC0/));
  });
  test('unknown site returns manual check', () => {
    expect(detectLicense('https://somerandomblog.com/image.jpg')).toBe('MANUAL CHECK REQUIRED');
  });
});

// --- bookmarklet build ---
describe('bookmarklet build', () => {
  const { execSync } = require('child_process');
  // Dummy value only. No real or former SECRET_TOKEN belongs in this public
  // repo (#2). deploy.sh injects the real token from the gitignored
  // .credentials file at build time.
  const TEST_TOKEN = 'test-token-not-a-secret';
  const TEST_URL = 'https://script.google.com/macros/s/TEST_DEPLOYMENT_ID/exec';
  let bookmarklet;

  beforeAll(() => {
    // Mirrors build-bookmarklet.sh's minify pipeline. Keep the two in sync.
    bookmarklet = execSync(
      "sed '1,3d' bookmarklet.js" +
      " | sed '1s/^javascript:void(//'" +
      " | sed '$s/);$//'" +
      ` | sed "s/YOUR_SECRET_TOKEN_HERE/${TEST_TOKEN}/"` +
      ` | sed "s|YOUR_WEB_APP_URL_HERE|${TEST_URL}|"` +
      " | npx terser --compress --mangle --format quote_style=1 2>/dev/null | sed 's/;$//'"
    ).toString().trim();
    bookmarklet = `javascript:void(${bookmarklet})`;
  });

  test('starts with javascript:void(', () => {
    expect(bookmarklet.startsWith('javascript:void(')).toBe(true);
  });

  test('ends with ) and no trailing semicolon', () => {
    expect(bookmarklet.endsWith(';)')).toBe(false);
    expect(bookmarklet.endsWith(')')).toBe(true);
  });

  test('injects the token in place of the placeholder', () => {
    expect(bookmarklet).toContain(TEST_TOKEN);
    expect(bookmarklet).not.toContain('YOUR_SECRET_TOKEN_HERE');
  });

  test('contains localhost title server fetch', () => {
    expect(bookmarklet).toContain('localhost:9876');
  });

  test('contains postTitle parameter', () => {
    expect(bookmarklet).toContain('postTitle');
  });

  test('uses per-site license names, not CC0, for the stock sites', () => {
    expect(bookmarklet).toContain('Unsplash License');
    // CC0 appears only where a page states it (ccLicenseName), never in the stock-site table.
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'bookmarklet.js'), 'utf8');
    const table = src.slice(src.indexOf('var LICENSES = {'), src.indexOf('};', src.indexOf('var LICENSES = {')));
    expect(table).toContain('Unsplash License');
    expect(table).not.toContain('CC0');
  });

  test('has no "%", which a javascript: bookmark would read as an escape', () => {
    expect(bookmarklet).not.toContain('%');
  });

  test('downloads the image and its .meta.json sidecar', () => {
    expect(bookmarklet).toContain('.meta.json');
    expect(bookmarklet).toContain('createObjectURL');
    expect(bookmarklet).toContain('download');
  });

  test('source carries a placeholder, not a real web app URL', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'bookmarklet.js'), 'utf8');
    expect(src).toContain('YOUR_WEB_APP_URL_HERE');
    expect(src).not.toMatch(/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec/);
  });

  test('contains Apps Script URL', () => {
    expect(bookmarklet).toContain('script.google.com/macros/s/');
  });
});

// --- isAuthorized ---
describe('isAuthorized', () => {
  test('returns true when tokens match', () => {
    expect(isAuthorized('mytoken', 'mytoken')).toBe(true);
  });
  test('returns false when tokens differ', () => {
    expect(isAuthorized('wrongtoken', 'mytoken')).toBe(false);
  });
  test('returns false for empty token', () => {
    expect(isAuthorized('', 'mytoken')).toBe(false);
  });
  test('returns false for undefined token', () => {
    expect(isAuthorized(undefined, 'mytoken')).toBe(false);
  });
});

// --- bookmarklet ↔ lib.js parity ---
// The bookmarklet can't import lib.js, so its copies of toCamelCase and the
// license table must match the reference ones here.
describe('bookmarklet matches lib.js', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'bookmarklet.js'), 'utf8');
  const lib = require('../lib');

  test('toCamelCase gives the same names', () => {
    const fnSrc = src.slice(src.indexOf('function toCamelCase'), src.indexOf('// Returns the best direct CDN image URL'));
    const bmCamel = new Function(fnSrc + '; return toCamelCase;')();
    ['Blue Ocean Wave | Unsplash', 'Free Stock Photo of Water · Pexels', 'a'].forEach(t =>
      expect(bmCamel(t)).toBe(lib.toCamelCase(t)));
  });

  test('license table is the same', () => {
    const block = src.slice(src.indexOf('var LICENSES'), src.indexOf('var imageLicense'));
    const bmLicenses = new Function(block + '; return LICENSES;')();
    expect(bmLicenses).toEqual({ ...lib.LICENSES });
  });

  test('isAuthorized fails closed when no secret is set', () => {
    expect(lib.isAuthorized('', '')).toBe(false);
    expect(lib.isAuthorized(undefined, null)).toBe(false);
  });
});
