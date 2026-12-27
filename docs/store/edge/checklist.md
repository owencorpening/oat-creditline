# Submitting CreditLine to Edge Add-ons: checklist

In the order Partner Center asks, from Microsoft's
[Publish a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension),
[porting guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension)
and [developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies),
read 2026-12-25. Nobody signed in, so a label may differ slightly.

**The Chrome zip can't go up as it is.** The code would run unchanged, but four
sentences in it say "Chrome", and policy 1.1.2 says an extension "must not
reference other browsers". `npm run package:edge` makes
`dist/creditline-<version>-edge.zip`, where they say "Microsoft Edge". Nothing
else differs, and a Chrome zip in `dist/` isn't touched.

**Nothing was tried in Edge itself.** See [the last section](#not-tried-in-edge).

## Before you sign in

- [ ] **Owen: use a released version.** After `bin/release <version>`, run
      `npm run package:edge` on `master`, so both stores get the same code.
- [ ] **Owen: try it in Edge**, about ten minutes. Unzip the Edge zip into a new
      folder, open `edge://extensions`, turn on **Developer mode**, choose **Load
      unpacked** and pick the folder. Then check:
  - on a Pexels photo page, right-click the photo → **Log this image**. The image
    and its `.json` are in `Downloads/CreditLine`, and match the page
  - on a Wikimedia Commons file page, the same. The form shows the creator and license
  - the toolbar button, and **Credits list and current article** on its
    right-click menu
  - with **Ask me what to do with each download** on, in `edge://settings/downloads`:
    save a photo, then save another and cancel. Nothing should say "Saved" when it
    wasn't. This is the likeliest failure, in Chrome too
  - in the options, **Also write the credit into the image file**: Edge asks for
    access; say yes, and save a JPEG. If Edge's question is worded differently from
    "read and change your data on all websites", change the sentence in
    `scripts/package-edge.sh`
  - in the credits list, **Export signed list**
- [ ] **Owen: PRIVACY.md changed** and on `master` ([what to change](privacy-answers.md#privacy-policy-url)).
- [ ] **Owen: screenshots**, optional ([sizes](listing.md#images)). A listing
      without any is allowed.

## In Partner Center

Every step here is Owen's, because it needs your account.

1. [ ] **Account.** Sign in at
   [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd).
   Not registered? [Register](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account)
   first. If you did this for another extension, it's the same account.
2. [ ] **Create new extension**, then drop in `dist/creditline-<version>-edge.zip`.
   Check the name and version, then **Continue**.
3. [ ] **Availability.** Public, all markets: both are the defaults.
   **Save & Continue**.
4. [ ] **Properties.** Category, website and support contact from
   [listing.md](listing.md#category). Leave **Mature content** unticked.
   **Save & Continue**.
5. [ ] **Privacy.** Paste from [privacy-answers.md](privacy-answers.md): single
   purpose, five permissions, the optional site access if it has a box, no remote
   code, data usage, certifications, policy URL. **Save & Continue**.
6. [ ] **Store listings.** On the English row, **Edit details**. Paste the
   [description](listing.md#description), upload the
   [logo and two tiles](listing.md#images), add the
   [search terms](listing.md#search-terms), then **Save draft**. The name and
   short description are already there. Skip **Generate with AI**.
7. [ ] The row says **Complete**. Click **Publish**. This opens the notes page
   and doesn't submit yet.
8. [ ] Paste the notes below into **Notes for certification** and click
   **Publish** again. This one submits it.
9. [ ] Wait up to seven business days. The status changes to **In the Store**.

### Notes for certification

```text
No account, sign-in or setup is needed.

To test:
1. Open any photo page on https://www.pexels.com/, right-click the photo and choose "Log this image". A message names the photographer and license. The image and a .json record are saved to Downloads/CreditLine.
2. On a file page on https://commons.wikimedia.org/, do the same. A form shows the creator, license and source page. Save keeps them; Cancel or Escape saves nothing.
3. Right-click the CreditLine toolbar button and choose "Credits list and current article". Both images are listed. Try Copy credit, Edit and Export CSV.
4. Optional: in the extension's options, tick "Also write the credit into the image file" and press Save. The browser asks for site access. After that, a saved JPEG, PNG or WebP also holds the credit in its metadata. Unticking the option gives the access back.

CreditLine reads a page only after a click on its menu item or toolbar button. It has no server and sends nothing to the developer.
```

## After it's live

- [ ] Add the Edge link to the README.
- Each release after that is one more upload: `npm run package:edge`, then
  replace the package in Partner Center, and paste the description if it changed.

## What the extension uses, and whether Edge has it

Extension features are from Microsoft's
[supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)
page (dated 2023-12-13), which lists all of them as supported for Manifest V3 on
Windows, Mac and Linux. That page gives no version numbers and doesn't cover
single options or web features; those are from
[MDN's compatibility data](https://github.com/mdn/browser-compat-data) 8.1.14
(2026-12-17).

| Used for | Browser feature | In Edge, by Microsoft | Since Edge version, by MDN |
| :--- | :--- | :--- | :--- |
| Right-click menu | `contextMenus` | Yes, **not on Android** | 79; the toolbar button's menu 85 |
| Toolbar button, badge, title | `action` | Yes | 88 |
| Reading the page, the message, the form | `scripting` | Yes | 88 |
| Saving the files | `downloads` | Yes | 79 |
| Settings and credits list | `storage` | Yes | 14 |
| Site access when asked for | `permissions` | Yes | 79; `optional_host_permissions` 102 |
| Opening the credits list | `tabs`, `runtime` | Yes | 79 or earlier |
| Background script | `background.service_worker` | Not on that page | 88 |
| Copy credit | `navigator.clipboard.write` | Not on that page | 79 |
| One change to the list at a time | `navigator.locks` | Not on that page | 79 |
| Signed list | Ed25519 in `crypto.subtle`, IndexedDB | Not on that page | **137** |

So everything works from Edge 102 by the documentation, and the signed list from
137. The manifest has no `update_url`, and its name and description don't say
"Chrome": the two other things the porting guide asks for.

On Edge for Android there is no `contextMenus`, and `background.js` stops at its
first use, so nothing would work there. The listing says it's for a computer. We
don't know whether Partner Center offers an extension to phones by default; look
for a choice of platforms under **Availability**.

## Not tried in Edge

Edge isn't installed on the machine this was prepared on. `npm run
test:edge-package` runs the Edge package through all 17 tests in Playwright's
Chromium, which shares Edge's engine but not its menus, settings and questions.
Not tried anywhere:

- installing and running in Edge
- Edge's own right-click menu and the access choosing an item gives
- Edge's question about site access, and its wording
- Edge's download settings: asking for each file, and whether it blocks or warns
  about the `.json`
- images from the live sites, in Edge
- Edge on Windows, Mac or Android
