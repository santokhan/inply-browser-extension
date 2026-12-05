import { useRef, useState } from "react";
import { getActiveTabSafe } from "../../../../utils/chrome";
import { twMerge } from "tailwind-merge";
import { toast } from "react-toastify";
import PageActionButton from "./PageActionButton";

const PENDING_SIGN_ENCRYPT_SAVE_KEY = "pendingSignEncryptSave";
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
      if (queueWorkflow) {
        await chrome.storage.local.set({
          [PENDING_SIGN_ENCRYPT_SAVE_KEY]: { createdAt: Date.now() },
        });
      }
      const result = await openPageLink(tab.id, linkText);
      if (!result?.ok) {
        if (queueWorkflow)
          await chrome.storage.local.remove(PENDING_SIGN_ENCRYPT_SAVE_KEY);
        toast.info(
          result?.message || `No ${linkText} link was found on this page.`,
        );
      }
    } catch (error) {
      if (queueWorkflow)
        await chrome.storage.local
          .remove(PENDING_SIGN_ENCRYPT_SAVE_KEY)
          .catch(() => {});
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
