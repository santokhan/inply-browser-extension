import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

test("Activities Fetch fills both duration values for every repeated activity row", async () => {
  const durationFields = Array.from({ length: 4 }, () => ({
    tagName: "INPUT",
    type: "text",
    placeholder: "Number of Days",
    value: "",
    disabled: false,
    readOnly: false,
    closest: () => null,
  }));
  const componentFields = [
    "row2982615_1_6",
    "row2982615_1_7",
    "row2982615_2_6",
    "row2982615_2_7",
  ].map((id) => ({ tagName: "INPUT", id, name: id, value: "" }));
  const formElement = {
    querySelectorAll: () => durationFields,
    getAttribute: () => "GetBidDataLTM.jsp",
  };
  const doc = {
    getElementById(id) {
      if (id === "frmBidSubmit") return formElement;
      if (id === "hdnFormId") return { value: "1888886" };
      if (id === "hdnTenderId") return { value: "1396638" };
      return null;
    },
    querySelectorAll: () => componentFields,
  };
  const link = {
    href: "https://www.eprocure.gov.bd/BidFormLTM.jsp?formId=1888886",
    getAttribute: () => "BidFormLTM.jsp?formId=1888886",
    closest: () => ({ textContent: "Activities Form" }),
  };
  const durationInputs = {
    "tenddoo-activities-start-days": { value: "6" },
    "tenddoo-activities-duration-days": { value: "30" },
  };
  const context = createContext({
    URL,
    document: {
      getElementById: (id) => durationInputs[id] || null,
      querySelectorAll: () => [link],
    },
    window: {
      location: {
        href: "https://www.eprocure.gov.bd/tenderer/LotTendPrep.jsp?tab=4&tenderId=1396638",
        pathname: "/tenderer/LotTendPrep.jsp",
      },
      TenddooFooterActions: {
        forms: {
          activities_form: {
            values: {
              activity: {
                duration_of_activity_start_days: "5",
                activity_duration_days: "20",
              },
            },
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
  const source = await readFile(new URL("./activitiesFetch.js", import.meta.url), "utf8");
  runInContext(source, context);

  await assert.rejects(
    context.window.TenddooActivitiesFetch.run(),
    /Activities page did not contain the e-GP password verification ID/,
  );
  assert.deepEqual(durationFields.map((field) => field.value), ["6", "30", "6", "30"]);
  assert.deepEqual(componentFields.map((field) => field.value), ["6", "30", "6", "30"]);
});
