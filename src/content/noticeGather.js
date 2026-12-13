export async function readTenderResult(tenderId) {
  const table = document.querySelector("#resultTable");
  if (!table) return null;

  const headers = [...table.querySelectorAll("thead th")].map((cell) =>
    cell.innerText.replace(/\s+/g, " ").trim(),
  );
  const resultRows = [...table.querySelectorAll("tbody tr")]
    .map((tableRow) => {
      const [, tenderCell, natureCell, organizationCell, methodCell, dateCell] =
        tableRow.querySelectorAll("td");
      const [publishingDate = "", closingDate = ""] = (
        dateCell?.innerText.replace(/\s+/g, " ").trim() ||
        dateCell?.querySelector("a[title]")?.title ||
        ""
      )
        .split(",")
        .map((date) => date.trim());
      const [procurementType = "", procurementMethod = ""] = (
        methodCell?.innerText.replace(/\s+/g, " ").trim() || ""
      )
        .split(",")
        .map((value) => value.trim());
      // Only the first comma separates nature from title; the title itself
      // may contain commas and must be kept whole.
      const natureText = natureCell?.innerText.replace(/\s+/g, " ").trim() || "";
      const natureEnd = natureText.indexOf(",");
      const procurementNature = (
        natureEnd === -1 ? natureText : natureText.slice(0, natureEnd)
      ).trim();
      const title = natureEnd === -1 ? "" : natureText.slice(natureEnd + 1).trim();
      const [ministry = "", division = "", organization = "", pe = ""] = (
        organizationCell?.innerText.replace(/\s+/g, " ").trim() || ""
      )
        .split(",")
        .map((value) => value.trim());
      return {
        tenderID:
          tenderCell?.querySelector('input[name="id"]')?.value ||
          tenderCell?.innerText.trim().split(",")[0].trim() ||
          "",
        procurementNature,
        title,
        ministry,
        division,
        organization,
        pe,
        procurementType,
        procurementMethod,
        publishingDate,
        closingDate,
        hasExpectedColumns:
          tableRow.querySelectorAll("td").length === headers.length,
      };
    })
    .filter((row) => row.hasExpectedColumns);

  const expectedId = String(tenderId).trim();
  const matchingRow = resultRows.find((row) => row.tenderID === expectedId);
  if (!matchingRow) {
    return null;
  }

  const { hasExpectedColumns, ...tenderData } = matchingRow;
  return { rows: [tenderData] };
}
export function openTenderBrief(tenderId) {
  const expectedId = String(tenderId).trim();
  const rows = [...document.querySelectorAll("#resultTable tbody tr")];
  const matchingRow = rows.find((row) => {
    const id = row.querySelector('input[name="id"]')?.value
      || row.querySelectorAll("td")[1]?.innerText.trim().split(",")[0].trim();
    return id === expectedId;
  });
  if (!matchingRow) return { ok: false, message: "Tender row was not found." };

  const brief = matchingRow.querySelector('[id^="tenderBrief_"]');
  const anchor = brief?.closest("a");
  const formId = brief?.id.replace("tenderBrief_", "viewtenderform_");
  const form = formId ? document.getElementById(formId) : null;
  if (!anchor || !form) {
    return { ok: false, message: "Tender brief link was not found." };
  }

  form.target = "_self";
  anchor.click();
  return { ok: true };
}

export function readTenderPage() {
  if (!document.body?.innerText?.trim()) {
    return { ok: false, message: "Tender page text is empty." };
  }

  const normalize = (value) => value.replace(/\s+/g, " ").trim();
  const parseAmount = (value) => {
    const normalized = String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
    if (!normalized) return null;
    const amount = Number(normalized);
    return Number.isFinite(amount) ? amount : null;
  };
  const findLabeledValue = (pattern) => {
    for (const row of document.querySelectorAll("#print_area tr")) {
      const cells = [...row.cells];
      for (let index = 0; index < cells.length - 1; index += 1) {
        if (pattern.test(normalize(cells[index].innerText))) {
          const valueCell = cells.slice(index + 1).find((cell) => {
            const text = normalize(cell.innerText);
            return text && !cell.classList.contains("ff") && !/:$/.test(text);
          });
          return normalize(valueCell?.innerText || "");
        }
      }
    }
    return "";
  };

  let security = null;
  const securityTable = document.querySelector("#print_area table.tableList_1");
  if (securityTable) {
    const headerRow = [...securityTable.rows].find((row) =>
      [...row.cells].some((cell) => {
        const header = normalize(cell.innerText);
        return /tender\/proposal security/i.test(header) && /amount in bdt/i.test(header);
      }),
    );
    const securityColumn = headerRow
      ? [...headerRow.cells].findIndex((cell) => {
          const header = normalize(cell.innerText);
          return /tender\/proposal security/i.test(header) && /amount in bdt/i.test(header);
        })
      : -1;
    if (headerRow && securityColumn >= 0) {
      const amounts = [...securityTable.rows]
        .filter((row) => row !== headerRow && row.cells.length > securityColumn)
        .map((row) => parseAmount(row.cells[securityColumn]?.innerText));
      const validAmounts = amounts.filter((amount) => amount !== null);
      security = validAmounts.length
        ? validAmounts.reduce((total, amount) => total + amount, 0)
        : null;
    }
  }

  const price = parseAmount(findLabeledValue(/(?:tender\/proposal )?price(?: amount)?(?:\s*\(in bdt\))?/i)
    || findLabeledValue(/tender\/proposal document price\s*\(in bdt\)/i)
    || findLabeledValue(/bank draft(?: amount)?/i));
  let estimatedCost = parseAmount(findLabeledValue(
    /(?:estimated\s+(?:project\s+)?cost|estimated\s+(?:tender\s+)?value|project\s+cost|engineer(?:'s)?\s+estimate)/i,
  ));
  const formMatrix = document.querySelector("#FormMatrix");
  if (formMatrix) {
    const headerCells = [...formMatrix.querySelectorAll("#ColumnRow th")];
    const estimatedCostColumn = headerCells.findIndex((cell) =>
      /total\s+estimated\s+cost/i.test(normalize(cell.innerText)),
    );
    if (estimatedCostColumn >= 0) {
      const matrixAmounts = [...formMatrix.querySelectorAll("tbody tr:not(#ColumnRow)")]
        .map((row) => parseAmount(row.cells[estimatedCostColumn]?.innerText))
        .filter((amount) => amount !== null);
      if (matrixAmounts.length) estimatedCost = matrixAmounts[0];
    }
  }

  return {
    ok: true,
    security,
    price,
    estimatedCost,
  };
}
