import assert from "node:assert/strict";
import { test } from "node:test";
import { detectFormType } from "./detectFormType.js";

function textElement(text) {
  return {
    textContent: text,
    cloneNode: () => ({
      textContent: text,
      querySelectorAll: () => [],
    }),
  };
}

function matrix(headers, { tableCount = 1 } = {}) {
  return {
    querySelectorAll: selector => selector === "th"
      ? headers.map(textElement)
      : Array.from({ length: tableCount }, () => ({})),
  };
}

function form({ fType = "na", priceBid = "no", matrices = [], source = "" } = {}) {
  const matrixElements = matrices.map(item => matrix(item.headers, item));
  const values = {
    "#fType": fType,
    "#hdnPriceBid": priceBid,
  };

  return {
    innerHTML: source,
    querySelector: selector => values[selector] === undefined
      ? null
      : { value: values[selector] },
    querySelectorAll: selector => selector === "#FormMatrix"
      ? matrixElements
      : [],
  };
}

test("detects Activities Form from explicit metadata", () => {
  assert.equal(detectFormType(form({ fType: "activities" })), "activities_form");
});

test("detects Activities Form from matrix headers", () => {
  assert.equal(detectFormType(form({
    matrices: [{
      headers: ["Sr. No.", "Activity Name", "Description", "Physical Progress (%)", "Activity Duration (In Days)"],
    }],
  })), "activities_form");
});

test("detects Tenderer Information across repeated FormMatrix ids", () => {
  assert.equal(detectFormType(form({
    matrices: [
      { headers: ["Name", "Position", "Years of General Experience", "Years of Specific Experience"] },
      { headers: ["Type of Equipment", "Condition"] },
      { headers: ["Source of Financing", "Amount Available"] },
      { headers: ["Tenderer's legal title", "Tenderer's registered address"] },
    ],
  })), "tenderer_information");
});

test("detects e-Tender Submission Letter from declaration headers", () => {
  assert.equal(detectFormType(form({
    matrices: [{ headers: ["Description", "Tenderer's Response"] }],
  })), "e_tender_submission_letter");
});

test("detects Personnel Information as a structural fallback", () => {
  assert.equal(detectFormType(form({
    matrices: [
      { headers: ["Name", "Position", "Years of General Experience"], tableCount: 1 },
      { headers: ["Personnel Name", "Experience"], tableCount: 1 },
    ],
  })), "personnel_information");
});

test("detects Tenderer's Quoted Price from fType", () => {
  assert.equal(detectFormType(form({
    fType: "TQP",
    priceBid: "yes",
  })), "tenderers_quoted_price");
});

test("normalizes Estimate by PE to the priced BOQ form", () => {
  assert.equal(detectFormType(form({
    priceBid: "yes",
    source: "6*7 TOTAL(WORD(amount))",
  })), "priced_boq");
});

test("detects BOQ from item, quantity, and unit-price headers", () => {
  assert.equal(detectFormType(form({
    matrices: [{ headers: ["Item Description", "Quantity", "Unit Price"] }],
  })), "priced_boq");
});

test("detects estimate-by-PE BOQ headers without relying on the visible title", () => {
  assert.equal(detectFormType(form({
    matrices: [{ headers: [
      "Item no.", "Description of Item", "Quantity",
      "Unit rates or prices (in figures) (BDT)",
    ] }],
  })), "priced_boq");
});

test("returns null when evidence is insufficient", () => {
  assert.equal(detectFormType(form()), null);
});
