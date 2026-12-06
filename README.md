# Open Crates

Open-source build crates for kids: a year of monthly boxes that add up to one real thing a kid keeps using.
A grown-up makes the crate from free shopping lists; the kid builds what's inside. Nothing is sold here.

This repository is the hub site at https://opencrates.org/. Each crate is its own repository in the
[opencrates](https://github.com/opencrates) organization and is published under the same domain, for example
[Skywave](https://github.com/opencrates/skywave) at https://opencrates.org/skywave/.

Site text is licensed CC BY-SA 4.0 (see `LICENSE`).

## Review mode

Any page on opencrates.org (the hub and every crate's pages) can take revision notes, a little like comments on
a shared document. Visitors never see it: each page carries a tiny loader that does nothing unless this browser
opened a page with `?edit`.

1. Open any page with `?edit` added, for example https://opencrates.org/skywave/crate.html?edit. Review mode stays
   on in that browser, across pages, until you press **Exit** or open a page with `?edit=off`.
2. Select some words and press **Add note**, or press **Pick a block** (or Alt-click) to note a whole block. Write
   what should change and save (Cmd+Enter). Queued notes are marked on the page and wait in this browser.
3. Press **File on GitHub**. It opens one new issue in that page's repo, labeled `site-review`, listing every note
   with the quoted words and their context, a link to the spot, a CSS selector and where the words come from
   (for a crate, the `kit/` file or template to change; never the generated `site/dist`). Submit it there, then
   press **Clear**. If there are too many notes for one link, they go on the clipboard to paste into the issue.

To work through the notes, look for open issues labeled `site-review` (each starts with
`<!-- opencrates-site-review v1 -->`), change the named source, rebuild, run the checks and close the issue from
the commit.

`review.js` is the whole tool. Crates load it from https://opencrates.org/review.js through the loader their
`tools/build_site.py` writes into every page. Its browser tests run with `npm ci && npx playwright install chromium
&& npm test`.
