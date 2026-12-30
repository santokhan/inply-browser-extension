// Keep this initializer self-contained: Chrome serializes it for script injection.
export function installPageParser() {
  function sanitizeFieldValue(field, value) {
    const isTextField = field instanceof HTMLTextAreaElement
      || (field instanceof HTMLInputElement && (!field.type || field.type === "text"));
    return isTextField && typeof value === "string"
      ? value.replace(/\u200D/g, "").replace(/\s+/g, " ").trim()
      : value;
  }

  const FIELD_SELECTOR = [
    "input:not([type])",
    'input[type="text"]',
    'input[type="number"]',
    'input[type="date"]',
    "select",
    "textarea",
  ].join(", ");
  const parsedFieldOutlines = new WeakMap();
  const parsedFieldsByKey = new Map();
  let nextParsedFieldKey = 0;

  function isVisible(element) {
    if (element.closest("[hidden]")) return false;

    let current = element;

    while (current instanceof Element) {
      const style = getComputedStyle(current);

      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.visibility === "collapse"
      ) {
        return false;
      }

      current = current.parentElement;
    }

    return true;
  }

  function buildFieldSelector(field) {
    const tagName = field.tagName.toLowerCase();
    const classes = [...field.classList]
      .map((className) => `.${CSS.escape(className)}`)
      .join("");
    let selector = `${tagName}${classes}`;

    if (field.name) {
      const match = field.name.match(/^row\d+_(\d+)_(\d+)$/);
      if (match) {
        selector += `[name^="row"][name$="_${match[1]}_${match[2]}"]`;
      } else {
        selector += `[name="${CSS.escape(field.name)}"]`;
      }
    } else if (field.id) {
      selector += `[id="${CSS.escape(field.id)}"]`;
    }

    selector += ':not([type="hidden"])';
    if (field instanceof HTMLInputElement && field.type) {
      selector += `[type="${CSS.escape(field.type)}"]`;
    }

    return selector;
  }

  function getTableFields(table) {
    return [...table.querySelectorAll(FIELD_SELECTOR)].filter(
      (field) =>
        field.closest("table") === table &&
        isVisible(field) &&
        !field.readOnly &&
        !field.matches(":disabled"),
    );
  }

  function getCandidates() {
    const tables = document.querySelectorAll("table");

    const candidates = [...tables].map((table) => ({
      table,
      fields: getTableFields(table),
      wrapper: table.closest("form"),
    })).filter((candidate) => candidate.fields.length > 0);

    return candidates
  }

  function findCommonAncestor(elements = []) {
    if (!elements.length) return null;

    let ancestor = elements[0];

    while (ancestor) {
      if (elements.every((el) => ancestor.contains(el))) {
        return ancestor;
      }

      ancestor = ancestor.parentElement;
    }

    return null
  }

  // 1. Collect validated fields
  function getValidInputFields(container, candidates = []) {
    if (!container) return [];

    const fields = candidates
      .filter(({ table }) => container.contains(table))
      .flatMap(({ fields }) => fields);

    return [...new Set(fields)];
  }

  function getFieldSignature(field) {
    return [
      field.tagName.toLowerCase(),
      field.id || "",
      field.name || "",
      typeof field.className === "string" ? field.className : "",
      field instanceof HTMLInputElement ? field.type : "",
    ].join("|");
  }

  function getCurrentParsedFields() {
    const candidates = getCandidates();
    const container = findCommonAncestor(candidates.map((candidate) => candidate.table));
    return getValidInputFields(container, candidates);
  }

  function getParsedField(fieldKey) {
    const parsed = parsedFieldsByKey.get(fieldKey);
    if (!parsed) return null;

    const currentFields = getCurrentParsedFields();
    if (parsed.field?.isConnected && currentFields.includes(parsed.field)) {
      return parsed.field;
    }

    const sameSignature = currentFields.filter(
      (field) => getFieldSignature(field) === parsed.signature,
    );
    const replacement = sameSignature[parsed.signatureIndex];
    if (replacement) {
      parsed.field = replacement;
      return replacement;
    }

    const fieldAtOriginalIndex = currentFields[parsed.fieldIndex];
    if (fieldAtOriginalIndex && getFieldSignature(fieldAtOriginalIndex) === parsed.signature) {
      parsed.field = fieldAtOriginalIndex;
      return fieldAtOriginalIndex;
    }

    return null;
  }

  function getFieldLabel(field) {
    const row = field.closest("tr");
    if (!row) return "";

    const cells = [...row.cells];
    const headerCells = cells.filter(
      (cell) => cell.tagName === "TH" && cell.textContent.trim(),
    );
    if (!headerCells.length) return "";

    const fieldCell = field.closest("td, th");
    const fieldCellIndex = cells.indexOf(fieldCell);
    const precedingHeaders = headerCells.filter((cell) => cells.indexOf(cell) < fieldCellIndex);
    const header = precedingHeaders.at(-1) || headerCells[0];

    return (header.innerText || header.textContent).replace(/\s+/g, " ").trim();
  }

  function setParsedFieldHighlight(field, focused) {
    if (focused) {
      if (!parsedFieldOutlines.has(field)) {
        parsedFieldOutlines.set(field, {
          outline: field.style.outline,
          outlineOffset: field.style.outlineOffset,
          boxShadow: field.style.boxShadow,
        });
      }
      field.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
      field.style.setProperty("outline", "2px solid #6366f1", "important");
      field.style.setProperty("outline-offset", "2px", "important");
      field.style.setProperty("box-shadow", "0 0 0 4px rgb(99 102 241 / 25%)", "important");
      return;
    }

    const original = parsedFieldOutlines.get(field);
    if (!original) return;
    field.style.outline = original.outline;
    field.style.outlineOffset = original.outlineOffset;
    field.style.boxShadow = original.boxShadow;
    parsedFieldOutlines.delete(field);
  }

  function applyParsedRule(rule) {
    const validFields = getCurrentParsedFields();
    const element = Number.isInteger(rule?.fieldIndex) ? validFields[rule.fieldIndex] : null;

    if (!element) {
      return {
        ok: false,
        message: `No matching field was found in the ${validFields.length} valid table fields on this page.`,
      };
    }

    setParsedFieldHighlight(element, true);
    const value = sanitizeFieldValue(element, rule.value ?? "");
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    setTimeout(() => setParsedFieldHighlight(element, false), 1200);
    return { ok: true };
  }

  function matchesLtmForm(formKey) {
    const normalize = (value) => String(value ?? "").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
    const markers = {
      e_tender_submission_letter: "e-PW2B-1",
      tenderer_information: "e-PW2B-2",
      activities_form: ["Activity Form", "Activities Form"],
      personnel_information: "e-PW2B-3",
      // BOQ forms whose Fill page shows the work section as its heading.
      // Keep in sync with the priced_boq aliases in content/detectFormType.js.
      priced_bill_of_quantities: [
        "Priced Bill of Quantities", "Estimate by the Procuring Entity", "Foundation Part", "Ground Floor", "1st Floor",
        "Roof Chilacotha and OHWR", "Part -e Sanatary", "Electrical", "Tubewell", "Bed Room",
      ],
      tenderers_quoted_price: "Tenderer's Quoted Price",
    };
    const marker = markers[formKey];
    const pageText = normalize(document.body?.innerText);
    return Boolean(marker && [marker].flat().some((title) => pageText.includes(normalize(title))));
  }

  function getLtmTargets(formKey) {
    if (formKey !== "priced_bill_of_quantities") return getCurrentParsedFields();

    // BOQ is a simple rule: fill every enabled, visible select that offers
    // "Yes". Do not depend on parsed table grouping because the BOQ page can
    // contain selects outside the parser's common table ancestor.
    const normalize = (value) => String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const queriedSelects = typeof document.querySelectorAll === "function"
      ? Array.from(document.querySelectorAll("select") || [])
      : [];
    const selectElements = queriedSelects.length && queriedSelects.every((field) => typeof field.closest === "function")
      ? queriedSelects
      : getCurrentParsedFields();
    const targets = selectElements.filter((field) =>
      (typeof field.closest !== "function" || isVisible(field)) &&
      (typeof field.matches !== "function" || !field.matches(":disabled")) &&
      field instanceof HTMLSelectElement &&
      [...field.options].some((option) =>
        !option.disabled &&
        !option.parentElement?.disabled &&
        [option.value, option.label, option.textContent].some((value) => normalize(value) === "yes"),
      ),
    );
    console.info("[BOQ] Visible Yes-capable selects", {
      scanned: selectElements.length,
      targets: targets.length,
    });
    return targets;
  }

  let highlightedLtmFields = [];

  function resolveLtmFieldTargets({ formKey, form, section, field }) {
    if (!matchesLtmForm(formKey)) return { ok: false, message: `Open ${form?.name || "the matching LTM form"} to edit its webpage fields.` };
    const keys = Object.entries(form?.values ?? {}).flatMap(([sectionKey, fields]) =>
      Object.keys(fields).map((fieldKey) => [sectionKey, fieldKey]),
    );
    const index = keys.findIndex(([sectionKey, fieldKey]) => sectionKey === section && fieldKey === field);
    if (index < 0) return { ok: false, message: "This LTM field is not in the preset field order." };
    const targets = getLtmTargets(formKey);
    const boq = formKey === "priced_bill_of_quantities";
    const activities = formKey === "activities_form";
    if (!targets.length || (!boq && !activities && (targets.length !== form.expectedFieldCount || keys.length !== targets.length))) {
      return { ok: false, message: "The webpage fields do not match this LTM form. No value was applied." };
    }
    const matchedTargets = boq ? targets : activities
      ? targets.filter((_, targetIndex) => targetIndex % keys.length === index)
      : [targets[index]];
    if (!matchedTargets.length) return { ok: false, message: "This LTM field was not found on the webpage. No value was applied." };
    return { ok: true, targets: matchedTargets };
  }

  function highlightLtmField(message) {
    for (const target of highlightedLtmFields) setParsedFieldHighlight(target, false);
    highlightedLtmFields = [];
    if (!message.focused) return { ok: true };
    const result = resolveLtmFieldTargets(message);
    if (!result.ok) return result;
    highlightedLtmFields = result.targets;
    for (const target of highlightedLtmFields) setParsedFieldHighlight(target, true);
    return { ok: true };
  }

  window.InplyContentRouter?.register("highlightLtmField", highlightLtmField);

  function setLtmFieldValue(message) {
    const result = resolveLtmFieldTargets(message);
    if (!result.ok) return result;
    if (typeof message.value !== "string") return { ok: false, message: "Invalid LTM field value." };
    const normalize = (value) => String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const assignments = result.targets.map((field) => {
      if (!(field instanceof HTMLSelectElement)) return { field, value: sanitizeFieldValue(field, message.value) };
      const options = [...field.options].filter((option) => !option.disabled && !option.parentElement?.disabled);
      const option = options.find((option) => option.value === message.value)
        || options.find((option) => normalize(option.label || option.textContent) === normalize(message.value));
      return option ? { field, value: option.value } : null;
    });
    if (assignments.some((assignment) => !assignment)) {
      return { ok: false, message: "The edited value does not match the webpage select options." };
    }
    for (const { field, value } of assignments) {
      const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
        : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(field, value); else field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return { ok: true, count: assignments.length };
  }

  window.InplyContentRouter?.register("setLtmFieldValue", setLtmFieldValue);

  function waitForQuotedPriceCalculation(field) {
    const tableId = (field.id || field.name || "").match(/^row(\d+)_\d+_2$/)?.[1];
    const outputIds = ["1_3", "1_4", "2_3", "2_4"].map((suffix) => `row${tableId}_${suffix}`);
    const outputs = outputIds.map((id) => document.getElementById(id));
    if (!tableId || outputs.some((output) => !output?.readOnly)) {
      return { ok: false, message: "Could not find the quoted price calculation fields. Reload the page and try again." };
    }

    // Invalidate previous results so only the new calculation can permit signing.
    for (const output of outputs) output.value = "";
    let blurFired = false;
    const onBlur = () => { blurFired = true; };
    field.addEventListener("blur", onBlur);
    field.blur();
    // Clicking body programmatically does not move focus. Move it explicitly,
    // preserving the page's original tabindex.
    const bodyTabIndex = document.body.getAttribute("tabindex");
    document.body.setAttribute("tabindex", "-1");
    document.body.focus({ preventScroll: true });
    if (bodyTabIndex === null) document.body.removeAttribute("tabindex");
    else document.body.setAttribute("tabindex", bodyTabIndex);
    field.removeEventListener("blur", onBlur);
    // The extension side panel can leave the webpage unfocused. In that case
    // native blur may emit no event, so explicitly trigger the page's onblur.
    if (!blurFired) {
      field.dispatchEvent(new FocusEvent("blur", { relatedTarget: document.body }));
      field.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
    }
    document.body.click();

    return new Promise((resolve) => {
      const deadline = Date.now() + 30000;
      let previousValues = "";
      let stableSince = null;
      function checkCalculation() {
        // Read live values because the page may replace controls or set .value
        // without changing an HTML attribute or dispatching a DOM event.
        const values = outputIds.map((id) => String(document.getElementById(id)?.value ?? "").trim());
        const snapshot = JSON.stringify(values);
        if (values.every((value) => value !== "")) {
          if (snapshot !== previousValues) stableSince = Date.now();
          if (Date.now() - stableSince >= 300) {
            resolve({ ok: true, count: 1 });
            return;
          }
        } else {
          stableSince = null;
        }
        previousValues = snapshot;
        if (Date.now() >= deadline) {
          resolve({ ok: false, message: "Quoted price calculation did not finish within 30 seconds. Wait for the server response and try again." });
          return;
        }
        setTimeout(checkCalculation, 100);
      }
      setTimeout(checkCalculation, 100);
    });
  }

  function fillLtmForm(formKey, form, detectedFormType) {
    const normalize = (value) => String(value ?? "").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
    const expectedFormType = formKey === "priced_bill_of_quantities"
      ? "priced_boq"
      : formKey;
    if (detectedFormType
      ? detectedFormType !== expectedFormType
      : !matchesLtmForm(formKey)) {
      return { ok: false, message: `Open ${form?.name || "the matching LTM form"} before filling and signing.` };
    }
    // This form has no preset fields; leave its existing contents in place.
    if (formKey === "e_tender_submission_letter") return { ok: true, count: 0 };
    const boq = formKey === "priced_bill_of_quantities";
    const activities = formKey === "activities_form";
    const targets = getLtmTargets(formKey);
    if (boq) console.info("[BOQ] Fill request", { targets: targets.length, value: form.values?.select_fields?.all });
    const presetValues = Object.values(form.values ?? {}).flatMap((section) => Object.values(section));
    const values = boq
      ? targets.map(() => form.values?.select_fields?.all)
      : activities ? targets.map((_, index) => presetValues[index % presetValues.length]) : presetValues;
    if (!targets.length || (!boq && !activities && (targets.length !== form.expectedFieldCount || values.length !== targets.length))) {
      return { ok: false, message: `Expected ${form.expectedFieldCount ?? "select"} fields for ${form.name}; found ${targets.length}. Nothing was filled or signed.` };
    }
    // Resolve every select before changing any field, so an invalid option cannot
    // leave a partially filled form that is subsequently signed.
    const assignments = targets.map((field, index) => {
      const value = values[index];
      if (typeof value !== "string") return null;
      if (!(field instanceof HTMLSelectElement)) return { field, value: sanitizeFieldValue(field, value) };
      const option = [...field.options].find((item) => !item.disabled && !item.parentElement?.disabled && item.value === value)
        || [...field.options].find((item) => !item.disabled && !item.parentElement?.disabled && normalize(item.label || item.textContent) === normalize(value));
      return option ? { field, value: option.value } : null;
    });
    const invalidIndex = assignments.findIndex((item) => !item);
    if (invalidIndex !== -1) {
      const fieldKey = boq ? "all" : Object.values(form.values ?? {}).flatMap((section) => Object.keys(section))[invalidIndex];
      const label = fieldKey.replaceAll("_", " ");
      const options = targets[invalidIndex] instanceof HTMLSelectElement
        ? [...targets[invalidIndex].options].filter((option) => !option.disabled && !option.parentElement?.disabled)
          .map((option) => option.label || option.textContent || option.value).join(", ")
        : "";
      return { ok: false, message: `Invalid preset for ${label}.${options ? ` Choose from: ${options}.` : " Enter a text value."} Nothing was filled or signed.` };
    }
    for (const { field, value } of assignments) {
      if (formKey === "tenderers_quoted_price") field.focus();
      const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
        : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(field, value); else field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (formKey === "tenderers_quoted_price") {
      return waitForQuotedPriceCalculation(assignments[0].field);
    }
    return { ok: true, count: assignments.length };
  }

  window.InplyContentRouter?.register("fillLtmForm", (message) => fillLtmForm(
    message.formKey,
    message.form,
    message.detectedFormType,
  ));

  // https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/onMessage
  window.InplyContentRouter?.register([
    "parse", "applyParsedRule", "highlightParsedField", "setParsedFieldValue",
  ], (message) => {
    if (message.action === "parse") {
      const candidates = getCandidates();

      const container = findCommonAncestor(candidates.map((candidate) => candidate.table));

      const validFieldElements = getValidInputFields(container, candidates);
      const labelPositionCounts = new Map();
      const signatureCounts = new Map();
      const validFields = validFieldElements.map((field, fieldIndex) => {
        const fieldKey = `${Date.now()}-${nextParsedFieldKey++}`;
        const signature = getFieldSignature(field);
        const signatureIndex = signatureCounts.get(signature) || 0;
        signatureCounts.set(signature, signatureIndex + 1);
        const label = getFieldLabel(field);
        const identity = [label, field.tagName.toLowerCase(), field instanceof HTMLInputElement ? field.type : ""].join("|");
        const nth = labelPositionCounts.get(identity) || 0;
        labelPositionCounts.set(identity, nth + 1);
        parsedFieldsByKey.set(fieldKey, { field, fieldIndex, signature, signatureIndex });
        const selector = buildFieldSelector(field);
        return {
        label,
        tagName: field.tagName.toLowerCase(),
        id: field.id,
        name: field.name,
        className: typeof field.className === "string" ? field.className : "",
        type: field instanceof HTMLInputElement ? field.type : undefined,
        options: field instanceof HTMLSelectElement
          ? [...field.options].map((option) => ({
              value: option.value,
              label: (option.label || option.textContent || "").replace(/\s+/g, " ").trim(),
              disabled: option.disabled,
            }))
          : undefined,
        onblur: field.getAttribute("onblur") || undefined,
        selector,
        nth,
        fieldIndex,
        fieldKey,
      };
      });

      return validFields;
    }

    if (message.action === "applyParsedRule") {
      return applyParsedRule(message.rule);
    }

    if (message.action === "highlightParsedField") {
      const field = getParsedField(message.fieldKey);
      if (field) setParsedFieldHighlight(field, message.focused);
      return { ok: Boolean(field) };
    }

    if (message.action === "setParsedFieldValue") {
      const field = getParsedField(message.fieldKey);

      if (field) {
        const value = message.value ?? "";
        const prototype = field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : field instanceof HTMLSelectElement
            ? HTMLSelectElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
        if (setter) setter.call(field, value);
        else field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return { ok: Boolean(field) };
    }

    return false;
  });

}
