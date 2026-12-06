// Review mode (review.js): off for visitors, on with ?edit; queue notes on words or blocks; file one GitHub issue.
const { test, expect } = require("@playwright/test");

// A stand-in crate page, served by the test (never published): ids like the crate guide's, and a loader like
// the one each crate's build_site.py writes, pointing at this repo's review.js.
const FIXTURE = `<!doctype html><html><head><title>Fixture crate guide</title></head><body>
<h1>Fixture crate</h1>
<section id="boxes"><h2>Box by box</h2>
  <details class="box" id="box-3" open><summary>Box 3</summary>
    <p class="words">Order the antenna two weeks early. The antenna is the long part.</p>
    <p class="other">A second paragraph to pick as a block.</p>
  </details>
</section>
<p class="plain">No id up here, so the page's own source applies.</p>
<script>window.keys = 0; document.addEventListener("keydown", () => window.keys++);</script>
<script>(function(){try{var q=new URLSearchParams(location.search),k="oc-review";if(q.has("edit")){if(/^(off|0|false|no)$/i.test(q.get("edit")))localStorage.removeItem(k);else localStorage.setItem(k,"1")}if(localStorage.getItem(k)!=="1")return;var c={"src":"/review.js","repo":"opencrates/skywave","kit":"kit/parts.yaml; page words in site/templates/crate.html","ids":"[[\\"^box-(\\\\\\\\d+)$\\",\\"kit/parts.yaml, box $1 (mission $01)\\"]]"},s=document.createElement("script");s.src=c.src;s.dataset.ocReview="";s.dataset.repo=c.repo;s.dataset.kit=c.kit;s.dataset.kitIds=c.ids;document.head.appendChild(s)}catch(e){}})()</script>
</body></html>`;

test.beforeEach(async ({ page }, info) => {
  await page.context().route(url => !["localhost", "127.0.0.1"].includes(url.hostname), route => route.abort());
  await page.context().route("**/fixture.html*", route => route.fulfill({ contentType: "text/html", body: FIXTURE }));
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  info.pageErrors = errors;
  // record what "File on GitHub" opens instead of opening it
  await page.addInitScript(() => { window.opened = []; window.open = url => { window.opened.push(url); return window.blockPopups ? null : {}; }; });
});
test.afterEach(async ({}, info) => { expect(info.pageErrors, "no script errors").toEqual([]); });

const panel = page => page.locator("oc-review .panel");
const notes = page => page.evaluate(() => JSON.parse(localStorage.getItem("oc-review-notes") || "[]"));

// Select words the way a script (or Shift+arrows) does: review.js follows the selection, not the mouse.
async function selectText(page, selector, text) {
  await page.evaluate(([sel, t]) => {
    const node = document.querySelector(sel).firstChild, at = node.data.indexOf(t), r = document.createRange();
    r.setStart(node, at); r.setEnd(node, at + t.length);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  }, [selector, text]);
  await expect(page.getByRole("button", { name: "Add note" })).toBeVisible();
}

test("visitors never load review mode, on the hub or a crate page", async ({ page }) => {
  const asked = [];
  page.on("request", r => { if (r.url().includes("review.js")) asked.push(r.url()); });
  for (const path of ["/", "/fixture.html"]) {
    await page.goto(path);
    await page.waitForLoadState("load");
    await expect(page.locator("oc-review")).toHaveCount(0);
  }
  expect(asked).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("oc-review"))).toBeNull();
});

test("?edit turns review mode on for this browser until ?edit=off or Exit", async ({ page }) => {
  await page.goto("/?edit");
  await expect(panel(page)).toBeVisible();
  await page.goto("/");                                   // stays on across pages
  await expect(panel(page)).toBeVisible();
  await page.goto("/?edit=off");
  await expect(page.locator("oc-review")).toHaveCount(0);
  await page.goto("/fixture.html?edit");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page.locator("oc-review")).toHaveCount(0);
  expect(page.url()).not.toContain("edit");
  await page.goto("/fixture.html");
  await expect(page.locator("oc-review")).toHaveCount(0);
});

