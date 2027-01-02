(() => {
  "use strict";

  const SITE = "https://www.eprocure.gov.bd";
  let running = false;
  const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function request(url, options = {}) {
    const response = await fetch(new URL(url, SITE), { credentials: "include", cache: "no-store", ...options });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
    return { response, body };
  }

  function findBoqLinks(doc = document) {
    const links = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => !/action=/i.test(link.getAttribute("href") || ""))
      .filter((link) => /^\s*fill\s*$/i.test(link.textContent || ""));
    const boq = links.filter((link) => /boq|priced\s+bill|bill\s+of\s+quantit|foundation\s+part|ground\s+floor|1st\s+floor|roof\s+chilacotha|tubewell/i.test(link.closest("tr")?.textContent || ""));
    const selected = boq.length ? boq : links.filter((link) => !/activit|e-pw2b|tenderer\s+information|personnel\s+information|quoted\s+price|less\s*-?\s*5/i.test(link.closest("tr")?.textContent || ""));
    const seen = new Set();
    return selected.filter((link) => {
      const href = new URL(link.getAttribute("href"), window.location.href).href;
      if (seen.has(href)) return false;
      seen.add(href);
      return true;
    });
  }

  async function getPassword() {
    const storage = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
    if (!storage) throw new Error("The extension context is unavailable. Reload the extension and this page.");
    const stored = await storage.get(["activeExtensionCustomer", "encryptPassword"]);
    if (!stored?.activeExtensionCustomer?.tenantUid || !stored?.encryptPassword) {
      throw new Error("Log in with the Firebase-saved contractor and save the encryption password first.");
    }
    return stored.encryptPassword;
  }

  function signingUserId(html) {
    return html.match(/param2\s*[:=]\s*["'](\d+)["']/i)?.[1]
      || html.match(/name=["']param2["'][^>]*value=["'](\d+)["']/i)?.[1]
      || "";
  }

  async function verifyPassword(html, password) {
    const userId = signingUserId(html);
    if (!userId) throw new Error("The BOQ page did not contain the e-GP password verification ID.");
    const response = await request("/LoginSrBean", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ param1: password, param2: userId, funName: "verifyPWD" }),
    });
    if (!/^1_/.test(text(response.body))) throw new Error("The e-GP password was rejected.");
    return text(response.body).slice(2);
  }

  function formPairs(form) {
    const pairs = [];
    for (const element of Array.from(form.elements || [])) {
      if (!element.name || element.disabled || /^(button|submit|reset|file|image)$/i.test(element.type)) continue;
      if (/^(checkbox|radio)$/i.test(element.type) && !element.checked) continue;
      if (element.tagName === "SELECT") {
        [...element.options].filter((option) => option.selected).forEach((option) => pairs.push([element.name, option.value]));
      } else pairs.push([element.name, element.value]);
    }
    return new URLSearchParams(pairs);
  }

  async function sha1(value) {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function componentRows(doc) {
    const rows = new Map();
    for (const field of doc.querySelectorAll('input[id^="row"][id*="_"], input[name^="row"][name*="_"], select[id^="row"][id*="_"], select[name^="row"][name*="_"], textarea[id^="row"][id*="_"], textarea[name^="row"][name*="_"]')) {
      const id = /^row\d+_\d+_\d+$/.test(field.id) ? field.id : /^row\d+_\d+_\d+$/.test(field.name) ? field.name : "";
      if (!id) continue;
      const current = rows.get(id);
      if (!current || field.tagName === "INPUT") rows.set(id, { id, element: field });
    }
    return [...rows.values()];
  }

  function setYesValues(doc) {
    let count = 0;
    for (const field of doc.querySelectorAll("select")) {
      if (field.disabled || field.closest("[hidden]")) continue;
      const option = [...field.options].find((candidate) => !candidate.disabled && /^yes$/i.test(text(candidate.label || candidate.textContent || candidate.value)));
      if (!option) continue;
      field.value = option.value;
      [...field.options].forEach((candidate) => { candidate.selected = candidate === option; });
      count += 1;
    }
    if (!count) throw new Error("BOQ has no Yes-capable select fields.");
  }

  function setEncryptedComponent(doc, field, componentId, value) {
    if (field.tagName !== "SELECT") {
      if (!field.name) field.name = componentId;
      field.value = value;
      return;
    }
    const hidden = doc.createElement("input");
    hidden.type = "hidden";
    hidden.id = componentId;
    hidden.name = field.name || componentId;
    hidden.value = value;
    field.removeAttribute("id");
    field.removeAttribute("name");
    field.form?.appendChild(hidden);
  }

  async function encryptAndSave(doc, html, password) {
    const form = doc.getElementById("frmBidSubmit");
    if (!form) throw new Error("The BOQ fetch response did not contain frmBidSubmit.");
    const rows = componentRows(doc);
    if (!rows.length) throw new Error("BOQ encrypted form data was not found.");
    let passwordField = doc.getElementById("hdnPwd");
    if (!passwordField) {
      passwordField = doc.createElement("input");
      passwordField.type = "hidden";
      passwordField.id = "hdnPwd";
      passwordField.name = "hdnPwd";
      form.appendChild(passwordField);
    }
    passwordField.value = await verifyPassword(html, password);
    const signed = doc.getElementById("signedData");
    if (signed && !signed.value) signed.value = await sha1(formPairs(form).toString());
    const response = await request("/EncryptionBidServlet", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({
        tenderId: doc.getElementById("hdnTenderId")?.value || "",
        formData: rows.map(({ id, element }) => ({ datatypeId: id, datatypeData: element.value })),
      }),
    });
    let payload;
    try { payload = JSON.parse(response.body); } catch { throw new Error("EncryptionBidServlet returned non-JSON BOQ data."); }
    const encrypted = payload?.response?.JsonData || payload?.JsonData || payload?.response || payload || [];
    if (!Array.isArray(encrypted) || !encrypted.length) throw new Error("EncryptionBidServlet did not return BOQ data.");
    const byId = new Map(encrypted.map((item) => [item.datatypeId, item.datatypeData]));
    for (const row of rows) {
      const value = byId.get(row.id);
      if (typeof value !== "string" || !value || value === row.element.value) throw new Error(`EncryptionBidServlet left ${row.id} unencrypted.`);
      setEncryptedComponent(doc, row.element, row.id, value);
    }
    const saved = await request(new URL(form.getAttribute("action") || "/GetBidDataLTM.jsp", window.location.href), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams([...formPairs(form), ["save", "Save"]]),
    });
    if (!saved.response.ok) throw new Error(`BOQ Save returned HTTP ${saved.response.status}.`);
  }

  async function runFetch() {
    if (!/LotTendPrep\.jsp/i.test(window.location.pathname)) throw new Error("Run BOQ Fetch from Tender Preparation.");
    const password = await getPassword();
    const links = findBoqLinks();
    if (!links.length) throw new Error("BOQ Fill links were not found on Tender Preparation.");
    for (const link of links) {
      const fetched = await request(link.href);
      const doc = new DOMParser().parseFromString(fetched.body, "text/html");
      setYesValues(doc);
      const formId = doc.getElementById("hdnFormId")?.value || new URL(link.href).searchParams.get("formId");
      if (!formId) throw new Error("The BOQ form did not contain a form ID.");
      window.TenddooLtmProgress?.set(formId, 1);
      await encryptAndSave(doc, fetched.body, password);
      window.TenddooLtmProgress?.set(formId, 2);
      if (typeof window.TenddooReEncryptFetch?.run === "function") await window.TenddooReEncryptFetch.run(formId);
      window.TenddooLtmProgress?.set(formId, 5);
      await wait(300);
    }
    return { ok: true, message: `BOQ filled, encrypted, and saved for ${links.length} form(s) with fetch/API calls only.` };
  }

  async function run() {
    if (running) return { ok: false, message: "BOQ Fetch is already running." };
    running = true;
    try { return await runFetch(); } finally { running = false; }
  }

  window.TenddooBoqFetch = { run };
})();
