import { SITE_ORIGIN, SITE_URL, isSiteUrl } from "../config/site.js";
import { collectCustomerProfile } from "../background/customerProfile.js";
import { resolveCustomerLogout } from "../content/customerLogout.js";

export const CUSTOMER_LOGIN_ACTION = "loginCustomer";
export const CUSTOMER_LOGOUT_ACTION = "signOutCustomer";
export const EPROCURE_URL = SITE_URL;

async function inspectCustomerLogout(tabId, action = "inspectCustomerSession") {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: resolveCustomerLogout,
    args: [action, SITE_ORIGIN],
  });
  const result = results[0]?.result;
  if (!result?.ok) throw new Error(result?.message || "Could not run the customer logout script on eProcure.");
  return { ...result, documentId: results[0]?.documentId };
}

async function logoutCustomerTab(tabId) {
  const session = await inspectCustomerLogout(tabId);
  if (!session.hasLogoutControl) return false;
  await inspectCustomerLogout(tabId, "logoutCustomer");
  // Navigation can return before loading begins. Wait for Logout to disappear
  // before opening the login tab so shared cookies have time to be cleared.
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url && !isSiteUrl(tab.url)) throw new Error("Logout stopped because the page left eProcure.");
    if (tab.status === "complete") {
      try {
        const result = await inspectCustomerLogout(tabId);
        if (!result.hasLogoutControl && result.loginForm) return true;
      } catch { /* The document may be replaced while logout navigates. */ }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("eProcure did not finish logging out. Please try Login again.");
}

