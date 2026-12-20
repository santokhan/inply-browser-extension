# Form type detection

This reusable function detects the form type without reading `#divFormName` or depending on a form name. It uses explicit
hidden metadata first, then matrix headers, table counts, input patterns, and formula signatures. An unknown or
ambiguous form returns `null`.

```javascript
function detectFormType(form) {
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
    const tables = matrices.flatMap(matrix =>
        [...matrix.querySelectorAll('tbody[id^="MainTable"]')]
    );
    const headers = matrices.flatMap(matrix =>
        [...matrix.querySelectorAll("th")].map(textOf)
    );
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
            // Estimate by PE is a visible variant of the priced BOQ form.
            return "priced_boq";
        }
    }

    // Personnel is a fallback only after the more specific tenderer structure.
    if (tableCount > 1 && has("name", "position")) {
        return "personnel_information";
    }

    // BOQ requires its own distinctive item/quantity/price headers.
    if (has("item description", "quantity", "unit price")) {
        return "priced_boq";
    }

    return null;
}
```

## Usage

```javascript
const formType = detectFormType(document.querySelector("#frmBidSubmit"));

console.log("Detected form:", formType);
```

## Expected results

| Structural evidence | Returned value |
| --- | --- |
| One matrix with `Description` and `Tenderer's Response` headers | `e_tender_submission_letter` |
| Three or more tenderer-information header groups | `tenderer_information` |
| `fType=activities`, or activity/day-duration headers | `activities_form` |
| Multiple matrices with personnel/experience headers | `personnel_information` |
| `Item Description`, `Quantity`, and `Unit Price` headers | `priced_boq` |
| `fType=TQP`, or `N_100` quoted-price signatures | `tenderers_quoted_price` |
| Quantity × unit-price, `TOTAL()`, and `WORD()` formulas | `priced_boq` |
| Missing or conflicting evidence | `null` |

This function returns only the form type key, making it easy to use throughout the extension.

`Estimate by PE` is a visible form variant, not a separate fillable type. Its quantity × unit-price formulas are
normalized to the existing `priced_boq` form key so the same BOQ preset and filling path are used.

## Activities Form details

The Activities Form sample has these reliable signatures:

| Property | Observed value |
| --- | --- |
| Explicit type | `#fType` has value `activities` |
| Price flag | `#hdnPriceBid` has value `no` |
| Matrix | One table in `#FormMatrix` with seven columns |
| Columns | Sr. No.; Activity Name; Description; Physical Progress (%); Sectional Name; Duration of Activity Start (In Days); Activity Duration (In Days) |
| Editable values | Two `Number of Days` text inputs, each with `maxlength="4"` and numeric validation |
| Formulas | No price, `TOTAL()`, `WORD()`, or multiplication formulas observed |

When inspecting the form markup directly, check the explicit activity type before the generic non-price branch:

```javascript
function identifyActivityForm(form) {
    const fType = form.querySelector("#fType")?.value?.trim().toLowerCase();

    if (fType === "activities") {
        return "activities_form";
    }

    return null;
}
```

`hdnPriceBid === "no"` is only a supporting signal because it is also used by other non-price forms. If `fType` is
missing, use the activity column headings and the two day-input fields as secondary evidence; do not classify every
non-price form as an Activities Form or Personnel Information.

## Tenderer Information Form details

The Tenderer Information sample has `fType="na"` and `hdnPriceBid="no"`, so neither value is unique enough to use
alone.

The form has four matrices in `#FormMatrix`:

| Matrix | Distinctive columns |
| --- | --- |
| Key personnel | Name; Position; Years of General Experience; Years of Specific Experience |
| Equipment | Type of Equipment; Condition; Owned, leased or to be purchased |
| Financing | Source of Financing; Amount Available |
| Eligibility | Tenderer's legal title; Tenderer's registered address |

All four matrices contain tenderer-entered text fields. The first three support selectable rows, and no price formulas,
`TOTAL()`, `WORD()`, or multiplication formulas were observed. The title and the combination of these four section
types should be checked before falling back to a generic non-price classification. The visible form name is not part of
this decision.

```javascript
function identifyTendererInformationForm(form) {
    const textOf = element => {
        const clone = element.cloneNode(true);
        clone.querySelectorAll("script, style").forEach(node => node.remove());
        return clone.textContent.replace(/\s+/g, " ").trim().toLowerCase();
    };
    const headers = [...form.querySelectorAll("#FormMatrix th")].map(textOf);

    const hasPersonnel = headers.includes("name") && headers.includes("position");
    const hasEquipment = headers.includes("type of equipment");
    const hasFinancing = headers.includes("source of financing");
    const hasEligibility = headers.includes("tenderer's legal title");

    if ([hasPersonnel, hasEquipment, hasFinancing, hasEligibility]
        .filter(Boolean).length >= 3) {
        return "tenderer_information";
    }

    return null;
}
```

## e-Tender Submission Letter details

The e-Tender Submission Letter sample has `fType="na"` and `hdnPriceBid="no"`. The hidden values are shared by other
non-price forms, so its matrix headers are the strongest identifiers.

Its `#FormMatrix` contains one two-column, one-row declaration table:

| Column | Meaning |
| --- | --- |
| `Description` | A long pre-filled commitment covering tender validity, security, eligibility, compliance, and the grand-summary price |
| `Tenderer's Response` | The tenderer's agreement response; the supplied sample contains `I Agree` |

The sample has one initially hidden response text input and no calculation formulas. A form with the
`Description` / `Tenderer's Response` pair should be classified as `e_tender_submission_letter` before generic
non-price rules are applied.

```javascript
function identifySubmissionLetter(form) {
    const textOf = element => {
        const clone = element.cloneNode(true);
        clone.querySelectorAll("script, style").forEach(node => node.remove());
        return clone.textContent.replace(/\s+/g, " ").trim().toLowerCase();
    };
    const headers = [...(form.querySelectorAll("#FormMatrix th") || [])]
        .map(textOf);

    if (headers.includes("description") &&
        headers.includes("tenderer's response")) {
        return "e_tender_submission_letter";
    }

    return null;
}
```

```javascript
switch (detectFormType(document.querySelector("#frmBidSubmit"))) {
    case "e_tender_submission_letter":
        // Handle submission letter
        break;

    case "tenderer_information":
        // Handle tenderer information
        break;

    case "activities_form":
        // Handle activity form
        break;

    case "personnel_information":
        // Handle personnel information
        break;

    case "priced_boq":
        // Handle BOQ
        break;

    case "tenderers_quoted_price":
        // Handle quoted price
        break;
}
```
