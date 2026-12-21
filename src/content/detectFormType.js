// Detect the current e-GP form from metadata and matrix structure.
// The function accepts a DOM form when called directly. When injected by the
// extension, it falls back to the page's #frmBidSubmit element.
export function detectFormType(formOrForms) {
  const form = formOrForms?.querySelector
    ? formOrForms
    : document.querySelector("#frmBidSubmit")
      || [...document.querySelectorAll("form")].find(candidate => candidate.querySelector("#FormMatrix"));

  if (!form) return null;

  const value = selector => form.querySelector(selector)?.value
    ?.trim()
    .toLowerCase() || "";
  const source = form.innerHTML.toLowerCase();
  const priceBid = value("#hdnPriceBid");
  const fType = value("#fType");
  const textOf = element => {
    const clone = element.cloneNode(true);
    clone.querySelectorAll("script, style").forEach(node => node.remove());
    return clone.textContent.replace(/\s+/g, " ").trim().toLowerCase();
  };

  // Some e-GP pages repeat the same id for several matrix tables.
  const matrices = [...form.querySelectorAll("#FormMatrix")];
  const tables = matrices.flatMap(matrix => [
    ...matrix.querySelectorAll('tbody[id^="MainTable"]')
  ]);
  const headers = matrices.flatMap(matrix => [
    ...matrix.querySelectorAll("th")
  ].map(textOf));
  const matrixSelectCount = matrices.reduce(
    (count, matrix) => count + matrix.querySelectorAll("select").length,
    0,
  );
  const formSelectCount = form.querySelectorAll("select").length;
  const has = (...names) => names.every(name => headers.includes(name));
  const tableCount = tables.length;

  // Explicit values are stronger than structural heuristics.
  if (fType === "activities") return "activities_form";
  if (fType === "tqp") return "tenderers_quoted_price";

  // Non-price forms with distinctive matrix structures.
  const isSubmissionLetter = tableCount === 1 &&
    has("description", "tenderer's response");

  const tendererSections = [
    has("name", "position", "years of general experience", "years of specific experience"),
    has("type of equipment", "condition"),
    has("source of financing", "amount available"),
    has("tenderer's legal title", "tenderer's registered address")
  ].filter(Boolean).length;

  if (isSubmissionLetter) return "e_tender_submission_letter";
  if (tendererSections >= 3) return "tenderer_information";

  const isActivities = has("activity name", "physical progress (%)") &&
    headers.some(header => header.includes("activity duration"));
  if (isActivities) return "activities_form";

  // Price forms are separated by their formula signatures.
  if (priceBid === "yes") {
    const hasN100 = /n_100/i.test(source);
    const hasQuantityPrice = /\b\d+\s*\*\s*\d+\b/.test(source);
    const hasWord = /word\s*\(/i.test(source);
    const hasTotal = /total\s*\(/i.test(source);

    if (hasN100 || (hasWord && hasTotal && !hasQuantityPrice)) {
      return "tenderers_quoted_price";
    }
    if (hasQuantityPrice && hasWord && hasTotal) {
      // Estimate-by-PE is another visible variant of the same fillable
      // priced-BOQ form category.
      return "priced_boq";
    }

    // BOQ pages can use different visible titles. Select controls inside a
    // price matrix are a stronger fill signature than the page heading.
    if (matrixSelectCount > 0 || formSelectCount > 0) return "priced_boq";
  }

  // Personnel is a fallback only after the more specific tenderer structure.
  if (tableCount > 1 && has("name", "position")) {
    return "personnel_information";
  }

  // BOQ requires its own distinctive item/quantity/price headers.
  const isPricedBoq = has("item description", "quantity", "unit price")
    || (headers.some(header => header.includes("description of item"))
      && headers.some(header => header.includes("quantity"))
      && headers.some(header => header.includes("unit rates or prices")));
  if (isPricedBoq
    || matrixSelectCount > 0 || formSelectCount > 0) {
    return "priced_boq";
  }

  return null;
}
