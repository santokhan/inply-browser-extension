import { SITE_ORIGIN } from "../config/site.js";
import { normalizeTenderId } from "./tenderBasket.js";
import { acceptTenderDeclaration, openTenderDeclaration, openFirstFillLink, openTenderDashboard, openTenderPreparation, tenderPageAction } from "../content/tender.js";
import { detectFormType } from "../content/detectFormType.js";
import { ltmTenderForms } from "../data/ltmTenderForms.js";
import { sendLtmMessage } from "./ltmMessaging.js";
import { runFillSignEncryptSave } from "./fillSignEncryptSave.js";

async function sendTenderMessage(tabId, message) {
  const send = () => chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
  try {
    const result = await send();
    if (typeof result?.ok === "boolean"
      && !result.message?.includes("No content-script handler is registered for action")) return result;
  } catch (error) {
    if (!error.message?.includes("Receiving end does not exist")) throw error;
  }

  // Existing tabs may predate installation or an extension reload.
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: tenderPageAction,
    args: ["install"],
  });
  const deadline = Date.now() + 5000;
  do {
    try {
      const result = await send();
      if (typeof result?.ok === "boolean") return result;
    } catch (error) {
      if (!error.message?.includes("Receiving end does not exist")) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  throw new Error("Could not connect to My Tenders. Reload the eProcure tab and try again.");
}

export function isTenderPreparationPage(url, tenderId) {
  try {
    const page = new URL(url);
    return page.origin === SITE_ORIGIN
      && page.pathname === "/tenderer/LotTendPrep.jsp"
      && page.searchParams.get("tab") === "4"
      && normalizeTenderId(page.searchParams.get("tenderId")) === normalizeTenderId(tenderId);
  } catch {
    return false;
  }
}

export async function openMyTenders(tabId, tenderId) {
  if (tenderId != null && isTenderPreparationPage((await chrome.tabs.get(tabId)).url, tenderId)) {
    return { ok: true };
  }
  return sendTenderMessage(tabId, { action: "openTenders", expectedOrigin: SITE_ORIGIN });
}

export async function openRestrictedTenders(tabId, tenderId) {
  if (tenderId != null && isTenderPreparationPage((await chrome.tabs.get(tabId)).url, tenderId)) {
    return { ok: true };
  }
  return sendTenderMessage(tabId, { action: "openRestrictedTenders", expectedOrigin: SITE_ORIGIN });
}

async function fillDetectedTenderForm(tabId, formType, ltmForms) {
  const formKey = formType === "priced_boq" ? "priced_bill_of_quantities" : formType;
  const form = ltmForms[formKey];
  if (!form) return { ok: false, formType, message: "Could not identify a supported form to fill." };
  const detectedFormType = formKey === "priced_bill_of_quantities" ? "priced_boq" : formType;
  const filled = await runFillSignEncryptSave(tabId, {
    // Pass the already detected type through to the page parser. This is the
    // same identity check used by the LTM Form panel and prevents automation
    // from filling/signing a stale or different form after navigation.
    beforeRun: () => sendLtmMessage(tabId, {
      action: "fillLtmForm", formKey, form, detectedFormType,
    }),
  });
  if (!filled?.ok) {
    return { ...filled, ok: false, formType, message: filled?.message || `Could not fill ${form.name}.` };
  }
  return { ...filled, formType, message: `${form.name} filled, signed, encrypted, and saved.` };
}

async function continueAfterTenderSave(tabId, tenderId, ltmForms, detectionForms, lastResult) {
  while (true) {
    // Save submits the form. Wait for its redirect instead of restarting search.
    const deadline = Date.now() + 30000;
    while (true) {
      const tab = await chrome.tabs.get(tabId);
      if (tab.url && new URL(tab.url).origin !== SITE_ORIGIN) {
        return { ok: false, message: "The tender page left eProcure." };
      }
      if (tab.status === "complete" && isTenderPreparationPage(tab.url, tenderId)) break;
      if (Date.now() >= deadline) {
        return { ok: false, message: "Save did not return to this tender's preparation tab (tab=4). Check the form for validation errors." };
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const [opened] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] }, func: openFirstFillLink, args: [tenderId],
    });
    if (opened.result?.noFillLinks) return lastResult;
    if (!opened.result?.ok) return opened.result;

    const loadDeadline = Date.now() + 30000;
    await new Promise((resolve) => setTimeout(resolve, 200));
    while ((await chrome.tabs.get(tabId)).status === "loading") {
      if (Date.now() >= loadDeadline) return { ok: false, message: "The next tender form took too long to load." };
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const [detected] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] }, func: detectFormType, args: [detectionForms],
    });
    lastResult = await fillDetectedTenderForm(tabId, detected.result ?? null, ltmForms);
    if (!lastResult.ok) return lastResult;
  }
}

