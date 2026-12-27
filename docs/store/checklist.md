# CreditLine 2.0.0: store upload checklist

Owen's steps, in order. The text to paste is in [listing.md](listing.md).

## Not ready yet

| Item | Blocks the upload? | What it needs |
| --- | --- | --- |
| The hand checks in Chrome | **Yes** | Step 2, shorter since `npm run test:chrome` |
| Screenshots of 2.0 | **Yes**: the store requires at least one | Step 3 |
| Limited Use sentence in PRIVACY.md | **Yes**: Chrome's policy asks for it | Step 4, your approval |
| Listing video | No, it's optional | Not filmed or rendered. [recording-steps.md](../listing-video/recording-steps.md) |

## 1. The zip

- [ ] `cd ~/dev/oat-creditline && bin/release 2.0.0`. It runs the tests, builds
      and checks the zip, merges the version bump, and prints the zip's path, size
      and SHA-256, then these steps with each field's text. `--dry-run` first shows
      all of it without merging anything.

If anything in `extension/` changes after that, run it again and repeat the tests.

## 2. Test that zip in Chrome

`npm run test:chrome` now does much of this by itself, with the packed extension in a
real Chromium. It uses copies of the sites' pages, made by us. So what's left for you is
what only the live sites, Chrome's own menus and questions, and Google's apps can show.

| Checked by the test, so not below any more | Still yours |
| --- | --- |
| The image and its `.json`: names, folder, contents. Saving again replaces both | That the live pages still look the way the test's copies do |
| The credit form: what it shows, Escape saves nothing, Enter saves. No license typed gives `unknown` | |
| "Log this image" saves the clicked photo in its largest size, once Chrome has passed on the click | That the right-click menu shows the item, and that choosing it gives access to the page |
| Copy credit, as rich text and Markdown | How it looks pasted into Google Docs |
| Article folders, the grouped list, Edit, Save corrected .json, both exports, checking a signed list, the settings | That Google Sheets opens the CSV well |
| The credit inside a JPEG, a PNG and WebP files, with the picture unchanged. Without site access, the image saves as usual and the option goes off | Chrome's question about site access |

Unzip into a new folder, then `chrome://extensions` → **Developer mode** → **Load
unpacked**. Turn off any other copy of CreditLine first.

**A real capture**

- [ ] On an Unsplash or Pexels photo page, right-click the photo → **Log this
      image**. The toast names the photographer and license, and
      `~/Downloads/CreditLine/` has the image and a `.json` whose details match the page.
- [ ] On a Wikimedia Commons file page, right-click the image → **Log this
      image**. The form shows the creator and license. **Save**: the saved image is the
      original, and its size matches the one on the page.
- [ ] On an Unsplash, a Pexels and a Pixabay search grid, right-click a photo →
      **Log this image**. The saved image is the photo you clicked, and larger
      than its preview.
- [ ] On Unsplash, right-click an Unsplash+ image → **Log this image**, on a photo
      page and on a search grid, then use the toolbar button on the photo page. Each
      time the form says it needs an Unsplash+ subscription, and the record says
      `"license": "unsplash-plus"`. A free photo still saves without the form.

**The credits list**

- [ ] Right-click the toolbar button → **Credits list and current article**. The list opens.
- [ ] **Copy credit** on a row, and paste it into Google Docs.
- [ ] **Export CSV**, then open it in Google Sheets (only LibreOffice was tried).

**The credit inside the file**

- [ ] In the options, tick **Also write the credit into the image file** and **Save**.
      Chrome asks for site access: say no, and the box unticks. Tick it again and say
      yes. Save an Unsplash photo; the toast says "Credit written into the file".

**With "Ask where to save each file" on**

- [ ] Turn it on in `chrome://settings/downloads`, then save a photo. Write down
      whether Chrome asks, and whether it asks once or twice (image and `.json`).
      The code passes `saveAs: false`, but nobody has checked whether that
      overrides the setting.
- [ ] If it asks, accept both. The files should land in `Downloads/CreditLine/`
      with matching names.
