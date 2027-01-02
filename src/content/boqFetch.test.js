import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

test("BOQ Fetch skips Tenderer's Quoted Price when selecting BOQ links", async () => {
  const links = [
    {
      href: "https://www.eprocure.gov.bd/BidFormLTM.jsp?formId=quoted",
      textContent: "Fill",
      getAttribute: () => "BidFormLTM.jsp?formId=quoted",
      closest: () => ({ textContent: "Tenderer's Quoted Price" }),
    },
    {
      href: "https://www.eprocure.gov.bd/BidFormLTM.jsp?formId=boq",
      textContent: "Fill",
      getAttribute: () => "BidFormLTM.jsp?formId=boq",
      closest: () => ({ textContent: "BOQ Foundation Part" }),
    },
  ];
  const requestedUrls = [];
  const context = createContext({
    URL,
    document: {
      querySelectorAll: () => links,
    },
    window: {
      location: {
        href: "https://www.eprocure.gov.bd/tenderer/LotTendPrep.jsp?tab=4&tenderId=123",
        pathname: "/tenderer/LotTendPrep.jsp",
      },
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
    fetch: async (url) => {
      requestedUrls.push(String(url));
      return { ok: true, text: async () => "<html></html>" };
    },
    DOMParser: class {
      parseFromString() {
        return { querySelectorAll: () => [] };
      }
    },
  });
  const source = await readFile(new URL("./boqFetch.js", import.meta.url), "utf8");
  runInContext(source, context);

  await assert.rejects(
    context.window.TenddooBoqFetch.run(),
    /BOQ has no Yes-capable select fields/,
  );
  assert.deepEqual(requestedUrls, [
    "https://www.eprocure.gov.bd/BidFormLTM.jsp?formId=boq",
  ]);
});
