(() => {
  "use strict";

  let running = false;
  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

  async function storageGet(keys) {
    const storage = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
    if (!storage) throw new Error("The extension context is unavailable. Reload the extension and this page.");
    return storage.get(keys);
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

  async function request(url, options = {}) {
    const response = await fetch(new URL(url, window.location.href), {
      credentials: "include",
      cache: "no-store",
      ...options,
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
    return { response, body };
  }

  async function getPassword() {
    const stored = await storageGet(["activeExtensionCustomer", "encryptPassword"]);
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
    if (!userId) throw new Error("The encrypted form did not contain the e-GP password verification ID.");
    const result = await request("/LoginSrBean", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ param1: password, param2: userId, funName: "verifyPWD" }),
    });
    const value = clean(result.body);
    if (!/^1_/.test(value)) throw new Error("The e-GP password was rejected.");
    return value.slice(2);
  }

  function formPairs(form, action) {
    const pairs = [];
    for (const element of Array.from(form.elements || [])) {
      if (!element.name || element.disabled || /^(button|submit|reset|file|image)$/i.test(element.type)) continue;
      if (action && element.name === "action") continue;
      if (/^(checkbox|radio)$/i.test(element.type) && !element.checked) continue;
      if (element.tagName === "SELECT") {
        [...element.options].filter((option) => option.selected)
          .forEach((option) => pairs.push([element.name, option.value]));
      } else pairs.push([element.name, element.value]);
    }
    if (action) pairs.push(["action", action]);
    return new URLSearchParams(pairs);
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
      return;
    }
    const stringValue = String(value ?? "");
    const normalize = (candidate) => clean(candidate).toLowerCase();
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

  function findEncryptLink(formId) {
    return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"][href*="action=Encrypt"]')]
      .find((link) => !link.closest("#tenddoo-footer-menu")
        && (!formId || new URL(link.href, window.location.href).searchParams.get("formId") === String(formId)));
  }

  async function waitForEncryptLink(formId) {
    const currentLink = findEncryptLink(formId);
    if (currentLink) return currentLink;

    const tenderId = new URL(window.location.href).searchParams.get("tenderId") || "";
    const preparationUrl = `${window.location.pathname}?tab=4&tenderId=${encodeURIComponent(tenderId)}`;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 500));
      const preparation = await request(preparationUrl);
      const doc = new DOMParser().parseFromString(preparation.body, "text/html");
      const link = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"][href*="action=Encrypt"]')]
        .find((candidate) => !formId
          || new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      if (link) {
        link.href = new URL(link.getAttribute("href"), window.location.href).href;
        return link;
      }
      const savedLink = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      const rowText = clean(savedLink?.closest("tr")?.textContent);
      if (savedLink && /\bencrypted\b/i.test(rowText)) {
        return null;
      }
    }
    return null;
  }

  function markEncrypted(formId) {
    const links = [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
    const link = links.find((candidate) => /^(?:Encrypt|Fill)$/i.test(clean(candidate.textContent)));
    if (!link) return;
    if (link.nextElementSibling?.classList.contains("tenddoo-ltm-progress")) {
      link.nextElementSibling.remove();
    }
    const row = link.closest("tr");
    for (const editLink of row?.querySelectorAll("a") || []) {
      const action = new URL(editLink.href, window.location.href).searchParams.get("action");
      if (action === "Edit" || /^edit$/i.test(clean(editLink.textContent))) {
        editLink.hidden = true;
        const separator = editLink.nextSibling;
        if (separator?.nodeType === 3) {
          separator.textContent = separator.textContent.replace(/^\s*\|\s*/, "");
          if (!separator.textContent.trim()) separator.remove();
        }
      }
    }
    const label = document.createElement("b");
    label.textContent = "Encrypted";
    link.replaceWith(label);
  }

  async function serverConfirmsEncrypted(formId, tenderId) {
    const preparationUrl = `${window.location.pathname}?tab=4&tenderId=${encodeURIComponent(tenderId || "")}`;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 500));
      const preparation = await request(preparationUrl);
      const doc = new DOMParser().parseFromString(preparation.body, "text/html");
      const link = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      const row = link?.closest("tr");
      const rowText = clean(row?.textContent);
      const hasEncryptAction = [...(row?.querySelectorAll('a[href*="BidFormLTM.jsp"]') || [])]
        .some((candidate) => new URL(candidate.href, window.location.href).searchParams.get("action") === "Encrypt");
      if (/\bencrypted\b/i.test(rowText) && !hasEncryptAction) return true;
    }
    return false;
  }

  async function run(requestedFormId) {
    if (running) return { ok: false, message: "ReEncrypt Fetch is already running." };
    running = true;
    try {
      const link = await waitForEncryptLink(requestedFormId);
      if (!link) {
        if (requestedFormId) return { ok: true, message: "The form is already encrypted." };
        throw new Error("No Encrypt link was found on Tender Preparation.");
      }
      const password = await getPassword();
      const encryptedPage = await request(link.href);
      const doc = new DOMParser().parseFromString(encryptedPage.body, "text/html");
      const form = doc.getElementById("frmBidSubmit");
      if (!form) throw new Error("The fetched encrypted form did not contain frmBidSubmit.");
      const formId = new URL(link.href).searchParams.get("formId");
      window.TenddooLtmProgress?.setFinal(formId, 3);
      const token = await verifyPassword(encryptedPage.body, password);
      const rows = componentRows(doc);
      if (!rows.length) throw new Error("No encrypted form data was found.");

      const decryptedResponse = await request("/DecryptionServlet", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify(rows.map(({ id, element }) => ({
          componentId: id,
          componentData: element.value,
          componentType: "idcombodetail",
        }))),
      });
      let decryptedPayload;
      try {
        decryptedPayload = JSON.parse(decryptedResponse.body);
      } catch {
        throw new Error(`DecryptionServlet returned non-JSON data: ${clean(decryptedResponse.body).slice(0, 180)}`);
      }
      const decrypted = jsonData(decryptedPayload);
      if (!decrypted.length) {
        throw new Error(`DecryptionServlet did not return form data: ${clean(decryptedResponse.body).slice(0, 180)}`);
      }
      const rowsById = new Map(rows.map((row) => [row.id, row]));
      decrypted.forEach((item) => {
        const row = rowsById.get(item.componentId);
        if (row) setComponentValue(doc, row.element, item.componentData);
      });
      window.TenddooLtmProgress?.setFinal(formId, 4);

      let passwordField = doc.getElementById("hdnPwd");
      if (!passwordField) {
        passwordField = doc.createElement("input");
        passwordField.type = "hidden";
        passwordField.id = "hdnPwd";
        passwordField.name = "hdnPwd";
        form.appendChild(passwordField);
      }
      passwordField.value = token;

      const encryptedResponse = await request("/EncryptionBidServlet", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({
          tenderId: doc.getElementById("hdnTenderId")?.value || "",
          formData: rows.map(({ id, element }) => ({ datatypeId: id, datatypeData: element.value || "I Agree" })),
        }),
      });
      const encryptedJson = JSON.parse(encryptedResponse.body);
      const encrypted = encryptedJson?.response?.JsonData || encryptedJson?.JsonData || [];
      if (!Array.isArray(encrypted) || !encrypted.length) throw new Error("EncryptionBidServlet did not return encrypted form data.");
      encrypted.forEach((item) => {
        const row = rowsById.get(item.datatypeId);
        if (row) setEncryptedComponent(doc, row.element, row.id, item.datatypeData);
      });
      const saved = await request(new URL(form.getAttribute("action") || "/GetBidDataLTM.jsp", link.href), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formPairs(form, "Encrypt And Save"),
      });
      if (!saved.response.ok) throw new Error(`Encrypt And Save form submission returned HTTP ${saved.response.status}.`);
      const confirmed = await serverConfirmsEncrypted(formId, doc.getElementById("hdnTenderId")?.value || "");
      if (!confirmed) {
        throw new Error("e-GP returned encrypted data, but Tender Preparation still shows Encrypt. ReEncrypt was not completed.");
      }
      window.TenddooLtmProgress?.setFinal(formId, 5);
      markEncrypted(formId);
      return { ok: true, message: "ReEncrypt completed." };
    } finally {
      running = false;
    }
  }

  window.TenddooReEncryptFetch = { run };
})();