export async function logoutCustomer() {
  const tabs = await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` });
  if (tabs.length === 0) {
    const tab = await chrome.tabs.create({ url: EPROCURE_URL, active: true });
    if (!tab?.id) throw new Error("Could not open eProcure to log out.");
    tabs.push(tab);
  }
  tabs.sort((first, second) => Number(Boolean(second.active)) - Number(Boolean(first.active)));
  for (const tab of tabs) {
    await waitForLoginTab(tab.id);
    if (await logoutCustomerTab(tab.id)) return { ok: true };
    if ((await inspectCustomerLogout(tab.id)).loginForm) return { ok: true };

    // Public tender pages do not expose either the authenticated menu or the
    // login form. Navigate one eProcure tab to the site entry page so the
    // shared session can be inspected before reporting that logout failed.
    const currentTab = await chrome.tabs.get(tab.id);
    if (currentTab.url && currentTab.url !== EPROCURE_URL) {
      await chrome.tabs.update(tab.id, { url: EPROCURE_URL, active: true });
      await waitForLoginTab(tab.id);
      if (await logoutCustomerTab(tab.id)) return { ok: true };
      if ((await inspectCustomerLogout(tab.id)).loginForm) return { ok: true };
    }
  }
  throw new Error("Could not find the eProcure Logout control or login form in the open tabs.");
}

// This function is serialized by executeScript, so keep it self-contained.
export function submitCustomerLogin(email, password, expectedOrigin) {
  if (window.location.origin !== expectedOrigin) {
    return { ok: false, message: "Login stopped because the page left eProcure." };
  }

  const form = document.querySelector('form#frmLogin');
  const emailInput = form?.querySelector('input[name="emailId"]');
  const passwordInput = form?.querySelector('input[name="password"]');
  const button = form?.querySelector('input[name="Login"], button[type="submit"]');
  if (!form || !emailInput || !passwordInput || !button || button.disabled) {
    return { ok: false, message: "The eProcure login form is unavailable. Check the opened tab, including any existing signed-in session." };
  }
  if (new URL(form.action, window.location.href).origin !== window.location.origin) {
    return { ok: false, message: "Login stopped because the form does not submit to eProcure." };
  }

  for (const [input, value] of [[emailInput, email], [passwordInput, password]]) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const challenge = [...form.querySelectorAll('input:not([type="hidden"]), iframe')].find((element) => {
    const description = `${element.id} ${element.name} ${element.getAttribute("src") || ""}`;
    return /captcha|verification|otp/i.test(description) && element.getClientRects().length > 0;
  });
  if (challenge) {
    challenge.focus();
    return { ok: true, submitted: false, message: "Credentials filled. Complete the verification in the eProcure tab, then click Login." };
  }

  // Click the site's control to preserve its validation and login handlers.
  button.click();
  return { ok: true, submitted: true, message: "Login submitted. Check the eProcure tab for the result." };
}

export function waitForLoginTab(tabId, timeout = 45000) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
    };
    const finish = () => { cleanup(); resolve(); };
    const fail = (message) => { cleanup(); reject(new Error(message)); };
    const onUpdated = (id, change) => {
      if (id === tabId && change.status === "complete") finish();
    };
    const onRemoved = (id) => {
      if (id === tabId) fail("The eProcure tab was closed before login.");
    };
    const timer = setTimeout(() => fail("eProcure took too long to load. Please try Login again."), timeout);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    // Check after registering listeners so a fast page load cannot be missed.
    chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") finish();
    }).catch(() => fail("Could not access the eProcure tab."));
  });
}

export async function waitForCustomerLogin(tabId, { timeout = 30000, submittedDocumentId } = {}) {
  const deadline = Date.now() + timeout;
  let navigationStarted = false;
  while (Date.now() < deadline) {
    let tab;
    try { tab = await chrome.tabs.get(tabId); }
    catch { throw new Error("Customer login failed because the eProcure tab was closed. Try again."); }
    if (tab.url && !isSiteUrl(tab.url)) throw new Error("Customer login failed because the tab left eProcure.");
    if (tab.status === "loading") navigationStarted = true;
    let session;
    try { session = await inspectCustomerLogout(tabId, "inspectCustomerLogin"); }
    catch { /* Login navigation can replace the document during inspection. */ }
    if (session?.hasLogoutControl) return;
    if (session?.loginError) throw new Error(`Customer login failed. ${session.loginError}`);
    const documentChanged = submittedDocumentId && session?.documentId && session.documentId !== submittedDocumentId;
    if (tab.status === "complete" && session?.loginForm && (documentChanged || navigationStarted)) {
      throw new Error("Customer login failed. Check the email and password, then click Login to try again.");
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Customer login failed. Check the email, password, and any verification on eProcure, then try again.");
}

export async function loginCustomer({ email, password }) {
  if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
    throw new Error("Save an email and password for this customer before logging in.");
  }
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab?.id) {
    throw new Error("Select a browser tab before starting customer login.");
  }
  if (isSiteUrl(activeTab.url)) {
    await waitForLoginTab(activeTab.id);
    await logoutCustomerTab(activeTab.id);
  }
  const tab = await chrome.tabs.create({ url: EPROCURE_URL, active: true });
  if (!tab?.id) throw new Error("Could not open the eProcure login tab.");
  await waitForLoginTab(tab.id);
  // Also handles starting from an unrelated tab with shared eProcure cookies.
  if (await logoutCustomerTab(tab.id)) {
    await chrome.tabs.update(tab.id, { url: EPROCURE_URL });
    await waitForLoginTab(tab.id);
  }
  const inspectSession = () => inspectCustomerLogout(tab.id);
  if ((await inspectSession()).hasLogoutControl) throw new Error("eProcure is still logged in. Please try Login again.");
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: submitCustomerLogin,
    args: [email.trim(), password, SITE_ORIGIN],
  });
  const result = results[0]?.result;
  if (result?.ok) {
    if (!result.submitted) return { ...result, tabId: tab.id };
    await waitForCustomerLogin(tab.id, { submittedDocumentId: results[0]?.documentId });
    await chrome.storage.local.set({ encryptPassword: password });
  }
  return result ? { ...result, tabId: tab.id, message: result.ok ? "Customer logged in." : result.message } : { ok: false, message: "Could not fill the eProcure login form. Please try again." };
}

export async function collectSignedInCustomerProfile({ tabId, fields }) {
  let tab;
  if (Number.isInteger(tabId)) {
    try { tab = await chrome.tabs.get(tabId); } catch { /* Find another eProcure tab if the login tab was closed. */ }
  }
  if (!tab) {
    const tabs = await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` });
    tabs.sort((first, second) => Number(Boolean(second.active)) - Number(Boolean(first.active)));
    tab = tabs[0] || await chrome.tabs.create({ url: EPROCURE_URL, active: true });
  }
  if (!tab?.id || !isSiteUrl(tab.url || tab.pendingUrl)) {
    throw new Error("Open the customer's eProcure tab before collecting business details.");
  }
  await chrome.tabs.update(tab.id, { active: true });
  try {
    const profile = await collectCustomerProfile(tab.id, {
      inspectSession: () => inspectCustomerLogout(tab.id),
      fields,
    });
    return { ok: true, profile, tabId: tab.id };
  } catch (error) {
    if (error.profile && Object.keys(error.profile).length) {
      return { ok: true, profile: error.profile, tabId: tab.id, message: error.message };
    }
    throw error;
  }
}
