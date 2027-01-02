const LTM_FORMS = {
  tenderer_information: {
    name: "Tenderer Information Form (Form e-PW2B-2)",
    encrypted: false,
    expectedFieldCount: 13,
    values: {
      personnel: {
        sl_no: "1",
        name: "Copy Enclosed",
        position: "Copy Enclosed",
        years_of_general_experience: "Copy Enclosed",
        years_of_specific_experience: "Copy Enclosed",
      },
      equipment: {
        type_of_equipment: "Copy Enclosed",
        condition: "Copy Enclosed",
        owned_leased_or_to_be_purchased: "Copy Enclosed",
      },
      financial_resources: {
        no: "1",
        source_of_financing: "Copy Enclosed",
        amount_available: "3000000",
      },
      tenderer_details: {
        tenderers_legal_title: "",
        tenderers_registered_address: "",
      },
    },
  },
  activities_form: {
    name: "Activities Form",
    encrypted: false,
    expectedFieldCount: 2,
    values: {
      activity: {
        duration_of_activity_start_days: "5",
        activity_duration_days: "20",
      },
    },
  },
  personnel_information: {
    name: "Personnel Information Form (Form e-PW2B-3)",
    encrypted: false,
    expectedFieldCount: 23,
    values: {
      professional_experience: {
        serial_no: "1",
        from: "Copy Enclosed",
        to: "Copy Enclosed",
        company_project_position_experience: "Copy Enclosed",
        project: "Copy Enclosed",
        position: "Copy Enclosed",
        relevant_technical_and_management_experience: "Copy Enclosed",
      },
      present_employment: {
        procuring_entity_name: "Copy Enclosed",
        procuring_entity_address: "Copy Enclosed",
        present_job_title: "Copy Enclosed",
        years_with_present_entity: "Copy Enclosed",
        telephone_number: "Copy Enclosed",
        fax_number: "Copy Enclosed",
        email_address: "Copy Enclosed",
        contact_person: "Copy Enclosed",
      },
      candidate_details: {
        proposed_position: "Copy Enclosed",
        proposed_position_type: "Prime Candidate",
        name: "Copy Enclosed",
        date_of_birth: "Copy Enclosed",
        years_overall_experience: "Copy Enclosed",
        national_id_number: "Copy Enclosed",
        years_of_employment_with_tenderer: "Copy Enclosed",
        professional_qualifications: "Copy Enclosed",
      },
    },
  },
  priced_bill_of_quantities: {
    name: "Priced Bill of Quantities (BOQ)",
    encrypted: false,
    expectedFieldCount: null,
    values: { select_fields: { all: "Yes" } },
  },
  tenderers_quoted_price: {
    name: "Tenderer's Quoted Price",
    encrypted: false,
    expectedFieldCount: 1,
    values: { quoted_price: { percentage: "-5" } },
  },
};

function createFillLTMButton() {
  const button = createActionButton("🤖 Fill LTM", async () => {
    if (isTenderPreparationPage(window.location.pathname)) {
      return runAllAvailableLtmAutomations();
    }
    const form = detectCurrentLtmForm();
    if (!form) throw new Error("Open Tender Preparation or an LTM form first.");
    setLtmAutomationActive(true);
    if (form.formKey === "e_tender_submission_letter") {
      return startPw2b1FromLtmQueue();
    }
    return fillSignEncryptSave(form);
  });
  button.setAttribute("data-ltm-fill-control", "true");
  button.hidden = window.sessionStorage?.getItem("tenddoo-fill-ltm") === "1";
  return button;
}

function createLtmFetchTestButton() {
  return createActionButton("Test Fetch LTM", async () => {
    const createFetcher = window.TenddooLtmForms?.createOneByOneFetcher;
    if (typeof createFetcher !== "function") {
      throw new Error(
        "LTM fetch test is not ready yet. Try again in a moment.",
      );
    }

    const fetcher = await createFetcher();
    const dialog = createLtmFetchTestDialog();
    dialog._fetcher = fetcher;
    try {
      await advanceLtmFetchTest(dialog);
      return {
        ok: true,
        message: "Opened the first LTM page in the fetch test.",
      };
    } catch (error) {
      setLtmFetchTestStatus(
        dialog,
        error?.message || "LTM fetch test failed.",
        true,
      );
      throw error;
    }
  });
}

function createLtmFetchTestDialog() {
  document.getElementById("tenddoo-ltm-fetch-test-dialog")?.remove();
  const dialog = document.createElement("section");
  dialog.id = "tenddoo-ltm-fetch-test-dialog";
  dialog.className = "tenddoo-ltm-editor-dialog tenddoo-ltm-fetch-test-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "LTM fetch test");

  const header = document.createElement("div");
  header.className = "tenddoo-ltm-editor-header";
  const title = document.createElement("strong");
  title.textContent = "LTM fetch test";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.title = "Close";
  close.addEventListener("click", () => dialog.remove());
  header.append(title, close);

  const body = document.createElement("div");
  body.className = "tenddoo-ltm-editor-body";
  const status = document.createElement("p");
  status.className = "tenddoo-ltm-fetch-test-status";
  status.textContent = "Ready to fetch the first fill link...";
  const page = document.createElement("iframe");
  page.className = "tenddoo-ltm-fetch-test-page";
  page.title = "Fetched LTM page";
  page.setAttribute("sandbox", "allow-forms");
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next page";
  next.addEventListener("click", async () => {
    next.disabled = true;
    try {
      await advanceLtmFetchTest(dialog);
    } catch (error) {
      setLtmFetchTestStatus(
        dialog,
        error?.message || "Could not fetch the next page.",
        true,
      );
    } finally {
      next.disabled = dialog._done;
    }
  });
  body.append(status, page);
  const footer = document.createElement("div");
  footer.className = "tenddoo-ltm-editor-footer";
  footer.append(next);
  dialog.append(header, body, footer);
  document.documentElement.append(dialog);
  enableDialogDragging(dialog, header);
  dialog._status = status;
  dialog._page = page;
  dialog._next = next;
  return dialog;
}

function setLtmFetchTestStatus(dialog, message, isError = false) {
  if (!dialog?._status) return;
  dialog._status.textContent = message;
  dialog._status.dataset.state = isError ? "error" : "ready";
}

async function advanceLtmFetchTest(dialog) {
  if (!dialog?._fetcher || dialog._done) return;
  setLtmFetchTestStatus(
    dialog,
    `Fetching page ${(dialog._fetcher.current || 0) + 1} of ${dialog._fetcher.total}...`,
  );
  const step = await dialog._fetcher.next();
  if (step.done) {
    dialog._done = true;
    dialog._next.disabled = true;
    setLtmFetchTestStatus(
      dialog,
      `Completed ${step.total} page${step.total === 1 ? "" : "s"}.`,
    );
    return;
  }
  dialog._fetcher.current = step.index;
  const { result } = step;
  if (result.html) dialog._page.srcdoc = result.html;
  setLtmFetchTestStatus(
    dialog,
    result.error
      ? `Page ${step.index} of ${step.total}: ${result.error}`
      : `Page ${step.index} of ${step.total}: ${result.label || result.href}`,
    Boolean(result.error),
  );
  if (step.index >= step.total) {
    dialog._done = true;
    dialog._next.disabled = true;
  }
}

