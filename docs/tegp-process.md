TEGP does not open the form because it uses a different architecture:

- It fetches `BidFormLTM.jsp` with the logged-in session.
- It parses the HTML into a simulated DOM.
- It downloads and executes the e‑GP JavaScript libraries.
- It replaces jQuery AJAX calls with `fetch()`.
- It calls the form’s functions inside the simulated page:
  - `validate()`
  - `generateString()`
  - `encryptData("1")`
- It POSTs the serialized result directly back to e‑GP.

The important difference is that TEGP’s replay engine runs as `MAIN`-world content scripts (`replay_core.js`, `replay_live.js`), while my first implementation ran the simulator from the isolated content script. The e‑GP CSP blocked that simulator’s `eval()`/`new Function()`, so I changed ours to use the real visible page.

To match TEGP fully, Tenddoo needs the same replay engine separated into a MAIN-world module plus a message bridge.
