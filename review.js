/* Open Crates review mode: queue revision notes on any opencrates.org page, then file them as one GitHub issue.
 *
 * Normal visitors never load this. A tiny loader in each page adds this script only after someone opens a page
 * with ?edit (which turns review mode on for this browser until ?edit=off or "Exit"). See README "Review mode".
 *
 * The loader's <script> tag carries:
 *   data-repo      the GitHub repo that owns the page, like "opencrates/skywave"
 *   data-kit       where this page's words come from, like "kit/parts.yaml"
 *   data-kit-ids   optional JSON [[id regex, hint], ...]: the nearest ancestor id that matches names a finer source,
 *                  like [["^box-(\\d+)$", "kit/parts.yaml, box $1"]]
 *
 * Select words and press "Add note", or press "Pick a block" (or Alt-click) to note a whole block. Notes wait in
 * this browser (localStorage) across pages; "File on GitHub" opens one prefilled issue per page repo in the
 * private opencrates/site-review repo (so early nitpicks stay out of public view), labeled site-review and the
 * crate's name. Nothing is sent anywhere until you submit that issue yourself. MIT License. */
(function () {
  "use strict";
  if (window.__ocReview) return;
  var me = document.currentScript || document.querySelector("script[data-oc-review]");
  var cfg = {
    repo: (me && me.dataset.repo) || "opencrates/opencrates.github.io",
    kit: (me && me.dataset.kit) || "",
    ids: [],
  };
  try { cfg.ids = JSON.parse((me && me.dataset.kitIds) || "[]"); } catch (e) { cfg.ids = []; }

  var FLAG = "oc-review", STORE = "oc-review-notes", FILED = "oc-review-filed", LABEL = "site-review", MAX_URL = 7800;
  var INBOX = "opencrates/site-review";       // private: only the org's members see the notes
  var api = {};
  window.__ocReview = api;

  // ---------- pure helpers (exposed on window.__ocReview for tests) ----------

  function load() {
    try { var v = JSON.parse(localStorage.getItem(STORE) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function save(notes) { localStorage.setItem(STORE, JSON.stringify(notes)); }
  function squash(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function chars(s) { return Array.from(String(s || "")); }
  function clip(s, n) { var c = chars(squash(s)); return c.length > n ? c.slice(0, n - 1).join("") + "…" : c.join(""); }
  function normUrl(href) {
    var u = new URL(href); u.searchParams.delete("edit"); u.hash = "";
    u.pathname = u.pathname.replace(/\/index\.html$/, "/"); return u.toString();
  }
  function pageUrl() { return normUrl(location.href); }

  // A CSS selector that finds this element again: anchored on the nearest unique id, else a path from <body>.
  function cssPath(el) {
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id && document.querySelectorAll("#" + CSS.escape(el.id)).length === 1) {
        parts.unshift("#" + CSS.escape(el.id));
        return parts.join(" > ");
      }
      var tag = el.tagName.toLowerCase(), sib = el, n = 1, same = 0;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) n++;
      for (sib = el.parentElement && el.parentElement.firstElementChild; sib; sib = sib.nextElementSibling)
        if (sib.tagName === el.tagName) same++;
      parts.unshift(same > 1 ? tag + ":nth-of-type(" + n + ")" : tag);
      el = el.parentElement;
    }
    parts.unshift("body");
    return parts.join(" > ");
  }

  // Where to fix it: the finest kit hint from an ancestor's id, else the page's own source.
  function kitHint(el) {
    for (var a = el; a && a.nodeType === 1; a = a.parentElement) {
      if (!a.id) continue;
      for (var i = 0; i < cfg.ids.length; i++) {
        var m;
        try { m = a.id.match(new RegExp(cfg.ids[i][0])); } catch (e) { m = null; }
        if (m) return cfg.ids[i][1].replace(/\$(0?)(\d)/g, function (_, z, d) {
          var v = m[+d] || ""; return z && /^\d$/.test(v) ? "0" + v : v;
        });
      }
    }
    return cfg.kit;
  }

  // The nearest heading at or before the element, so a reader knows which part of the page it is.
  function nearHeading(el) {
    var hs = document.querySelectorAll("h1,h2,h3,h4"), best = null;
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      if (h === el || h.contains(el) || (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) best = h;
    }
    return best ? clip(best.textContent, 80) : "";
  }

  function anchorFor(el) {
    for (var a = el; a && a.nodeType === 1; a = a.parentElement) if (a.id) return a.id;
    return "";
  }

  // Up to 40 characters of context on each side of a selection, so the quote can be found again if it repeats.
  function context(range) {
    var block = range.commonAncestorContainer;
    if (block.nodeType !== 1) block = block.parentElement;
    var pre = document.createRange(), post = document.createRange();
    pre.selectNodeContents(block); pre.setEnd(range.startContainer, range.startOffset);
    post.selectNodeContents(block); post.setStart(range.endContainer, range.endOffset);
    var p = squash(pre.toString()), s = squash(post.toString());
    return { prefix: chars(p).slice(-40).join(""), suffix: chars(s).slice(0, 40).join("") };
  }

  function makeNote(target, text) {
    var el = target.el, n = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      repo: cfg.repo, url: pageUrl(), title: clip(document.title, 90), heading: nearHeading(el),
      anchor: anchorFor(el), selector: cssPath(el), kit: kitHint(el), kind: target.kind,
      quote: target.kind === "text" ? squash(target.quote) : clip(el.innerText || el.textContent, 160),
      prefix: target.prefix || "", suffix: target.suffix || "", note: String(text).trim(), at: new Date().toISOString(),
    };
    return n;
  }

  function quoteBlock(n) {
    var q = n.kind === "text"
      ? (n.prefix ? "…" + n.prefix + " " : "") + "**" + n.quote + "**" + (n.suffix ? " " + n.suffix + "…" : "")
      : n.quote;
    return "> " + q.replace(/\n/g, "\n> ");
  }

  // A short name for the page's repo, used as a label and in the title: skywave, patch, layerup, hub.
  function shortName(repo) { var n = String(repo).split("/").pop(); return n === "opencrates.github.io" ? "hub" : n; }

  function issueTitle(notes) {
    var pages = [];
    notes.forEach(function (n) { var p = new URL(n.url).pathname; if (pages.indexOf(p) < 0) pages.push(p); });
    var who = shortName(notes[0].repo);
    return who.charAt(0).toUpperCase() + who.slice(1) + ": " + notes.length + " note" + (notes.length === 1 ? "" : "s") + " on " +
      (pages.length === 1 ? pages[0] : pages.length + " pages");
  }

  function issueBody(notes) {
    var out = [
      "<!-- opencrates-site-review v1 -->",
      "Revision notes from review mode on opencrates.org, for **" + notes[0].repo + "**. Make each change there, " +
        "in the source named under it (the kit, a template or the build script), never in the generated `site/dist`. " +
        "Then rebuild, run the checks, push, and close this issue with a link to the commit. " +
        "This repo is private: don't reference it from public commits.",
      "",
    ];
    notes.forEach(function (n, i) {
      var link = n.url + (n.anchor ? "#" + n.anchor : "");
      out.push("### " + (i + 1) + ". " + (n.heading || n.title || new URL(n.url).pathname));
      out.push("");
      out.push(n.note || "(no note)");
      out.push("");
      out.push(quoteBlock(n));
      out.push("");
      out.push("- Page: " + link);
      if (n.kit) out.push("- Source: `" + n.kit + "`");
      out.push("- Element: `" + n.selector + "`" + (n.kind === "block" ? " (whole block)" : ""));
      out.push("");
    });
    return out.join("\n");
  }

  function issueUrl(repo, title, body) {
    return "https://github.com/" + INBOX + "/issues/new?labels=" + encodeURIComponent(LABEL + "," + shortName(repo)) +
      "&title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
  }

  // Find the quoted text inside an element again (for the marks): the occurrence whose context matches best.
  function findRange(el, n) {
    if (!el || n.kind !== "text" || !n.quote) return null;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], flat = "", map = [];
    var t;
    while ((t = walker.nextNode())) {
      for (var i = 0; i < t.data.length; i++) {
        var c = /\s/.test(t.data[i]) ? " " : t.data[i];
        if (c === " " && flat.slice(-1) === " ") continue;
        flat += c; map.push([t, i]);
      }
      nodes.push(t);
    }
    var best = -1, bestScore = -1, at = flat.indexOf(n.quote);
    while (at >= 0) {
      var score = (n.prefix && flat.slice(0, at).trim().endsWith(n.prefix.slice(-12)) ? 1 : 0) +
        (n.suffix && flat.slice(at + n.quote.length).trim().startsWith(n.suffix.slice(0, 12)) ? 1 : 0);
      if (score > bestScore) { best = at; bestScore = score; }
      at = flat.indexOf(n.quote, at + 1);
    }
    if (best < 0) return null;
    var s = map[best], e = map[best + n.quote.length - 1], r = document.createRange();
    r.setStart(s[0], s[1]); r.setEnd(e[0], e[1] + 1);
    return r;
  }

  api.cssPath = cssPath; api.kitHint = kitHint; api.issueBody = issueBody; api.issueTitle = issueTitle;
  api.issueUrl = issueUrl; api.INBOX = INBOX; api.findRange = findRange; api.load = load; api.cfg = cfg;

  // ---------- the panel (in a shadow root, so page styles and ours never mix) ----------

  // The host is fixed at the viewport's corner and sits outside <body>, so a positioned or transformed body can't
  // shift it; marks are drawn in viewport coordinates and redrawn whenever the page scrolls or moves.
  var host = document.createElement("oc-review");
  host.setAttribute("style", "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647");
  var root = host.attachShadow({ mode: "open" });
  root.innerHTML = '<style>' +
    ':host{all:initial}*{box-sizing:border-box;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}' +
    '.panel{position:fixed;right:16px;bottom:16px;width:320px;max-height:70vh;display:flex;flex-direction:column;background:#fff;color:#1B2233;border:2px solid #8A4A12;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)}' +
    '.panel.min .body{display:none}' +
    '.head{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#8A4A12;color:#fff;border-radius:9px 9px 0 0;cursor:pointer}' +
    '.head b{flex:1;font-weight:700}.head span{font-size:12px;opacity:.9}' +
    '.body{padding:10px;overflow:auto;display:flex;flex-direction:column;gap:8px}' +
    'button{cursor:pointer;border:1px solid #8A4A12;background:#fff;color:#8A4A12;border-radius:8px;padding:6px 10px;font-weight:600}' +
    'button.go{background:#8A4A12;color:#fff}button:disabled{opacity:.5;cursor:default}' +
    'button.x{border:0;padding:2px 6px;color:#8A1212;background:none}' +
    '.row{display:flex;gap:6px;flex-wrap:wrap}' +
    'textarea{width:100%;min-height:80px;border:1px solid #bbb;border-radius:8px;padding:6px;resize:vertical}' +
    '.q{font-size:12px;color:#525C70;border-left:3px solid #B5651D;padding-left:6px;max-height:60px;overflow:hidden}' +
    'ol{margin:0;padding-left:20px}li{margin:0 0 6px}li .n{display:block}li small{color:#525C70}' +
    '.msg{font-size:12px;color:#1F6F8B}.hint{font-size:12px;color:#525C70}' +
    '.add{position:absolute;transform:translate(-50%,6px)}' +
    'textarea.out{min-height:120px;font:12px/1.3 ui-monospace,monospace}' +
    '.mark{position:absolute;pointer-events:none;background:rgba(255,200,0,.28);border-bottom:2px solid #B5651D}' +
    '.mark.block{background:rgba(255,200,0,.08);outline:2px dashed #B5651D;border:0}' +
    '.badge{position:absolute;pointer-events:none;transform:translate(-50%,-60%);background:#8A4A12;color:#fff;font-size:11px;font-weight:700;border-radius:9px;padding:0 6px}' +
    '.pick{position:absolute;pointer-events:none;outline:2px solid #1F6F8B;background:rgba(31,111,139,.08)}' +
    '</style>' +
    '<div class="marks"></div><div class="pick" hidden></div>' +
    '<button class="add go" hidden>Add note</button>' +
    '<div class="panel" role="dialog" aria-label="Review mode">' +
      '<div class="head"><b>Review mode</b><span class="count"></span></div>' +
      '<div class="body">' +
        '<div class="edit" hidden><div class="q"></div><textarea placeholder="What should change? (Cmd+Enter saves)"></textarea>' +
          '<div class="row"><button class="go save">Save note</button><button class="cancel">Cancel</button></div></div>' +
        '<div class="idle"><p class="hint">Select words and press Add note, or pick a whole block. Notes wait here, across pages, until you file them.</p>' +
          '<div class="row"><button class="pickbtn">Pick a block</button></div></div>' +
        '<ol class="list"></ol>' +
        '<div class="row"><button class="go file">File on GitHub</button><button class="copy">Copy</button><button class="clear">Clear</button><button class="undo" hidden>Undo</button><button class="exit">Exit</button></div>' +
        '<p class="msg" aria-live="polite"></p>' +
        '<textarea class="out" readonly hidden aria-label="Notes as Markdown"></textarea>' +
      '</div>' +
    '</div>';

  var $ = function (s) { return root.querySelector(s); };
  var panel = $(".panel"), addBtn = $(".add"), edit = $(".edit"), idle = $(".idle"), ta = $("textarea");
  var pickBox = $(".pick"), marks = $(".marks"), msg = $(".msg"), out = $(".out");
  var pending = null, picking = false, pickEl = null;

  // Every listener on the page goes through on(), so Exit takes them all away again.
  var off = [];
  function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); off.push(function () { target.removeEventListener(type, fn, opts); }); }

  // keys typed in our panel must not reach the page's own shortcuts; Esc still works here
  ["keydown", "keyup", "keypress"].forEach(function (t) {
    host.addEventListener(t, function (e) {
      e.stopPropagation();
      if (t === "keydown" && e.key === "Escape") { stopPicking(); addBtn.hidden = true; }
    });
  });

  function mine() { return load().filter(function (n) { return n.repo === cfg.repo; }); }
  function here(n) { try { return normUrl(n.url) === pageUrl(); } catch (e) { return false; } }

  function render() {
    var notes = mine(), list = $(".list");
    $(".count").textContent = notes.length ? notes.length + " queued" : "";
    list.innerHTML = "";
    notes.forEach(function (n, i) {
      var li = document.createElement("li"), tx = document.createElement("span"), meta = document.createElement("small");
      var del = document.createElement("button");
      tx.className = "n"; tx.textContent = clip(n.note, 140);
      meta.textContent = (here(n) ? "this page" : new URL(n.url).pathname) + " · “" + clip(n.quote, 50) + "”";
      del.className = "x"; del.textContent = "✕"; del.setAttribute("aria-label", "Delete note " + (i + 1)); del.title = "Delete this note";
      del.addEventListener("click", function () { save(load().filter(function (m) { return m.id !== n.id; })); render(); });
      li.append(tx, meta, del); list.appendChild(li);
    });
    ["file", "copy", "clear"].forEach(function (c) { $("." + c).disabled = !notes.length; });
    $(".undo").hidden = !lastFiled().some(function (n) { return n.repo === cfg.repo; });
    drawMarks();
  }

  function shown(el) {
    return !el || !el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
  }
  function place(d, r) { d.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px"; }

  function drawMarks() {
    marks.innerHTML = "";
    mine().forEach(function (n, i) {
      if (!here(n)) return;
      var el = null;
      try { el = document.querySelector(n.selector); } catch (e) { el = null; }
      if (!el) return;
      var r = findRange(el, n);
      if (!shown(r ? r.startContainer.parentElement : el)) return;   // in a closed box or hidden now: no mark
      if (n.kind === "text" && !r) return;     // the words aren't there now (the page changed what it shows): no mark
      var rects = (r ? Array.prototype.slice.call(r.getClientRects()) : [el.getBoundingClientRect()])
        .filter(function (rc) { return rc.width > 0 && rc.height > 0; });   // hidden now (a closed box): no mark
      rects.forEach(function (rc) { var d = document.createElement("div"); d.className = r ? "mark" : "mark block"; place(d, rc); marks.appendChild(d); });
      if (!rects.length) return;
      var b = document.createElement("div");
      b.className = "badge"; b.textContent = i + 1; b.style.cssText = "left:" + rects[0].left + "px;top:" + rects[0].top + "px";
      marks.appendChild(b);
    });
  }

  function say(t) { msg.textContent = t; }

  function openEditor(target) {
    if (pending && ta.value.trim() && !confirm("Drop the note you're writing and start a new one?")) return;
    pending = target; addBtn.hidden = true; stopPicking();
    $(".q").textContent = target.kind === "text" ? "“" + clip(target.quote, 200) + "”" : "Block: " + clip(target.el.innerText || target.el.textContent, 160);
    edit.hidden = false; idle.hidden = true; panel.classList.remove("min"); ta.value = ""; ta.focus(); say("");
  }
  function closeEditor() { pending = null; edit.hidden = true; idle.hidden = false; }

  function commit() {
    if (!pending) return;
    if (!ta.value.trim()) { say("Write what should change first."); ta.focus(); return; }
    var notes = load(); notes.push(makeNote(pending, ta.value)); save(notes); localStorage.removeItem(FILED);
    closeEditor(); var s = getSelection(); if (s) s.removeAllRanges(); render(); say("Saved. It waits here until you file it.");
  }

  // The quote and its context both come from the range's raw text, the same text findRange searches later.
  function selectionTarget() {
    var s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    var r = s.getRangeAt(0), quote = squash(r.toString());
    if (!quote || host.contains(r.commonAncestorContainer) || r.commonAncestorContainer === root) return null;
    var el = r.commonAncestorContainer; if (el.nodeType !== 1) el = el.parentElement;
    if (!el || !document.body.contains(el)) return null;
    var c = context(r);
    return { kind: "text", el: el, quote: quote, prefix: c.prefix, suffix: c.suffix, range: r };
  }

  function fromPage(e) { return e.composedPath && e.composedPath().indexOf(host) < 0; }

  // Add note follows the selection, however it was made (mouse, Shift+arrows, double-click).
  var selTimer = 0;
  function showAdd() {
    if (picking) return;
    var t = selectionTarget();
    if (!t) { if (!addBtn.matches(":focus")) addBtn.hidden = true; return; }
    var rs = t.range.getClientRects(), last = rs[rs.length - 1] || t.range.getBoundingClientRect();
    addBtn.style.left = last.right + "px"; addBtn.style.top = last.bottom + "px";
    addBtn.hidden = false; addBtn._t = t;
  }
  on(document, "selectionchange", function () { clearTimeout(selTimer); selTimer = setTimeout(showAdd, 120); });
  addBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });   // keep the selection
  addBtn.addEventListener("click", function () { if (addBtn._t) openEditor(addBtn._t); });

  // pick a whole block: hover outlines it, click (or Alt-click any time) takes it, Esc stops
  function blockOf(el) {
    while (el && el !== document.body && getComputedStyle(el).display.indexOf("inline") === 0) el = el.parentElement;
    return el && el !== document.body && el !== document.documentElement ? el : null;
  }
  function stopPicking() { picking = false; pickBox.hidden = true; pickEl = null; $(".pickbtn").textContent = "Pick a block"; }
  $(".pickbtn").addEventListener("click", function () {
    if (picking) { stopPicking(); return; }
    picking = true; addBtn.hidden = true; $(".pickbtn").textContent = "Stop picking"; say("Click a block on the page. Esc stops.");
  });
  on(document, "mousemove", function (e) {
    if (!picking || !fromPage(e)) return;
    var el = blockOf(e.target); if (!el) return;
    pickEl = el; place(pickBox, el.getBoundingClientRect()); pickBox.hidden = false;
  }, true);
  on(document, "click", function (e) {
    if (!fromPage(e) || !(picking || e.altKey)) return;
    var el = blockOf(e.target); if (!el) return;
    e.preventDefault(); e.stopPropagation();
    openEditor({ kind: "block", el: el });
  }, true);
  on(document, "keydown", function (e) { if (e.key === "Escape") { stopPicking(); addBtn.hidden = true; } });

  ta.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); commit(); }
    if (e.key === "Escape") closeEditor();
  });
  $(".save").addEventListener("click", commit);
  $(".cancel").addEventListener("click", closeEditor);
  $(".head").addEventListener("click", function () { panel.classList.toggle("min"); });

  // Copy to the clipboard; if the browser refuses, show the text to copy by hand. Resolves true when copied.
  function copy(text) {
    out.hidden = true;
    var shown = function () { out.value = text; out.hidden = false; out.focus(); out.select(); return false; };
    if (!navigator.clipboard || !navigator.clipboard.writeText) return Promise.resolve(shown());
    return navigator.clipboard.writeText(text).then(function () { return true; }, shown);
  }
  $(".file").addEventListener("click", function () {
    var notes = mine(); if (!notes.length) return;
    var title = issueTitle(notes), body = issueBody(notes), url = issueUrl(cfg.repo, title, body);
    if (url.length <= MAX_URL) {
      out.hidden = true;
      if (!openTab(url)) { say("The browser blocked the GitHub tab, so your notes are still here. Allow pop-ups for this site and try again."); return; }
      filed(notes, "Opened a new issue on GitHub with these notes, and cleared them here. Submit it there.");
      return;
    }
    // too long for one link: the notes go on the clipboard (or in the box below) to paste into the issue
    // start the clipboard write while this page still has focus, then open the issue while the click still counts
    var copied = copy(body);
    var opened = openTab(issueUrl(cfg.repo, title, "<!-- opencrates-site-review v1 -->\nPaste the review notes here."));
    copied.then(function (ok) {
      if (!opened) say("The browser blocked the GitHub tab, so your notes are still here" + (ok ? " (and on your clipboard)" : "") + ". Allow pop-ups for this site and try again.");
      else if (ok) filed(notes, "Too many notes for one link: they're on your clipboard, and cleared here. Paste them into the issue.");
      else say("Too many notes for one link, and the clipboard is blocked: copy them from the box below into the issue.");
    });
  });

  // A new tab for GitHub. Without "noopener" in the features, window.open says whether a pop-up blocker stopped it;
  // the new tab still can't reach back into this page.
  function openTab(url) {
    var w = window.open(url, "_blank");
    if (!w) return false;
    try { w.opener = null; } catch (e) { /* already cut off */ }
    return true;
  }

  // Once the notes are on their way to GitHub, the queue empties. Undo puts them back until the next note or filing;
  // the filed notes are kept in this browser too, so a reload before Undo loses nothing.
  function lastFiled() { try { return JSON.parse(localStorage.getItem(FILED) || "[]"); } catch (e) { return []; } }
  function filed(notes, text) {
    var ids = notes.map(function (n) { return n.id; }), now = load();
    var gone = now.filter(function (n) { return ids.indexOf(n.id) >= 0; });     // only notes still queued (another tab may have deleted one)
    if (!gone.length) { render(); say(text); return; }                         // another tab already filed these
    save(now.filter(function (n) { return ids.indexOf(n.id) < 0; }));       // shrink the queue first, so the copy fits
    try { localStorage.setItem(FILED, JSON.stringify(gone)); } catch (e) { /* no room for Undo: the issue has the notes */ }
    render(); say(text);
  }
  $(".undo").addEventListener("click", function () {
    var have = load(), ids = have.map(function (n) { return n.id; });
    var back = lastFiled().filter(function (n) { return ids.indexOf(n.id) < 0; });
    localStorage.removeItem(FILED);                                            // free its room before the queue grows back
    save(have.concat(back)); render(); say("Your notes are back in the queue.");
  });
  $(".copy").addEventListener("click", function () {
    copy(issueTitle(mine()) + "\n\n" + issueBody(mine())).then(function (ok) {
      say(ok ? "Copied as Markdown." : "The clipboard is blocked: copy the notes from the box below.");
    });
  });
  $(".clear").addEventListener("click", function () {
    if (!confirm("Delete all " + mine().length + " queued notes for " + cfg.repo + "?")) return;
    save(load().filter(function (n) { return n.repo !== cfg.repo; })); render(); say("Cleared."); out.hidden = true;
  });

  function teardown() {
    off.forEach(function (f) { f(); }); off = [];
    if (ro) ro.disconnect();
    if (mo) mo.disconnect();
    clearTimeout(selTimer); cancelAnimationFrame(raf);
    host.remove(); window.__ocReview = undefined;
  }
  $(".exit").addEventListener("click", function () {
    localStorage.removeItem(FLAG); teardown();
    var u = new URL(location.href); u.searchParams.delete("edit"); history.replaceState(null, "", u);
  });

  // Redraw the marks whenever things move: scrolling, resizing, a <details> opening, fonts or images arriving.
  var raf = 0, ro = null;
  function redraw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { drawMarks(); if (picking && pickEl) place(pickBox, pickEl.getBoundingClientRect()); if (!addBtn.hidden) showAdd(); }); }
  on(window, "scroll", redraw, { capture: true, passive: true });
  on(window, "resize", redraw); on(window, "load", redraw); on(document, "toggle", redraw, true);
  if (window.ResizeObserver) ro = new ResizeObserver(redraw);
  // a dialog or panel shown or hidden by the page's own script moves nothing else, so watch for that too
  var mo = window.MutationObserver ? new MutationObserver(redraw) : null;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
  on(window, "storage", function (e) {
    if (e.key === STORE) render();                     // notes added in another tab
    if (e.key === FLAG && !e.newValue) {               // review mode turned off in another tab
      if (pending && ta.value.trim()) say("Review mode was turned off in another tab. Save this note, or copy it, before you leave.");
      else teardown();
    }
  });

  function mount() {
    document.documentElement.appendChild(host);
    if (ro) { ro.observe(document.body); ro.observe(document.documentElement); }
    if (mo) mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden", "open", "class", "style"] });
    render();
  }
  if (document.body) mount(); else on(document, "DOMContentLoaded", mount);
})();
