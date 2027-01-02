import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

function createElement(tagName) {
  return {
    tagName,
    children: [],
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    append(...children) {
      this.children.push(...children);
    },
    addEventListener(name, handler) {
      this.handlers ||= {};
      this.handlers[name] = handler;
    },
    remove() {
      this.removed = true;
    },
  };
}

async function injectMenu(
  hostname,
  { loggedIn = false, preparation = false, fillLabels = [], fillLinkText = "Fill", encryptLabels = [], stopAfterPw2b1 = false } = {},
) {
  const appended = [];
  let observerCallback;
  let pw2b2FetchRuns = 0;
  let pw2b3FetchRuns = 0;
  let activitiesFetchRuns = 0;
  let boqFetchRuns = 0;
  let lessFetchRuns = 0;
  let pw2b1FetchRuns = 0;
  const serialRuns = [];
  const sessionValues = new Map();
  const logoutLink = { href: "/Logout.jsp", title: "Logout" };
  const context = createContext({
    URL,
    window: {
      location: {
        hostname,
        pathname: preparation ? "/tenderer/LotTendPrep.jsp" : "/Dashboard.jsp",
        origin: `https://${hostname}`,
        href: `https://${hostname}/Dashboard.jsp?tenderId=123`,
      },
      sessionStorage: {
        getItem: (key) => sessionValues.get(key) ?? null,
        setItem: (key, value) => sessionValues.set(key, String(value)),
        removeItem: (key) => sessionValues.delete(key),
      },
      InplyContentRouter: {
        invoke: async (action, payload) => {
          context.invokedActions.push([action, payload]);
          return { ok: true };
        },
      },
      TenddooPw2b2Fetch: {
        run: async () => {
          pw2b2FetchRuns += 1;
          serialRuns.push("PW2B-2");
          return { ok: true, message: "PW2B-2 fetch completed." };
        },
      },
      TenddooPw2b3Fetch: {
        run: async () => {
          pw2b3FetchRuns += 1;
          serialRuns.push("PW2B-3");
          return { ok: true, message: "PW2B-3 fetch completed." };
        },
      },
      TenddooActivitiesFetch: {
        run: async () => {
          activitiesFetchRuns += 1;
          serialRuns.push("Activities");
          return { ok: true, message: "Activities fetch completed." };
        },
      },
      TenddooBoqFetch: {
        run: async () => {
          boqFetchRuns += 1;
          serialRuns.push("BOQ");
          return { ok: true, message: "BOQ fetch completed." };
        },
      },
      TenddooLessFetch: {
        run: async () => {
          lessFetchRuns += 1;
          serialRuns.push("Less-5");
          return { ok: true, message: "Less-5 fetch completed." };
        },
      },
      TenddooPw2b1Fetch: {
        run: async () => {
          pw2b1FetchRuns += 1;
          serialRuns.push("PW2B-1");
          if (stopAfterPw2b1) sessionValues.delete("tenddoo-fill-ltm");
          return { ok: true, message: "PW2B-1 fetch completed." };
        },
      },
      setTimeout: () => {},
    },
    document: {
      getElementById: (id) =>
        appended.find((element) => element.id === id && !element.removed) ||
        null,
      querySelector: (selector) => {
        if (selector === "#tenddoo-footer-menu button[data-footer-map-action]") {
          return appended.flatMap((element) =>
            element.children?.flatMap((nav) => nav.children || []) || [],
          ).find((element) => element.attributes["data-footer-map-action"] === "true") || null;
        }
        return loggedIn ? logoutLink : null;
      },
      querySelectorAll: (selector) => {
        if (selector === 'a[href*="BidFormLTM.jsp"]') {
          return fillLabels.map((label) => {
            const row = { textContent: label };
            return {
              textContent: fillLinkText,
              getAttribute: () => "/tenderer/BidFormLTM.jsp",
              closest: () => row,
            };
          });
        }
        if (selector === 'a[href*="action=Encrypt"], a') {
          return encryptLabels.map((label) => ({
            textContent: "Encrypt",
            getAttribute: () => "/tenderer/LotTendPrep.jsp?action=Encrypt",
          }));
        }
        if (selector !== "#tenddoo-footer-menu button[data-footer-process-action]")
          return loggedIn ? [logoutLink] : [];
        return appended.flatMap((element) =>
          element.children?.flatMap((nav) => nav.children || []) || [],
        ).filter((element) =>
          element.tagName === "button" &&
          element.attributes["data-footer-process-action"] === "true",
        );
      },
      createElement,
      documentElement: {
        append: (element) => appended.push(element),
      },
    },
    invokedActions: [],
    MutationObserver: class {
      constructor(callback) {
        observerCallback = callback;
      }

      observe() {}
    },
  });
  const source = await readFile(
    new URL("./footerMenu.js", import.meta.url),
    "utf8",
  );
  runInContext(source, context);
  return {
    appended,
    invokedActions: context.invokedActions,
    getSerialRuns: () => [...serialRuns],
    getPw2b2FetchRuns: () => pw2b2FetchRuns,
    getPw2b3FetchRuns: () => pw2b3FetchRuns,
    getActivitiesFetchRuns: () => activitiesFetchRuns,
    setLoggedIn(value) {
      loggedIn = value;
      observerCallback();
    },
  };
}