function setLtmAutomationActive(active) {
  if (active) window.sessionStorage?.setItem("tenddoo-fill-ltm", "1");
  else window.sessionStorage?.removeItem("tenddoo-fill-ltm");

  const fillButton = document.querySelector('[data-ltm-fill-control="true"]');
  const stopButton = document.querySelector('[data-ltm-stop-control="true"]');
  if (fillButton) fillButton.hidden = Boolean(active);
  if (stopButton) stopButton.hidden = !active;
}

function createStopAutomationButton() {
  const button = createPassiveFooterButton("Stop Automation");
  button.setAttribute("data-ltm-stop-control", "true");
  button.hidden = window.sessionStorage?.getItem("tenddoo-fill-ltm") !== "1";
  return button;
}

function isBoqFillLink(link) {
  const text = getLtmFillLinkText(link)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ");
  if (/boq|priced\s+bill|bill\s+of\s+quantit|foundation\s+part|ground\s+floor|1st\s+floor|roof\s+chilacotha|tubewell/i.test(text)) {
    return true;
  }
  return /^\s*fill\s*$/i.test(link?.textContent || "") &&
    !isPw2b1FillLink(link) &&
    !isPw2b2FillLink(link) &&
    !isPw2b3FillLink(link) &&
    !isActivitiesFillLink(link) &&
    !isLessFillLink(link);
}

function getLtmFillLinkText(link) {
  return link?.closest("tr")?.textContent || "";
}

function isPw2b1FillLink(link) {
  return /e-?pw2b-?1|e-?tender\s+submission\s+letter/i.test(
    getLtmFillLinkText(link),
  );
}

function isPw2b2FillLink(link) {
  return /e-?pw2b-?2|tenderer\s+information/i.test(getLtmFillLinkText(link));
}

function isPw2b3FillLink(link) {
  return /e-?pw2b-?3|personnel\s+information/i.test(getLtmFillLinkText(link));
}

function isActivitiesFillLink(link) {
  return /activit/i.test(link?.closest("tr")?.textContent || "");
}

function isLessFillLink(link) {
  return /tenderer.{0,12}?quoted\s+price|quoted\s+price|less\s*-?\s*5/i.test(
    link?.closest("tr")?.textContent || "",
  );
}

function getPreparationFillLinks() {
  return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
    .filter((link) => /^\s*fill\s*$/i.test(link.textContent || ""));
}

function syncFooterProcessAvailability() {
  if (!document.querySelectorAll) return;
  const onPreparation = isTenderPreparationPage();
  const fillLinks = onPreparation ? getPreparationFillLinks() : [];
  const available = new Set();
  const prefetchedForms = [
    ...(window.TenddooLtmForms?.forms || []),
    ...(window.TenddooLtmFormPrefetch || []),
  ];

  const getPrefetchedFormKey = (link) => {
    const href = link?.getAttribute?.("href");
    if (!href) return null;
    let absoluteHref;
    try {
      absoluteHref = new URL(href, window.location.href).href;
    } catch {
      return null;
    }
    return prefetchedForms.find((item) =>
      item?.href === absoluteHref || item?.href === href
    )?.formKey || null;
  };

  fillLinks.forEach((link) => {
    const formKey = getPrefetchedFormKey(link);
    if (formKey === "e_tender_submission_letter" || isPw2b1FillLink(link))
      available.add("PW2B-1");
    if (formKey === "tenderer_information" || isPw2b2FillLink(link))
      available.add("PW2B-2");
    if (formKey === "personnel_information" || isPw2b3FillLink(link))
      available.add("PW2B-3");
    if (formKey === "activities_form" || isActivitiesFillLink(link))
      available.add("Activities");
    if (
      formKey === "priced_boq" ||
      isBoqFillLink(link)
    ) available.add("BOQ");
    if (formKey === "tenderers_quoted_price" || isLessFillLink(link))
      available.add("Less-5");
  });

  if (onPreparation) {
    const hasEncryptLink = [...document.querySelectorAll(
      'a[href*="action=Encrypt"], a',
    )].some((link) =>
      /^\s*encrypt\s*$/i.test(link.textContent || "") ||
      /action=Encrypt/i.test(link.getAttribute("href") || ""),
    );
    if (hasEncryptLink) available.add("ReEncrypt");
  }

  [...document.querySelectorAll(
    "#tenddoo-footer-menu button[data-footer-process-action]",
  )].forEach((button) => {
    const label = String(button.innerText || button.textContent || "").trim();
    button.disabled = !available.has(label);
  });

  const mapButton = document.querySelector(
    "#tenddoo-footer-menu button[data-footer-map-action]",
  );
  if (mapButton) mapButton.disabled = !onPreparation;
}

function startBoqFromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^boq$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("BOQ Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started BOQ Fetch in the LTM queue." };
}

function startPw2b1FromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^pw2b-1$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("PW2B-1 Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started PW2B-1 Fetch in the LTM queue." };
}

function startPw2b2FromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^pw2b-2$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("PW2B-2 Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started PW2B-2 Fetch in the LTM queue." };
}

function startPw2b3FromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^pw2b-3$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("PW2B-3 Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started PW2B-3 Fetch in the LTM queue." };
}

function startActivitiesFromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^activities$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("Activities Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started Activities Fetch in the LTM queue." };
}

function startLessFromLtmQueue() {
  const button = [
    ...document.querySelectorAll("#tenddoo-footer-menu button"),
  ].find((item) =>
    /^less-5$/i.test(item.innerText || item.textContent || ""),
  );
  if (!button) throw new Error("Less-5 Fetch control was not found.");
  button.click();
  return { ok: true, message: "Started Less-5 Fetch in the LTM queue." };
}

function findNextLtmFillLink() {
  return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')].find(
    (link) =>
      /^\s*fill\s*$/i.test(link.textContent || "") &&
      !/action=/i.test(link.getAttribute("href") || ""),
  );
}

function isTenderPreparationPage(path = window.location.pathname) {
  return /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(path);
}

function waitForNextLtmFillLink(timeout = 10000) {
  const existing = findNextLtmFillLink();
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const deadline = Date.now() + timeout;
    const check = () => {
      const fill = findNextLtmFillLink();
      if (fill || Date.now() >= deadline) {
        resolve(fill || null);
        return;
      }
      window.setTimeout(check, 200);
    };
    check();
  });
}

async function waitForLtmRunner(runnerName) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const runner = window[runnerName]?.run;
    if (typeof runner === "function") return runner;
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  throw new Error(`${runnerName.replace(/^Tenddoo/, "")} is not loaded. Rebuild and reload the extension, then reload this page.`);
}