- [ ] If it asks, save another photo and cancel. Check that the toast doesn't say
      "Saved" and that no lone `.json` is left. This is the likeliest failure:
      [Chrome reports a download as soon as it starts](https://developer.chrome.com/docs/extensions/reference/api/downloads),
      and CreditLine shows "Saved" at that point.
- [ ] Put the setting back.

Don't upload if a capture fails or the toast says "Saved" when nothing was. If
Chrome only asks twice, you could ship and add a line about it to the description.

## 3. Screenshots

- [ ] Make one to five, 1280x800, square corners, no border
      ([image rules](https://developer.chrome.com/docs/webstore/images)). None of
      2.0 exist. The clips in `~/Videos/creditline-listing/test-run*/` are from
      before 2.0, so don't use them.

The quickest way is the video recorder: `node tools/record-listing.mjs` in the
main checkout. Its clips are already 1280x800:

1. The toast on a photo page: `~/Videos/creditline-listing/clips/pexels-frame.png`
2. The credit form: a frame of `commons.mp4` just after the `review` time in
   `results.json`, with `ffmpeg -ss <seconds> -i commons.mp4 -frames:v 1 form.png`
3. The saved record: `sidecar-frame.png`

## 4. Privacy policy

- [ ] Decide on this sentence for PRIVACY.md, and have it on master before you
      submit. Chrome's [Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
      requires a public statement of compliance, and PRIVACY.md has none. It's a
      commitment in your name, so it wasn't added for you:

  > CreditLine's use of user data complies with the Chrome Web Store User Data
  > Policy, including the Limited Use requirements.

## 5. Tag the release

- [ ] Once the tests pass, push the tag with the commands `bin/release` printed. The
      release workflow attaches its own build of the zip to a GitHub release. Its
      SHA-256 will differ from the one you upload.

## 6. Upload and fill in the dashboard

Open the **existing** item in the
[Developer Dashboard](https://chrome.google.com/webstore/devconsole). Don't add a
new item: its users wouldn't get the update.

- [ ] **Package** → **Upload New Package** → the zip from step 1. It should show
      2.0.0 and the name CreditLine.
- [ ] **Store listing**: replace the full description, category and links from
      listing.md. The name and short description come from the zip.
- [ ] **Privacy practices**: replace the single purpose, each permission's
      justification, the remote code answer, the data types and the privacy policy
      URL. Tick the certifications after reading them. Clear any leftover text
      about 1.0.1's site access.
- [ ] **Distribution**: leave visibility and regions as they are.
- [ ] **Test instructions**, if you want to help the reviewer:

  ```text
  No account or setup is needed. Open any photo page on pexels.com, right-click the photo and choose "Log this image". The image and a .json record are saved to Downloads/CreditLine. On a file page on commons.wikimedia.org, the same steps show a form for checking the credit before saving.
  ```

## 7. Images

- [ ] **Store icon**: `brand/exports/chrome-extension-icon128.png`, the same file
      as the icon in the zip.
- [ ] **Screenshots**: remove every one from 1.0.1, then add those from step 3.
- [ ] **Small promo tile**: `brand/exports/cws-promo-small-440x280.png`.
- [ ] **Marquee**: `brand/exports/cws-marquee-1400x560.png`. Both tiles were redrawn
      for 2.0 and show an image and its record in a folder. If tiles are already on
      the live item, replace them with these.
- [ ] **Video**: leave the field empty, and remove any video of 1.0.1. Once the
      new one is filmed, rendered and on YouTube, add its link.

## 8. Submit

- [ ] Preview the listing. Nothing on it should mention a Google Sheet, a web app,
      a token or a bookmarklet.
- [ ] **Submit for Review**. To choose the moment it goes live, uncheck automatic
      publishing in the dialog; you then have
      [30 days after approval](https://developer.chrome.com/docs/webstore/update)
      to publish.
- [ ] Expect a few days, sometimes a few weeks
      ([review times](https://developer.chrome.com/docs/webstore/review-process)).
      The docs name `downloads` as a permission that can take longer.

Once it's published, 1.0.1 users are updated to 2.0.0, and new captures stop going
to their Sheet. Their existing rows stay. 2.0.0 asks for no permission that 1.0.1
didn't have.

## 9. After it's live

- [ ] Install it from the store and repeat the first capture test.
- [ ] Update the README's "Chrome Web Store listing coming" and install steps, and
      the status in CLAUDE.md.
