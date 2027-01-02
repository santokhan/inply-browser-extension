# Core LTM Forms

Reference library for the e-GP LTM forms used by Tenddoo. Each entry includes the captured HTML form and a visual PNG preview.

## Forms

### e-PW2B-1 — e-Tender Submission Letter

[Open the HTML form](./e-tender-submission-letter-e-pw2b-1.html) · ![e-PW2B-1 preview](./e-tender-submission-letter-e-pw2b-1.png)

### e-PW2B-2 — Tenderer Information

[Open the HTML form](./tenderer-information-e-pw2b-2.html) · ![e-PW2B-2 preview](./tenderer-information-e-pw2b-2.png)

### e-PW2B-3 — Personnel Information

[Open the HTML form](./personnel-information-e-pw2b-3.html) · ![e-PW2B-3 preview](./personnel-information-e-pw2b-3.png)

### Activities Form

[Open the HTML form](./activities-form.html) · ![Activities preview](./activities-form.png)

> Activities can contain repeated rows. Activities Fetch applies the configured
> start-days and duration pair to every row before signing and saving.

### Priced Bill of Quantities (BOQ)

[Open the HTML form](./boq.html) · ![BOQ preview](./boq.png)

> BOQ pages can contain multiple sections and repeated quantity tables.

### Tenderer's Quoted Price

[Open the HTML form](./less.html) · ![Quoted price preview](./less.png)

## Sign and security dialogs

### Decrypt and PKI signing controls

The form provides **Decrypt** and **Sign with PKI** controls. Clicking **Decrypt** opens the same Verify Password dialog above. After the password is verified successfully, the form is decrypted and the **Encrypt and Save** button becomes enabled.

## Common encryption and decryption process

The following filling, review, encryption, and decryption steps are common to **every LTM form** listed above. They are not specific to a single form.

## Filling the form

### 1. Sign

Sign the completed form with the security password. This opens the Verify Password dialog.

[Open the Verify Password HTML](./verify-password-dialog.html)

![Verify Password dialog](./verify-password-dialog.png)

### 2. Encrypt

Encrypt the signed form.

### 3. Save

Save the encrypted form.

## Review and encrypt

After the form has been saved, use the following steps to review and finalize it.

### 4. Decrypt

Decrypt the saved form when further processing is required. Decryption uses the same Verify Password dialog as the Sign step.

[Open the Verify Password HTML](./verify-password-dialog.html)

![Verify Password dialog](./verify-password-dialog.png)

### 5. Encrypt and Save

Encrypt and save the updated form to finalize it. This opens the Encrypt confirmation dialog.

[Open the Encrypt confirmation HTML](./confirmation-dialog.html)

![Encrypt confirmation dialog](./confimation-dialog.png)
