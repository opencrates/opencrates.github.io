# Open Crates

Open-source build crates for kids: a year of monthly boxes that add up to one real thing a kid keeps using.
A grown-up makes the crate from free shopping lists; the kid builds what's inside. Nothing is sold here.

This repository is the hub site at https://opencrates.org/. Each crate is its own repository in the
[opencrates](https://github.com/opencrates) organization and is published under the same domain, for example
[Skywave](https://github.com/opencrates/skywave) at https://opencrates.org/skywave/.

Site text is licensed CC BY-SA 4.0 (see `LICENSE`).

## Crate cards

The cards in "The crates" are not typed by hand. `crates.yaml` lists each crate's slug and base URL; each crate's CI
publishes its card at `<url>crate.json` (`opencrate card`, see the [Open Crate format](https://github.com/opencrates/format)).
`tools/build_hub.py` fetches them and rewrites `index.html` between the `crates:start` and `crates:end` markers; a
card it can't fetch keeps its last text. The `crate cards` workflow runs it on every change to the list, by hand
and every night, and commits `index.html` if it changed. Locally:
`uv run --with pyyaml python tools/build_hub.py`, and its tests with `uv run --with pyyaml --with pytest python -m pytest tests`.

## Design system

The hub's look comes from the Open Crates design system, which lives in the
[Open Crate format](https://github.com/opencrates/format/blob/main/DESIGN.md) with every crate's: tokens for color
(light and dark), type, spacing, shapes and motion, base styles, components and accessibility rules. Its reference
page is published here at https://opencrates.org/design/ (with `design/tokens.json` for design tools), and each
crate has its own at `<crate>/design/`.

- `design/theme.json` is the hub's theme: the foundation as it is, plus each listed crate's card color in light and
  dark (`--hub-crate-<slug>`).
- The hub has no site builder, so `tools/build_design.py` writes the system into each page between the
  `<!-- design:start -->` and `<!-- design:end -->` markers (and the light/dark toggle), and writes `design/`. Run it
  after changing the theme or moving to a new format version:
  `uv run --with pyyaml --with "opencrate @ git+https://github.com/opencrates/format@v1.2.0" python tools/build_design.py`.
- A page's own `<style>` uses tokens only (`var(--oc-ink)`, `var(--oc-space-4)`); `tests/test_design.py` checks that,
  and that every page is up to date.

## Review mode

Any page on opencrates.org (the hub and every crate's pages) can take revision notes, a little like comments on
a shared document. Visitors never see it: each page carries a tiny loader that does nothing unless this browser
opened a page with `?edit`.

1. Open any page with `?edit` added, for example https://opencrates.org/skywave/crate.html?edit. Review mode stays
   on in that browser, across pages, until you press **Exit** or open a page with `?edit=off`.
2. Select some words and press **Add note**, or press **Pick a block** (or Alt-click) to note a whole block. Write
   what should change and save (Cmd+Enter). Queued notes are marked on the page and wait in this browser.
3. Press **File on GitHub**. It opens one new issue in the private repo `opencrates/site-review` (so early
   nitpicks stay out of public view), labeled `site-review` plus the crate's name, listing every note
   with the quoted words and their context, a link to the spot, a CSS selector and where the words come from
   (for a crate, the `kit/` file or template to change; never the generated `site/dist`). Submit it there. The
   queue clears itself once the issue opens, and **Undo** brings the notes back. If there are too many notes for
   one link, they go on the clipboard to paste into the issue (and stay queued if the clipboard is blocked).

To work through the notes, look for open issues in `opencrates/site-review` (each starts with
`<!-- opencrates-site-review v1 -->` and names the page's repo), change the named source in that repo, rebuild,
run the checks, push, and close the issue with a link to the commit. Keep public commit messages free of
references to the private repo.

`review.js` is the whole tool. Crates load it from https://opencrates.org/review.js through the loader their
`tools/build_site.py` writes into every page. Its browser tests run with `npm ci && npx playwright install chromium
&& npm test`.