test("Fill Again links disable every process button", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Tenderer's Quoted Price", "Personnel Information (e-PW2B-3)"],
    fillLinkText: "Fill Again",
  });
  const nav = page.appended[0].children[0];
  const processButtons = nav.children.filter(
    (element) => element.attributes["data-footer-process-action"] === "true",
  );
  assert.equal(processButtons.every((button) => button.disabled), true);
});

test("PW2B-3 stays disabled when no PW2B-3 Fill link exists", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Tenderer's Quoted Price"],
  });
  const nav = page.appended[0].children[0];
  const pw2b3 = nav.children.find(
    (element) => element.textContent === "PW2B-3",
  );
  assert.equal(pw2b3.disabled, true);
});

test("PW2B-3 enables when its Personnel Information Fill link exists", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Personnel Information (Form e-PW2B-3)"],
  });
  const nav = page.appended[0].children[0];
  const pw2b3 = nav.children.find(
    (element) => element.textContent === "PW2B-3",
  );
  assert.equal(pw2b3.disabled, false);
});

test("unknown Fill rows use the BOQ fallback, such as repeated BOQ sections", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Section A", "Section B", "Section C"],
  });
  const nav = page.appended[0].children[0];
  const boqButton = nav.children.find(
    (element) => element.textContent === "BOQ",
  );
  assert.equal(boqButton.disabled, false);
});

test("Tenderer's Quoted Price enables Less-5 instead of BOQ", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Tenderer\u2019s Quoted Price"],
  });
  const nav = page.appended[0].children[0];
  const processButtons = nav.children.filter(
    (element) => element.attributes["data-footer-process-action"] === "true",
  );
  const states = Object.fromEntries(
    processButtons.map((button) => [button.textContent, button.disabled]),
  );
  assert.equal(states["BOQ"], true);
  assert.equal(states["Less-5"], false);
});

test("process buttons are disabled unless their form or Encrypt link is available", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: ["Tenderer Information Form (e-PW2B-2)", "BOQ"],
    encryptLabels: ["Encrypt"],
  });
  const nav = page.appended[0].children[0];
  const processButtons = nav.children.filter(
    (element) => element.attributes["data-footer-process-action"] === "true",
  );
  const states = Object.fromEntries(
    processButtons.map((button) => [button.textContent, button.disabled]),
  );
  assert.equal(states["PW2B-1"], true);
  assert.equal(states["PW2B-2"], false);
  assert.equal(states["PW2B-3"], true);
  assert.equal(states["Activities"], true);
  assert.equal(states["BOQ"], false);
  assert.equal(states["Less-5"], true);
  assert.equal(states["ReEncrypt"], false);
});

