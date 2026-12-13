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
 * Reads the procurement nature and title for one ID from the search result table on
 * My Tenders or All Tenders. Columns are found by their header text, falling
 * back to the All Tenders column order. Returns `{ row }`, `{ notFound: true }`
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
