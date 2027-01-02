(() => {
  "use strict";

  const SITE = "https://www.eprocure.gov.bd";
  let running = false;
  const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

  async function request(url, options = {}) {
    const response = await fetch(new URL(url, SITE), { credentials: "include", cache: "no-store", ...options });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
    return { response, body };
  }

  function findLessLink(doc = document) {
    return [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => !/action=/i.test(link.getAttribute("href") || ""))
      .find((link) => /quoted\s+price|less\s*-?\s*5/i.test(link.closest("tr")?.textContent || ""));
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
    if (!userId) throw new Error("The Less-5 page did not contain the e-GP password verification ID.");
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

  function setLessValue(doc) {
    const fields = [...doc.querySelectorAll('input[id^="row"][id*="_"], input[name^="row"][name*="_"]')]
      .filter((field) => !field.disabled && !field.readOnly && /^text$/i.test(field.type || "text"))
      .filter((field) => /^row\d+_\d+_2$/i.test(field.id || field.name || ""));
    if (!fields.length) throw new Error("Less-5 percentage field was not found.");
    fields.forEach((field) => { field.value = "-5"; });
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
    if (!form) throw new Error("The Less-5 fetch response did not contain frmBidSubmit.");
    const rows = componentRows(doc);
    if (!rows.length) throw new Error("Less-5 encrypted form data was not found.");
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
    try { payload = JSON.parse(response.body); } catch { throw new Error("EncryptionBidServlet returned non-JSON Less-5 data."); }
    const encrypted = payload?.response?.JsonData || payload?.JsonData || payload?.response || payload || [];
    if (!Array.isArray(encrypted) || !encrypted.length) throw new Error("EncryptionBidServlet did not return Less-5 data.");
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
    if (!saved.response.ok) throw new Error(`Less-5 Save returned HTTP ${saved.response.status}.`);
  }

  async function runFetch() {
    if (!/LotTendPrep\.jsp/i.test(window.location.pathname)) throw new Error("Run Less-5 Fetch from Tender Preparation.");
    const link = findLessLink();
    if (!link) throw new Error("Less-5 Fill link was not found on Tender Preparation.");
    const password = await getPassword();
    const fetched = await request(new URL(link.getAttribute("href"), window.location.href).href);
    const doc = new DOMParser().parseFromString(fetched.body, "text/html");
    setLessValue(doc);
    const formId = doc.getElementById("hdnFormId")?.value || new URL(link.href).searchParams.get("formId");
    if (!formId) throw new Error("The Less-5 form did not contain a form ID.");
    window.TenddooLtmProgress?.set(formId, 1);
    await encryptAndSave(doc, fetched.body, password);
    window.TenddooLtmProgress?.set(formId, 2);
    if (typeof window.TenddooReEncryptFetch?.run === "function") await window.TenddooReEncryptFetch.run(formId);
    window.TenddooLtmProgress?.set(formId, 5);
    return { ok: true, message: "Less-5 filled, encrypted, and saved with fetch/API calls only." };
  }

  async function run() {
    if (running) return { ok: false, message: "Less-5 Fetch is already running." };
    running = true;
    try { return await runFetch(); } finally { running = false; }
  }

  window.TenddooLessFetch = { run };
})();
