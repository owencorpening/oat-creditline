# CreditLine — Chrome extension

Right-click an image to save it, with a `.json` record of its source, photographer and license, into a folder inside your Downloads (`CreditLine` by default). Nothing is sent anywhere. The main [README](../README.md) describes the files and how Draftsman reads them.

- **Right-click any image → Log this image**, or click the toolbar button to save the page's main image
- A right-click saves the largest version the page offers of that image, or the original on a Wikimedia Commons file page; if in doubt, or if that download fails, the copy shown
- Reads the license a page states (Wikimedia Commons, Flickr, schema.org, `rel="license"`, Dublin Core) and shows it, with the creator and source page, for you to check or correct before saving; on Unsplash, Pexels and Pixabay it uses the site's license without asking, except for an Unsplash+ image (it needs a subscription) or one it can't tell is free
- Saves through Chrome's download manager, so CORS can't block it; the record is saved only once Chrome has taken the image
- **Copy credit** on the message after a save copies a credit to paste, as rich text, HTML, Markdown or plain text
- Two settings in the options page: the folder and the credit's format

## Try it unpacked

1. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick this `extension/` folder
2. On an Unsplash or Pexels photo page, right-click the photo → **Log this image**
3. Look in `~/Downloads/CreditLine/`

## Store zip

`npm run package:extension` writes `dist/creditline-<version>.zip` (the version comes from `manifest.json`): the manifest, scripts, options page and `icons/`, ready to upload to the Chrome Web Store. `dist/` is gitignored.

## Permissions and why

| Permission | Used for |
| --- | --- |
| `contextMenus` | The "Log this image" menu items |
| `activeTab`, `scripting` | Reading the title, photographer, license and image address of the tab you clicked in, and showing the check and the result there |
| `downloads` | Saving the image and its `.json` |
| `storage` | Keeping your folder name and credit format in this browser |

No host permissions: it reaches no website of its own.

## Releases

See [Releasing](../README.md#releasing). Pushing a tag like `v2.0.0` (matching `manifest.json`) runs the release workflow, which tests, builds the zip and attaches it to a GitHub release. Uploading to the Chrome Web Store is a manual step in the developer dashboard.
