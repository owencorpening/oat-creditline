# Partner Center privacy answers: CreditLine

For the **Privacy** page in Partner Center
([Microsoft's description, step 6](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)).
The answers match the code on `master` on 2026-12-31. **OWEN** marks what only
you can decide or certify.

## Single purpose description

```text
Save an image the user chooses to their Downloads folder, together with a record of its source, creator and license, so they can credit it correctly.
```

## Permission justification

Expect a box for each of the five permissions. The page doesn't say whether the
optional site access gets one, so there is an answer for that too.

### contextMenus

```text
Adds the right-click items that start a save: "Log this image" on an image and "Log this page's image" elsewhere on a page. Also adds an item to the toolbar button's own menu that opens the credits list.
```

In the code: three `chrome.contextMenus.create` calls in `background.js`.

### storage

```text
Keeps the extension's settings (the folder inside Downloads, the current article's name, the format of a copied credit and whether to write credits into image files) and the user's credits list in local extension storage on the user's computer. The list holds the title, creator, creator link, license, page address, image address, file name and dates of each image the user saved. The user can edit or delete any of it. Nothing is synced.
```

In the code: only `chrome.storage.local`, in `background.js`, `options.js`,
`credits.js` and `capture.js`.

### activeTab

```text
Gives access to the current tab only after the user clicks a CreditLine menu item or its toolbar button. It is used to read that page's title, address, image address, creator and license. No site access is requested at install.
```

In the code: `capture`, called only from the menu and toolbar listeners in
`background.js`.

### scripting

```text
Runs functions packaged with the extension in the tab the user clicked in. They read the image's details, show the form for checking the credit before saving, and show the result message with its Copy credit button. No remote code is run.
```

In the code: `scrapePage`, `reviewCredit` and `showToast` in `background.js`.

### downloads

```text
Saves two files to a folder inside the user's Downloads: the chosen image and a .json record of its source, creator and license. Also saves the credits list when the user exports it. It checks that its own download arrived, and removes it if it isn't an image. It doesn't read or change the user's other downloads.
```

In the code: `saveImage`, `saveLargerImage` and `saveFiles` in `background.js`;
the exports in `credits.js`. `search`, `cancel`, `removeFile` and `erase` are
given only the id of a download CreditLine started.

### Optional site access: https://*/*

```text
Requested only when the user turns on "Also write the credit into the image file", which is off by default. The extension then fetches the one image the user is saving, from whichever site hosts it and without cookies, and adds its creator, source and license to the file saved on the user's computer. Images are often hosted on a different site from the page, and the user can save from any site, so no shorter list of sites would work. It is not used to read pages. Turning the option off removes the access, and saving works without it.
```

In the code: `chrome.permissions.request` and `remove` in `options.js`;
`canEmbed` and `readImage` in `background.js`.

**OWEN:** a reviewer may look harder at an extension that can ask for every
site, even as an option. The same choice as for Chrome.

## Are you using remote code?

**No, I am not using remote code.** Every script is in the zip. The two `fetch`
calls in `background.js` get a photo's own page, as text to read a name from, and
the image being saved. Neither is run.

## Data usage: what user data do you plan to collect?

**OWEN: your call, because it is your public statement.** The facts:

- Nothing CreditLine reads or keeps reaches you or any server of yours. When someone
  removes it, the browser opens the goodbye page on your site (`background.js`). That is
  an ordinary page visit, counted by GoatCounter like any other, and its address
  carries nothing from the extension.
- CreditLine reads the page it is used on, and keeps the page's address, title
  and time of each save on the user's computer.
- The page we read doesn't say whether data that never leaves the computer
  counts as collected. If the form has its own help, read that first.

Suggested, the same careful reading as for Chrome. The names of the boxes are
from an earlier submission's notes and may differ slightly.

| Box | Tick? | Why |
| :--- | :--- | :--- |
| Website content | **Yes** | It reads the page's title, creator, license and image |
| Web history | **Yes** | Each record holds the page's address and the time of the save. Only pages the user saves from |
| Personally identifiable information | No | Nothing about the user. A photographer's name is from the public page |
| Health, financial, authentication, personal communications, location | No | Never handled |
| User activity | No | No click, scroll or key logging |

## Certifications

**OWEN: you certify these.** The code supports all three.

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

## Privacy policy URL

```text
https://github.com/owencorpening/oat-creditline/blob/master/PRIVACY.md
```

**OWEN: change the page first.** [Policy 1.5.2](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)
says a privacy policy "should primarily refer to the Microsoft Edge browser and
not other browsers", and PRIVACY.md names Chrome three times. What it says is
true for Edge too. It is published in your name, so it wasn't changed for you.
These words fit every store:

| Now | Suggested |
| :--- | :--- |
| is a free Chrome extension by Owen Corpening | is a free browser extension by Owen Corpening |
| Chrome asks you to give CreditLine access to websites | your browser asks you to give CreditLine access to websites |
| in Chrome's local extension storage | in your browser's local extension storage |

If you add Chrome's Limited Use sentence, which Chrome asks for, it names the
Chrome Web Store. A page of its own for Edge would then be the clean way out.
