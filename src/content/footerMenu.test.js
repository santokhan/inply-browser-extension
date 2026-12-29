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
    setLoggedIn(value) {
      loggedIn = value;
      observerCallback();
    },
  };
}

test("adds Auto Fill and Auto Encrypt actions and reads the URL tender ID", async () => {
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
  assert.deepEqual(buttons.map(({ textContent }) => textContent), ["Auto Fill", "Auto Encrypt"]);
  await buttons[0].handlers.click();
  await buttons[1].handlers.click();
  assert.deepEqual([...page.invokedActions], [
    ["applyTenderRules", { tenderId: "123" }],
    ["onlyEncrypt", {}],
  ]);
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