async function runAllAvailableLtmAutomations() {
  const fillLinks = getPreparationFillLinks();
  if (!fillLinks.length) {
    throw new Error("No LTM Fill link was found on Tender Preparation.");
  }

  setLtmAutomationActive(true);
  const completed = [];
  const steps = [
    ["PW2B-1", "TenddooPw2b1Fetch", (link) => isPw2b1FillLink(link)],
    ["PW2B-2", "TenddooPw2b2Fetch", (link) => isPw2b2FillLink(link)],
    ["PW2B-3", "TenddooPw2b3Fetch", (link) => isPw2b3FillLink(link)],
    ["Activities", "TenddooActivitiesFetch", (link) => isActivitiesFillLink(link)],
    ["BOQ", "TenddooBoqFetch", (link) => isBoqFillLink(link) && !isLessFillLink(link)],
    ["Less-5", "TenddooLessFetch", (link) => isLessFillLink(link)],
  ];

  try {
    for (const [label, runnerName, matches] of steps) {
      if (window.sessionStorage?.getItem("tenddoo-fill-ltm") !== "1") {
        setLtmAutomationActive(false);
        return { ok: true, stopped: true, message: "LTM automation stopped." };
      }
      if (!fillLinks.some(matches)) continue;
      const runner = await waitForLtmRunner(runnerName);
      if (window.sessionStorage?.getItem("tenddoo-fill-ltm") !== "1") {
        setLtmAutomationActive(false);
        return { ok: true, stopped: true, message: "LTM automation stopped." };
      }
      const result = await runner();
      if (!result?.ok) {
        throw new Error(result?.message || `${label} automation failed.`);
      }
      completed.push(label);
      if (window.sessionStorage?.getItem("tenddoo-fill-ltm") !== "1") {
        setLtmAutomationActive(false);
        return {
          ok: true,
          stopped: true,
          message: `LTM automation stopped after ${completed.join(", ")}.`,
        };
      }
    }
  } catch (error) {
    setLtmAutomationActive(false);
    throw error;
  }

  if (!completed.length) {
    setLtmAutomationActive(false);
    throw new Error("No supported LTM Fill automation was available.");
  }
  setLtmAutomationActive(false);
  return {
    ok: true,
    message: `LTM automation completed serially: ${completed.join(", ")}.`,
  };
}

async function waitForPendingReEncrypt(timeout = 120000) {
  // ReEncrypt is started by the form-specific content script after Save
  // returns to Tender Preparation. Give that script a chance to queue the
  // navigation before Fill LTM decides to open the next form.
  await new Promise((resolve) => window.setTimeout(resolve, 500));
  const deadline = Date.now() + timeout;
  let sawPendingNavigation = false;

  while (Date.now() < deadline) {
    let pending;
    try {
      pending = (await chrome.storage.local.get("pendingDecryptNavigation"))
        ?.pendingDecryptNavigation;
    } catch (error) {
      console.warn("[Footer menu] Could not inspect ReEncrypt state:", error);
      return;
    }

    if (pending) sawPendingNavigation = true;
    if (sawPendingNavigation && !pending) return;
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }

  throw new Error("ReEncrypt did not finish before the next LTM form started.");
}

async function runQueuedLtmReEncrypt() {
  if (window.sessionStorage?.getItem("inply-ltm-reencrypt-pending") !== "1")
    return;
  await new Promise((resolve) => window.setTimeout(resolve, 500));
  if (typeof window.TenddooReEncryptFetch?.run !== "function") {
    throw new Error("ReEncrypt Fetch is not ready yet.");
  }
  const result = await window.TenddooReEncryptFetch.run();
  if (!result?.ok)
    throw new Error(result?.message || "Could not run ReEncrypt Fetch.");
  window.sessionStorage.removeItem("inply-ltm-reencrypt-pending");
  await waitForPendingReEncrypt();
}

function detectCurrentLtmForm() {
  const text = String(document.body?.innerText || "")
    .replace(/\s+/g, " ")
    .toLowerCase();
  const markers = [
    ["e_tender_submission_letter", "e-pw2b-1"],
    ["tenderer_information", "e-pw2b-2"],
    ["personnel_information", "e-pw2b-3"],
    ["activities_form", "activities form"],
    ["tenderers_quoted_price", "tenderer's quoted price"],
  ];
  const match = markers.find(([, marker]) => text.includes(marker));
  if (!match) {
    if (
      /priced bill of quantities|foundation part|ground floor|roof chilacotha|tubewell/i.test(
        text,
      )
    ) {
      return {
        formKey: "priced_bill_of_quantities",
        form: LTM_FORMS.priced_bill_of_quantities,
      };
    }
    return null;
  }
  return { formKey: match[0], form: LTM_FORMS[match[0]] };
}

function createPW2B2FetchButton() {
  return createActionButton("PW2B-2", async () => {
    if (typeof window.TenddooPw2b2Fetch?.run !== "function") {
      throw new Error(
        "The PW2B-2 fetch workflow is not ready yet. Reload the page and try again.",
      );
    }
    return window.TenddooPw2b2Fetch.run();
  });
}

async function fetchCommonDocLibrary() {
  const mapPage = await fetchTendererInformationMapPage();
  const destination = new URL("/DocumentBriefcaseSrBean", window.location.href);
  destination.search = new URLSearchParams({
    work: "fetchunmapped",
    action: "GetDocumentsWithPagingCommon",
    type: "unmap",
    _search: "false",
    nd: String(Date.now()),
    rows: "45",
    page: "1",
    sidx: "",
    sord: "asc",
  }).toString();

  const response = await fetch(destination.href, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Could not fetch unmapped files (HTTP ${response.status}).`);

  const xml = await response.text();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("The unmapped files response was not valid XML.");

  const files = Array.from(doc.querySelectorAll("row"))
    .map((row) => {
      const cells = row.querySelectorAll("cell");
      const fileName = String(cells[1]?.textContent || "").replace(/\s+/g, " ").trim();
      const id = String(row.getAttribute("id") || "").trim();
      if (!id || !fileName) return null;
      return {
        id,
        serial: String(cells[0]?.textContent || "").trim(),
        fileName,
        signature: String(cells[3]?.textContent || "").trim(),
      };
    })
    .filter(Boolean);

  const data = { files, documentTypes: mapPage.documentTypes, mapPage };
  window.TenddooCommonDocLib = data;
  await openCommonDocLibraryDialog(data);
  return {
    ok: true,
    fileCount: files.length,
    message: `Read ${files.length} common document library file${files.length === 1 ? "" : "s"}.`,
  };
}

window.TenddooCommonDocLibFetch = { run: fetchCommonDocLibrary };

async function fetchTendererInformationMapPage() {
  const link = Array.from(document.querySelectorAll('a[href*="TendererFormDocMapLTM.jsp"]'))
    .find((anchor) => /tenderer information form|e-?pw2b-?2/i.test(anchor.closest("tr")?.textContent || ""));
  if (!link) throw new Error("Open Tender Preparation with the Tenderer Information Form row before applying assignments.");

  const destination = new URL(link.getAttribute("href"), window.location.href);
  if (destination.origin !== window.location.origin || destination.pathname !== "/tenderer/TendererFormDocMapLTM.jsp") {
    throw new Error("The Tenderer Information Form Map link is not a valid eProcure page.");
  }

  const response = await fetch(destination.href, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Could not fetch the Tenderer Information Form Map page (HTTP ${response.status}).`);

  const html = await response.text();
  const finalUrl = new URL(response.url || destination.href, destination.href);
  if (finalUrl.origin !== destination.origin || finalUrl.pathname !== destination.pathname) {
    throw new Error("eProcure redirected the Map request away from the Tenderer Information Form page. Confirm your session and try again.");
  }

  const mapDocument = new DOMParser().parseFromString(html, "text/html");
  if (!mapDocument.body?.textContent?.trim()) {
    throw new Error("The Tenderer Information Form Map page returned an empty response.");
  }

  const mapForm = mapDocument.querySelector("form#form1") || mapDocument.querySelector("form");
  const mapLotField = mapDocument.querySelector('input[name="maplotid"]#maplotid');
  const mapDocumentType = mapDocument.querySelector('select[name="manDocId"]#manDocId');
  const mapButton = mapDocument.querySelector('input[name="btnMap"]#btnMap');
  const missingControls = [
    !mapForm && "form",
    !mapLotField && "maplotid",
    !mapDocumentType && "manDocId",
    !mapButton && "Map button",
  ].filter(Boolean);
  if (missingControls.length) {
    throw new Error(`Tenderer Information Form Map page is missing ${missingControls.join(", ")}.`);
  }
  const documentTypes = Array.from(mapDocumentType.options)
    .map((option) => ({
      id: option.value.trim(),
      label: String(option.textContent || "").replace(/\s+/g, " ").trim(),
    }))
    .filter((option) => option.id && option.label);
  if (!documentTypes.length) throw new Error("The Map page document-type selector has no options.");

  window.TenddooTendererInformationMap = {
    url: destination.href,
    title: mapDocument.title,
    formFields: Array.from(mapDocument.querySelectorAll("form input, form select, form textarea"))
      .map((field) => ({ name: field.name, id: field.id, type: field.type || field.tagName.toLowerCase() })),
  };
  return { url: destination.href, document: mapDocument, documentTypes };
}

