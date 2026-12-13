import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase/config";
import { isSiteUrl } from "../config/site.js";
import { tenantCustomersPath } from "../data/tenantCustomerPaths.js";
import { CUSTOMER_LOGIN_ACTION, waitForCustomerLogin } from "./customerLogin.js";
import {
  openAwardNoaTab,
  openAwardTenderDashboard,
  readAwardNoaContractor,
  readAwardSearchRow,
  searchAwardTender,
} from "../content/awardGather.js";

export const AWARD_GATHER_TAB_KEY = "awardGatherTabId";

/**
 * Fields the Award module stores for each tender in an award table. The
 * awarded contractor is stored as `contractor: { businessName }`.
 */
export const AWARD_TENDER_FIELDS = Object.freeze([
  "tenderID", "procurementNature", "title", "contractor",
]);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const trimText = (value) => String(value ?? "").trim();

/** Keeps only known award fields: trimmed strings, and the contractor as `{ businessName }`. */
export function cleanAwardTenderFields(fields) {
  const cleaned = {};
  for (const field of AWARD_TENDER_FIELDS) {
    if (!Object.hasOwn(fields ?? {}, field)) continue;
    cleaned[field] = field === "contractor"
      ? { businessName: trimText(fields.contractor?.businessName) }
      : trimText(fields[field]);
  }
  return cleaned;
}

async function findAwardCustomer(tenantUid, preferredCustomer) {
  if (preferredCustomer?.email?.trim() && preferredCustomer.password) {
    return preferredCustomer;
  }
  const snapshot = await getDocs(collection(db, ...tenantCustomersPath(tenantUid)));
  const customer = snapshot.docs
    .map((item) => ({ id: item.id, ...item.data() }))
    .find((item) => item.email?.trim() && item.password);
  if (!customer) {
    throw new Error("Save a contractor email and password before gathering awards.");
  }
  return customer;
}

async function waitForAwardTab(tabId, { timeout = 30000, until = () => true } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      throw new Error("The eProcure tab was closed while gathering awards.");
    }
    const url = tab.url || tab.pendingUrl;
    if (url && !isSiteUrl(url)) throw new Error("Award gathering stopped because the tab left eProcure.");
    if (tab.status === "complete" && until(tab)) return tab;
    await delay(250);
  }
  return null;
}

async function runInAwardTab(tabId, func, args = []) {
  try {
    const [execution] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func,
      args,
    });
    return execution?.result;
  } catch (error) {
    // The page may be replaced between the status check and the injection.
    if (/frame.*removed|document.*unloaded|message (port|channel) closed|no frame|cannot access/i
      .test(error.message)) return undefined;
    throw error;
  }
}

/**
 * Signs the contractor in on eProcure and returns the tab award gathering
 * runs in.
 */
export async function openAwardGatherTab({
  tenantUid,
  customer,
  recordCustomerLogin,
  onVerificationRequired,
}) {
  if (!tenantUid) throw new Error("Sign in to Tenddoo before gathering awards.");
  const account = await findAwardCustomer(tenantUid, customer);

  let loginResult = await chrome.runtime.sendMessage({
    action: CUSTOMER_LOGIN_ACTION,
    email: account.email,
    password: account.password,
  });
  if (!loginResult?.ok) {
    throw new Error(loginResult?.message || "Could not sign in to the contractor account.");
  }
  if (!loginResult.submitted) {
    onVerificationRequired?.();
    await waitForCustomerLogin(loginResult.tabId, { timeout: 120000 });
    loginResult = { ...loginResult, submitted: true };
  }

  await recordCustomerLogin?.(account, loginResult);
  await chrome.storage.local.set({ [AWARD_GATHER_TAB_KEY]: loginResult.tabId });
  const tab = await waitForAwardTab(loginResult.tabId);
  if (!tab) throw new Error("eProcure took too long to finish loading. Try again.");
  return tab.id;
}

const MY_TENDERS_PATH = "/MyTenders.jsp";

/** Opens My Tenders in the award tab if needed, then starts a search for one tender. */
async function searchMyTenders(tabId, tenderId) {
  const searchDeadline = Date.now() + 45000;
  while (Date.now() < searchDeadline) {
    const tab = await waitForAwardTab(tabId, { timeout: searchDeadline - Date.now() });
    if (!tab) break;
    const result = await runInAwardTab(tabId, searchAwardTender, [tenderId]);
    if (result?.searchStarted) return;
    if (result?.navigated) {
      await waitForAwardTab(tabId, {
        timeout: Math.max(0, searchDeadline - Date.now()),
        until: (current) => new URL(current.url || "about:blank").pathname.endsWith(MY_TENDERS_PATH),
      });
    } else if (result && !result.ok && !result.retryable) {
      throw new Error(result.message || "Could not search My Tenders.");
    } else {
      await delay(300);
    }
  }
  throw new Error("The My Tenders search did not start. Try again.");
}

async function readAwardPageRow(tabId, tenderId) {
  const readDeadline = Date.now() + 30000;
  while (Date.now() < readDeadline) {
    await delay(900);
    const tab = await waitForAwardTab(tabId, { timeout: Math.max(0, readDeadline - Date.now()) });
    if (!tab) break;
    const result = await runInAwardTab(tabId, readAwardSearchRow, [tenderId]);
    if (result?.row) return result.row;
    if (result?.notFound) break;
  }
  return null;
}

const NOA_LISTING_PATH = "/NOAListing.jsp";

/**
 * Runs a page function that clicks a link, then waits for the tab to finish
 * loading a new page (or one whose path ends with `path`). Returns false when
 * the link was not found or the page did not load in time.
 */
async function clickAndWait(tabId, func, args, { path } = {}) {
  const before = (await chrome.tabs.get(tabId)).url;
  const result = await runInAwardTab(tabId, func, args);
  if (!result?.ok) {
    if (result?.message) console.warn(result.message);
    return false;
  }
  const tab = await waitForAwardTab(tabId, {
    until: (current) => {
      const url = current.url || "about:blank";
      return path ? new URL(url).pathname.endsWith(path) : url !== before;
    },
  });
  return Boolean(tab);
}

async function readNoaContractor(tabId) {
  const readDeadline = Date.now() + 15000;
  while (Date.now() < readDeadline) {
    const result = await runInAwardTab(tabId, readAwardNoaContractor);
    if (result?.businessName) return { businessName: result.businessName };
    if (result?.notFound) break;
    await delay(700);
  }
  return null;
}

/**
 * Searches My Tenders for a tender, reads its procurement nature and title,
 * then opens its Dashboard and NOA tab to read the awarded contractor.
 * Returns null when My Tenders does not list the tender; `contractor` is left
 * out when the NOA page does not name one.
 */
export async function collectAwardTenderInfo(tabId, tenderId) {
  const id = String(tenderId).trim();
  await searchMyTenders(tabId, id);
  const row = await readAwardPageRow(tabId, id);
  if (!row) return null;

  const onNoaPage = await clickAndWait(tabId, openAwardTenderDashboard, [id])
    && await clickAndWait(tabId, openAwardNoaTab, [id], { path: NOA_LISTING_PATH });
  const contractor = onNoaPage ? await readNoaContractor(tabId) : null;
  return contractor ? { ...row, contractor } : row;
}
