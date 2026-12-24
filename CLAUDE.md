# Working on the Open Crates hub

Read README.md first: the hub is plain HTML at https://opencrates.org/. Its crate cards are written by
`tools/build_hub.py` from each crate's published `crate.json`, and its design system comes from the Open Crate format
(https://github.com/opencrates/format) through `tools/build_design.py`.

Rules for any change:
- Words: a grown-up makes the crate (orders, prints, packs); the kid builds what's in it; someone designs a crate.
- Don't edit text between the `crates:start`/`crates:end` or `design:start`/`design:end` markers by hand; run the tool.
- The hub never sells anything and never takes a payment.
- No family's location, names or contact details anywhere.
- Never break a real file to see if a test notices, not even for a moment: other sessions and reviewers test the same
  folder. Make the break in a copy of the repo and throw the copy away.
- Commits are GPG-signed and end with `Co-Authored-By: AI`.
