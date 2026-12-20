# Use cases

What CreditLine is for. It splits three ways, by how much the page can tell you:

- **From a source Draftsman has a key for (Unsplash, Pexels, Pixabay):** author clicks save, and Draftsman fetches the official record from that source's API: photographer, license, the source's own page. Nothing is guessed.
- **From a page that states its own credit (a museum, an archive, Wikimedia, Flickr):** author clicks save, and the source and license are read from the page. Author sees what was found and can correct it before saving.
- **From a page that doesn't say (a Google Images result, a news photo, a blog):** author clicks save, and the image is kept but marked "license unknown," with the page it came from. Author can follow it back to the original, or let Draftsman try to find it there. Until the license is known, Draftsman won't place it in an article unless the author decides, image by image, to use it anyway.

## Where each one stands (2026-12-20)

| Use case | Today | To do |
|---|---|---|
| A source with an API | CreditLine looks up the photographer through the Unsplash and Pexels APIs and knows the license of all three sites by address. | Pixabay's API lookup. CreditLine's saved record read by Draftsman: [Draftsman#59](https://github.com/owencorpening/Draftsman/issues/59). |
| A page that states its own credit | Not yet: a site other than those three gets `MANUAL CHECK REQUIRED`. | Read the page's own credit and license, and show it for correcting before saving: [#31](https://github.com/owencorpening/oat-creditline/issues/31). |
| A page that doesn't say | CreditLine saves the image and records `MANUAL CHECK REQUIRED` with the page. Draftsman already holds an unknown-license image back unless the author places it, image by image, and its review lists it until the license is known. | Write "license unknown" in a form other tools read: [#30](https://github.com/owencorpening/oat-creditline/issues/30). Draftsman reading it: [Draftsman#59](https://github.com/owencorpening/Draftsman/issues/59). Draftsman finding the original: [Draftsman#60](https://github.com/owencorpening/Draftsman/issues/60). |
