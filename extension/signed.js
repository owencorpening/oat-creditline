// A signed export of the credits list, and the check of one. What the signature
// covers, and what it can and can't show, is in docs/signed-list.md.
// Uses the browser's own Web Crypto. Nothing here goes on the network.
(function (root) {
  var FORMAT = 'CreditLine signed list 1';
  var ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  // The signature is over every byte before this.
  var SIGNATURE_LINE = '  "signature": "';

  function toBase64(buffer) {
    var bytes = new Uint8Array(buffer), out = '';
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return btoa(out);
  }

  function fromBase64(text) {
    return Uint8Array.from(atob(text), function (c) { return c.charCodeAt(0); });
  }

  // A new key pair. false: the private key can be used, but not read or saved.
  // (Web Crypto always lets the public one out.)
  function makeKeys() {
    return crypto.subtle.generateKey({
      name: ALGORITHM.name, hash: ALGORITHM.hash, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1])
    }, false, ['sign', 'verify']);
  }

  // The first 16 hex digits of the SHA-256 of the public key (DER), in fours.
  function fingerprint(der) {
    return crypto.subtle.digest('SHA-256', der).then(function (hash) {
      return Array.from(new Uint8Array(hash).slice(0, 8), function (b) { return b.toString(16).padStart(2, '0'); }).join('').replace(/(.{4})(?!$)/g, '$1 ');
    });
  }

  function keyFingerprint(keys) {
    return crypto.subtle.exportKey('spki', keys.publicKey).then(fingerprint);
  }

  // The text of a signed list. rows: objects of strings, as IAL.exportRows gives.
  function signList(rows, keys, now) {
    return crypto.subtle.exportKey('spki', keys.publicKey).then(function (der) {
      var text = '{\n' + [
        ['format', FORMAT], ['exportedAt', (now || new Date()).toISOString()],
        ['algorithm', 'RSASSA-PKCS1-v1_5 with SHA-256, 3072 bits'], ['publicKey', toBase64(der)]
      ].map(function (f) { return '  "' + f[0] + '": ' + JSON.stringify(f[1]) + ',\n'; }).join('') +
        '  "rows": [\n' + rows.map(function (r) { return '    ' + JSON.stringify(r); }).join(',\n') + '\n  ],\n';
      return crypto.subtle.sign(ALGORITHM.name, keys.privateKey, new TextEncoder().encode(text)).then(function (signature) {
        return text + SIGNATURE_LINE + toBase64(signature) + '"\n}\n';
      });
    }).then(function (signed) {
      // Checked before anyone gets it: a key whose halves don't fit signs without an error.
      return checkList(new TextEncoder().encode(signed)).then(function (found) {
        if (found.result !== 'unchanged') throw new Error('the key doesn\u2019t work');
        return signed;
      });
    });
  }

  // Checks a file's bytes: { result: 'unchanged' | 'changed' | 'unreadable' },
  // with fingerprint, exportedAt and count when they can be read.
  function checkList(buffer) {
    var text, list, der;
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
      list = JSON.parse(text.replace(/^\ufeff/, ''));
      if (list.format !== FORMAT || typeof list.signature !== 'string' || !Array.isArray(list.rows)) throw new Error('not a signed list');
      der = fromBase64(list.publicKey);
    } catch (e) {
      return Promise.resolve({ result: 'unreadable' });
    }
    var at = text.lastIndexOf('\n' + SIGNATURE_LINE) + 1;
    var end = /^ {2}"signature": "([A-Za-z0-9+/]+={0,2})"\n\}\n$/.exec(text.slice(at));
    return fingerprint(der).then(function (print) {
      var found = { result: 'changed', fingerprint: print, exportedAt: String(list.exportedAt), count: list.rows.length };
      if (!at || !end) return found;
      return Promise.resolve().then(function () {
        return crypto.subtle.importKey('spki', der, ALGORITHM, false, ['verify']);
      }).then(function (key) {
        return crypto.subtle.verify(ALGORITHM.name, key, fromBase64(end[1]), new TextEncoder().encode(text.slice(0, at)));
      }).then(function (good) {
        if (good) found.result = 'unchanged';
        return found;
      }, function () { return found; }); // a key or signature that isn't one
    });
  }

  // --- This browser's key, in IndexedDB: chrome.storage can't hold a key that can't be read ---

  function inStore(mode, use) {
    return new Promise(function (resolve, reject) {
      var open = indexedDB.open('creditline-signing', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('keys'); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var db = open.result, out = {}, tx;
        try {
          tx = db.transaction('keys', mode);
        } catch (e) { // a database without its store: thrown here, nobody would hear it
          db.close();
          return reject(e);
        }
        use(tx.objectStore('keys'), out);
        tx.oncomplete = function () { db.close(); resolve(out.keys || null); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }

  // The key pair, or null if none was made yet.
  function savedKeys() {
    return inStore('readonly', function (store, out) {
      store.get('signing').onsuccess = function (e) { out.keys = e.target.result; };
    });
  }

  // Whether what was saved can still sign, and its halves belong together.
  function works(keys) {
    var data = new Uint8Array([1, 2, 3]);
    return Promise.resolve().then(function () {
      return crypto.subtle.sign(ALGORITHM.name, keys.privateKey, data);
    }).then(function (signature) {
      return crypto.subtle.verify(ALGORITHM.name, keys.publicKey, signature, data);
    }).catch(function () { return false; });
  }

  // Without its store the database holds nothing, so there is nothing to lose.
  function removeEmptyDatabase() {
    return new Promise(function (resolve, reject) {
      var gone = indexedDB.deleteDatabase('creditline-signing');
      gone.onsuccess = function () { resolve(null); };
      gone.onerror = gone.onblocked = function () { reject(gone.error || new Error('the place for the key is damaged')); };
    });
  }

  // The key pair, made on first use, or again when the saved one is damaged. It is only given out once it is saved.
  // If two pages make one at the same moment, the first one saved is kept.
  function browserKeys() {
    return savedKeys().catch(function (e) {
      if (e && e.name === 'NotFoundError') return removeEmptyDatabase();
      throw e;
    }).then(function (keys) {
      return (keys ? works(keys) : Promise.resolve(false)).then(function (good) {
        return good ? keys : makeKeys().then(function (made) {
          return inStore('readwrite', function (store, out) {
            store.get('signing').onsuccess = function (e) {
              var keep = !keys && e.target.result;
              out.keys = keep || made;
              if (!keep) store.put(made, 'signing');
            };
          });
        });
      });
    });
  }

  var api = {
    FORMAT: FORMAT, makeKeys: makeKeys, keyFingerprint: keyFingerprint, signList: signList, checkList: checkList,
    savedKeys: savedKeys, browserKeys: browserKeys
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SIGNED = api;
})(typeof self !== 'undefined' ? self : this);