test("adds the TEGP-inspired LTM actions", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const { appended } = page;
  const [host] = appended;
  assert.equal(host.id, "tenddoo-footer-menu");
  assert.equal(host.attributes["aria-label"], "Tenddoo quick navigation");

  const [nav] = host.children;
  assert.equal(nav.tagName, "nav");
  const buttons = nav.children.filter(({ tagName }) => tagName === "button");
  assert.deepEqual(
    buttons.map(({ textContent }) => textContent),
    [
      "PW2B-1",
      "PW2B-2",
      "PW2B-3",
      "Activities",
      "BOQ",
      "Less-5",
      "ReEncrypt",
      "MAP",
      "🤖 Fill LTM",
      "Test Fetch LTM",
      "Stop Automation",
    ],
  );
});

test("MAP remains disabled outside Tender Preparation", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const mapButton = nav.children.find((element) => element.textContent === "MAP");

  assert.equal(mapButton.disabled, true);
});

test("MAP enables only on Tender Preparation", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
  });
  const nav = page.appended[0].children[0];
  const mapButton = nav.children.find((element) => element.textContent === "MAP");

  assert.equal(mapButton.disabled, false);
});

test("PW2B-2 Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "PW2B-2",
  );

  await button.handlers.click({ preventDefault() {} });

  assert.equal(page.getPw2b2FetchRuns(), 1);
});

test("a running process disables the other form actions", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "PW2B-2",
  );

  const running = button.handlers.click({ preventDefault() {} });

  const processButtons = nav.children.filter(
    (element) =>
      element.tagName === "button" &&
      element.attributes["data-footer-process-action"] === "true",
  );
  assert.equal(processButtons.every((element) => element.disabled), true);

  await running;
});

test("PW2B-3 Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "PW2B-3",
  );

  await button.handlers.click({ preventDefault() {} });

  assert.equal(page.getPw2b3FetchRuns(), 1);
});

test("Fill LTM runs every available LTM automation serially", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    fillLabels: [
      "e-Tender Submission Letter (e-PW2B-1)",
      "Tenderer Information (e-PW2B-2)",
      "Personnel Information (e-PW2B-3)",
      "Activities",
      "Priced Bill of Quantities",
      "Tenderer's Quoted Price",
    ],
  });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "🤖 Fill LTM",
  );

  await button.handlers.click({ preventDefault() {} });

  assert.deepEqual(page.getSerialRuns(), [
    "PW2B-1",
    "PW2B-2",
    "PW2B-3",
    "Activities",
    "BOQ",
    "Less-5",
  ]);
});

test("Fill LTM stops before the next automation when automation is cancelled", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", {
    loggedIn: true,
    preparation: true,
    stopAfterPw2b1: true,
    fillLabels: [
      "e-Tender Submission Letter (e-PW2B-1)",
      "Tenderer Information (e-PW2B-2)",
    ],
  });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "🤖 Fill LTM",
  );

  await button.handlers.click({ preventDefault() {} });

  assert.deepEqual(page.getSerialRuns(), ["PW2B-1"]);
});

test("Activities Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find(
    (element) => element.textContent === "Activities",
  );

  await button.handlers.click({ preventDefault() {} });

  assert.equal(page.getActivitiesFetchRuns(), 1);
});

test("shows the menu when the Logout link appears and removes it when it disappears", async () => {
  const page = await injectMenu("www.eprocure.gov.bd");
  assert.equal(page.appended.length, 0);

  page.setLoggedIn(true);
  assert.equal(page.appended.length, 1);

  page.setLoggedIn(false);
  assert.equal(page.appended[0].removed, true);
});

test("does not inject the menu on other hosts", async () => {
  const page = await injectMenu("example.com", { loggedIn: true });
  assert.deepEqual(page.appended, []);
});