test("select words, add a note: it keeps the quote, its context, the element and the kit source", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await selectText(page, ".words", "The antenna");
  await page.getByRole("button", { name: "Add note" }).click();
  const box = page.getByPlaceholder(/What should change/);
  await expect(box).toBeFocused();
  await box.fill("Say which antenna");
  expect(await page.evaluate(() => window.keys)).toBe(0);  // typing here never reaches the page's shortcuts
  await box.press("Meta+Enter");
  const [n] = await notes(page);
  expect(n).toMatchObject({
    repo: "opencrates/skywave", kind: "text", quote: "The antenna", note: "Say which antenna",
    kit: "kit/parts.yaml, box 3 (mission 03)", anchor: "box-3", heading: "Box by box", selector: "#box-3 > p:nth-of-type(1)",
  });
  expect(n.prefix).toContain("two weeks early.");
  expect(n.suffix).toMatch(/^is the long part/);
  expect(n.url).toMatch(/\/fixture\.html$/);
  await expect(panel(page)).toContainText("1 queued");
  // the mark sits on the second "antenna" phrase (the one selected), not the first
  const mark = page.locator("oc-review .mark").first(), words = await page.locator(".words").boundingBox();
  await expect(mark).toBeVisible();
  const mb = await mark.boundingBox();
  expect(mb.x).toBeGreaterThan(words.x + 40);
});

test("pick a whole block, or Alt-click one; the page's own source applies outside any id", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.getByRole("button", { name: "Pick a block" }).click();
  await page.locator(".other").click();
  await page.getByPlaceholder(/What should change/).fill("Cut this");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.locator(".plain").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("Reword");
  await page.getByRole("button", { name: "Save note" }).click();
  const [a, b] = await notes(page);
  expect(a).toMatchObject({ kind: "block", kit: "kit/parts.yaml, box 3 (mission 03)", quote: "A second paragraph to pick as a block." });
  expect(b).toMatchObject({ kind: "block", kit: "kit/parts.yaml; page words in site/templates/crate.html", selector: "body > p" });
  await expect(page.locator("oc-review .mark.block")).toHaveCount(2);
});

test("an empty note isn't saved, Esc cancels, and notes can be deleted", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(panel(page)).toContainText("Write what should change first.");
  await page.getByPlaceholder(/What should change/).press("Escape");
  expect(await notes(page)).toEqual([]);
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("x");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("button", { name: "Delete note 1" }).click();
  expect(await notes(page)).toEqual([]);
  await expect(page.getByRole("button", { name: "File on GitHub" })).toBeDisabled();
});

test("File on GitHub opens one labeled issue in the private inbox for this repo's notes; other repos' notes wait", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => localStorage.setItem("oc-review-notes", JSON.stringify([
    { id: "z", repo: "opencrates/patch", url: "https://opencrates.org/patch/", note: "elsewhere", quote: "q", selector: "body", kind: "block" }])));
  await page.reload();
  await selectText(page, ".words", "two weeks");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder(/What should change/).fill("Three weeks, & say why");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(panel(page)).toContainText("1 queued");      // the Patch note isn't listed here
  const queued = await notes(page);
  await page.getByRole("button", { name: "File on GitHub" }).click();
  const [url] = await page.evaluate(() => window.opened);
  const u = new URL(url);
  expect(u.origin + u.pathname).toBe("https://github.com/opencrates/site-review/issues/new");   // private, not the public repo
  expect(u.searchParams.get("labels")).toBe("site-review,skywave");
  expect(u.searchParams.get("title")).toBe("Skywave: 1 note on /fixture.html");
  const body = u.searchParams.get("body");
  expect(body).toContain("<!-- opencrates-site-review v1 -->");
  expect(body).toContain("for **opencrates/skywave**");
  expect(body).toContain("never in the generated `site/dist`");
  expect(body).toContain("don't reference it from public commits");
  expect(body).toContain("Three weeks, & say why");
  expect(body).toContain("**two weeks**");
  expect(body).toContain("- Source: `kit/parts.yaml, box 3 (mission 03)`");
  expect(body).toMatch(/- Page: http:\/\/localhost:\d+\/fixture\.html#box-3/);
  expect(body).toContain("- Element: `#box-3 > p:nth-of-type(1)`");
  // filing empties this repo's queue (the Patch note waits), and Undo brings the notes back
  expect((await notes(page)).map(n => n.repo)).toEqual(["opencrates/patch"]);
  await expect(panel(page)).toContainText("cleared them here");
  await expect(page.locator("oc-review .mark")).toHaveCount(0);
  await page.reload();                                       // a reload before Undo loses nothing
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await notes(page)).toEqual(queued);
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
  // Clear removes only this repo's notes
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Clear" }).click();
  expect((await notes(page)).map(n => n.repo)).toEqual(["opencrates/patch"]);
});

test("too many notes for one link go on the clipboard instead", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: "n" + i, repo: "opencrates/skywave", url: location.origin + "/fixture.html",
      kind: "block", quote: "x".repeat(150), note: "Note " + i + " " + "y".repeat(120), selector: "body > p", kit: "kit/parts.yaml" }));
    localStorage.setItem("oc-review-notes", JSON.stringify(many));
  });
  await page.reload();
  await page.getByRole("button", { name: "File on GitHub" }).click();
  await expect(panel(page)).toContainText("on your clipboard");
  const [url] = await page.evaluate(() => window.opened);
  expect(url.length).toBeLessThan(7800);
  expect(new URL(url).searchParams.get("body")).toContain("Paste the review notes here");
  expect(new URL(url).pathname).toBe("/opencrates/site-review/issues/new");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("Note 39");
  expect(await notes(page)).toEqual([]);                    // on the clipboard, so the queue is cleared
});