async function openCommonDocLibraryDialog(data) {
  const assignmentKey = "tenddooCommonDocumentAssignments";
  const stored = await chrome.storage.local.get(assignmentKey);
  const assignments = stored?.[assignmentKey] || {};
  document.getElementById("tenddoo-common-doc-dialog")?.remove();

  const dialog = document.createElement("section");
  dialog.id = "tenddoo-common-doc-dialog";
  dialog.className = "tenddoo-ltm-editor-dialog tenddoo-common-doc-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "Common document library");

  const header = document.createElement("div");
  header.className = "tenddoo-ltm-editor-header";
  const title = document.createElement("strong");
  title.textContent = "Common Document Library";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.title = "Close";
  close.addEventListener("click", () => dialog.remove());
  header.append(title, close);

  const body = document.createElement("div");
  body.className = "tenddoo-ltm-editor-body tenddoo-common-doc-body";

  const status = document.createElement("p");
  status.className = "tenddoo-common-doc-status";
  status.setAttribute("role", "status");
  const selectionSummary = document.createElement("div");
  selectionSummary.className = "tenddoo-common-doc-summary";
  selectionSummary.setAttribute("aria-live", "polite");
  const assignmentControls = document.createElement("div");
  assignmentControls.className = "tenddoo-common-doc-controls";
  const typeSelect = document.createElement("select");
  typeSelect.setAttribute("aria-label", "Assign selected files to document type");
  const typePlaceholder = document.createElement("option");
  typePlaceholder.value = "";
  typePlaceholder.textContent = "Choose document type";
  typeSelect.append(typePlaceholder);
  for (const documentType of data.documentTypes) {
    const option = document.createElement("option");
    option.value = documentType.id;
    option.textContent = documentType.label;
    typeSelect.append(option);
  }
  const assignSelected = document.createElement("button");
  assignSelected.type = "button";
  assignSelected.textContent = "Assign selected";
  assignSelected.disabled = true;
  const unassignSelected = document.createElement("button");
  unassignSelected.type = "button";
  unassignSelected.textContent = "Clear assignment";
  unassignSelected.disabled = true;
  assignmentControls.append(typeSelect, assignSelected, unassignSelected);
  const groups = document.createElement("div");
  groups.className = "tenddoo-common-doc-groups";
  body.append(status, selectionSummary, assignmentControls);
  const rows = [];
  let apply;
  const updateSelectionSummary = () => {
    const selectedByType = new Map(data.documentTypes.map(({ id }) => [id, 0]));
    const assignedByType = new Map(data.documentTypes.map(({ id }) => [id, 0]));
    let selectedCount = 0;
    let selectedUnassignedCount = 0;
    let assignedCount = 0;
    let unassignedCount = 0;
    for (const { checkbox, assignedTypeId } of rows) {
      if (assignedTypeId && assignedByType.has(assignedTypeId)) {
        assignedByType.set(assignedTypeId, assignedByType.get(assignedTypeId) + 1);
        assignedCount += 1;
      } else {
        unassignedCount += 1;
      }
      if (checkbox.checked) {
        selectedCount += 1;
        if (assignedTypeId && selectedByType.has(assignedTypeId)) {
          selectedByType.set(assignedTypeId, selectedByType.get(assignedTypeId) + 1);
        } else {
          selectedUnassignedCount += 1;
        }
      }
    }

    selectionSummary.replaceChildren();
    const total = document.createElement("strong");
    total.textContent = `Selected: ${selectedCount} · Assigned: ${assignedCount} · Unassigned: ${unassignedCount}`;
    selectionSummary.append(total);
    for (const documentType of data.documentTypes) {
      const count = document.createElement("span");
      count.className = "tenddoo-common-doc-count";
      count.textContent = `${documentType.label}: ${selectedByType.get(documentType.id)} selected`;
      selectionSummary.append(count);
    }
    const unassigned = document.createElement("span");
    unassigned.className = "tenddoo-common-doc-count tenddoo-common-doc-count-unassigned";
    unassigned.textContent = `Unassigned: ${selectedUnassignedCount} selected`;
    selectionSummary.append(unassigned);

    assignSelected.disabled = !selectedCount || !typeSelect.value;
    unassignSelected.disabled = !selectedCount;
    if (apply) apply.disabled = !rows.some(({ assignedTypeId }) => assignedTypeId);
  };
  const renderGroups = (openGroupId) => {
    const previouslyOpen = new Set(
      Array.from(groups.children)
        .filter((group) => group.open)
        .map((group) => group.dataset.typeId),
    );
    if (!groups.children.length) previouslyOpen.add("");
    groups.replaceChildren();
    const definitions = [
      { id: "", label: "Unassigned" },
      ...data.documentTypes.map(({ id, label }) => ({ id, label })),
    ];

    for (const definition of definitions) {
      const groupRows = rows.filter((row) => row.assignedTypeId === definition.id);
      const details = document.createElement("details");
      details.className = "tenddoo-common-doc-group";
      details.dataset.typeId = definition.id;
      details.open = definition.id === openGroupId || previouslyOpen.has(definition.id);
      const summary = document.createElement("summary");
      summary.textContent = `${definition.label} (${groupRows.length})`;
      details.append(summary);

      if (groupRows.length) {
        const table = document.createElement("table");
        table.className = "tenddoo-common-doc-table";
        const thead = document.createElement("thead");
        const headerRow = document.createElement("tr");
        for (const label of ["Select", "SL", "File name"]) {
          const th = document.createElement("th");
          th.textContent = label;
          headerRow.append(th);
        }
        thead.append(headerRow);
        const tbody = document.createElement("tbody");
        for (const row of groupRows) tbody.append(row.element);
        table.append(thead, tbody);
        details.append(table);
      } else {
        const empty = document.createElement("p");
        empty.className = "tenddoo-common-doc-group-empty";
        empty.textContent = "No files assigned.";
        details.append(empty);
      }
      groups.append(details);
    }
  };

  if (!data.files.length) {
    const empty = document.createElement("p");
    empty.className = "tenddoo-common-doc-empty";
    empty.textContent = "No uploaded files were found.";
    body.append(empty);
  } else {
    for (const file of data.files) {
      const row = document.createElement("tr");
      const checkboxCell = document.createElement("td");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = file.id;
      checkbox.setAttribute("aria-label", `Select file ${file.serial}: ${file.fileName}`);
      checkboxCell.append(checkbox);

      const serialCell = document.createElement("td");
      serialCell.textContent = file.serial;
      const nameCell = document.createElement("td");
      nameCell.textContent = file.fileName;
      row.append(checkboxCell, serialCell, nameCell);

      const assignmentKeyForFile = file.signature
        ? `signature:${file.signature.toLowerCase()}`
        : `name:${file.fileName.trim().toLowerCase()}`;
      const savedEntry = Object.entries(assignments).find(([key, value]) =>
        key === assignmentKeyForFile
        || (value?.signature && value.signature.toLowerCase() === String(file.signature || "").toLowerCase())
        || (value?.fileName && value.fileName.trim().toLowerCase() === file.fileName.trim().toLowerCase())
        || (value?.serial && value.serial === file.serial),
      );
      const saved = savedEntry?.[1];
      const savedType = data.documentTypes.find((type) =>
        type.id === saved?.documentTypeId
        || type.id === savedEntry?.[0]
        || type.label === saved?.documentType,
      );
      const rowData = { file, checkbox, element: row, assignedTypeId: savedType?.id || "" };
      rows.push(rowData);
      checkbox.addEventListener("change", () => {
        updateSelectionSummary();
      });
    }
    body.append(groups);
    renderGroups();
  }
  typeSelect.addEventListener("change", updateSelectionSummary);
  assignSelected.addEventListener("click", () => {
    const typeId = typeSelect.value;
    if (!typeId) return;
    for (const row of rows) {
      if (row.checkbox.checked) {
        row.assignedTypeId = typeId;
        row.checkbox.checked = false;
      }
    }
    typeSelect.value = "";
    renderGroups(typeId);
    updateSelectionSummary();
    status.textContent = "You have unapplied file assignments.";
    status.dataset.state = "pending";
  });
  unassignSelected.addEventListener("click", () => {
    for (const row of rows) {
      if (row.checkbox.checked) {
        row.assignedTypeId = "";
        row.checkbox.checked = false;
      }
    }
    renderGroups("");
    updateSelectionSummary();
    status.textContent = "You have unapplied file assignments.";
    status.dataset.state = "pending";
  });
  body._fileRows = rows;
  updateSelectionSummary();

  const footer = document.createElement("div");
  footer.className = "tenddoo-ltm-editor-footer";
  apply = document.createElement("button");
  apply.type = "button";
  apply.textContent = "Apply";
  apply.disabled = !rows.some(({ assignedTypeId }) => assignedTypeId);
  apply.addEventListener("click", async () => {
    apply.disabled = true;
    for (const { checkbox } of rows) {
      checkbox.disabled = true;
    }
    typeSelect.disabled = true;
    assignSelected.disabled = true;
    unassignSelected.disabled = true;
    status.textContent = "Submitting file assignments...";
    status.dataset.state = "pending";
    let submittedCount = 0;

    try {
      const assignedRows = rows.filter(({ assignedTypeId }) => assignedTypeId);
      if (!assignedRows.length) {
        throw new Error("Assign at least one file to a document type.");
      }
      const mapPage = await fetchTendererInformationMapPage();
      const mapSelections = [];
      const mapForm = mapPage.document.querySelector("form#form1") || mapPage.document.querySelector("form");
      const mapLotField = mapPage.document.querySelector('input[name="maplotid"]#maplotid');
      const mapDocumentType = mapPage.document.querySelector('select[name="manDocId"]#manDocId');
      const mapButton = mapPage.document.querySelector('input[name="btnMap"]#btnMap');
      if (!mapForm || !mapLotField || !mapDocumentType || !mapButton) {
        throw new Error("Could not find the Tenderer Information Map form controls.");
      }
      const mapUrl = new URL(mapPage.url);
      const tenderId = mapUrl.searchParams.get("tenderId");
      const formId = mapUrl.searchParams.get("formId");
      if (!tenderId || !formId) {
        throw new Error("The Tenderer Information Map link is missing tenderId or formId.");
      }

      for (const { file, assignedTypeId } of assignedRows) {
        const documentType = mapPage.documentTypes.find((option) => option.id === assignedTypeId);
        if (!documentType) {
          throw new Error("A file assignment uses a document type that is no longer available. Reopen the MAP dialog and try again.");
        }
        mapDocumentType.value = documentType.id;
        const requestUrl = new URL(mapUrl.href);
        requestUrl.search = new URLSearchParams({
          btnMap: mapButton.value,
          tenderId,
          formId,
          docIds: file.id,
        }).toString();
        const requestBody = new URLSearchParams({
          maplotid: mapLotField.value,
          manDocId: documentType.id,
          formId,
          tenderId,
        });
        const response = await fetch(requestUrl.href, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
          body: requestBody.toString(),
        });
        if (!response.ok) {
          throw new Error(`Mapping "${file.fileName}" failed (HTTP ${response.status}).`);
        }
        const finalUrl = new URL(response.url || requestUrl.href, requestUrl.href);
        if (finalUrl.origin !== mapUrl.origin || /login/i.test(finalUrl.pathname)) {
          throw new Error("eProcure redirected the Map submission to a login page. Confirm your session and try again.");
        }
        if (!response.redirected) {
          throw new Error(`The Map request for "${file.fileName}" did not return the expected redirect.`);
        }
        submittedCount += 1;
        mapSelections.push({
          documentTypeId: documentType.id,
          documentType: documentType.label,
          fileId: file.id,
          fileName: file.fileName,
          formData: Array.from(requestBody.entries()),
          responseUrl: finalUrl.href,
        });
      }
      window.TenddooCommonDocMapSelections = mapSelections;

      const next = { ...assignments };
      for (const file of data.files) {
        for (const [key, saved] of Object.entries(next)) {
          if ((saved?.signature && saved.signature.toLowerCase() === String(file.signature || "").toLowerCase())
            || (saved?.fileName && saved.fileName.trim().toLowerCase() === file.fileName.trim().toLowerCase())
            || (saved?.serial && saved.serial === file.serial)) {
            delete next[key];
          }
        }
      }
      for (const { file, assignedTypeId } of assignedRows) {
        const documentType = data.documentTypes.find((option) => option.id === assignedTypeId);
        const key = file.signature
          ? `signature:${file.signature.toLowerCase()}`
          : `name:${file.fileName.trim().toLowerCase()}`;
        next[key] = {
          documentTypeId: documentType.id,
          documentType: documentType.label,
          signature: file.signature,
          fileName: file.fileName,
          serial: file.serial,
        };
      }
      await chrome.storage.local.set({ [assignmentKey]: next });
      status.textContent = `Submitted ${mapSelections.length} mapping request${mapSelections.length === 1 ? "" : "s"} and saved the assignments. Verify the result in View Mapped Documents.`;
      status.dataset.state = "saved";
    } catch (error) {
      const partialMessage = submittedCount
        ? ` ${submittedCount} earlier mapping request${submittedCount === 1 ? " was" : "s were"} submitted; verify those files before retrying.`
        : "";
      status.textContent = `${error?.message || "Could not apply file assignments."}${partialMessage}`;
      status.dataset.state = "error";
    } finally {
      apply.disabled = !rows.some(({ assignedTypeId }) => assignedTypeId);
      typeSelect.disabled = false;
      for (const { checkbox } of rows) {
        checkbox.disabled = false;
      }
      updateSelectionSummary();
    }
  });
  footer.append(apply);

  dialog.append(header, body, footer);
  document.documentElement.append(dialog);
  enableDialogDragging(dialog, header);
}

