"""The hub's /updates/ page is the one place that knows the sign-up form's address; every page links to it."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = (ROOT / "updates" / "index.html").read_text()
FORM = re.compile(r"https://docs\.google\.com/forms/d/e/[\w-]+/viewform")


def test_updates_page_redirects_to_the_form_without_scripts():
    refresh = re.search(r'<meta http-equiv="refresh" content="0; url=([^"]+)"', PAGE)
    assert refresh and FORM.fullmatch(refresh[1])
    assert f'href="{refresh[1]}"' in PAGE, "a visible link must work when the redirect is blocked"
    assert "<script" not in PAGE


def test_hub_footer_links_to_updates():
    assert 'href="/updates/"' in (ROOT / "index.html").read_text()
