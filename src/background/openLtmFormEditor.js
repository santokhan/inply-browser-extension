const OPEN_LTM_FORM_EDITOR_ACTION = "openLtmFormEditor";
const EDITABLE_FORM_KEYS = new Set([
  "tenderer_information",
  "personnel_information",
  "activities_form",
  "tenderers_quoted_price",
]);
const PENDING_FORM_KEY = "pendingLtmFormEditor";

function isAllowedContentScript(sender) {
  if (sender.id !== chrome.runtime.id || !Number.isInteger(sender.tab?.id) || sender.frameId !== 0) return false;
  try {
    return new URL(sender.url).origin === "https://www.eprocure.gov.bd";
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action !== OPEN_LTM_FORM_EDITOR_ACTION) return false;

  if (!isAllowedContentScript(sender) || !EDITABLE_FORM_KEYS.has(message.formKey)) {
    sendResponse({ ok: false, message: "The LTM editor can only be opened from an eProcure page." });
    return false;
  }

  chrome.storage.local.set({
    [PENDING_FORM_KEY]: { formKey: message.formKey, requestedAt: Date.now() },
  }).then(() => chrome.sidePanel.open({ windowId: sender.tab.windowId }))
    .then(() => sendResponse({ ok: true }))
    .catch((error) => {
      console.error("Could not open the LTM form editor:", error);
      sendResponse({ ok: false, message: error.message || "Could not open the LTM form editor." });
    });
  return true;
});
