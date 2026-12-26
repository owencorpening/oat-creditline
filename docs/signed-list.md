# The signed list

**Export signed list**, on the credits page, saves the credits list as a file that shows if anyone changed it later. The plain CSV can't do that: anyone can open it, change a license and save it.

## What it shows, and what it doesn't

A signed list that checks out shows one thing: **the file hasn't changed since it was exported by a browser that holds this key.**

It doesn't show:

- **Who that is.** The key is made in your browser and has no name attached. Anyone with CreditLine can change a list and sign it again with their own key. It then checks out too, but with another fingerprint. So the fingerprint only helps if you know the right one, from an earlier list or because the sender told you.
- **That the time is right.** The export time comes from the computer's clock.
- **That the credits are right.** You can edit rows before exporting, and a license a page states can be wrong. Signing neither checks a license nor makes it valid.
- **That the list is complete.** Rows deleted before the export, or an article you didn't choose under "Show", simply aren't in it.

It's useful for handing a list to an editor or a client, or for keeping one, when you later want to know that it's still the same list. If you need to show a stranger who made it and when, this isn't enough.

For comparison: Image Witness says it exports its log as "a SHA-256 signed zip bundle compatible with the standard sha256sum -c verifier" ([its store page](https://chromewebstore.google.com/detail/egccpoagmdckllofokcpafmgkfdcjkin), read 2026-12-24). As described, those are checksums. They catch damage, but someone who changes the log can make new checksums, and nothing in the file would look different. We haven't run it.

## The key

- It's made the first time you use **Export signed list**, and kept in this browser's storage for the extension. There's one for each browser profile.
- The browser is told never to hand out the private half, not even to CreditLine: it can sign with it, but can't read it or save it. It's sent nowhere. Someone who controls your computer could still use it.
- **Removing the extension deletes it**, and so does deleting the browser profile. There's no backup. A browser can also lose it, for example when the disk is full. The next export then makes a new key and says so, with the old fingerprint. Another computer or profile makes its own. Lists you already exported can still be checked, because the public half is in each file; new ones will have another fingerprint.
- The **fingerprint** is a short name for the key, such as `3f9a 1c20 77de 04b1`. Two lists with the same one were signed by the same browser profile.

## Checking a list

On the credits page of any CreditLine, **Check a signed list** and pick the file. It needs no network. It answers:

- **Unchanged since export**, with the export time, the number of images and the fingerprint
- **Changed**: at least one character differs from what was exported, or the key or signature was replaced
- **Not a signed list**, or one too damaged to check

Even a harmless change counts, such as an editor that saves it with other line endings or spacing. LibreOffice does it by opening and saving the file: it adds a mark at the start. Keep the file as it came.

## What exactly is signed

The file is JSON in UTF-8, with one image on each line of `rows`:

```json
{
  "format": "CreditLine signed list 1",
  "exportedAt": "2026-12-24T18:00:00.000Z",
  "algorithm": "RSASSA-PKCS1-v1_5 with SHA-256, 3072 bits",
  "publicKey": "MIIBojANBgkq...",
  "rows": [
    {"Article":"One","File":"harbor-a1b2c3.jpg","Title":"Harbor", ...},
    {"Article":"One","File":"dunes-0c9d8e.jpg","Title":"Dunes", ...}
  ],
  "signature": "kq3V..."
}
```

The signature covers **every byte of the file before the line that starts with `  "signature": `**, including the line break just before that line. That takes in the time and the public key as well as the rows. Only the signature line and the closing `}` come after it.

- `publicKey` is the public key as DER (SubjectPublicKeyInfo), in base64
- `signature` is the RSASSA-PKCS1-v1_5 signature with SHA-256, in base64
- the fingerprint is the first 16 hex digits of the SHA-256 of the DER public key
- the rows have the same columns as the CSV

### With ordinary tools

With `sed`, `openssl` and `sha256sum`, for a list named `list.json`:

```bash
sed '/^  "signature": /,$d' list.json > signed-part
sed '1,/^  "signature": /d' list.json > after-signature
sed -n 's/^  "signature": "\([A-Za-z0-9+/=]*\)"$/\1/p' list.json | openssl base64 -d -A > signature.bin
sed -n 's/^  "publicKey": "\([A-Za-z0-9+/=]*\)",$/\1/p' list.json | openssl base64 -d -A > key.der

openssl pkey -pubin -inform DER -in key.der -out key.pem
echo '}' | cmp - after-signature && openssl dgst -sha256 -verify key.pem -signature signature.bin signed-part

sha256sum key.der | cut -c1-16    # the fingerprint, without its spaces
```

Only `Verified OK` means unchanged. A changed list gets `Verification failure`, an error about the key or the signature, or a line from `cmp`. `cmp` makes sure that only the closing `}` comes after the signature: nothing there is signed, and a program that reads the file could take rows from it.

On a Mac, use `shasum -a 256` for `sha256sum`. We run these commands on Linux, in the tests. They haven't been run on a Mac.
