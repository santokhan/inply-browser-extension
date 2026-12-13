// Page functions for the Award module. Each one is injected on its own with
// chrome.scripting.executeScript, so it must not reference anything outside
// its own body.

/**
 * Searches My Tenders (`page` "my") or All Tenders (`page` "all") for one
 * tender ID. When the tab is on another eProcure page it clicks the site's own
 * link and reports `navigated`, so the caller can wait for the page and call
 * this again.
 */
export function searchAwardTender(tenderId, page) {
  const id = String(tenderId ?? "").trim();
  const target = page === "all"
    ? {
      name: "All Tenders",
      path: "/AllTenders.jsp",
      links: ['a[href="/resources/common/AllTenders.jsp?h=f"]', 'a[href*="/AllTenders.jsp"]'],
    }
    : {
      name: "My Tenders",
      path: "/MyTenders.jsp",
      links: ["a#openMyTenders", 'a[href="/tenderer/MyTenders.jsp"]', 'a[href*="/MyTenders.jsp"]'],
    };
  const linkText = (anchor) => anchor.textContent.replace(/\s+/g, " ").trim();

  if (!window.location.pathname.endsWith(target.path)) {
    const link = target.links.map((selector) => document.querySelector(selector)).find(Boolean)
      || [...document.querySelectorAll("a")].find((anchor) => linkText(anchor) === target.name);
    if (!link) {
      return { ok: false, message: `${target.name} link not found on this page.` };
    }
    link.click();
    return { ok: true, navigated: true };
  }

  const selector = 'input[id="tenderId"], input[name="tenderId"]';
  const isVisible = (element) => element.getClientRects().length > 0
    && getComputedStyle(element).visibility !== "hidden";
  const field = [...document.querySelectorAll(selector)].find(isVisible)
    || document.querySelector(selector);
  const root = field?.form || document;
  const button = root.querySelector('#btnSearch, input[name="btnSearch"]')
    || document.querySelector("#btnSearch")
    || [...root.querySelectorAll('button, input[type="button"], input[type="submit"]')]
      .find((candidate) => (candidate.value || candidate.textContent || "")
        .trim().toLowerCase() === "search");
  if (!field || !button || button.disabled) {
    return { ok: false, retryable: true, message: `The ${target.name} search form is not ready.` };
  }

  // The portal renders this field without a name on some pages; without one
  // the form submission does not carry the tender ID.
  if (!field.name) field.name = "tenderId";
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setValue) setValue.call(field, id);
  else field.value = id;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  if (field.value.trim() !== id) {
    return { ok: false, message: "The tender ID could not be entered in the search field." };
  }

  button.click();
  return { ok: true, searchStarted: true };
}

/**
 * Reads the basic tender details for one ID from the search result table on
 * My Tenders or All Tenders. Columns are found by their header text, falling
 * back to the All Tenders column order. Returns `{ row }`, `{ notFound: true }`
 * when the table says it has no records, or null while results are loading.
 */
export function readAwardSearchRow(tenderId) {
  const text = (element) => element?.innerText.replace(/\s+/g, " ").trim() || "";
  const splitList = (value) => value.split(",").map((part) => part.trim());
  const expectedId = String(tenderId ?? "").trim();
  const cellId = (cell) => cell?.querySelector('input[name="id"]')?.value?.trim()
    || splitList(text(cell))[0];

  const tables = [document.querySelector("#resultTable"), ...document.querySelectorAll("table")]
    .filter(Boolean);
  for (const table of new Set(tables)) {
    const headerRow = table.querySelector("thead tr")
      || [...table.rows].find((row) => row.querySelector("th"));
    if (!headerRow) continue;
    const headers = [...headerRow.cells].map((cell) => text(cell).toLowerCase());
    const column = (pattern, fallback) => {
      const index = headers.findIndex((header) => pattern.test(header));
      return index === -1 ? fallback : index;
    };
    const idIndex = column(/tender.*id|proposal id/, 1);

    for (const row of table.querySelectorAll("tbody tr")) {
      if (row === headerRow) continue;
      const cells = [...row.cells];
      if (cells.length !== headers.length) continue;
      if (cellId(cells[idIndex]) !== expectedId) continue;

      // Only the first comma separates nature from title; titles can contain commas.
      const natureText = text(cells[column(/nature|title/, 2)]);
      const natureEnd = natureText.indexOf(",");
      const [ministry = "", division = "", organization = "", pe = ""] =
        splitList(text(cells[column(/ministry|organi[sz]ation|division/, 3)]));
      const [procurementType = "", procurementMethod = ""] =
        splitList(text(cells[column(/type|method/, 4)]));
      const dateCell = cells[column(/publish|closing|date/, 5)];
      const [publishingDate = "", closingDate = ""] = splitList(
        text(dateCell) || dateCell?.querySelector("a[title]")?.title || "",
      );

      return {
        row: {
          tenderID: expectedId,
          procurementNature: (natureEnd === -1 ? natureText : natureText.slice(0, natureEnd)).trim(),
          title: natureEnd === -1 ? "" : natureText.slice(natureEnd + 1).trim(),
          ministry,
          division,
          organization,
          pe,
          procurementType,
          procurementMethod,
          publishingDate,
          closingDate,
        },
      };
    }
  }

  const results = document.querySelector("#resultTable");
  if (results && /no (records?|data|tenders?) (found|available)/i.test(text(results))) {
    return { notFound: true };
  }
  return null;
}

