# Tenddoo Form Replay Engine

The replay engine is exposed as `window.TenddooReplay` in both the page bridge and
isolated content-script worlds.

```js
const report = await TenddooReplay.run({
  url: authorizedFormUrl,
  formSelector: "#frmBidSubmit",
  values: {
    tendererResponse: { id: "responseField", value: "I Agree" },
  },
  onProgress: (event) => console.debug("Replay Engine", event),
});
```

`run()` always operates in dry-run mode. It fetches HTML with the current session,
parses it into a detached document, removes scripts, maps values by name/id/label,
dispatches `input`, `change`, and `blur`, validates required/native constraints,
and returns URL-encoded form data. It never evaluates downloaded JavaScript and it
never submits the form.

The report contains stage events (`html-fetched`, `dom-parsed`,
`form-detected`, `fields-populated`, `validation-complete`, `serialized`, and
`submission-disabled`), missing mappings, validation errors, and serialized data.
Site-specific behavior such as signing or encryption should be implemented as an
explicit, reviewed adapter rather than by loading page scripts into the detached
document.
