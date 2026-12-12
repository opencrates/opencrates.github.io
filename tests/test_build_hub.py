"""tools/build_hub.py: the hub's crate cards come from each crate's crate.json, and never go blank."""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hub  # noqa: E402

SKYWAVE = {"name": "Skywave", "category": "Radio", "pitch": "A home radio station.", "ages": "12+", "status": "live",
           "status_line": "Mission 1 ready to try", "year_cost": 1652.29, "first_cost": 300.24, "facts": ["US stores"], "unit": {"name": "Mission"},
           "accent": "#B83E0C", "site": "https://opencrates.org/skywave/", "repo": "https://github.com/opencrates/skywave"}
LAYERUP = {"name": "LayerUp", "category": "3D printing", "pitch": "Build a printer.", "ages": "10+ with a grown-up",
           "status": "idea", "status_line": "Early idea: parts researched, not built yet", "year_cost": 2290.23,
           "first_cost": 750.4, "facts": ["mostly the printer"], "accent": "#6B4FA0", "site": None,
           "repo": "https://github.com/opencrates/layerup"}
PAGE = "<style>:root { --hub-crate-skywave: #B83E0C; }</style><div>\n    " + build_hub.START + "\n    " + build_hub.END + "\n</div>"


def cards(tmp_path, **by_slug):
    out = []
    for slug, card in by_slug.items():
        d = tmp_path / slug
        d.mkdir(exist_ok=True)
        if card is not None:
            (d / "crate.json").write_text(json.dumps(card))
        out.append({"slug": slug, "url": d.as_uri() + "/"})
    return out


def test_costs_are_about():
    assert [build_hub.about(n) for n in (386.89, 300.24, 999.4, 1652.29, 2290.23, 1024)] == \
        ["$387", "$300", "$999", "$1,650", "$2,300", "$1,000"]


def test_a_live_crate_card(tmp_path):
    out = build_hub.build(PAGE, cards(tmp_path, skywave=SKYWAVE))
    assert 'style="--c: var(--hub-crate-skywave)"' in out                       # the hub's own color, which has a dark twin
    assert '<span class="facts">Ages 12+ · about $1,650 a year in parts (Mission 1 about $300) · US stores</span>' in out
    assert '<span class="status"><span class="dot"></span>Mission 1 ready to try</span>' in out
    assert '<a class="go" href="/skywave/">Open Skywave</a>' in out


@pytest.mark.parametrize("unit, word", [({"name": "Mission"}, "Mission"), ({"name": "Box"}, "Box"), ({"name": "Build"}, "Build"),
                                        (None, "Box"), ({}, "Box"), ({"name": "  "}, "Box"), ("Mission", "Box")])
def test_the_first_unit_cost_uses_the_crates_own_unit_word(tmp_path, unit, word):
    out = build_hub.build(PAGE, cards(tmp_path, skywave={**SKYWAVE, "unit": unit}))
    assert f"({word} 1 about $300)" in out


def test_the_unit_word_is_escaped(tmp_path):
    out = build_hub.build(PAGE, cards(tmp_path, skywave={**SKYWAVE, "unit": {"name": "<b>"}}))
    assert "(&lt;b&gt; 1 about $300)" in out


def test_an_idea_links_to_its_plan_and_mostly_qualifies_the_cost(tmp_path):
    out = build_hub.build(PAGE, cards(tmp_path, layerup=LAYERUP))
    assert '<a class="go" href="https://github.com/opencrates/layerup">See the plan</a>' in out
    assert '<span class="facts">Ages 10+ with a grown-up · about $2,300 a year in parts, mostly the printer</span>' in out
    assert '<span class="dot later"></span>' in out and "1 about" not in out
    assert 'style="--c: #6B4FA0"' in out                              # no --layerup in this page's css: use the accent


def test_an_in_design_crate_with_a_site_opens_it_but_is_still_not_live(tmp_path):
    card = {**LAYERUP, "status": "in-design", "site": "https://opencrates.org/layerup/"}
    out = build_hub.build(PAGE, cards(tmp_path, layerup=card))
    assert '<a class="go" href="/layerup/">Open LayerUp</a>' in out
    assert '<span class="dot later"></span>' in out and '<span class="dot"></span>' not in out
    assert '<span class="facts">Ages 10+ with a grown-up · about $2,300 a year in parts, mostly the printer</span>' in out
    assert "Early idea: parts researched, not built yet" in out and "1 about" not in out


def test_text_is_escaped_but_apostrophes_stay_readable(tmp_path):
    out = build_hub.build(PAGE, cards(tmp_path, skywave={**SKYWAVE, "pitch": "<b>Hi</b> & SparkFun's"}))
    assert "&lt;b&gt;Hi&lt;/b&gt; &amp; SparkFun's" in out


def test_a_crate_that_cant_be_fetched_keeps_its_existing_card(tmp_path):
    first = build_hub.build(PAGE, cards(tmp_path, skywave=SKYWAVE))
    (tmp_path / "skywave" / "crate.json").unlink()                 # the crate's site stopped serving its card
    second = build_hub.build(first, cards(tmp_path, skywave=None))
    assert second == first and "Open Skywave" in second


def test_a_broken_card_is_not_a_card(tmp_path):
    first = build_hub.build(PAGE, cards(tmp_path, skywave=SKYWAVE))
    for bad in ("not json", "[]", '{"name": "x"}'):
        d = tmp_path / "bad"
        d.mkdir(exist_ok=True)
        (d / "crate.json").write_text(bad)
        assert build_hub.build(first, [{"slug": "skywave", "url": d.as_uri() + "/"}]) == first


def test_running_twice_changes_nothing(tmp_path):
    c = cards(tmp_path, skywave=SKYWAVE, layerup=LAYERUP)
    once = build_hub.build(PAGE, c)
    assert build_hub.build(once, c) == once


def test_a_card_without_a_hub_color_keeps_its_slug_for_the_fallback(tmp_path):
    orbit = {**LAYERUP, "name": "Orbit", "accent": "#336699", "repo": "https://github.com/opencrates/orbit"}
    first = build_hub.build(PAGE, cards(tmp_path, orbit=orbit))
    assert 'data-crate="orbit"' in first
    (tmp_path / "orbit" / "crate.json").unlink()
    assert build_hub.build(first, cards(tmp_path, orbit=None)) == first


@pytest.mark.parametrize("change", [
    {"category": None}, {"year_cost": "12"}, {"facts": "x"}, {"accent": '#369" hidden="hidden'},
    {"site": "javascript:void(0)"}, {"site": "https://opencrates.org//example.org/kit"}, {"repo": "javascript:alert(1)"},
    {"name": ""}, {"status_line": None},
])
def test_an_incomplete_or_unsafe_card_is_never_rendered(tmp_path, change):
    first = build_hub.build(PAGE, cards(tmp_path, skywave=SKYWAVE))
    bad = {**SKYWAVE, **change}
    (tmp_path / "skywave" / "crate.json").write_text(json.dumps(bad))
    assert build_hub.build(first, cards(tmp_path, skywave=bad)) == first


def test_the_real_hub_has_its_markers_and_every_listed_crate():
    import yaml
    html = (ROOT / "index.html").read_text()
    assert html.count(build_hub.START) == 1 and html.count(build_hub.END) == 1
    listed = [c["slug"] for c in yaml.safe_load((ROOT / "crates.yaml").read_text())]
    assert set(build_hub.articles(html)) <= set(listed)           # a crate added to the list gets its card on first build
    assert "A starter template is coming" not in html and "github.com/opencrates/format" in html
