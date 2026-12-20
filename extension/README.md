# CreditLine — Chrome extension

The extension version of the bookmarklet. Same backend: it sends each capture to **your own** Apps Script web app (Code.gs at the repo root), which writes the row to your Sheet.

What it adds over the bookmarklet:

- **Right-click any image → Log this image**, or click the toolbar button to log the page's main image
- Reads the license a page states (Wikimedia Commons, Flickr, schema.org, `rel="license"`, Dublin Core) and shows it, with the creator and source page, for you to check or correct before saving; on Unsplash, Pexels and Pixabay it uses the site's license without asking
- A real result: it reads the web app's reply, so a wrong token shows as an error instead of a false "Logged!"
- Downloads through Chrome's download manager, so CORS can't block them; a `.meta.json` sidecar beside each image (on by default)
- Settings (URL, token) live in the options page, not baked into code

## Try it unpacked

1. Do steps 1–3 of the main README's Setup (Sheet, Code.gs, deploy)
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick this `extension/` folder
3. The options page opens: paste the web app URL and your token, Save
4. On an Unsplash or Pexels photo page, right-click the photo → **Log this image**

## Store zip

`npm run package:extension` writes `dist/creditline-<version>.zip` (the version comes from `manifest.json`): the manifest, scripts, options page and `icons/`, ready to upload to the Chrome Web Store. `dist/` is gitignored.

## Permissions and why

| Permission | Used for |
| --- | --- |
| `contextMenus` | The "Log this image" menu items |
| `activeTab`, `scripting` | Reading the title, photographer and image URL of the tab you clicked in, and showing the result there |
| `downloads` | Saving the image and its `.meta.json` |
| `storage` | Keeping your web app URL, token and toggles in this browser |
| `script.google.com`, `script.googleusercontent.com` | Sending the capture to your web app and reading its reply |
| `localhost:9876` (optional, asked for only if you turn it on) | The optional post-title server |

## Releases

Pushing a tag like `v1.0.1` (matching `manifest.json`) runs the release workflow, which tests, builds the zip and attaches it to a GitHub release. Uploading to the Chrome Web Store is a manual step in the developer dashboard.