/**
 * Reads award details (contractor, contract amount, award date, NOA
 * reference) from whatever award or NOA page is open, by matching labels in
 * label/value rows and in header/data tables. Only fields it finds are
 * returned.
 */
export function readAwardPageDetails(tenderId) {
  const bodyText = document.body?.innerText || "";
  if (!bodyText.trim()) return { ok: false, message: "The page has no text yet." };

  const normalize = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const label = (value) => normalize(value).replace(/[:*]+$/, "").trim();
  const patterns = {
    contractorName: /^(name of (the )?(contractor|tenderer|consultant|supplier|bidder)|contractor('s)? name|awarded to|successful (tenderer|bidder|consultant))/i,
    contractorAddress: /^(address of (the )?(contractor|tenderer|consultant|supplier|bidder)|contractor('s)? address)/i,
    contractAmount: /^(contract (amount|value|price)|award(ed)? (amount|value|price)|amount of (the )?contract)/i,
    estimatedCost: /^(official )?(estimated (project )?cost|estimated (tender )?value|cost estimate)/i,
    awardDate: /^(date of (notification of award|award|noa|contract award)|(contract )?award date|noa (issue )?date)/i,
    noaRef: /^(noa (no|ref|reference)|notification of award (no|ref|reference)|contract no)\b/i,
  };
  const details = {};
  const take = (field, value) => {
    const cleaned = normalize(value);
    if (cleaned && !details[field]) details[field] = cleaned;
  };

  for (const row of document.querySelectorAll("tr")) {
    const cells = [...row.cells];
    cells.forEach((cell, index) => {
      const cellLabel = label(cell.innerText);
      for (const [field, pattern] of Object.entries(patterns)) {
        if (!pattern.test(cellLabel)) continue;
        const valueCell = cells.slice(index + 1).find((candidate) => {
          const value = normalize(candidate.innerText);
          return value && value !== ":" && !/:$/.test(value);
        });
        if (valueCell) take(field, valueCell.innerText);
      }
    });
  }

  // Listing pages put labels in a header row and values in the rows below.
  for (const table of document.querySelectorAll("table")) {
    const rows = [...table.rows];
    const headerIndex = rows.findIndex((row) => [...row.cells].some((cell) =>
      Object.values(patterns).some((pattern) => pattern.test(label(cell.innerText)))));
    if (headerIndex === -1) continue;
    const headers = [...rows[headerIndex].cells].map((cell) => label(cell.innerText));
    const expectedId = String(tenderId ?? "").trim();
    const dataRow = rows.slice(headerIndex + 1).find((row) =>
      row.cells.length === headers.length
      && (!expectedId || normalize(row.innerText).includes(expectedId)))
      || rows.slice(headerIndex + 1).find((row) => row.cells.length === headers.length);
    if (!dataRow) continue;
    headers.forEach((header, index) => {
      for (const [field, pattern] of Object.entries(patterns)) {
        if (pattern.test(header)) take(field, dataRow.cells[index]?.innerText);
      }
    });
  }

  const toAmount = (value) => {
    const number = Number(String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, ""));
    return value && Number.isFinite(number) ? number : null;
  };
  for (const field of ["contractAmount", "estimatedCost"]) {
    if (field in details) {
      const amount = toAmount(details[field]);
      if (amount === null) delete details[field];
      else details[field] = amount;
    }
  }

  return {
    ok: true,
    details,
    mentionsTender: !tenderId || bodyText.includes(String(tenderId).trim()),
  };
}
