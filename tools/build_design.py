"""Puts the Open Crates design system on the hub's pages, and writes its reference page.

    uv run --with pyyaml --with "opencrate @ git+https://github.com/opencrates/format@v1.3.0" python tools/build_design.py

The system lives in the Open Crate format (`opencrate.design`, DESIGN.md there); the hub's theme is design/theme.json
(the foundation as it is, plus each crate's card color). The hub has no site builder, so each page carries its copy
of the system between two markers, and this script rewrites them:

- `<!-- design:start -->` … `<!-- design:end -->` in the head: fonts, the system's CSS and the light/dark script
  (index.html), or fonts and CSS only (a page with no toggle, like updates/);
- the toggle itself, the page's one `<span class="oc-theme" …>…</span>`.

It also writes design/index.html (the foundation's reference page, at https://opencrates.org/design/) and
design/tokens.json. Run with --check to fail instead of writing when anything is out of date (the tests do this).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from opencrate import design

ROOT = Path(__file__).resolve().parents[1]
THEME_FILE = ROOT / "design" / "theme.json"
START, END = "<!-- design:start -->", "<!-- design:end -->"
TOGGLE_RE = re.compile(r'<span class="oc-theme".*?</button></span>', re.S)
PAGES = {"index.html": True, "updates/index.html": False}        # page: has the light/dark toggle


def head_block(theme, toggle: bool) -> str:
    if toggle:
        return design.head(theme)
    return f"{design.FONTS}<style>{design.css(theme)}</style>"


def rewrite(text: str, theme, toggle: bool) -> str:
    a, b = text.index(START), text.index(END)
    text = text[:a + len(START)] + head_block(theme, toggle) + text[b:]
    if toggle:
        if len(TOGGLE_RE.findall(text)) != 1:
            raise ValueError("a page with the toggle needs exactly one <span class=\"oc-theme\" …> in its body")
        text = TOGGLE_RE.sub(lambda m: design.TOGGLE, text, count=1)
    return text


def outputs(theme) -> dict[str, str]:
    out = {rel: rewrite((ROOT / rel).read_text(), theme, toggle) for rel, toggle in PAGES.items()}
    site = design.Site(name="Open Crates", url="https://opencrates.org/", bar=False, favicon="/favicon.svg",
                       description="The Open Crates design system: color in light and dark, type, space, motion, components "
                                   "and accessibility rules that every crate's pages share.")
    out["design/index.html"] = design.page(theme, home="/", repo="https://github.com/opencrates/format/blob/main/DESIGN.md",
                                           title="Open Crates design system", site=site)
    out["design/tokens.json"] = design.tokens_json(theme)
    return out


def main(argv=None) -> int:
    check = "--check" in (argv if argv is not None else sys.argv[1:])
    theme = design.load(THEME_FILE)
    problems = design.check(theme)
    if problems:
        print("\n".join(f"ERROR: {p}" for p in problems))
        return 1
    stale = []
    for rel, text in outputs(theme).items():
        f = ROOT / rel
        if not f.exists() or f.read_text() != text:
            stale.append(rel)
            if not check:
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(text)
    if check and stale:
        print(f"out of date: {', '.join(stale)}; run tools/build_design.py")
        return 1
    print(("up to date" if check else "wrote ") + (", ".join(stale) if stale and not check else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
