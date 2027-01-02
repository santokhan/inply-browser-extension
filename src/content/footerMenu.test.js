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

async function injectMenu(hostname, { loggedIn = false } = {}) {
  const appended = [];
  let observerCallback;
  let pw2b2FetchRuns = 0;
  let pw2b3FetchRuns = 0;
  let activitiesFetchRuns = 0;
  let boqFetchRuns = 0;
  let lessFetchRuns = 0;
  const logoutLink = { href: "/Logout.jsp", title: "Logout" };
  const context = createContext({
    URL,
    window: {
      location: {
        hostname,
        origin: `https://${hostname}`,
        href: `https://${hostname}/Dashboard.jsp?tenderId=123`,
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
          return { ok: true, message: "PW2B-2 fetch completed." };
        },
      },
      TenddooPw2b3Fetch: {
        run: async () => {
          pw2b3FetchRuns += 1;
          return { ok: true, message: "PW2B-3 fetch completed." };
        },
      },
      TenddooActivitiesFetch: {
        run: async () => {
          activitiesFetchRuns += 1;
          return { ok: true, message: "Activities fetch completed." };
        },
      },
      TenddooBoqFetch: {
        run: async () => {
          boqFetchRuns += 1;
          return { ok: true, message: "BOQ fetch completed." };
        },
      },
      TenddooLessFetch: {
        run: async () => {
          lessFetchRuns += 1;
          return { ok: true, message: "Less-5 fetch completed." };
        },
      },
      setTimeout: () => {},
    },
    document: {
      getElementById: (id) => appended.find((element) => element.id === id && !element.removed) || null,
      querySelector: () => loggedIn ? logoutLink : null,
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
  const source = await readFile(new URL("./footerMenu.js", import.meta.url), "utf8");
  runInContext(source, context);
  return {
    appended,
    invokedActions: context.invokedActions,
    getPw2b2FetchRuns: () => pw2b2FetchRuns,
    getPw2b3FetchRuns: () => pw2b3FetchRuns,
    getActivitiesFetchRuns: () => activitiesFetchRuns,
    setLoggedIn(value) {
      loggedIn = value;
      observerCallback();
    },
  };
}

test("adds the TEGP-inspired LTM actions", async () => {
  const page = await injectMenu(
    "www.eprocure.gov.bd",
    { loggedIn: true },
  );
  const { appended } = page;
  const [host] = appended;
  assert.equal(host.id, "tenddoo-footer-menu");
  assert.equal(host.attributes["aria-label"], "Tenddoo quick navigation");

  const [nav] = host.children;
  assert.equal(nav.tagName, "nav");
  const buttons = nav.children.filter(({ tagName }) => tagName === "button");
  assert.deepEqual(buttons.map(({ textContent }) => textContent), [
    "PW2B-1", "PW2B-1 Fetch", "PW2B-2", "PW2B-2 Fetch", "PW2B-3", "PW2B-3 Fetch", "Activities", "Activities Fetch", "BOQ", "BOQ Fetch", "Less-5", "Less-5 Fetch", "ReEncrypt", "ReEncrypt Fetch", "MAP", "🤖 Fill LTM", "Test Fetch LTM", "Stop Automation",
  ]);
});

test("PW2B-2 Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find((element) => element.textContent === "PW2B-2 Fetch");

  await button.handlers.click({ preventDefault() {} });

  assert.equal(page.getPw2b2FetchRuns(), 1);
});

test("PW2B-3 Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find((element) => element.textContent === "PW2B-3 Fetch");

  await button.handlers.click({ preventDefault() {} });

  assert.equal(page.getPw2b3FetchRuns(), 1);
});

test("Activities Fetch button starts the fetch workflow", async () => {
  const page = await injectMenu("www.eprocure.gov.bd", { loggedIn: true });
  const nav = page.appended[0].children[0];
  const button = nav.children.find((element) => element.textContent === "Activities Fetch");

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
