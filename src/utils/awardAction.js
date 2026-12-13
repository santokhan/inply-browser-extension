import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase/config";
import { isSiteUrl } from "../config/site.js";
import { tenantCustomersPath } from "../data/tenantCustomerPaths.js";
import { CUSTOMER_LOGIN_ACTION, waitForCustomerLogin } from "./customerLogin.js";
import { getActiveTabSafe } from "./chrome.js";
import {
  readAwardPageDetails,
  readAwardSearchRow,
  searchAwardTender,
} from "../content/awardGather.js";

export const AWARD_GATHER_TAB_KEY = "awardGatherTabId";

/** Fields the Award module stores for each tender in an award table. */
export const AWARD_TENDER_FIELDS = Object.freeze([
  "tenderID", "procurementNature", "title", "ministry", "division",
  "organization", "pe", "procurementType", "procurementMethod",
  "publishingDate", "closingDate", "estimatedCost", "contractorName",
  "contractorAddress", "contractAmount", "awardDate", "noaRef", "remarks",
]);

export const AWARD_AMOUNT_FIELDS = Object.freeze(["estimatedCost", "contractAmount"]);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseAwardAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const normalized = String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

/** Keeps only known award fields, with amounts as numbers or null. */
export function cleanAwardTenderFields(fields) {
  const cleaned = {};
  for (const field of AWARD_TENDER_FIELDS) {
    if (!Object.hasOwn(fields ?? {}, field)) continue;
    cleaned[field] = AWARD_AMOUNT_FIELDS.includes(field)
      ? parseAwardAmount(fields[field])
      : String(fields[field] ?? "").trim();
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

/** Pages Gather searches, in order, for an awarded tender. */
const AWARD_SEARCH_PAGES = Object.freeze([
  { page: "my", name: "My Tenders", path: "/MyTenders.jsp" },
  { page: "all", name: "All Tenders", path: "/AllTenders.jsp" },
]);

async function searchAwardPage(tabId, tenderId, { page, name, path }) {
  const searchDeadline = Date.now() + 45000;
  while (Date.now() < searchDeadline) {
    const tab = await waitForAwardTab(tabId, { timeout: searchDeadline - Date.now() });
    if (!tab) break;
    const result = await runInAwardTab(tabId, searchAwardTender, [tenderId, page]);
    if (result?.searchStarted) return;
    if (result?.navigated) {
      await waitForAwardTab(tabId, {
        timeout: Math.max(0, searchDeadline - Date.now()),
        until: (current) => new URL(current.url || "about:blank").pathname.endsWith(path),
      });
    } else if (result && !result.ok && !result.retryable) {
      throw new Error(result.message || `Could not search ${name}.`);
    } else {
      await delay(300);
    }
  }
  throw new Error(`The ${name} search did not start. Try again.`);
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

/**
 * Searches My Tenders, then All Tenders, for a tender and returns its basic
 * details, or null when neither page lists it.
 */
export async function collectAwardTenderInfo(tabId, tenderId) {
  const id = String(tenderId).trim();
  for (const searchPage of AWARD_SEARCH_PAGES) {
    await searchAwardPage(tabId, id, searchPage);
    const row = await readAwardPageRow(tabId, id);
    if (row) return row;
  }
  return null;
}

/**
 * Reads award details for a tender from the award/NOA page open in the
 * active tab. Throws when the page is not on eProcure or names another tender.
 */
export async function readAwardDetailsFromActiveTab(tenderId) {
  const tab = await getActiveTabSafe();
  if (!tab?.id || !isSiteUrl(tab.url)) {
    throw new Error("Open the tender's award page on eProcure first.");
  }
  if (tab.status !== "complete") {
    throw new Error("Wait for the eProcure page to finish loading, then try again.");
  }
  const executions = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: readAwardPageDetails,
    args: [String(tenderId)],
  });
  const results = executions.map((execution) => execution?.result).filter((result) => result?.ok);
  const best = results
    .filter((result) => result.mentionsTender)
    .sort((a, b) => Object.keys(b.details).length - Object.keys(a.details).length)[0];
  if (!best) {
    throw new Error(results.length
      ? `The open page does not mention tender ${tenderId}.`
      : "Could not read the open eProcure page.");
  }
  return best.details;
}