export async function searchMyTender(tabId, tenderId, ltmForms = ltmTenderForms.forms) {
  const message = { action: "searchTender", tenderId: normalizeTenderId(tenderId), expectedOrigin: SITE_ORIGIN };
  const deadline = Date.now() + 30000;
  do {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url && new URL(tab.url).origin !== SITE_ORIGIN) {
      throw new Error("The tender page left eProcure.");
    }
    if (tab.status === "complete") {
      try {
        const alreadyPrepared = isTenderPreparationPage(tab.url, message.tenderId);
        const result = alreadyPrepared ? { ok: true } : await sendTenderMessage(tabId, message);
        if (!result?.retryable) {
          if (!result?.ok) return result;
          const { priced_bill_of_quantities, ...forms } = ltmForms;
          const detectionForms = { ...forms, priced_boq: priced_bill_of_quantities };
          const steps = alreadyPrepared
            ? [openFirstFillLink, detectFormType]
            : [openTenderDashboard, openTenderPreparation, openFirstFillLink, detectFormType];
          for (const nextStep of steps) {
            // Allow the preceding click to start navigation before checking load state.
            await new Promise((resolve) => setTimeout(resolve, 200));
            while ((await chrome.tabs.get(tabId)).status === "loading" && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 200));
            }
            if (Date.now() >= deadline) throw new Error("Tender page took too long to load.");
            const [execution] = await chrome.scripting.executeScript({
              target: { tabId, frameIds: [0] },
              func: nextStep,
              args: nextStep === detectFormType ? [detectionForms] : nextStep === openFirstFillLink ? [message.tenderId] : [],
            });
            if (nextStep === detectFormType) {
              const formType = execution.result ?? null;
              const filled = await fillDetectedTenderForm(tabId, formType, ltmForms);
              if (!filled.ok) return filled;
              // Return the promise directly so a later form error cannot replay
              // the search/navigation catch below after an earlier form saved.
              return continueAfterTenderSave(tabId, message.tenderId, ltmForms, detectionForms, filled);
            }
            if (nextStep === openFirstFillLink && execution.result?.noFillLinks
              && isTenderPreparationPage((await chrome.tabs.get(tabId)).url, message.tenderId)) {
              return { ok: true, message: `Tender ${message.tenderId} automation completed.` };
            }
            if (!execution.result?.ok) return execution.result;
          }
          return { ok: true };
        }
      } catch (error) {
        // My Tenders navigation may replace the document during a message.
        if (!/frame.*removed|document.*unloaded|message port closed|message channel closed/i.test(error.message)) throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  throw new Error("My Tenders took too long to load its search controls. Please try again.");
}

export async function enrollTender(tabId, tenderId) {
  const deadline = Date.now() + 30000;
  const message = { action: "searchTender", tenderId: normalizeTenderId(tenderId), expectedOrigin: SITE_ORIGIN };
  let searchStarted = false;
  while (Date.now() < deadline && !searchStarted) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url && new URL(tab.url).origin !== SITE_ORIGIN) throw new Error("The tender page left eProcure.");
    if (tab.status === "complete") {
      try {
        const searched = await sendTenderMessage(tabId, message);
        if (!searched?.ok && !searched?.retryable) return searched;
        searchStarted = Boolean(searched?.ok);
      } catch (error) {
        if (!/frame.*removed|document.*unloaded|message port closed|message channel closed/i.test(error.message)) throw error;
      }
    }
    if (!searchStarted) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!searchStarted) return { ok: false, message: "My Tenders took too long to load its search controls. Please try again." };
  const run = async (func, args = []) => {
    try {
      return (await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func, args }))[0]?.result;
    } catch (error) {
      // The page may navigate while the script is injected; retry on the next tick.
      if (/frame.*removed|document.*unloaded|cannot access|no frame/i.test(error.message)) return null;
      throw error;
    }
  };
  // Search results, the dashboard and the docs page load one after another;
  // keep retrying each click until its link appears or the deadline passes.
  const steps = [openTenderDashboard, openTenderDeclaration];
  let step = 0;
  let lastResult = null;
  let dashboardClickedFrom = null;
  await new Promise((resolve) => setTimeout(resolve, 300));
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url && new URL(tab.url).origin !== SITE_ORIGIN) throw new Error("The tender page left eProcure.");
    if (tab.status === "complete") {
      if (new URL(tab.url).pathname.endsWith("/LotPckDocs.jsp")) {
        // Last step: click "I Agree" (#btnAgree), which submits the declaration form.
        const accepted = await run(acceptTenderDeclaration, [message.tenderId]);
        if (accepted?.ok) return { ok: true, message: `Tender ${normalizeTenderId(tenderId)} enrollment completed.` };
        // The page has finished loading, so a missing button will not appear
        // later; fail now instead of retrying until the deadline. A null result
        // means the script could not be injected, which is still retried.
        if (accepted) return { ok: false, message: accepted.message };
      } else if (step < steps.length) {
        const result = await run(steps[step]);
        // Once the dashboard itself has loaded, a missing "Tender Docs." link
        // (and so no "I Agree" page) will not appear later; fail now. The URL
        // check makes sure we are past the search page the click started from.
        if (step === 1 && result && !result.ok && tab.url !== dashboardClickedFrom) {
          return { ok: false, message: result.message };
        }
        if (result?.ok) {
          if (step === 0) dashboardClickedFrom = tab.url;
          step += 1;
          lastResult = null;
          // Give the click time to start navigation before checking load state.
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        lastResult = result;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return lastResult?.message
    ? { ok: false, message: lastResult.message }
    : { ok: false, message: "Tender enrollment page took too long to load." };
}
