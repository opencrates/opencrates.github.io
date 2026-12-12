"""The hub carries the Open Crates design system (tools/build_design.py), and its own styles use only tokens."""
import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build_design", ROOT / "tools" / "build_design.py")
build_design = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_design)


def test_every_page_and_the_reference_page_are_up_to_date():
    assert build_design.main(["--check"]) == 0


def own_styles(text: str) -> str:
    """A page's styles outside the generated design block."""
    a, b = text.index(build_design.START), text.index(build_design.END)
    rest = text[:a] + text[b:]
    return "".join(re.findall(r"<style>(.*?)</style>", rest, re.S))


def test_the_hub_s_own_styles_use_tokens_not_raw_values():
    for rel in build_design.PAGES:
        css = own_styles((ROOT / rel).read_text())
        assert css, rel
        assert not re.findall(r"#[0-9A-Fa-f]{3,8}\b", css), rel
        assert "rgba(" not in css and "font-family: \"" not in css and "Nunito" not in css, rel


def test_one_toggle_and_the_script_before_anything_is_drawn():
    text = (ROOT / "index.html").read_text()
    assert text.count('class="oc-theme"') == 1
    head = text[:text.index("<title")] if text.index("<title") > text.index(build_design.END) else text[:text.index("</head>")]
    assert 'localStorage.getItem(k)' in head and "--oc-bg:" in head
    assert re.search(r":root:where\(\[data-theme=dark\]\)\{", text) and re.search(r"prefers-color-scheme:dark\)\{:root:where\(:not\(\[data-theme=light\]\)\)", text)
    assert "oc-theme" not in (ROOT / "updates/index.html").read_text().split(build_design.END)[1]


def test_crate_cards_use_the_hub_s_crate_tokens_with_dark_twins():
    text = (ROOT / "index.html").read_text()
    for slug in ("skywave", "patch", "layerup"):
        assert f'style="--c: var(--hub-crate-{slug})"' in text
        dark = re.search(r":root:where\(\[data-theme=dark\]\)\{([^}]*)\}", text)[1]
        assert f"--hub-crate-{slug}:" in dark


def test_the_reference_page_and_tokens_are_published():
    page = (ROOT / "design/index.html").read_text()
    assert "<title>Open Crates design system</title>" in page and "Every check passes" in page
    assert page.count('class="oc-theme"') == 1
    tokens = json.loads((ROOT / "design/tokens.json").read_text())
    assert tokens["color"]["bg"]["$extensions"]["org.opencrates.mode"] == {"light": "#F4F1EA", "dark": "#14161D"}
    assert tokens["hub"]["crate-skywave"]["$extensions"]["org.opencrates.mode"]["dark"] == "#FF7A45"


def test_every_page_uses_only_tokens_it_defines():
    from opencrate import design
    for rel in (*build_design.PAGES, "design/index.html"):
        assert design.undefined_tokens((ROOT / rel).read_text()) == set(), rel