function createMapButton() {
  const button = createActionButton("MAP", async () => {
    if (typeof window.TenddooCommonDocLibFetch?.run !== "function") {
      throw new Error("The common document library fetch workflow is not ready. Reload the page and try again.");
    }
    return window.TenddooCommonDocLibFetch.run();
  });
  button.setAttribute("data-footer-map-action", "true");
  button.disabled = true;
  return button;
}

function createFooterDivider() {
  const divider = document.createElement("div");
  divider.className = "footer-divider";
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-orientation", "vertical");
  return divider;
}

function enableFooterDragging(menuHost, dragHandle) {
  let drag = null;

  const startDrag = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    const rect = menuHost.getBoundingClientRect();
    menuHost.style.left = `${rect.left}px`;
    menuHost.style.top = `${rect.top}px`;
    menuHost.style.right = "auto";
    menuHost.style.bottom = "auto";
    menuHost.style.width = `${rect.width}px`;
    drag = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    dragHandle.setPointerCapture?.(event.pointerId);
    dragHandle.classList.add("dragging");
    event.preventDefault();
  };

  const moveDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const rect = menuHost.getBoundingClientRect();
    const left = Math.max(
      0,
      Math.min(window.innerWidth - rect.width, event.clientX - drag.offsetX),
    );
    const top = Math.max(
      0,
      Math.min(window.innerHeight - rect.height, event.clientY - drag.offsetY),
    );
    menuHost.style.left = `${left}px`;
    menuHost.style.top = `${top}px`;
  };

  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragHandle.releasePointerCapture?.(event.pointerId);
    dragHandle.classList.remove("dragging");
    drag = null;
  };

  dragHandle.addEventListener("pointerdown", startDrag);
  dragHandle.addEventListener("pointermove", moveDrag);
  dragHandle.addEventListener("pointerup", endDrag);
  dragHandle.addEventListener("pointercancel", endDrag);
}

