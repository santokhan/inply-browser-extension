import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

test("PW2B-3 Fetch ignores checkbox and prefilled dropdown controls", async () => {
  const formElement = {
    querySelectorAll: () => [table],
  };
  const table = {
    querySelectorAll: () => fields,
  };
  const fields = Array.from({ length: 23 }, (_, index) => ({
    tagName: "INPUT",
    type: "text",
    value: "",
    closest(selector) {
      return selector === "table" ? table : null;
    },
  }));
  fields.push({
    tagName: "INPUT",
    type: "checkbox",
    id: "chk2982616_1",
    value: "on",
    closest(selector) {
      return selector === "table" ? table : null;
    },
  });
  const candidateType = {
    tagName: "SELECT",
    id: "idcombodetail2982618_1_2",
    name: "namecombodetail2982618_1_2",
    value: "1",
    closest(selector) {
      return selector === "table" ? table : null;
    },
  };
  fields.splice(1, 0, candidateType);
  const componentFields = Array.from({ length: 23 }, (_, index) => ({
    tagName: "INPUT",
    id: `row2982616_1_${index + 1}`,
    name: `row2982616_1_${index + 1}`,
    value: "",
  }));
  const fetchedForm = {
    getAttribute: () => "GetBidDataLTM.jsp",
    appendChild() {},
    querySelectorAll: formElement.querySelectorAll,
  };
  const doc = {
    getElementById(id) {
      if (id === "frmBidSubmit") return fetchedForm;
      if (id === "hdnFormId") return { value: "1888887" };
      if (id === "hdnTenderId") return { value: "1396638" };
      return null;
    },
    querySelectorAll: () => componentFields,
  };
  const link = {
    href: "https://www.eprocure.gov.bd/BidFormLTM.jsp?formId=1888887",
    getAttribute: () => "BidFormLTM.jsp?formId=1888887",
    closest: () => ({ textContent: "Personnel Information (Form e-PW2B-3)" }),
  };
  const context = createContext({
    URL,
    document: {
      querySelectorAll: () => [link],
    },
    window: {
      location: {
        href: "https://www.eprocure.gov.bd/LotTendPrep.jsp?tab=4&tenderId=1396638",
        pathname: "/LotTendPrep.jsp",
      },
      TenddooFooterActions: {
        forms: {
          personnel_information: {
            expectedFieldCount: 23,
            values: { fields: Object.fromEntries(Array.from({ length: 23 }, (_, index) => [`field${index}`, "value"])) },
          },
        },
      },
      TenddooLtmProgress: { set() {} },
    },
    chrome: {
      storage: {
        local: {
          get: async () => ({
            activeExtensionCustomer: { tenantUid: "tenant-1" },
            encryptPassword: "password",
          }),
        },
      },
    },
    fetch: async () => ({
      ok: true,
      text: async () => "<html></html>",
    }),
    DOMParser: class {
      parseFromString() {
        return doc;
      }
    },
  });
  const source = await readFile(new URL("./pw2b3Fetch.js", import.meta.url), "utf8");
  runInContext(source, context);

  await assert.rejects(
    context.window.TenddooPw2b3Fetch.run(),
    /PW2B-3 page did not contain the e-GP password verification ID/,
  );
  assert.equal(fields[24].value, "on");
  assert.equal(candidateType.value, "1");
});
