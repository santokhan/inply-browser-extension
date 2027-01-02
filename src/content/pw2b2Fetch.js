(() => {
  "use strict";

  const SITE = "https://www.eprocure.gov.bd";
  const FORM_KEY = "tenderer_information";
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  let running = false;

  async function storageGet(keys) {
    const storage = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
    if (!storage) throw new Error("The extension context is unavailable. Reload the extension and this page.");
    return storage.get(keys);
  }

  async function request(url, options = {}) {
    const response = await fetch(new URL(url, SITE), {
      credentials: "include",
      cache: "no-store",
      ...options,
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
    return { response, body };
  }

  function formUrl(link) {
    return new URL(link.getAttribute("href"), window.location.href).href;
  }

  function findPw2b2Link() {
    return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => !/action=/i.test(link.getAttribute("href") || ""))
      .find((link) => /e-?pw2b-?2|tenderer\s+information/i.test(link.closest("tr")?.textContent || ""));
  }

  async function getFormValues() {
    const form = window.TenddooFooterActions?.forms?.[FORM_KEY];
    if (!form?.values) throw new Error("The PW2B-2 form values are not ready. Reload the page and try again.");
    const stored = await storageGet(["tenddooLtmFormValues", "activeExtensionCustomer", "encryptPassword"]);
    const savedValues = stored?.tenddooLtmFormValues?.[FORM_KEY] || {};
    const values = Object.fromEntries(Object.entries(form.values).map(([section, fields]) => [
      section,
      { ...fields, ...(savedValues[section] || {}) },
    ]));
    const details = { ...(values.tenderer_details || {}) };
    const customer = stored?.activeExtensionCustomer || {};
    if (!String(details.tenderers_legal_title || "").trim() && customer.businessName) {
      details.tenderers_legal_title = customer.businessName;
    }
    if (!String(details.tenderers_registered_address || "").trim() && customer.registeredAddress) {
      details.tenderers_registered_address = customer.registeredAddress;
    }
    values.tenderer_details = details;
    if (!customer.tenantUid || !stored?.encryptPassword) {
      throw new Error("Log in with the Firebase-saved contractor and save the encryption password first.");
    }
    return {
      form: { ...form, values },
      password: stored.encryptPassword,
    };
  }

  function editableFields(form) {
    const selector = [
      "input:not([type])",
      'input[type="text"]',
      'input[type="number"]',
      'input[type="date"]',
      "select",
      "textarea",
    ].join(", ");
    const tables = [...form.querySelectorAll("table")];
    return tables.flatMap((table) => [...table.querySelectorAll(selector)].filter((field) =>
      field.closest("table") === table
      && !field.disabled
      && !field.readOnly
      && !field.closest("[hidden]"),
    ));
  }

  function fieldValues(form) {
    return Object.values(form.values).flatMap((fields) => Object.values(fields));
  }

  function setFormValues(doc, form) {
    const targetForm = doc.getElementById("frmBidSubmit");
    if (!targetForm) throw new Error("The PW2B-2 fetch response did not contain frmBidSubmit.");
    const fields = editableFields(targetForm);
    const values = fieldValues(form);
    if (fields.length !== form.expectedFieldCount || values.length !== fields.length) {
      throw new Error(`PW2B-2 expected ${form.expectedFieldCount} editable fields; found ${fields.length}. No form data was submitted.`);
    }
    fields.forEach((field, index) => {
      const value = String(values[index] ?? "");
      if (field.tagName === "SELECT") {
        const normalize = (candidate) => text(candidate).toLowerCase();
        const option = [...field.options].find((candidate) =>
          !candidate.disabled
          && !candidate.parentElement?.disabled
          && (candidate.value === value || normalize(candidate.label || candidate.textContent) === normalize(value)),
        );
        if (!option) throw new Error(`PW2B-2 has no matching option for field ${index + 1}.`);
        field.value = option.value;
        [...field.options].forEach((candidate) => { candidate.selected = candidate === option; });
      } else {
        field.value = value.replace(/\u200D/g, "").replace(/\s+/g, " ").trim();
      }

    });
    const rows = componentRows(doc);
    if (rows.length !== values.length) {
      throw new Error(`PW2B-2 expected ${values.length} encryptable components; found ${rows.length}. No form data was submitted.`);
    }
    rows.forEach((row, index) => setComponentValue(doc, row.element, fields[index].value));
    return targetForm;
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

  function signingUserId(html) {
    return html.match(/param2\s*[:=]\s*["'](\d+)["']/i)?.[1]
      || html.match(/name=["']param2["'][^>]*value=["'](\d+)["']/i)?.[1]
      || "";
  }

  async function verifyPassword(html, password) {
    const userId = signingUserId(html);
    if (!userId) throw new Error("The PW2B-2 page did not contain the e-GP password verification ID.");
    const response = await request("/LoginSrBean", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ param1: password, param2: userId, funName: "verifyPWD" }),
    });
    const result = text(response.body);
    if (!/^1_/.test(result)) throw new Error("The e-GP password was rejected.");
    return result.slice(2);
  }

  async function sha1(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-1", bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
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

  function componentRows(doc) {
    const rows = new Map();
    for (const field of doc.querySelectorAll(
      'input[id^="row"][id*="_"], input[name^="row"][name*="_"], select[id^="row"][id*="_"], select[name^="row"][name*="_"], textarea[id^="row"][id*="_"], textarea[name^="row"][name*="_"]',
    )) {
      const id = /^row\d+_\d+_\d+$/.test(field.id) ? field.id
        : /^row\d+_\d+_\d+$/.test(field.name) ? field.name
          : "";
      if (!id) continue;
      const current = rows.get(id);
      if (!current || field.tagName === "INPUT") rows.set(id, { id, element: field });
    }
    return [...rows.values()];
  }

  function setComponentValue(doc, field, value) {
    if (field.tagName !== "SELECT") {
      field.value = value;
      return field;
    }
    const stringValue = String(value ?? "");
    const normalize = (candidate) => text(candidate).toLowerCase();
    let option = [...field.options].find((candidate) =>
      candidate.value === stringValue
      || normalize(candidate.label || candidate.textContent) === normalize(stringValue),
    );
    if (!option) {
      option = doc.createElement("option");
      option.value = stringValue;
      option.textContent = stringValue;
      field.append(option);
    }
    [...field.options].forEach((candidate) => { candidate.selected = candidate === option; });
    return field;
  }

  function setEncryptedComponent(doc, field, componentId, value) {
    const form = field.form;
    const name = field.name || componentId;
    if (field.tagName !== "SELECT") {
      if (!field.name) field.name = name;
      field.value = value;
    } else {
      const hidden = doc.createElement("input");
      hidden.type = "hidden";
      hidden.id = componentId;
      hidden.name = name;
      hidden.value = value;
      field.removeAttribute("id");
      field.removeAttribute("name");
      form.appendChild(hidden);
    }
    for (const control of Array.from(form.elements || [])) {
      if (control !== field && control.tagName === "SELECT" && control.name === name) {
        control.removeAttribute("name");
      }
    }
  }

  async function encryptForm(doc, form, token) {
    const formElement = doc.getElementById("frmBidSubmit");
    let passwordField = doc.getElementById("hdnPwd");
    if (!passwordField) {
      passwordField = doc.createElement("input");
      passwordField.type = "hidden";
      passwordField.id = "hdnPwd";
      passwordField.name = "hdnPwd";
      formElement.appendChild(passwordField);
    }
    passwordField.value = token;

    const signed = doc.getElementById("signedData");
    if (signed && !signed.value) signed.value = await sha1(formPairs(formElement).toString());

    const rows = componentRows(doc);
    if (!rows.length) throw new Error("PW2B-2 encrypted form data was not found.");
    if (rows.length !== form.expectedFieldCount) {
      throw new Error(`PW2B-2 expected ${form.expectedFieldCount} encryptable components; found ${rows.length}. No form data was submitted.`);
    }
    const response = await request("/EncryptionBidServlet", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({
        tenderId: doc.getElementById("hdnTenderId")?.value || "",
        formData: rows.map(({ id, element }) => ({ datatypeId: id, datatypeData: element.value })),
      }),
    });
    let payload;
    try {
      payload = JSON.parse(response.body);
    } catch {
      throw new Error(`EncryptionBidServlet returned non-JSON data: ${text(response.body).slice(0, 180)}`);
    }
    const encrypted = jsonData(payload);
    if (!Array.isArray(encrypted) || !encrypted.length) {
      throw new Error("EncryptionBidServlet did not return encrypted PW2B-2 form data.");
    }
    const encryptedById = new Map(encrypted.map((item) => [item.datatypeId, item.datatypeData]));
    for (const row of rows) {
      if (!encryptedById.has(row.id)) throw new Error(`EncryptionBidServlet did not encrypt ${row.id}.`);
      const encryptedValue = encryptedById.get(row.id);
      if (typeof encryptedValue !== "string" || !encryptedValue || encryptedValue === row.element.value) {
        throw new Error(`EncryptionBidServlet left ${row.id} unencrypted.`);
      }
      setEncryptedComponent(doc, row.element, row.id, encryptedValue);
    }
    return formElement;
  }

  async function saveForm(form) {
    const response = await request(new URL(form.getAttribute("action") || "/GetBidDataLTM.jsp", window.location.href), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams([...formPairs(form), ["save", "Save"]]),
    });
    if (!response.response.ok) throw new Error(`PW2B-2 Save returned HTTP ${response.response.status}.`);
    return response;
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

      const currentLink = [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      const currentCell = currentLink?.closest("tr")?.querySelector("td:nth-child(2)");
      const sourceCell = savedRow.querySelector("td:nth-child(2)");
      if (!currentCell || !sourceCell) throw new Error("Could not update the PW2B-2 row after Save.");
      currentCell.replaceChildren(document.importNode(sourceCell, true));

      const rowText = text(savedRow.textContent);
      const isEncrypted = /\bencrypted\b/i.test(rowText) && !/\bencrypt\b/i.test(rowText);
      if (isEncrypted) return true;
      const encryptLink = [...savedRow.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("action") === "Encrypt");
      if (encryptLink) return false;
    }
    throw new Error("PW2B-2 was submitted, but Tender Preparation did not show its updated form actions.");
  }

  async function runFetch() {
    if (!/LotTendPrep\.jsp/i.test(window.location.pathname)) throw new Error("Run PW2B-2 Fetch from Tender Preparation.");
    const link = findPw2b2Link();
    if (!link) throw new Error("PW2B-2 Fill link was not found on Tender Preparation.");
    const { form, password } = await getFormValues();
    const fetched = await request(formUrl(link));
    const doc = new DOMParser().parseFromString(fetched.body, "text/html");
    const formElement = setFormValues(doc, form);
    const formId = doc.getElementById("hdnFormId")?.value
      || new URL(link.href, window.location.href).searchParams.get("formId");
    if (!formId) throw new Error("The PW2B-2 form did not contain a form ID.");
    const token = await verifyPassword(fetched.body, password);
    window.TenddooLtmProgress?.set(formId, 1);
    await encryptForm(doc, form, token);
    window.TenddooLtmProgress?.set(formId, 2);
    const saved = await saveForm(formElement);
    if (!/LotTendPrep\.jsp/i.test(saved.response.url || "")
      && !/(?:successfully\s+)?saved\b/i.test(text(saved.body))) {
      throw new Error("PW2B-2 Save was not confirmed by e-GP.");
    }
    window.TenddooLtmProgress?.set(formId, 3);
    const alreadyEncrypted = await refreshCurrentRow(formId, doc.getElementById("hdnTenderId")?.value || "");
    if (!alreadyEncrypted) {
      if (typeof window.TenddooReEncryptFetch?.run !== "function") {
        throw new Error("The PW2B-2 form was saved but ReEncrypt is not ready. Reload the page and try again.");
      }
      const reencrypted = await window.TenddooReEncryptFetch.run(formId);
      if (!reencrypted?.ok) throw new Error(reencrypted?.message || "Could not complete PW2B-2 ReEncrypt.");
    }
    return { ok: true, message: "PW2B-2 filled, encrypted, and saved with fetch/API calls only." };
  }

  async function run() {
    if (running) return { ok: false, message: "PW2B-2 Fetch is already running." };
    running = true;
    try {
      return await runFetch();
    } finally {
      running = false;
    }
  }

  window.TenddooPw2b2Fetch = { run };
})();
