(() => {
  const PENDING_KEY = "inply-pw2b1-pending";
  const PENDING_REENCRYPT_KEY = "inply-pw2b1-reencrypt-pending";
  const FILL_FORM = "fill-form";
  const normalize = (value) =>
    String(value ?? "").replace(/[\u2018\u2019]/g, "'").replace(/\u200D/g, "").replace(/\s+/g, " ").trim();
  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  function isSubmissionLetter() {
    const text = normalize(document.body?.innerText || "").toLowerCase();
    return text.includes("e-pw2b-1") && text.includes("tenderer's response");
  }

  function findResponseField() {
    const matrix = document.querySelector("#frmBidSubmit #FormMatrix, #FormMatrix");
    const fields = [...(matrix || document).querySelectorAll(
      'input:not([type="hidden"]), textarea, select',
    )];
    return fields.find((field) => {
      const rowText = normalize(field.closest("tr")?.innerText || field.closest("tr")?.textContent || "");
      return /tenderer.{0,20}s response/i.test(rowText);
    }) || fields[0] || null;
  }

  function fillResponse() {
    const field = findResponseField();
    if (!field) return { ok: false, message: "PW2B-1 response field was not found." };

    if (field instanceof HTMLSelectElement) {
      const option = [...field.options].find((item) =>
        !item.disabled && normalize(item.label || item.textContent).toLowerCase() === "i agree",
      );
      if (!option) return { ok: false, message: 'PW2B-1 has no "I Agree" option.' };
      field.value = option.value;
    } else {
      const prototype = field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(field, "I Agree");
      else field.value = "I Agree";
    }

    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true };
  }

  function isVisible(control) {
    const style = window.getComputedStyle(control);
    return style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.visibility !== "collapse";
  }

  async function clickAndWait(selector, description, timeout = 10000) {
    const deadline = Date.now() + timeout;
    let control;
    while (Date.now() < deadline) {
      control = [...document.querySelectorAll(selector)]
        .find((candidate) => !candidate.disabled && isVisible(candidate));
      if (control) break;
      await wait(200);
    }
    if (!control) {
      throw new Error(`${description} control was not found on PW2B-1.`);
    }
    control.click();
    return control;
  }

  async function getActiveCustomerPassword() {
    const stored = await chrome.storage.local.get([
      "activeExtensionCustomer",
      "encryptPassword",
    ]);
    const customer = stored?.activeExtensionCustomer;
    if (!customer?.tenantUid || !customer?.email || !stored?.encryptPassword) {
      throw new Error("Log in with the Firebase-saved contractor in the extension before running PW2B-1.");
    }
    return stored.encryptPassword;
  }

  async function verifyPasswordDialog(password) {
    const passwordSelector =
      '#myPanelDiv input#password, #myPanelDiv input[name="password"], #dialog-form input#password, #dialog-form input[name="password"], input[type="password"]';
    const deadline = Date.now() + 10000;
    let input;
    let verify;
    let dialog;
    while (Date.now() < deadline) {
      input = [...document.querySelectorAll(passwordSelector)]
        .find((element) => element.offsetParent !== null);
      if (input) {
        dialog = input.closest(".ui-dialog") || input.closest("#myPanelDiv, #dialog-form, form") || document;
        verify = [...dialog.querySelectorAll('button, input[type="button"], input[type="submit"]')]
          .find((element) => normalize(element.innerText || element.value).toLowerCase() === "verify password"
            && !element.disabled);
        if (verify) break;
      }
      await wait(200);
    }
    if (!input || !verify) throw new Error("PW2B-1 password verification dialog did not appear.");

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, password);
    else input.value = password;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    verify.click();
    const verifyDeadline = Date.now() + 30000;
    while (Date.now() < verifyDeadline) {
      if (!input.isConnected || input.offsetParent === null) return;
      const dialogText = normalize(dialog?.innerText || dialog?.textContent || "").toLowerCase();
      if (/incorrect|invalid|wrong password|password does not match|verification failed/.test(dialogText)) {
        throw new Error("The active Firebase contractor password was rejected by eProcure.");
      }
      await wait(250);
    }
    throw new Error("eProcure did not finish verifying the active contractor password.");
  }

  async function signAndVerify() {
    await clickAndWait("#sign", "Sign");
    await verifyPasswordDialog(await getActiveCustomerPassword());
  }

  async function runOnSubmissionLetter() {
    const filled = fillResponse();
    if (!filled.ok) throw new Error(filled.message);

    const signed = await window.InplyContentRouter?.invoke("signAndVerify");
    if (!signed?.ok || !signed.verified) {
      throw new Error(signed?.message || "Could not sign PW2B-1.");
    }
    window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 1);
    await wait(500);

    const encrypted = await window.InplyContentRouter?.invoke("onlyEncrypt");
    if (!encrypted?.ok) {
      throw new Error(encrypted?.message || "Could not encrypt PW2B-1.");
    }
    window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 2);
    await wait(1000);

    sessionStorage.setItem(PENDING_REENCRYPT_KEY, "1");
    const saved = await window.InplyContentRouter?.invoke("save");
    if (!saved?.ok) {
      sessionStorage.removeItem(PENDING_REENCRYPT_KEY);
      throw new Error(saved?.message || "Could not save PW2B-1.");
    }
    window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 3);
    sessionStorage.removeItem(PENDING_KEY);
  }

  function startFromPreparationPage() {
    const link = document.querySelector("tr:nth-of-type(2) > td:nth-of-type(2) > a");
    if (!link) throw new Error("PW2B-1 form link was not found on Tender Preparation.");
    window.TenddooLtmProgress?.setFromLink(link, 1);
    sessionStorage.setItem(PENDING_KEY, FILL_FORM);
    link.click();
  }

  function resumePendingAction() {
    const pending = sessionStorage.getItem(PENDING_KEY);
    if (pending === FILL_FORM && isSubmissionLetter()) {
      void runOnSubmissionLetter().catch(showError);
      return;
    }
    if (
      sessionStorage.getItem(PENDING_REENCRYPT_KEY) === "1" &&
      /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(location.pathname)
    ) {
      void window.TenddooReEncrypt?.queueFromPreparation()
        .then(() => sessionStorage.removeItem(PENDING_REENCRYPT_KEY))
        .catch(showError);
    }
  }

  function showError(error) {
    console.error("PW2B-1 failed:", error);
    window.alert(error?.message || String(error));
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || normalize(button.innerText || button.textContent) !== "PW2B-1") return;
    event.preventDefault();
    event.stopImmediatePropagation();

    try {
      if (isSubmissionLetter()) {
        sessionStorage.setItem(PENDING_KEY, FILL_FORM);
        void runOnSubmissionLetter().catch(showError);
        return;
      }
      if (/\/tenderer\/LotTendPrep\.jsp$/i.test(location.pathname)) {
        startFromPreparationPage();
        return;
      }
      throw new Error("Open Tender Preparation or the PW2B-1 form, then click PW2B-1.");
    } catch (error) {
      showError(error);
    }
  }, true);

  resumePendingAction();
})();
