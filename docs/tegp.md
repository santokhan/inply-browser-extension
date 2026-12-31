Understood—you mean the separate `./tegp` extension.

`./tegp` has a newer **Quick-Fill** implementation. When Quick-Fill is ON, **“Fill LTM in 1 Click” does not open each form in the browser**. It processes the forms in the background using HTTP requests and a simulated DOM.

Main flow:

1. It runs only from Tender Preparation and collects every remaining `BidFormLTM.jsp` “Fill” link.  
   [replay_live.js:325](E:/browser-extensions/tenddoo/tegp/replay_live.js:325)

2. For each form, it downloads the HTML with the logged-in session and loads the e-GP JavaScript libraries into a simulated page.  
   [replay_live.js:86](E:/browser-extensions/tenddoo/tegp/replay_live.js:86)

3. It identifies the form type:
   - PW2B-1
   - PW2B-2
   - PW2B-3
   - Activities
   - BOQ
   - Quoted Price / Less-5

4. It fills the simulated fields from the selected profile/settings, validates the form, signs it, encrypts it, and POSTs the saved form back to e-GP.  
   [replay_live.js:156](E:/browser-extensions/tenddoo/tegp/replay_live.js:156)

5. Signing is done through the e-GP password verification endpoint, not by opening the visible password dialog.  
   [replay_live.js:112](E:/browser-extensions/tenddoo/tegp/replay_live.js:112)

6. Encryption calls the e-GP page’s internal `encryptData("1")` function and confirms that the `EncryptionServlet` request succeeded.

7. After all forms are saved, it performs a separate **Final Encrypt** pass: it downloads the Tender Preparation page, finds the saved forms’ `action=Encrypt` links, decrypts and re-encrypts them, then submits “Encrypt And Save.”  
   [replay_live.js:220](E:/browser-extensions/tenddoo/tegp/replay_live.js:220)

8. It reloads Tender Preparation to show the updated status. It never performs Final Submission.  
   [replay_live.js:414](E:/browser-extensions/tenddoo/tegp/replay_live.js:414)

The UI displays progress for each form:

`Fill → Sign → Encrypt → Save → Final Encrypt`

This status system is implemented in [quickfill_ui.js:64](E:/browser-extensions/tenddoo/tegp/quickfill_ui.js:64).

If Quick-Fill is OFF, `./tegp` falls back to the older serial workflow where forms are opened one at a time. Quick-Fill is enabled by default, and it disables Fast Parallel LTM while active. The user must still review everything and submit the tender manually.
