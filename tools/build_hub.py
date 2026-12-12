"""Writes the hub's crate cards from each crate's own crate.json, so no card is copied by hand.

    uv run --with pyyaml python tools/build_hub.py

Reads crates.yaml (each crate's slug and base URL), fetches <url>crate.json (https:// or file://), and rewrites
index.html between the `<!-- crates:start -->` and `<!-- crates:end -->` markers. If a card can't be fetched (the
crate's site is down, or hasn't published one yet) its existing card stays exactly as it is: a card is never blanked.

A card's fields: name, category, pitch, ages, year_cost, first_cost, facts, status, status_line, accent, site, repo.
- A crate whose status is `idea`, or that has no site, links "See the plan" to its repo; otherwise "Open <Name>" to
  its site (a link on opencrates.org is kept relative, like the hub's own).
- Costs say "about": to the nearest dollar under $1,000, to the nearest $50 above. A live crate also shows what its
  first unit costs, in the crate's own word for it ("Mission 1 about $300"; "Box" if it names none).
- Each fact follows the cost after " · ". A fact that starts with "mostly" qualifies the cost instead, after a comma.
- The card's color is the hub's own `--hub-crate-<slug>` token (design/theme.json, with a dark-mode twin) when the
  page defines one, else the crate's `accent`.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.request
from html import escape
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
START, END = "<!-- crates:start -->", "<!-- crates:end -->"
HUB = "https://opencrates.org"


def e(v) -> str:
    return escape(str(v), quote=False)


def about(n: float) -> str:
    n = round(n / 50) * 50 if n >= 1000 else round(n)
    return f"${n:,.0f}"


TEXT = ("name", "category", "pitch", "ages", "status", "status_line")


def valid(c) -> bool:
    """A card the hub can render safely: every field it uses is present and the right kind, and every link and
    color is one it can trust (an incomplete or odd card is never rendered; the crate's old card stays)."""
    if not isinstance(c, dict) or not all(isinstance(c.get(k), str) and c[k].strip() for k in TEXT):
        return False
    if not isinstance(c.get("year_cost"), (int, float)) or isinstance(c.get("year_cost"), bool):
        return False
    if c.get("first_cost") is not None and (not isinstance(c["first_cost"], (int, float)) or isinstance(c["first_cost"], bool)):
        return False
    if not isinstance(c.get("facts") or [], list) or not all(isinstance(f, str) for f in c.get("facts") or []):
        return False
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", str(c.get("accent"))):
        return False
    if not str(c.get("repo")).startswith("https://github.com/"):
        return False
    site = c.get("site")
    if site is not None and not (isinstance(site, str) and re.fullmatch(r"https://[A-Za-z0-9.-]+(/[^\s\"'<>]*)?", site)):
        return False
    return not (isinstance(site, str) and site.startswith(HUB + "//"))


def fetch(url: str) -> dict | None:
    """The crate's card, or None if it can't be had (never raises: a down crate must not break the hub)."""
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            card = json.load(r)
        if not valid(card):
            raise ValueError("not a complete, safe crate card")
        return card
    except Exception as x:
        print(f"build_hub: {url}: {x}; keeping its existing card", file=sys.stderr)
        return None


def unit_name(c: dict) -> str:
    """What the crate calls each month's unit (Mission, Box, ...), from its own crate.json; Box if it names none."""
    name = (c.get("unit") or {}).get("name") if isinstance(c.get("unit"), dict) else None
    return name.strip() if isinstance(name, str) and name.strip() else "Box"


def facts_line(c: dict) -> str:
    cost = f"about {about(c['year_cost'])} a year in parts"
    if c.get("status") == "live" and c.get("first_cost"):
        cost += f" ({unit_name(c)} 1 about {about(c['first_cost'])})"
    facts = [f for f in c.get("facts") or []]
    cost += "".join(f", {f}" for f in facts if f.startswith("mostly"))
    parts = [f"Ages {c['ages']}", cost] + [f for f in facts if not f.startswith("mostly")]
    return " · ".join(e(p) for p in parts)


def link(c: dict) -> tuple[str, str]:
    site = c.get("site")
    if c.get("status") == "idea" or not site:
        return c["repo"], "See the plan"
    return (site[len(HUB):] if site.startswith(HUB + "/") else site), f"Open {c['name']}"


def card_html(c: dict, slug: str, css: str) -> str:
    color = f"var(--hub-crate-{slug})" if f"--hub-crate-{slug}:" in css else c["accent"]
    href, label = link(c)
    dot = "dot" if c.get("status") == "live" else "dot later"
    return f"""      <article class="crate" data-crate="{slug}" style="--c: {escape(color, quote=True)}">
        <span class="kind">{e(c['category'])}</span>
        <h3>{e(c['name'])}</h3>
        <p>{e(c['pitch'])}</p>
        <span class="facts">{facts_line(c)}</span>
        <span class="status"><span class="{dot}"></span>{e(c['status_line'])}</span>
        <a class="go" href="{escape(href, quote=True)}">{e(label)}</a>
      </article>
"""


def articles(block: str) -> dict[str, str]:
    """The existing cards in a crates block, by slug (read from each card's own `--c: var(--slug)` color)."""
    out = {}
    for m in re.finditer(r'      <article class="crate".*?</article>\n', block, flags=re.S):
        s = re.search(r'data-crate="([a-z0-9-]+)"', m[0]) or re.search(r"--c: var\(--(?:hub-crate-)?([a-z0-9-]+)\)", m[0])
        if s:
            out[s[1]] = m[0]
    return out


def build(index: str, crates: list[dict], get=fetch) -> str:
    a, b = index.index(START), index.index(END)
    block = index[a + len(START):b]
    old = articles(block)
    css = index[:a]
    new = []
    for c in crates:
        card = get(c["url"].rstrip("/") + "/crate.json")
        if card:
            new.append(card_html(card, c["slug"], css))
        elif c["slug"] in old:
            new.append(old[c["slug"]])
    return index[:a + len(START)] + "\n" + "".join(new) + "    " + index[b:]


def main() -> int:
    crates = yaml.safe_load((ROOT / "crates.yaml").read_text())
    index = (ROOT / "index.html").read_text()
    out = build(index, crates)
    if out != index:
        (ROOT / "index.html").write_text(out)
        print("build_hub: index.html updated")
    else:
        print("build_hub: index.html already current")
    return 0


if __name__ == "__main__":
    sys.exit(main())
