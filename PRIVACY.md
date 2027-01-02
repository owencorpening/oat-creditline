# Privacy policy — CreditLine

Last updated: 31 December 2026

CreditLine, formerly Image Attribution Logger, is a free Chrome extension by Owen Corpening, published as part of Owen's Applied Thinking.

## What it handles

When you click it, it reads from the page you are on: the page title, the page address, the photographer's name and profile link if the page shows them, the address of the image, and the license and creator the page states, if it states them. On a page other than Unsplash, Pexels or Pixabay, CreditLine shows you what it found before anything is saved, for you to correct or cancel; that happens in your browser.

On a search or collection grid where a photo's card shows no credit, it reads that photo's own page, on the same site, for the photographer's name.

## Where that goes

Only to your own Downloads folder: the image, and a small `.json` file beside it recording where it came from, in a folder inside Downloads (`CreditLine` unless you choose another, with a folder inside it for the current article if you name one).

Nothing is sent to the author or to any other server. CreditLine has no server, and there is no analytics, tracking or advertising.

If you turn on **Also write the credit into the image file**, which is off by default, Chrome asks you to give CreditLine access to websites. CreditLine then uses it for one thing: when you save an image, it reads that image from the site that hosts it, without your cookies, and adds the creator, title, credit, source page and license link to the file saved on your computer. Anyone you give that file to can read them. It reads no other page or site. Turning the option off gives the access back.

CreditLine's use of user data complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

## What is stored

The extension keeps these in Chrome's local extension storage on your computer, and sends them nowhere:

- its settings: the name of that folder, the current article's name, the format of copied credits, and whether credits are written into image files
- the credits list: for each image you saved, its article, file name, title, creator and their link, license, page address, image address, the date, and when you last edited it
- while an image is being saved, a note with the same details, so that a save can be finished if the browser closes in the middle. It is removed when the save is over
- a signing key, made the first time you use **Export signed list**, which has no name or other details about you in it. CreditLine can sign with its private half but can't read it or send it. The public half goes into each signed list you export, so two lists from the same browser can be seen to belong together. The key's short fingerprint is kept beside it, to tell you when the key was lost

You can edit or delete a row, or delete an article's rows or the whole list on the credits page. Uninstalling the extension removes the list, the settings and the key. The files it saved stay in your Downloads folder until you delete them. A CSV or signed list you export is an ordinary file in your downloads.

**Copy credit** puts the credit on your clipboard when you press it. CreditLine never reads your clipboard.

## When you remove it

From version 2.0.0, your browser opens a page on the author's website, owensappliedthinking.com, when you remove CreditLine. It asks why. Answering is optional: each reason is a link, and there is no form. The page's address is the same for everyone and carries nothing from the extension. As on the rest of that website, a visit is counted with the page address (which includes the reason, if you pick one), the referring site, screen size, browser and country, without cookies. **Send feedback** on the options page opens a page on the same website, only when you click it.

## Contact

Questions: open an issue at https://github.com/owencorpening/oat-creditline/issues.
