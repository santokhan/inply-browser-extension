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
      if (/^(checkbox|radio)$/i.test(element.type) && !element.checked) continue;
      if (element.tagName === "SELECT") {
        [...element.options].filter((option) => option.selected)
          .forEach((option) => pairs.push([element.name, option.value]));
      } else pairs.push([element.name, element.value]);
    }
    if (action) pairs.push(["action", action]);
    return new URLSearchParams(pairs);
  }

  function findEncryptLink() {
    return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"][href*="action=Encrypt"]')]
      .find((link) => !link.closest("#tenddoo-footer-menu"));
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
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 500));
      const preparation = await request(preparationUrl);
      const doc = new DOMParser().parseFromString(preparation.body, "text/html");
      const link = [...doc.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
        .find((candidate) => new URL(candidate.href, window.location.href).searchParams.get("formId") === String(formId));
      const rowText = clean(link?.closest("tr")?.textContent);
      if (/\bencrypted\b/i.test(rowText) && !/\bencrypt\b/i.test(rowText)) return true;
    }
    return false;
  }

  async function run() {
    if (running) return { ok: false, message: "ReEncrypt Fetch is already running." };
    running = true;
    try {
      const link = findEncryptLink();
      if (!link) throw new Error("No Encrypt link was found on Tender Preparation.");
      const password = await getPassword();
      const encryptedPage = await request(link.href);
      const doc = new DOMParser().parseFromString(encryptedPage.body, "text/html");
      const form = doc.getElementById("frmBidSubmit");
      if (!form) throw new Error("The fetched encrypted form did not contain frmBidSubmit.");
      const formId = new URL(link.href).searchParams.get("formId");
      window.TenddooLtmProgress?.setFinal(formId, 3);
      const token = await verifyPassword(encryptedPage.body, password);
      const rows = [...doc.querySelectorAll('input[id^="row"][id*="_"]')]
        .filter((field) => /^row\d+_\d+_\d+$/.test(field.id));
      if (!rows.length) throw new Error("No encrypted form data was found.");

      const decryptedResponse = await request("/DecryptionServlet", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify(rows.map((row) => ({ componentId: row.id, componentData: row.value, componentType: "idcombodetail" }))),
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
      decrypted.forEach((item) => {
        const row = doc.getElementById(item.componentId);
        if (row) row.value = item.componentData;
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
          formData: rows.map((row) => ({ datatypeId: row.id, datatypeData: row.value || "I Agree" })),
        }),
      });
      const encryptedJson = JSON.parse(encryptedResponse.body);
      const encrypted = encryptedJson?.response?.JsonData || encryptedJson?.JsonData || [];
      if (!Array.isArray(encrypted) || !encrypted.length) throw new Error("EncryptionBidServlet did not return encrypted form data.");
      encrypted.forEach((item) => {
        const row = doc.getElementById(item.datatypeId);
        if (row) row.value = item.datatypeData;
      });
      let actionField = doc.getElementById("action") || doc.querySelector('input[name="action"]');
      if (!actionField) {
        actionField = doc.createElement("input");
        actionField.type = "hidden";
        actionField.id = "action";
        actionField.name = "action";
        form.appendChild(actionField);
      }
      actionField.value = "Encrypt And Save";
      const saved = await request(new URL(form.getAttribute("action") || "/GetBidDataLTM.jsp", link.href), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formPairs(form, null),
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
