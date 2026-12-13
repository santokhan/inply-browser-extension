// Use the site's own link behavior so its navigation/session handlers run.
export function openAllTenders(filters) {
  const { procurementType = "", procurementMethod = "", procurementNature = "", tenderId = "" } = filters || {};

  async function setFieldsAndSearch() {
    const deadline = Date.now() + 15000;
    let form;
    let fields;
    let tenderField;
    let searchButton;

    while (Date.now() < deadline) {
      form = document.querySelector("#alltenderFrm");
      fields = [
        [form?.querySelector("#cmbType"), procurementType],
        [form?.querySelector("#cmbProcMethod"), procurementMethod],
        [form?.querySelector("#procNature"), procurementNature],
      ];
      tenderField = tenderId
        ? form?.querySelector('input[name="tenderId"][id="tenderId"], input#tenderId, input[name="tenderId"]')
        : null;
      searchButton = form?.querySelector("#btnSearch")
        || [...(form?.querySelectorAll('button, input[type="button"], input[type="submit"]') || [])]
          .find((button) => button.value?.trim().toLowerCase() === "search"
            || button.textContent?.trim().toLowerCase() === "search");

      if (
        form && fields.every(([field]) => field) &&
        (!tenderId || tenderField) && searchButton && !searchButton.disabled
      ) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    if (!form || fields.some(([field]) => !field) || (tenderId && !tenderField)) {
      return { ok: false, message: "The eGP search form is not ready." };
    }

    for (const [field, value] of fields) {
      if (value === "") continue;
      field.value = String(value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }

    if (tenderId) {
      tenderField.value = String(tenderId);
      tenderField.dispatchEvent(new Event("input", { bubbles: true }));
      tenderField.dispatchEvent(new Event("change", { bubbles: true }));
      if (tenderField.value.trim() !== String(tenderId).trim()) {
        return { ok: false, message: "The Tender ID could not be entered in the search field." };
      }
    }

    if (!searchButton || searchButton.disabled) {
      return { ok: false, message: "The eGP Search button is not available." };
    }
    searchButton.click();
    return { ok: true, searchStarted: true };
  }

  if (window.location.pathname.endsWith("/AllTenders.jsp")) {
    return setFieldsAndSearch();
  }

  const link = document.querySelector('a[href="/resources/common/AllTenders.jsp?h=f"]');
  if (!link) return { ok: false, message: "All Tenders link not found on this page." };

  link.click();
  return { ok: true };
}

export function openRestrictedTenders(filters) {
  const { procurementType = "", procurementMethod = "", procurementNature = "", tenderId = "" } = filters || {};

  async function setFieldsAndSearch() {
    const deadline = Date.now() + 15000;
    let form;
    let fields;
    let tenderField;
    let searchButton;

    while (Date.now() < deadline) {
      // Restricted Tenders uses a different form id from All Tenders on
      // some e-GP deployments. Keep the selectors flexible because the
      // portal has used both layouts over time.
      const tenderSelector = 'input[name="tenderId"][id="tenderId"], input#tenderId, input[name="tenderId"]';
      const forms = [...document.querySelectorAll(
        "#alltenderFrm, #restrictedTenderFrm, #restrictedTendersFrm, form",
      )];
      const isVisible = (element) => element.getClientRects().length > 0
        && getComputedStyle(element).visibility !== "hidden"
        && getComputedStyle(element).display !== "none";
      form = forms.find((candidate) =>
        [...candidate.querySelectorAll(tenderSelector)].some(isVisible),
      )
        || forms.find((candidate) => candidate.querySelector("#cmbType, #cmbProcMethod, #procNature"));
      const controlsRoot = form || document;
      fields = [
        [controlsRoot.querySelector("#cmbType"), procurementType],
        [controlsRoot.querySelector("#cmbProcMethod"), procurementMethod],
        [controlsRoot.querySelector("#procNature"), procurementNature],
      ];
      tenderField = tenderId
        ? [...controlsRoot.querySelectorAll(tenderSelector)].find(isVisible)
          || [...document.querySelectorAll(tenderSelector)].find(isVisible)
          || controlsRoot.querySelector(tenderSelector)
        : null;
      searchButton = controlsRoot.querySelector("#btnSearch, input[name=btnSearch]")
        || [...(controlsRoot.querySelectorAll('button, input[type="button"], input[type="submit"]') || [])]
          .find((button) => button.value?.trim().toLowerCase() === "search"
            || button.textContent?.trim().toLowerCase() === "search");

      if (
        (form || window.location.pathname.endsWith("/RestrictedTenders.jsp")) &&
        (window.location.pathname.endsWith("/RestrictedTenders.jsp") || fields.every(([field]) => field)) &&
        (!tenderId || tenderField) && searchButton && !searchButton.disabled
      ) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    if ((!form && !window.location.pathname.endsWith("/RestrictedTenders.jsp")) ||
      (!window.location.pathname.endsWith("/RestrictedTenders.jsp") && fields.some(([field]) => !field)) ||
      (tenderId && !tenderField)) {
      return { ok: false, message: "The eGP search form is not ready." };
    }

    for (const [field, value] of fields) {
      if (value === "") continue;
      field.value = String(value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }

    if (tenderId) {
      const id = String(tenderId).trim();
      // This portal renders the field without a name attribute. Without one,
      // a normal form submission does not send the tender ID to the server.
      if (!tenderField.name) tenderField.name = "tenderId";
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      tenderField.focus();
      tenderField.select?.();
      if (nativeValueSetter) nativeValueSetter.call(tenderField, id);
      else tenderField.value = id;
      tenderField.dispatchEvent(new Event("input", { bubbles: true }));
      tenderField.dispatchEvent(new Event("change", { bubbles: true }));
      // Some legacy portal handlers rewrite the field during input/change.
      // Restore it once after those handlers have run and verify the result.
      if (tenderField.value.trim() !== id) {
        if (nativeValueSetter) nativeValueSetter.call(tenderField, id);
        else tenderField.value = id;
      }
      if (tenderField.value.trim() !== id) {
        return { ok: false, message: "The Tender ID could not be entered in the search field." };
      }
    }

    if (!searchButton || searchButton.disabled) {
      return { ok: false, message: "The eGP Search button is not available." };
    }
    searchButton.click();
    return { ok: true, searchStarted: true };
  }

  if (
    window.location.pathname.endsWith("/AllTenders.jsp") ||
    window.location.pathname.endsWith("/RestrictedTenders.jsp")
  ) {
    return setFieldsAndSearch();
  }

  // <a href="/tenderer/RestrictedTenders.jsp">Restricted Tenders</a>
  const link = document.querySelector('a[href="/tenderer/RestrictedTenders.jsp"]');
  if (!link) return { ok: false, message: "Restricted Tenders link not found on this page." };

  link.click();
  return { ok: true };
}
