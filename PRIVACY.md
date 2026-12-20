# Privacy policy — CreditLine

Last updated: 20 December 2026

CreditLine, formerly Image Attribution Logger (the Chrome extension and the bookmarklet), is free software by Owen Corpening, published as part of Owen's Applied Thinking.

## What it handles

When you click it, it reads from the page you are on: the page title, the page address, the photographer's name if the page shows one, the address of the image, and the license and creator the page states, if it states them. On a page other than Unsplash, Pexels or Pixabay, CreditLine (the extension or the bookmarklet) shows you what it found before anything is saved; that happens in your browser, and nothing is sent until you click Save.

## Where that goes

- **To your own Google Apps Script web app**, the one you deploy in your own Google account, which writes the row to your own Google Sheet. The author has no access to your web app, your Sheet or the data.
- **Your web app** may look up the photographer with the Unsplash or Pexels API, sending them the photo's ID, using API keys you add yourself.
- **To your Downloads folder**: the image itself, if you leave image download on, and a `.meta.json` file recording where it came from, unless you turn that off.
- **To `http://localhost:9876`**, only if you turn on the optional title server, which runs on your own computer.

Nothing is sent to the author or to any other server. There is no analytics, tracking or advertising.

## What is stored

The extension keeps your web app URL, your secret token and your toggles in Chrome's local extension storage on your computer. Uninstalling the extension removes them.

## Contact

Questions: open an issue at https://github.com/owencorpening/oat-creditline/issues.
