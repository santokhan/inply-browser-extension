import { useRef, useState } from "react";
import { getActiveTabSafe } from "../../../../utils/chrome";
import { twMerge } from "tailwind-merge";
import { toast } from "react-toastify";
import PageActionButton from "./PageActionButton";

// The Encrypt destination must resume through the Decrypt -> password ->
// Encrypt & Save flow. The destination page does not contain a Sign button.
const PENDING_DECRYPT_NAVIGATION_KEY = "pendingDecryptNavigation";
const OPEN_ENCRYPT_COOLDOWN = 750;

export function openPageLinkInPage(linkText) {
  const anchor = [...document.querySelectorAll("a")].find(
    (candidate) =>
      candidate instanceof HTMLAnchorElement &&
      candidate.href &&
      candidate.textContent.trim() === linkText,
  );

  if (!anchor) {
    return {
      ok: false,
      message: `No ${linkText} link was found on this page.`,
    };
  }

  anchor.target = "_self";
  anchor.click();
  return { ok: true };
}

// Queues the Decrypt -> password -> Encrypt & Save flow, then clicks the
// page's Encrypt link. The queue is cleared again when the click fails.
export async function openEncryptInTab(tabId, linkText = "Encrypt") {
  await chrome.storage.local.set({
    [PENDING_DECRYPT_NAVIGATION_KEY]: { createdAt: Date.now() },
  });
  try {
    const result = await openPageLink(tabId, linkText);
    if (!result?.ok)
      await chrome.storage.local.remove(PENDING_DECRYPT_NAVIGATION_KEY);
    return result;
  } catch (error) {
    await chrome.storage.local
      .remove(PENDING_DECRYPT_NAVIGATION_KEY)
      .catch(() => {});
    throw error;
  }
}

async function openPageLink(tabId, linkText) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: openPageLinkInPage,
    args: [linkText],
  });
  return result?.result;
}

export default function OpenEncryptLink({
  className = "",
  pageReady = false,
  linkText = "Encrypt",
  buttonLabel = "Open Encrypt",
  queueWorkflow = true,
}) {
  const [opening, setOpening] = useState(false);
  const hoverCooldown = useRef(false);

  async function handleOpenEncryptLink() {
    if (hoverCooldown.current) return;
    hoverCooldown.current = true;

    const tab = await getActiveTabSafe();
    if (!tab?.id) {
      toast.info(`Open the tender preparation page before using ${linkText}.`);
      hoverCooldown.current = false;
      return;
    }

    try {
      setOpening(true);
      const result = queueWorkflow
        ? await openEncryptInTab(tab.id, linkText)
        : await openPageLink(tab.id, linkText);
      if (!result?.ok) {
        toast.info(
          result?.message || `No ${linkText} link was found on this page.`,
        );
      }
    } catch (error) {
      console.error(error);
      toast.info("This page cannot be controlled by the extension.");
    } finally {
      setOpening(false);
      window.setTimeout(() => {
        hoverCooldown.current = false;
      }, OPEN_ENCRYPT_COOLDOWN);
    }
  }

  return (
    <PageActionButton
      pageReady={pageReady}
      className={twMerge("default grow", className)}
      onClick={handleOpenEncryptLink}
      disabled={opening}
    >
      {opening ? "Opening..." : buttonLabel}
    </PageActionButton>
  );
}
