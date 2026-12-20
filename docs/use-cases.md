# Use cases

What CreditLine is for. It splits three ways, by how much the page can tell you:

- **From a source Draftsman has a key for (Unsplash, Pexels, Pixabay):** author clicks save, and Draftsman fetches the official record from that source's API: photographer, license, the source's own page. Nothing is guessed.
- **From a page that states its own credit (a museum, an archive, Wikimedia, Flickr):** author clicks save, and the source and license are read from the page. Author sees what was found and can correct it before saving.
- **From a page that doesn't say (a Google Images result, a news photo, a blog):** author clicks save, and the image is kept but marked "license unknown," with the page it came from. Author can follow it back to the original, or let Draftsman try to find it there. Until the license is known, Draftsman won't place it in an article unless the author decides, image by image, to use it anyway.

## Where each one stands (2026-12-20)

| Use case | Today | To do |
|---|---|---|
| A source with an API | CreditLine looks up the photographer through the Unsplash and Pexels APIs and knows the license of all three sites by address. Draftsman reads CreditLine's saved record (`.meta.json`). | Pixabay's API lookup. |
| A page that states its own credit | Not yet: a site other than those three gets `MANUAL CHECK REQUIRED`. | Read the page's own credit and license, and show it for correcting before saving: [#31](https://github.com/owencorpening/oat-creditline/issues/31). |
| A page that doesn't say | CreditLine saves the image and records `MANUAL CHECK REQUIRED` in the Sheet, and `"license": "unknown"` with the reason and the page in its `.meta.json`. Draftsman reads it, holds the image back unless the author places it, image by image, lists it in review until the license is known, and can look for the original (`find_original`), offering what it finds for the author to accept. | Turning the `.meta.json` on by default, so the image and its record always travel together. |
