// Page functions for the Award module. Each one is injected on its own with
// chrome.scripting.executeScript, so it must not reference anything outside
// its own body.

/**
 * Searches My Tenders for one tender ID. When the tab is on another eProcure
 * page it clicks the site's own My Tenders link and reports `navigated`, so
 * the caller can wait for the page and call this again.
 */
export function searchAwardTender(tenderId) {
  const id = String(tenderId ?? "").trim();
  const target = {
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
 * Reads the procurement nature and title for one ID from the My Tenders
 * search result table. Columns are found by their header text, falling back
 * to the usual column order. Returns `{ row }`, `{ notFound: true }`
 * when the table says it has no records, or null while results are loading.
 */
export function readAwardSearchRow(tenderId) {
  const text = (element) => element?.innerText.replace(/\s+/g, " ").trim() || "";
  const expectedId = String(tenderId ?? "").trim();
  const cellId = (cell) => cell?.querySelector('input[name="id"]')?.value?.trim()
    || text(cell).split(",")[0].trim();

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
      return {
        row: {
          tenderID: expectedId,
          procurementNature: (natureEnd === -1 ? natureText : natureText.slice(0, natureEnd)).trim(),
          title: natureEnd === -1 ? "" : natureText.slice(natureEnd + 1).trim(),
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
 * Opens the Dashboard of one tender from the My Tenders result table,
 * preferring the Dashboard link in that tender's own row.
 */
export function openAwardTenderDashboard(tenderId) {
  const id = String(tenderId ?? "").trim();
  const dashboardIn = (root) =>
    root.querySelector('a[title="Dashboard"], a[href*="Dashboard.jsp"]')
    || root.querySelector('img[alt="Dashboard"], img[title="Dashboard"]')?.closest("a");
  const row = [...document.querySelectorAll("tbody tr")].find((candidate) =>
    candidate.querySelector('input[name="id"]')?.value?.trim() === id
    || candidate.innerText.split(/[\s,]+/).includes(id));
  const link = (row && dashboardIn(row)) || dashboardIn(document);
  if (!link) return { ok: false, message: `Dashboard link for tender ${id} not found.` };
  link.click();
  return { ok: true };
}

/** Clicks the NOA tab on a tender's Dashboard. */
export function openAwardNoaTab(tenderId) {
  const id = String(tenderId ?? "").trim();
  const links = [...document.querySelectorAll('a[href*="NOAListing.jsp"]')];
  const link = links.find((anchor) => new RegExp(`tenderid=${id}\\b`, "i").test(anchor.getAttribute("href")))
    || links[0]
    || [...document.querySelectorAll("a")].find((anchor) => anchor.textContent.trim() === "NOA");
  if (!link) return { ok: false, message: "NOA tab not found on the tender Dashboard." };
  link.click();
  return { ok: true };
}

/**
 * Reads the awarded contractor's business name from the NOA page, from either
 * a label/value row or a header column. Returns `{ businessName }`,
 * `{ notFound: true }` when the page says there are no records, or null when
 * no contractor name is shown yet.
 */
export function readAwardNoaContractor() {
  const text = (element) => element?.innerText.replace(/\s+/g, " ").trim() || "";
  const label = (element) => text(element).replace(/[:*]+$/, "").trim();
  const pattern = /^(name of (the )?(contractor|tenderer|consultant|supplier|bidder|company)|(contractor|tenderer|bidder|company)('s)? name|awarded to|successful (tenderer|bidder|consultant))/i;
  const isValue = (value) => value && value !== ":" && !/:$/.test(value);

  for (const row of document.querySelectorAll("tr")) {
    const cells = [...row.cells];
    const index = cells.findIndex((cell) => pattern.test(label(cell)));
    if (index === -1) continue;
    // Label/value row: the value sits to the right of the label.
    const value = cells.slice(index + 1).map(text).find(isValue);
    if (value) return { businessName: value };
    // Header row: the value sits in the same column of the next data row.
    const table = row.closest("table");
    const dataRow = [...(table?.rows ?? [])]
      .slice([...table.rows].indexOf(row) + 1)
      .find((candidate) => candidate.cells.length === cells.length);
    const columnValue = text(dataRow?.cells[index]);
    if (isValue(columnValue)) return { businessName: columnValue };
  }

  if (/no (records?|data|noa) (found|available)/i.test(text(document.body))) return { notFound: true };
  return null;
}