test("the hub page itself can be reviewed, with notes pointing at index.html", async ({ page }) => {
  await page.goto("/?edit");
  await page.locator("h1").first().click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("Shorter");
  await page.getByRole("button", { name: "Save note" }).click();
  const [n] = await notes(page);
  expect(n).toMatchObject({ repo: "opencrates/opencrates.github.io", kit: "index.html", kind: "block" });
  await page.getByRole("button", { name: "File on GitHub" }).click();
  const u = new URL((await page.evaluate(() => window.opened))[0]);
  expect(u.pathname).toBe("/opencrates/site-review/issues/new");
  expect(u.searchParams.get("labels")).toBe("site-review,hub");
  expect(u.searchParams.get("title")).toMatch(/^Hub: 1 note on \/$/);
});

test("Exit takes every handler away: Alt-click and links work normally again", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => { window.hits = 0; document.querySelector(".plain").onclick = () => window.hits++; });
  await page.getByRole("button", { name: "Exit" }).click();
  await page.locator(".plain").click({ modifiers: ["Alt"] });
  expect(await page.evaluate(() => window.hits)).toBe(1);
  await page.evaluate(() => getSelection().selectAllChildren(document.querySelector(".words")));
  await page.waitForTimeout(250);
  await expect(page.locator("oc-review")).toHaveCount(0);
});

test("?edit=0 and ?edit=false turn it off too, and Exit in one tab closes the other", async ({ page, context }) => {
  for (const v of ["0", "false"]) {
    await page.goto("/fixture.html?edit");
    await expect(panel(page)).toBeVisible();
    await page.goto(`/fixture.html?edit=${v}`);
    await expect(page.locator("oc-review")).toHaveCount(0);
  }
  await page.goto("/fixture.html?edit");
  const other = await context.newPage();
  await other.goto("/fixture.html");
  await expect(panel(other)).toBeVisible();
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(other.locator("oc-review")).toHaveCount(0);
  // but a tab with a note half written keeps it, and says so
  await page.goto("/fixture.html?edit"); await other.goto("/fixture.html");
  await other.locator(".plain").click({ modifiers: ["Alt"] });
  await other.getByPlaceholder(/What should change/).fill("half a thought");
  await page.getByRole("button", { name: "Exit" }).click();
  await expect(panel(other)).toContainText("turned off in another tab");
  await expect(other.getByPlaceholder(/What should change/)).toHaveValue("half a thought");
});

test("notes saved on /index.html still show their marks there", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => localStorage.setItem("oc-review-notes", JSON.stringify([{ id: "a", repo: "opencrates/opencrates.github.io",
    url: location.origin + "/index.html", kind: "block", quote: "q", note: "n", selector: "h1" }])));
  await page.goto("/index.html");
  await expect(page.locator("oc-review .mark.block")).toHaveCount(1);
});

test("marks stay on their words when the body is positioned, the page scrolls, or a box closes", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.addStyleTag({ content: "body{position:relative;margin:30px;padding:900px 0 2000px}" });
  await page.locator(".words").scrollIntoViewIfNeeded();
  await selectText(page, ".words", "two weeks");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder(/What should change/).fill("x");
  await page.getByRole("button", { name: "Save note" }).click();
  const where = () => page.evaluate(() => {
    const m = document.querySelector("oc-review").shadowRoot.querySelector(".mark").getBoundingClientRect();
    const node = document.querySelector(".words").firstChild, r = document.createRange(), at = node.data.indexOf("two weeks");
    r.setStart(node, at); r.setEnd(node, at + 9); const w = r.getBoundingClientRect();
    return { dx: Math.abs(m.left - w.left), dy: Math.abs(m.top - w.top) };
  });
  let d = await where(); expect(d.dx).toBeLessThan(2); expect(d.dy).toBeLessThan(2);
  const before = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  await expect.poll(async () => (await where()).dy).toBeLessThan(2);
  // the page's own script hides the words (like closing a dialog): the mark goes with them
  await page.evaluate(() => { document.querySelector(".words").hidden = true; });
  await expect(page.locator("oc-review .mark")).toHaveCount(0);
  await page.evaluate(() => { document.querySelector(".words").hidden = false; });
  await expect(page.locator("oc-review .mark")).toHaveCount(1);
  // close the box: its words are hidden, so the mark goes away instead of floating over other content
  await page.locator("#box-3 > summary").click();
  await expect(page.locator("oc-review .mark")).toHaveCount(0);
  await page.locator("#box-3 > summary").click();
  await expect(page.locator("oc-review .mark")).toHaveCount(1);
});