function createPW2B1FetchButton() {
  return createActionButton("PW2B-1", async () => {
    if (typeof window.TenddooPw2b1Fetch?.run !== "function") {
      throw new Error(
        "The PW2B-1 fetch workflow is not ready yet. Reload the page and try again.",
      );
    }
    return window.TenddooPw2b1Fetch.run();
  });
}

function createReEncryptFetchButton() {
  return createActionButton("ReEncrypt", async () => {
    if (typeof window.TenddooReEncryptFetch?.run !== "function") {
      throw new Error(
        "The fetch-based ReEncrypt workflow is not ready yet. Reload the page and try again.",
      );
    }
    return window.TenddooReEncryptFetch.run();
  });
}

function createPW2B3FetchButton() {
  return createActionButton("PW2B-3", async () => {
    if (typeof window.TenddooPw2b3Fetch?.run !== "function") {
      throw new Error(
        "The PW2B-3 fetch workflow is not ready yet. Reload the page and try again.",
      );
    }
    return window.TenddooPw2b3Fetch.run();
  });
}

function createActivitiesFetchButton() {
  return createActionButton("Activities", async () => {
    if (typeof window.TenddooActivitiesFetch?.run !== "function") {
      throw new Error(
        "The Activities fetch workflow is not ready yet. Reload the page and try again.",
      );
    }
    return window.TenddooActivitiesFetch.run();
  });
}

function createBoqFetchButton() {
  return createActionButton("BOQ", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (typeof window.TenddooBoqFetch?.run === "function") {
        return window.TenddooBoqFetch.run();
      }
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    throw new Error(
      "The BOQ fetch workflow is not loaded. Rebuild and reload the extension, then reload this page.",
    );
  });
}

function createLessFetchButton() {
  return createActionButton("Less-5", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (typeof window.TenddooLessFetch?.run === "function") {
        return window.TenddooLessFetch.run();
      }
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    throw new Error(
      "The Less-5 fetch workflow is not loaded. Rebuild and reload the extension, then reload this page.",
    );
  });
}

function createPassiveFooterButton(label) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.innerText = label;
  return button;
}

function createFooterNumberInput(id, placeholder, defaultValue = "") {
  const input = document.createElement("input");
  input.id = id;
  input.type = "number";
  input.inputMode = "numeric";
  input.min = "0";
  input.placeholder = placeholder;
  input.value = defaultValue;
  input.title = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.className = "footer-input";
  if (input.style) {
    input.style.width = "56px";
    input.style.minWidth = "56px";
    input.style.maxWidth = "56px";
  }
  return input;
}

function createActionButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.innerText = label;
  const processLabels = new Set([
    "PW2B-1",
    "PW2B-2",
    "PW2B-3",
    "Activities",
    "BOQ",
    "Less-5",
    "ReEncrypt",
  ]);
  if (processLabels.has(label)) {
    button.setAttribute("data-footer-process-action", "true");
  }
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    if (processLabels.has(label)) {
      [...(document.querySelectorAll?.("#tenddoo-footer-menu button[data-footer-process-action]") || [])]
        .forEach((control) => { control.disabled = true; });
    }
    button.disabled = true;
    button.textContent = `${label}...`;
    button.innerText = `${label}...`;
    try {
      const result = await action();
      if (result && result.ok === false)
        throw new Error(result.message || `${label} failed.`);
      button.title = result?.message || `${label} completed.`;
      button.textContent = "Done";
      button.innerText = "Done";
    } catch (error) {
      console.error(`[Footer menu] ${label} failed:`, error);
      button.title = error?.message || `${label} failed.`;
      button.textContent = "Failed";
      button.innerText = "Failed";
      window.alert(error?.message || `${label} failed.`);
    } finally {
      window.setTimeout(() => {
        button.disabled = false;
        button.textContent = label;
        button.innerText = label;
        syncFooterProcessAvailability();
      }, 1200);
    }
  });
  return button;
}

function findPreparationFormLink(formKey) {
  const links = [
    ...document.querySelectorAll('a[href*="BidFormLTM.jsp"]'),
  ].filter((link) => !/action=/i.test(link.getAttribute("href") || ""));
  const patterns = {
    priced_bill_of_quantities: /boq|priced\s+bill|bill\s+of\s+quantit/i,
    tenderers_quoted_price: /quoted\s+price|less\s*-?\s*5/i,
  };
  return (
    links.find((link) =>
      patterns[formKey]?.test(link.closest("tr")?.textContent || ""),
    ) ||
    links[0] ||
    null
  );
}

