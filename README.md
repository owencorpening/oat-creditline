<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/banner/creditline-readme-1280x320-dark.png">
  <img src="brand/banner/creditline-readme-1280x320.png" alt="CreditLine: Log any image's credit line to your own Google Sheet in one click." width="100%">
</picture>

# CreditLine

Formerly Image Attribution Logger.

[![release](https://img.shields.io/github/v/release/owencorpening/oat-creditline)](https://github.com/owencorpening/oat-creditline/releases/latest) [![tests](https://img.shields.io/github/actions/workflow/status/owencorpening/oat-creditline/test.yml?label=tests)](https://github.com/owencorpening/oat-creditline/actions/workflows/test.yml) [![license](https://img.shields.io/github/license/owencorpening/oat-creditline)](LICENSE) [![status](https://img.shields.io/badge/status-stable-green)](https://github.com/owencorpening/oat-creditline)

**Stop leaving images out of your articles because you forgot where you found them.**

A free Chrome extension: right-click an image to log where it came from, who took it and its license to your own Google Sheet, and save the image with a matching name.

- **One click**, about two seconds per image, on single photo pages and on search grids
- **Free to run**: the endpoint is a Google Apps Script web app in your own Google account
- **Private**: rows go only to your Sheet; nothing passes through anyone else's server
- **Honest result**: a rejected token or an unreachable web app shows as an error, and nothing downloads
- **Photographer lookup** through the Unsplash and Pexels APIs; other sites fall back to what the page shows

Built for Substack writers, bloggers and other writers who want proper credit lines without manual tracking.

**[Download the latest release](https://github.com/owencorpening/oat-creditline/releases/latest)** (Chrome Web Store listing coming)

- Support and questions: [GitHub issues](https://github.com/owencorpening/oat-creditline/issues)
- Privacy policy: [PRIVACY.md](PRIVACY.md)

**Privacy in one line:** it reads only the page you click on and sends that only to your own web app and your own Downloads folder.

What it's for, in three cases: [docs/use-cases.md](docs/use-cases.md).

## How it works

```text
[Extension: right-click an image → Log this image]
       ↓ reads the photo's title, link, photographer and image URL
[Your Apps Script web app]  (checks your secret token)
       ↓ looks up the photographer (Unsplash / Pexels APIs)
[Your Google Sheet]  (one attribution row)

[Extension, once the row is logged]
       ↓ saves to Downloads
camelCaseName.ext + camelCaseName.meta.json (on unless you turn it off)
```

1. **The extension** reads the clicked photo: on a search grid, that photo's own name, link and credit; on a photo page, the page's title, URL, photographer and best image
2. **The license**: on Unsplash, Pexels and Pixabay it's the site's own license. On any other page, the extension reads what the page states (Wikimedia Commons' license box, schema.org data, a license link beside the image such as Flickr's, a `rel="license"` link, Dublin Core tags) and **shows it to you before anything is saved**: the creator, the license and the source page, which you can correct, or cancel. A license link in the page's head or footer is skipped, since that's the license of the site's text (Wikipedia's). If the page states none and you type none, it's saved as `MANUAL CHECK REQUIRED`
3. **GET request** sends that metadata, with your secret token, to your web app URL
4. **Apps Script** verifies the token (and rejects everything if none is set), fetches the photographer from the Unsplash or Pexels API when it can, builds the credit line and appends a row to your Sheet
5. **Downloads**: only after the web app accepts the row, Chrome saves the image as `camelCaseName.ext` and, unless you turn it off, a `camelCaseName.meta.json` (name, source URL, photographer, license, image URL, and for a license read from the page, its link and where it was found). Where the Sheet says `MANUAL CHECK REQUIRED`, the `.meta.json` says `"license": "unknown"` with a `licenseReason`, so another tool, such as [Draftsman](https://github.com/owencorpening/Draftsman), can read it
6. **A toast** on the page shows the result, the name, photographer and license, and what was saved

Prefer a bookmark to an extension? The [bookmarklet](#bookmarklet-no-extension) does the same job with fewer comforts.

## Setup (about 10 minutes)

### 1. Make the Sheet

Make a new Google Sheet, then **File → Import → Upload** [template/image-attribution-log.xlsx](template/image-attribution-log.xlsx) and choose **Replace spreadsheet**. That gives you the `Sheet1` tab with the column headers from [Sheet structure](#sheet-structure), plus an About tab. (Or make the tab yourself: name it `Sheet1` and put those headers in row 1.) Copy the Sheet's ID from the URL: `docs.google.com/spreadsheets/d/[THIS_PART]/edit`.

### 2. Create the Apps Script project

At [script.google.com](https://script.google.com), create a project and paste in the whole of [Code.gs](Code.gs). In **Project Settings → Script Properties**, add:

| Property | Value | Where to get it |
|----------|-------|-----------------|
| `SECRET_TOKEN` | A random string of 16+ characters | `openssl rand -hex 20`, or a password generator |
| `SHEET_ID` | Your Sheet's ID | Step 1 |
| `UNSPLASH_ACCESS_KEY` | Your Unsplash API key | https://unsplash.com/developers |
| `PEXELS_ACCESS_KEY` | Your Pexels API key | https://www.pexels.com/api/ |

The two API keys are optional; without them the photographer comes only from the page. `LEDGER_API_URL` and `LEDGER_API_TOKEN` are also optional and only used by the [author's routing pipeline](docs/personal-pipeline.md); leave them unset.

**Why the token matters:** your web app URL is a front door. Without the token, anyone who found the URL could write rows into your Sheet.

### 3. Deploy the web app

- **Deploy → New deployment**, gear icon → **Web app**
- **Execute as:** Me. **Who has access:** Anyone (the token is what keeps others out)
- **Deploy**, then copy the **Web App URL** (it ends in `/exec`)

After changing Code.gs later: **Deploy → Manage deployments**, pencil icon, **Version: New version**, **Deploy**. The URL stays the same.

### 4. Install the extension

1. Download `creditline-<version>.zip` from the [latest release](https://github.com/owencorpening/oat-creditline/releases/latest) and unzip it
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**
3. **Load unpacked** → pick the unzipped folder
4. The options page opens: paste your **Web App URL** and your **secret token** (the bare token; a pasted `SECRET_TOKEN=…` line works too), then **Save**

Once it's on the Chrome Web Store, installing from there replaces steps 1–3.

## Using it

1. Open an image page or a search grid (Unsplash, Pexels, Pixabay or any page with an image)
2. Right-click the photo → **Log this image**, or click the toolbar button to log the page's main image
3. A toast in the corner says whether the row was logged, with the name, photographer and license
4. The image lands in your Downloads folder as `camelCaseName.ext`, with its record beside it as `camelCaseName.meta.json`; turn that off in the options if you don't want it

## Where captures go

Every capture goes two places: a row in your Google Sheet, and the image file in your Downloads folder. That's all CreditLine needs.

If you also run the optional watcher (see [docs/personal-pipeline.md](docs/personal-pipeline.md)), captures don't stay in Downloads. Each one moves to a single inbox, `_inbox/<imageName>/` in your asset folder, with `url.txt`, `license.txt` and `photographer.txt` beside it. Later, `tools/file-images` files each image into the folder of the draft that uses it:

```bash
tools/file-images            # dry run: lists the planned moves
tools/file-images --apply    # moves them, and fixes draft links that pointed at the inbox
```

Images no draft uses yet stay in the inbox.

## Bookmarklet (no extension)

The original version: a bookmark that does the same capture. It can't read the web app's reply (the request is sent `no-cors`), so "Sheet row sent" means the request went out, not that the token was accepted; check the Sheet if in doubt. Do Setup steps 1–3 first.

### Build it

Put your token and URL in a file named `.credentials` in this folder (it is gitignored, so they never get committed):

```text
SECRET_TOKEN=your-random-string
WEB_APP_URL=https://script.google.com/macros/s/your-deployment-id/exec
```

Then:

```bash
npm ci
npm run build
```

It prints the finished bookmarklet. `bookmarklet.js` is the readable source; it only carries the placeholders `YOUR_SECRET_TOKEN_HERE` and `YOUR_WEB_APP_URL_HERE`.

### Install it in Chrome

1. Right-click the bookmarks bar → **Add page**
2. **Name:** `📸 Log Image`
3. **URL:** delete what's there and paste the bookmarklet you just built
4. **Save**

Built and tested in Chrome. Other browsers should work but haven't been tried.

### Use it

1. Open an image page (Unsplash, Pexels, Pixabay or any page with an image)
2. Click **📸 Log Image**
3. Off Unsplash, Pexels and Pixabay, a dialog shows the creator, license and source page it read from the page, as the extension does; correct anything, then **Save**, or **Cancel** to save nothing
4. The bookmarklet sends the row to your Google Sheet **and** downloads the image automatically
5. An alert shows the name, photographer, license and source, and whether the image downloaded
6. The files land in your default Downloads folder as `camelCaseName.ext` and `camelCaseName.meta.json`

If the image host blocks cross-origin fetches (CORS), the alert says so and gives the filename to save it under by hand. Chrome may ask once to allow the page to download multiple files; allow it.

## Sheet structure

Columns in order, starting at A, on the tab named `Sheet1`.

| Col | Header | Filled by | Notes |
|-----|--------|-----------|-------|
| A | Timestamp | Apps Script | Time of capture |
| B | Name | Extension | Page title in camelCase, also the downloaded filename |
| C | Source URL | Extension | The page you were on |
| D | Photographer | API or page | `UNKNOWN` when neither gives a name |
| E | License | Extension | Label for the site's license, or `MANUAL CHECK REQUIRED` |
| F | Post title | Optional local server | Empty unless something on your computer serves a title at `http://localhost:9876/` ([details](docs/personal-pipeline.md)) |
| G | Attribution | Apps Script | Ready-to-paste credit line |
| H | status | Apps Script | `staged` at capture |
| I–K | placed_in, placed_date, target | Optional ledger | Empty unless you run the [routing pipeline](docs/personal-pipeline.md) |
| L | image_src | Extension | Direct image URL, handy for thumbnails |

## Security reminders

- Never commit a real token, API key or web app URL; `.credentials` is gitignored for that reason
- Script Properties stay private to your Apps Script project
- If your token leaks, set a new `SECRET_TOKEN` in Script Properties, paste it into the extension's options, and update `.credentials` and rebuild the bookmarklet if you use it
- Keep the Sheet itself private

## Your own instance

Each person deploys their own web app writing to their own Sheet. A team could share one deployment's URL and token and write to one shared Sheet; that should work but hasn't been tested much.

## Alternatives

- For an occasional image, copy the credit line by hand: Unsplash suggests one on each photo, and neither Unsplash nor Pexels requires credit.
- To save pages and image links to a Sheet in columns you design, Add to Sheets does that with a Google sign-in and no Apps Script setup.

See [docs/competitors.md](docs/competitors.md) for a sourced comparison.

## Development

```bash
npm ci
npm test                  # Jest: helpers, the extension, the token check in Code.gs, and the bookmarklet build
npm run package:extension # writes dist/creditline-<version>.zip
npm run build             # prints the bookmarklet
```

The Chrome Web Store listing video is recorded and rendered by `tools/record-listing.mjs` and `tools/render-listing-video.sh`; see [docs/listing-video/](docs/listing-video/recording-steps.md).

The author's own extras (a downloads watcher with an inbox, a script that files images into project folders, and a ledger mirror) are documented in [docs/personal-pipeline.md](docs/personal-pipeline.md). None of them are needed to use the logger.

---

<sub>**AN OAT TOOL** from [Owen's Applied Thinking](https://owensappliedthinking.com/): *Where reasoning meets the real world.*</sub>
