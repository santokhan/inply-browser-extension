(() => {
  "use strict";

  const SITE = "https://www.eprocure.gov.bd";
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  let running = false;

  async function storageGet(keys) {
    const storage = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
    if (!storage) throw new Error("The extension context is unavailable. Reload the extension and this page.");
    return storage.get(keys);
  }

  const responseLabel = (element) => text(element.closest("tr")?.textContent || element.parentElement?.textContent)
    .replace(/[’‘]/g, "'");

  function findResponseField(doc) {
    return [...doc.querySelectorAll("select, textarea, input:not([type=hidden])")].find((candidate) =>
      /tenderer.{0,32}'?s?\s+response/i.test(responseLabel(candidate)),
    )
      || doc.querySelector('#FormMatrix select, #frmBidSubmit #FormMatrix select')
      || [...doc.querySelectorAll('#FormMatrix input, #frmBidSubmit input')]
        .find((candidate) => /^row\d+_\d+_\d+$/.test(candidate.id));
  }

  function formUrl(link) {
    return new URL(link.getAttribute("href"), window.location.href).href;
  }

  function findPw2b1Link(doc = document) {
    return [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')].find((link) =>
      /e-?pw2b-?1|submission\s+letter/i.test(link.closest("tr")?.textContent || ""),
    ) || [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')].find((link) =>
      /\bfill\b/i.test(link.textContent || ""),
    );
  }

  async function request(url, options = {}) {
    const response = await fetch(new URL(url, SITE).href, {
      credentials: "include",
      cache: "no-store",
      ...options,
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
    return { response, body };
  }

  function passwordFromStorage() {
    return storageGet(["activeExtensionCustomer", "encryptPassword"]).then((stored) => {
      if (!stored?.activeExtensionCustomer?.tenantUid || !stored?.encryptPassword) {
        throw new Error("Log in with the Firebase-saved contractor and save the encryption password first.");
      }
      return stored.encryptPassword;
    });
  }

  function signingUserId(html) {
    return html.match(/param2\s*[:=]\s*["'](\d+)["']/i)?.[1]
      || html.match(/name=["']param2["'][^>]*value=["'](\d+)["']/i)?.[1]
      || "";
  }

  async function verifyPassword(html, password) {
    const userId = signingUserId(html);
    if (!userId) throw new Error("The PW2B-1 page did not contain the e-GP password verification ID.");
    const body = new URLSearchParams({ param1: password, param2: userId, funName: "verifyPWD" });
    const result = await request("/LoginSrBean", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body,
    });
    if (!/^1_/.test(text(result.body))) throw new Error("The e-GP password was rejected.");
    return text(result.body).slice(2);
  }

  function setResponse(doc) {
    const field = findResponseField(doc);
    if (!field) throw new Error("PW2B-1 response field was not found in the fetched form.");
    if (field.tagName === "SELECT") {
      const option = [...field.options].find((candidate) => /i\s*agree/i.test(candidate.textContent || ""));
      if (!option) throw new Error('PW2B-1 has no “I Agree” option.');
      field.value = option.value;
      [...field.options].forEach((candidate) => { candidate.selected = candidate === option; });
    } else field.value = "I Agree";
    const mirror = field.closest("td")?.querySelector('input[id^="row"][id$="_1_2"]');
    if (mirror) mirror.value = "I Agree";
    return field;
  }

  function formPairs(form, submitValue = null) {
    const pairs = [];
    for (const element of Array.from(form.elements || [])) {
      if (!element.name || element.disabled || /^(button|submit|reset|file|image)$/i.test(element.type)) continue;
      if (/^(checkbox|radio)$/i.test(element.type) && !element.checked) continue;
      if (element.tagName === "SELECT") {
        [...element.options].filter((option) => option.selected).forEach((option) => pairs.push([element.name, option.value]));
      } else pairs.push([element.name, element.value]);
    }
    if (submitValue === "Save") pairs.push(["save", "Save"]);
    if (submitValue === "Encrypt And Save") pairs.push(["action", submitValue]);
    return new URLSearchParams(pairs);
  }

  async function sha1(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-1", bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function parseJsonBody(body) {
    const normalized = text(body).replace(/^\uFEFF/, "");
    try {
      return JSON.parse(normalized);
    } catch {
      throw new Error(`EncryptionServlet returned non-JSON data: ${normalized.slice(0, 180)}`);
    }
  }

  function jsonData(payload) {
    return payload?.response?.JsonData
      || payload?.JsonData
      || payload?.response?.jsonData
      || payload?.jsonData
      || (Array.isArray(payload?.response) ? payload.response : null)
      || (Array.isArray(payload) ? payload : null)
      || [];
  }

  async function encryptForm(doc, token) {
    let passwordField = doc.getElementById("hdnPwd");
    if (!passwordField) {
      passwordField = doc.createElement("input");
      passwordField.type = "hidden";
      passwordField.id = "hdnPwd";
      passwordField.name = "hdnPwd";
      doc.getElementById("frmBidSubmit")?.appendChild(passwordField);
    }
    passwordField.value = token;
    const row = [...doc.querySelectorAll('input[id^="row"][id*="_"]')]
      .find((field) => /^row\d+_\d+_\d+$/.test(field.id) && field.type !== "hidden");
    if (!row) throw new Error("PW2B-1 encrypted data row was not found.");
    const responseField = findResponseField(doc);
    if (responseField?.value) row.value = responseField.value;
    const item = {
      tenderId: doc.getElementById("hdnTenderId")?.value || "",
      priceBid: doc.getElementById("hdnPriceBid")?.value || "no",
      formType: doc.getElementById("fType")?.value || "na",
      rowCount: 1,
      datatypeId: row.id,
      datatypeData: row.value || "I Agree",
    };
    const signed = doc.getElementById("signedData");
    if (signed && !signed.value) signed.value = await sha1(formPairs(doc).toString());
    const result = await request("/EncryptionServlet", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify([item]),
    });
    const json = parseJsonBody(result.body);
    const encrypted = jsonData(json).find((entry) => entry?.datatypeId === row.id)?.datatypeData
      || jsonData(json)[0]?.datatypeData;
    if (!encrypted) {
      throw new Error(`The e-GP EncryptionServlet did not return encrypted PW2B-1 data (HTTP ${result.response.status}): ${text(result.body).slice(0, 180)}`);
    }
    row.value = encrypted;
    return { form: doc.getElementById("frmBidSubmit"), item, encrypted };
  }

  async function postSavedForm(doc, action) {
    const form = doc.getElementById("frmBidSubmit");
    if (!form) throw new Error("The fetched PW2B-1 form is missing frmBidSubmit.");
    const target = new URL(form.getAttribute("action") || "/GetBidDataLTM.jsp", window.location.href).href;
    const result = await request(target, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formPairs(form, action),
    });
    const redirectedToPreparation = /LotTendPrep\.jsp/i.test(result.response.url || "");
    const explicitSuccess = /(?:successfully\s+)?(?:saved|encrypted)\b/i.test(text(result.body))
      && !/<(?:html|body|form)\b/i.test(result.body);
    if (!redirectedToPreparation && !explicitSuccess) {
      throw new Error(`${action} was not accepted by e-GP.`);
    }
    return result;
  }

  async function runFetchPw2b1() {
    if (!/LotTendPrep\.jsp/i.test(window.location.pathname)) throw new Error("Run Fetch PW2B-1 from Tender Preparation.");
    const link = findPw2b1Link();
    if (!link) throw new Error("PW2B-1 Fill link was not found on Tender Preparation.");
    const password = await passwordFromStorage();
    const fetched = await request(formUrl(link));
    const doc = new DOMParser().parseFromString(fetched.body, "text/html");
    const form = doc.getElementById("frmBidSubmit");
    if (!form) throw new Error("The PW2B-1 fetch response did not contain a form.");
    const progressId = doc.getElementById("hdnFormId")?.value;
    setResponse(doc);
    const token = await verifyPassword(fetched.body, password);
    window.TenddooLtmProgress?.set(progressId, 1);
    const encrypted = await encryptForm(doc, token);
    window.TenddooLtmProgress?.set(progressId, 2);
    await postSavedForm(doc, "Save");
    window.TenddooLtmProgress?.set(progressId, 3);

    const preparationUrl = `${window.location.pathname}?tab=4&tenderId=${encodeURIComponent(doc.getElementById("hdnTenderId")?.value || "")}`;
    const preparation = await request(preparationUrl);
    const prepDoc = new DOMParser().parseFromString(preparation.body, "text/html");
    const savedLink = [...prepDoc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(progressId));
    if (savedLink) updateCurrentRow(progressId, savedLink, prepDoc);
    const alreadyEncrypted = await refreshCurrentRow(
      progressId,
      doc.getElementById("hdnTenderId")?.value || "",
    );
    if (!alreadyEncrypted) {
      if (typeof window.TenddooReEncryptFetch?.run !== "function") {
        throw new Error("The PW2B-1 form was saved but ReEncrypt is not ready. Reload the page and try again.");
      }
      const reencrypted = await window.TenddooReEncryptFetch.run(progressId);
      if (!reencrypted?.ok) {
        throw new Error(reencrypted?.message || "Could not complete PW2B-1 ReEncrypt.");
      }
    }
    return { ok: true, message: "PW2B-1 filled, signed, encrypted, and saved with fetch/API calls only." };
  }

  function updateCurrentRow(formId, sourceLink, sourceDoc) {
    const currentLink = [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
    const currentCell = currentLink?.closest("tr")?.querySelector("td:nth-child(2)");
    const sourceCell = sourceLink?.closest("tr")?.querySelector("td:nth-child(2)");
    if (!currentCell || !sourceCell) return;
    currentCell.replaceChildren(document.importNode(sourceCell, true));
  }

  async function refreshCurrentRow(formId, tenderId) {
    const preparationUrl = `${window.location.pathname}?tab=4&tenderId=${encodeURIComponent(tenderId || "")}`;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt) await wait(500);
      const response = await request(preparationUrl);
      const doc = new DOMParser().parseFromString(response.body, "text/html");
      const savedLink = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      const savedRow = savedLink?.closest("tr");
      if (!savedRow) continue;

      updateCurrentRow(formId, savedLink, doc);
      const rowText = text(savedRow.textContent);
      const isEncrypted = /\bencrypted\b/i.test(rowText) && !/\bencrypt\b/i.test(rowText);
      if (isEncrypted) return true;
      const encryptLink = [...savedRow.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("action") === "Encrypt");
      if (encryptLink) return false;
    }
    throw new Error("PW2B-1 was submitted, but Tender Preparation did not show its updated form actions.");
  }

  async function fetchPw2b1() {
    if (running) return { ok: false, message: "PW2B-1 Fetch is already running." };
    running = true;
    try {
      return await runFetchPw2b1();
    } finally {
      running = false;
    }
  }

  window.TenddooPw2b1Fetch = { run: fetchPw2b1 };
})();