async function fillSignEncryptSave({ formKey, form, pendingKey }) {
  let automationForm = form;
  if (formKey === "tenderer_information") {
    const stored = await chrome.storage.local.get([
      "tenddooLtmFormValues",
      "activeExtensionCustomer",
    ]);
    const savedValues = stored?.tenddooLtmFormValues?.[formKey] || {};
    const values = { ...form.values, ...savedValues };
    for (const section of Object.keys(form.values || {})) {
      values[section] = {
        ...(form.values[section] || {}),
        ...(savedValues[section] || {}),
      };
    }
    const customer = stored?.activeExtensionCustomer || {};
    const details = { ...(values.tenderer_details || {}) };
    if (
      !String(details.tenderers_legal_title || "").trim() &&
      customer.businessName
    ) {
      details.tenderers_legal_title = customer.businessName;
    }
    if (
      !String(details.tenderers_registered_address || "").trim() &&
      customer.registeredAddress
    ) {
      details.tenderers_registered_address = customer.registeredAddress;
    }
    values.tenderer_details = details;
    automationForm = { ...form, values };
  }
  if (formKey === "tenderers_quoted_price") {
    window.sessionStorage?.setItem("inply-less-reencrypt-pending", "1");
  }
  if (formKey === "tenderer_information") {
    window.sessionStorage?.setItem("inply-ltm-reencrypt-pending", "1");
  }
  console.info("[BOQ] Fill/sign/encrypt/save started", {
    formKey,
    page: window.location.href,
  });
  const filled =
    formKey === "activities_form"
      ? fillActivitiesForm(form)
      : await window.InplyContentRouter?.invoke("fillLtmForm", {
          formKey,
          form: automationForm,
        });
  if (!filled?.ok)
    throw new Error(
      filled?.message || `Could not fill ${automationForm.name}.`,
    );
  console.info("[BOQ] Fill completed", filled);

  const signed = await window.InplyContentRouter?.invoke("signAndVerify");
  if (!signed?.ok || !signed.verified) {
    throw new Error(
      signed?.message || `Could not sign ${automationForm.name}.`,
    );
  }
  console.info("[BOQ] Sign completed", signed);
  window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 1);

  const encrypted = await window.InplyContentRouter?.invoke("onlyEncrypt");
  if (!encrypted?.ok)
    throw new Error(
      encrypted?.message || `Could not encrypt ${automationForm.name}.`,
    );
  console.info("[BOQ] Encryption completed", encrypted);
  window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 2);
  await new Promise((resolve) => window.setTimeout(resolve, 500));

  if (pendingKey) window.sessionStorage?.removeItem(pendingKey);
  const saved = await window.InplyContentRouter?.invoke("save");
  if (!saved?.ok)
    throw new Error(saved?.message || `Could not save ${automationForm.name}.`);
  console.info("[BOQ] Save completed", saved);
  window.TenddooLtmProgress?.set(window.TenddooLtmProgress.currentFormId(), 3);
  return {
    ok: true,
    message: `${automationForm.name} filled, signed, encrypted, and saved.`,
  };
}

function fillActivitiesForm(form) {
  const fields = [
    ...document.querySelectorAll('input[placeholder="Number of Days"]'),
  ].filter((field) => !field.disabled && !field.readOnly);
  const values = Object.values(form.values?.activity || {});

  if (!fields.length || values.length < 2) {
    return {
      ok: false,
      message:
        "The Activities duration controls were not found. Open the Activities form and try again.",
    };
  }

  fields.forEach((field, index) => {
    const value = String(values[index % values.length] ?? "");
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (setter) setter.call(field, value);
    else field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.dispatchEvent(new Event("blur", { bubbles: false }));
  });
  return { ok: true, count: fields.length };
}

function resumeFillLtm() {
  if (window.sessionStorage?.getItem("tenddoo-fill-ltm") !== "1") return;
  if (isTenderPreparationPage()) {
    if (window.sessionStorage?.getItem("inply-boq-fill-ltm") === "1") return;
    void runQueuedLtmReEncrypt()
      .then(() => waitForPendingReEncrypt())
      .then(() => waitForNextLtmFillLink())
      .then((fill) => {
        if (!fill) {
          setLtmAutomationActive(false);
          return;
        }
        if (isPw2b1FillLink(fill)) {
          startPw2b1FromLtmQueue();
          return;
        }
        if (isPw2b2FillLink(fill)) {
          startPw2b2FromLtmQueue();
          return;
        }
        if (isPw2b3FillLink(fill)) {
          startPw2b3FromLtmQueue();
          return;
        }
        if (isBoqFillLink(fill)) {
          startBoqFromLtmQueue();
          return;
        }
        if (isActivitiesFillLink(fill)) {
          startActivitiesFromLtmQueue();
          return;
        }
        if (isLessFillLink(fill)) {
          startLessFromLtmQueue();
          return;
        }
        fill.target = "_self";
        fill.click();
      })
      .catch((error) => {
        setLtmAutomationActive(false);
        console.error("[Footer menu] Fill LTM ReEncrypt failed:", error);
        window.alert(error?.message || "Fill LTM ReEncrypt failed.");
      });
    return;
  }
  const form = detectCurrentLtmForm();
  if (!form) return;
  if (form.formKey === "e_tender_submission_letter") {
    try {
      startPw2b1FromLtmQueue();
    } catch (error) {
      setLtmAutomationActive(false);
      console.error(
        "[Footer menu] Could not resume PW2B-1 Fetch in Fill LTM:",
        error,
      );
      window.alert(error?.message || "PW2B-1 Fetch control was not found.");
    }
    return;
  }
  void fillSignEncryptSave(form).catch((error) => {
    setLtmAutomationActive(false);
    console.error("[Footer menu] Fill LTM failed:", error);
    window.alert(error?.message || "Fill LTM failed.");
  });
}

function resumeAutomatedForm(formKey, pendingKey) {
  if (window.sessionStorage?.getItem(pendingKey) !== "1") return;
  if (isTenderPreparationPage()) return;
  const form = detectCurrentLtmForm();
  if (form?.formKey !== formKey) return;
  void fillSignEncryptSave({ ...form, pendingKey }).catch((error) => {
    window.sessionStorage?.removeItem(pendingKey);
    console.error(`[Footer menu] ${formKey} failed:`, error);
    window.alert(error?.message || `${formKey} failed.`);
  });
}

function runFooterAction(button, label, action) {
  if (button.disabled) return;
  console.info(`[BOQ] Footer action started: ${label}`);
  button.disabled = true;
  button.textContent = `${label}...`;
  button.innerText = `${label}...`;
  Promise.resolve()
    .then(action)
    .then((result) => {
      if (result && result.ok === false)
        throw new Error(result.message || `${label} failed.`);
      button.title = result?.message || `${label} completed.`;
      button.textContent = "Done";
      button.innerText = "Done";
    })
    .catch((error) => {
      console.error(`[Footer menu] ${label} failed:`, error);
      button.title = error?.message || `${label} failed.`;
      button.textContent = "Failed";
      button.innerText = "Failed";
      window.alert(error?.message || `${label} failed.`);
    })
    .finally(() => {
      window.setTimeout(() => {
        button.disabled = false;
        button.textContent = label;
        button.innerText = label;
      }, 1200);
    });
}

function cloneValues(values) {
  return JSON.parse(JSON.stringify(values || {}));
}