test("a quote across two blocks is kept as the page's own text and found again", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => {
    const a = document.querySelector(".words").firstChild, b = document.querySelector(".other").firstChild, r = document.createRange();
    r.setStart(a, a.data.indexOf("long part")); r.setEnd(b, 8);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder(/What should change/).fill("x");
  await page.getByRole("button", { name: "Save note" }).click();
  const [n] = await notes(page);
  expect(n.quote).toBe("long part. A second");
  expect(n.selector).toBe("#box-3");
  await expect(page.locator("oc-review .mark:not(.block)")).not.toHaveCount(0);
});

test("starting a new note asks before dropping the one being written", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("half a thought");
  page.once("dialog", d => d.dismiss());
  await page.locator(".plain").click({ modifiers: ["Alt"] });
  await expect(page.getByPlaceholder(/What should change/)).toHaveValue("half a thought");
});

test("when the clipboard is blocked, the notes show in a box to copy by hand", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }); });
  await page.goto("/fixture.html?edit");
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("Cut this 😀");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(panel(page)).toContainText("clipboard is blocked");
  await expect(page.getByLabel("Notes as Markdown")).toHaveValue(/Cut this 😀/);
});

test("/ and /index.html are the same page, and emoji at a context edge stay whole", async ({ page }) => {
  await page.goto("/index.html?edit");
  await page.evaluate(() => {
    const p = document.createElement("p"); p.className = "emo"; p.textContent = "😀" + "a".repeat(39) + "PICK" + "b".repeat(39) + "😀";
    document.querySelector("main, body").prepend(p);
  });
  await selectText(page, ".emo", "PICK");
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder(/What should change/).fill("x");
  await page.getByRole("button", { name: "Save note" }).click();
  const [n] = await notes(page);
  expect(n.url).toMatch(/\/$/);
  expect(n.prefix).toBe("😀" + "a".repeat(39));      // 40 whole characters, never half an emoji
  expect(() => encodeURIComponent(n.prefix + n.suffix)).not.toThrow();
  await page.getByRole("button", { name: "File on GitHub" }).click();
  expect(await page.evaluate(() => window.opened.length)).toBe(1);
});

test("too many notes and a blocked clipboard: the notes stay queued", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }); });
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: "n" + i, repo: "opencrates/skywave", url: location.origin + "/fixture.html",
      kind: "block", quote: "x".repeat(150), note: "Note " + i + " " + "y".repeat(120), selector: "body > p", kit: "kit/parts.yaml" }));
    localStorage.setItem("oc-review-notes", JSON.stringify(many));
  });
  await page.reload();
  await page.getByRole("button", { name: "File on GitHub" }).click();
  await expect(panel(page)).toContainText("clipboard is blocked");
  expect(await notes(page)).toHaveLength(40);
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("Undo puts back exactly the notes that were filed", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("Cut this");
  await page.getByRole("button", { name: "Save note" }).click();
  const before = await notes(page);
  await page.getByRole("button", { name: "File on GitHub" }).click();
  expect(await notes(page)).toEqual([]);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await notes(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("a blocked GitHub tab leaves the notes queued", async ({ page }) => {
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => { window.blockPopups = true; });
  await page.locator(".other").click({ modifiers: ["Alt"] });
  await page.getByPlaceholder(/What should change/).fill("Cut this");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("button", { name: "File on GitHub" }).click();
  await expect(panel(page)).toContainText("blocked the GitHub tab");
  expect(await notes(page)).toHaveLength(1);
});

test("too many notes and a blocked GitHub tab: the notes stay queued even when copied", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await page.goto("/fixture.html?edit");
  await page.evaluate(() => {
    window.blockPopups = true;
    const many = Array.from({ length: 40 }, (_, i) => ({ id: "n" + i, repo: "opencrates/skywave", url: location.origin + "/fixture.html",
      kind: "block", quote: "x".repeat(150), note: "Note " + i + " " + "y".repeat(120), selector: "body > p", kit: "kit/parts.yaml" }));
    localStorage.setItem("oc-review-notes", JSON.stringify(many));
  });
  await page.reload();
  await page.evaluate(() => { window.blockPopups = true; });
  await page.getByRole("button", { name: "File on GitHub" }).click();
  await expect(panel(page)).toContainText("blocked the GitHub tab");
  expect(await notes(page)).toHaveLength(40);
});
