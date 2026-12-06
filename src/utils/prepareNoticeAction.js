import { openAllTenders, openRestrictedTenders } from "../content/prepareNotice.js";
import { getActiveTabSafe } from "./chrome.js";
import { isSiteUrl } from "../config/site.js";

export async function clickAllTendersLink(tabId, filters) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: openAllTenders,
    args: [filters],
  });
  const result = execution?.result;
  if (!result?.ok) return result ?? { ok: false, message: "Could not open All Tenders." };

  // Clicking the site's link starts a full page navigation. Run the search
  // after that navigation completes instead of relying on sessionStorage and
  // a separately injected document-start handler to race the site's scripts.
  if (result.searchStarted) return result;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete" && tab.url?.includes("/resources/common/AllTenders.jsp")) {
      const [searchExecution] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        func: openAllTenders,
        args: [filters],
      });
      return searchExecution?.result ?? { ok: false, message: "Could not search All Tenders." };
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { ok: false, message: "All Tenders did not finish loading. Please try again." };
}

export async function clickRestrictedTendersLink(tabId, filters) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: openRestrictedTenders,
    args: [filters],
  });
  const result = execution?.result;
  if (!result?.ok) return result ?? { ok: false, message: "Could not open Restricted Tenders." };

  // Clicking the site's link starts a full page navigation. Run the search
  // after that navigation completes instead of relying on sessionStorage and
  // a separately injected document-start handler to race the site's scripts.
  if (result.searchStarted) return result;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    // <a href="/tenderer/RestrictedTenders.jsp">Restricted Tenders</a>
    if (tab.status === "complete" && tab.url?.includes("/tenderer/RestrictedTenders.jsp")) {
      try {
        const [searchExecution] = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [0] },
          func: openRestrictedTenders,
          args: [filters],
        });
        const searchResult = searchExecution?.result;
        if (searchResult?.ok && searchResult.searchStarted) return searchResult;
        if (searchResult?.message === "The eGP search form is not ready."
          || searchResult?.message === "The eGP Search button is not available.") {
          // The document may report complete before the portal finishes
          // rendering its legacy form. Keep retrying the same page.
          await new Promise((resolve) => setTimeout(resolve, 200));
          continue;
        }
        if (searchResult && !searchResult.retryable) {
          return searchResult;
        }
      } catch (error) {
        if (!/frame.*removed|document.*unloaded|message port closed|message channel closed/i.test(error.message)) {
          throw error;
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { ok: false, message: "Restricted Tenders did not finish loading. Please try again." };
}

function setNoticeFilterOnPage(field, value) {
  if (!window.location.pathname.endsWith("/AllTenders.jsp")) {
    return { ok: false, message: "The All Tenders search form is not open." };
  }

  const selectors = {
    procurementType: "#cmbType",
    procurementMethod: "#cmbProcMethod",
    procurementNature: "#procNature",
  };
  const element = document.querySelector(selectors[field]);
  if (!element) return { ok: false, message: "The eGP search field is not available." };

  element.value = String(value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return { ok: true };
}

export async function syncNoticeFilter(field, value) {
  const tab = await getActiveTabSafe();
  if (!tab?.id || !isSiteUrl(tab.url) || tab.status !== "complete") return;

  await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    func: setNoticeFilterOnPage,
    args: [field, value],
  });
}