async function openLtmEditorDialog(formKey) {
  const form = LTM_FORMS[formKey];
  if (!form?.values)
    throw new Error("This LTM form has no editable preset values.");

  document.getElementById("tenddoo-ltm-editor-dialog")?.remove();
  const stored = await chrome.storage.local.get([
    "tenddooLtmFormValues",
    "activeExtensionCustomer",
  ]);
  const savedValues = stored?.tenddooLtmFormValues?.[formKey];
  if (savedValues) {
    form.values = {
      ...form.values,
      ...savedValues,
    };
    for (const section of Object.keys(form.values)) {
      form.values[section] = {
        ...form.values[section],
        ...(savedValues[section] || {}),
      };
    }
  }
  const customer = stored?.activeExtensionCustomer || {};
  if (formKey === "tenderer_information") {
    const details = form.values.tenderer_details || {};
    if (
      !String(details.tenderers_legal_title || "").trim() &&
      customer.businessName
    ) {
      details.tenderers_legal_title = customer.businessName;
    }
    if (
      !String(details.tenderers_registered_address || "").trim() &&
      customer.registeredAddress
    ) {
      details.tenderers_registered_address = customer.registeredAddress;
    }
    form.values.tenderer_details = details;
  }

  const dialog = document.createElement("section");
  dialog.id = "tenddoo-ltm-editor-dialog";
  dialog.className = "tenddoo-ltm-editor-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", form.name);

  const header = document.createElement("div");
  header.className = "tenddoo-ltm-editor-header";
  const title = document.createElement("strong");
  title.textContent = form.name;
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.title = "Close";
  close.addEventListener("click", () => dialog.remove());
  header.append(title, close);

  const body = document.createElement("div");
  body.className = "tenddoo-ltm-editor-body";
  for (const [sectionKey, fields] of Object.entries(form.values)) {
    const section = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = sectionKey.replaceAll("_", " ");
    section.append(legend);
    for (const [fieldKey, value] of Object.entries(fields)) {
      const label = document.createElement("label");
      label.textContent = fieldKey.replaceAll("_", " ");
      const input = document.createElement("input");
      input.type = "text";
      input.value = String(value ?? "");
      input.addEventListener("input", () => {
        form.values[sectionKey][fieldKey] = input.value;
      });
      label.append(input);
      section.append(label);
    }
    body.append(section);
  }

  const footer = document.createElement("div");
  footer.className = "tenddoo-ltm-editor-footer";
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save values";
  save.addEventListener("click", async () => {
    save.disabled = true;
    try {
      const current = await chrome.storage.local.get("tenddooLtmFormValues");
      await chrome.storage.local.set({
        tenddooLtmFormValues: {
          ...(current?.tenddooLtmFormValues || {}),
          [formKey]: cloneValues(form.values),
        },
      });
      save.textContent = "Saved";
      window.setTimeout(() => {
        save.disabled = false;
        save.textContent = "Save values";
      }, 1000);
    } catch (error) {
      save.disabled = false;
      window.alert(error?.message || "Could not save LTM values.");
    }
  });
  footer.append(save);

  dialog.append(header, body, footer);
  document.documentElement.append(dialog);
  enableDialogDragging(dialog, header);
  return { ok: true, message: `${form.name} editor opened.` };
}

function enableDialogDragging(dialog, handle) {
  let drag = null;
  handle.addEventListener("pointerdown", (event) => {
    if (
      event.target.closest("button") ||
      (event.button !== undefined && event.button !== 0)
    )
      return;
    const rect = dialog.getBoundingClientRect();
    dialog.style.left = `${rect.left}px`;
    dialog.style.top = `${rect.top}px`;
    dialog.style.right = "auto";
    dialog.style.bottom = "auto";
    drag = {
      id: event.pointerId,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const rect = dialog.getBoundingClientRect();
    dialog.style.left = `${Math.max(0, Math.min(innerWidth - rect.width, event.clientX - drag.x))}px`;
    dialog.style.top = `${Math.max(0, Math.min(innerHeight - rect.height, event.clientY - drag.y))}px`;
  });
  const end = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    handle.releasePointerCapture?.(event.pointerId);
    drag = null;
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

// Footer menu
function addFooterMenu() {
  const menuHost = document.createElement("div");
  menuHost.id = "tenddoo-footer-menu";
  menuHost.setAttribute("role", "region");
  menuHost.setAttribute("aria-label", "Tenddoo quick navigation");

  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "eProcure actions");

  const dragHandle = document.createElement("span");
  dragHandle.className = "footer-drag-handle";
  dragHandle.textContent = "⠿";
  dragHandle.title = "Drag toolbar";
  dragHandle.setAttribute("role", "button");
  dragHandle.setAttribute("aria-label", "Drag toolbar");

  nav.append(
    dragHandle,
    createPW2B1FetchButton(),
    createFooterDivider(),
    createPW2B2FetchButton(),
    createFooterDivider(),
    createPW2B3FetchButton(),
    createFooterDivider(),
    createFooterNumberInput("tenddoo-activities-start-days", "Start days", "5"),
    createFooterNumberInput(
      "tenddoo-activities-duration-days",
      "Duration",
      "20",
    ),
    createActivitiesFetchButton(),
    createFooterDivider(),
    createBoqFetchButton(),
    createLessFetchButton(),
    createFooterDivider(),
    createReEncryptFetchButton(),
    createMapButton(),
    createFooterDivider(),
    createFillLTMButton(),
    createLtmFetchTestButton(),
    createStopAutomationButton(),
  );

  menuHost.append(nav);
  document.documentElement.append(menuHost);
  syncFooterProcessAvailability();
  enableFooterDragging(menuHost, dragHandle);
}

window.TenddooFooterActions = {
  forms: LTM_FORMS,
  run: runFooterAction,
  async stopAutomation() {
    const sessionKeys = [
      "tenddoo-fill-ltm",
      "tenddoo-priced_bill_of_quantities",
      "tenddoo-tenderers_quoted_price",
      "inply-boq-queue",
      "inply-boq-current",
      "inply-boq-fill-ltm",
      "inply-boq-reencrypt-pending",
      "inply-ltm-reencrypt-pending",
    ];
    sessionKeys.forEach((key) => window.sessionStorage?.removeItem(key));
    setLtmAutomationActive(false);
    if (window.name?.startsWith("tenddoo-boq-state:")) window.name = "";
    await chrome.storage.local.remove([
      "pendingDecryptNavigation",
      "pendingEncryptAndSave",
      "pendingSignEncryptSave",
    ]);
    return { ok: true, message: "Automation stopped." };
  },
  openEditor(formKey) {
    return openLtmEditorDialog(formKey);
  },
  runForm(label, formKey, form) {
    return async () => {
      const pendingKey = `tenddoo-${formKey}`;
      if (isTenderPreparationPage()) {
        const link = findPreparationFormLink(formKey);
        if (!link)
          throw new Error(
            `${label} Fill link was not found on Tender Preparation.`,
          );
        window.TenddooLtmProgress?.setFromLink(link, 1);
        window.sessionStorage?.setItem(pendingKey, "1");
        link.target = "_self";
        link.click();
        return { ok: true, message: `Opened ${form.name}.` };
      }
      return fillSignEncryptSave({ formKey, form, pendingKey });
    };
  },
  resumeFillLtm,
};

function hasLogoutControl() {
  const candidates = document.querySelectorAll
    ? [
        ...document.querySelectorAll(
          "a, button, input[type='button'], input[type='submit']",
        ),
      ]
    : [document.querySelector('a[href*="Logout"]')].filter(Boolean);
  return candidates.some((element) => {
    const href = element.getAttribute?.("href") || "";
    const label =
      element.textContent ||
      element.value ||
      element.getAttribute?.("aria-label") ||
      element.title ||
      "";
    const identity = [element.id, element.name, element.className]
      .filter((value) => typeof value === "string")
      .join(" ");
    return /logout/i.test(`${href} ${label} ${identity}`);
  });
}

if (window.location.hostname === "www.eprocure.gov.bd") {
  const syncFooterMenu = () => {
    const isLoggedIn = hasLogoutControl();
    const menu = document.getElementById("tenddoo-footer-menu");

    if (isLoggedIn && !menu) addFooterMenu();
    else if (!isLoggedIn && menu) menu.remove();
    if (menu || isLoggedIn) syncFooterProcessAvailability();
  };

  syncFooterMenu();
  window.addEventListener?.("tenddoo:ltm-forms-ready", syncFooterProcessAvailability);
  resumeFillLtm();
  resumeAutomatedForm(
    "priced_bill_of_quantities",
    "tenddoo-priced_bill_of_quantities",
  );
  resumeAutomatedForm(
    "tenderers_quoted_price",
    "tenddoo-tenderers_quoted_price",
  );
  const observer = new MutationObserver(syncFooterMenu);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "title"],
  });
}
