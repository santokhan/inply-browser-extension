import { runFillSignEncryptSave } from "../../../../utils/fillSignEncryptSave.js";
import { useRef, useState } from "react";
import { getActiveTabSafe } from "../../../../utils/chrome";
import { toast } from "react-toastify";
import PageActionButton from "./PageActionButton";
import { openPageLinkInPage } from "./OpenEncryptLink";

// Read by content.js after the Encrypt link navigates: it clicks Decrypt,
// verifies the saved password, then clicks Encrypt And Save and its OK.
const PENDING_DECRYPT_KEY = "pendingDecryptNavigation";

export function FillSignEncryptSave({
  pageReady = true,
  beforeRun,
  className = "default w-full",
  disabled = false,
  onRunningChange,
}) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const hoverCooldown = useRef(false);

  async function handleDecryptEncryptSave() {
    if (hoverCooldown.current || disabled) return;

    hoverCooldown.current = true;
    try {
      setRunning(true);
      onRunningChange?.(true);
      const tab = await getActiveTabSafe();
      if (!tab?.id) {
        toast.info(
          "Open the tender preparation page before using Decrypt Encrypt Save.",
        );
        return;
      }
      const { encryptPassword } = await chrome.storage.local.get("encryptPassword");
      if (!encryptPassword) {
        toast.info("Enter and save a password before using Decrypt Encrypt Save.");
        return;
      }
      setStatus("Opening Encrypt...");
      await chrome.storage.local.set({
        [PENDING_DECRYPT_KEY]: { createdAt: Date.now() },
      });
      const [execution] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: openPageLinkInPage,
        args: ["Encrypt"],
      });
      const result = execution?.result;
      if (!result?.ok) {
        await chrome.storage.local.remove(PENDING_DECRYPT_KEY);
        toast.info(result?.message || "No Encrypt link was found on this page.");
      }
    } catch (error) {
      await chrome.storage.local.remove(PENDING_DECRYPT_KEY).catch(() => {});
      console.error(error);
      toast.info(
        "This page cannot be controlled by the extension. Reload the page and try again.",
      );
    } finally {
      setRunning(false);
      onRunningChange?.(false);
      setStatus("");
      window.setTimeout(() => {
        hoverCooldown.current = false;
      }, 1500);
    }
  }

  async function handleRunAll({ applyOnly = false } = {}) {
    if (hoverCooldown.current || disabled) return;

    hoverCooldown.current = true;
    try {
      setRunning(true);
      onRunningChange?.(true);
      const tab = await getActiveTabSafe();
      if (!tab?.id) {
        toast.info(
          "Open the tender preparation page before using Sign, Encrypt & Save.",
        );
        return;
      }
      const result = await runFillSignEncryptSave(tab.id, {
        beforeRun,
        applyOnly,
        setStatus,
      });
      if (!result.ok) toast.info(result.message);
    } catch (error) {
      console.error(error);
      toast.info(error?.message || "This page cannot be controlled by the extension. Reload the page and try again.");
    } finally {
      setRunning(false);
      onRunningChange?.(false);
      setStatus("");
      window.setTimeout(() => {
        hoverCooldown.current = false;
      }, 1500);
    }
  }

  return (
    <>
      {import.meta.env.DEV && beforeRun && (
        <PageActionButton
          pageReady={pageReady}
          className={className}
          onClick={() => handleRunAll({ applyOnly: true })}
          disabled={running || disabled}
          title="Apply values to the form."
        >
          Apply
        </PageActionButton>
      )}

      <PageActionButton
        pageReady={pageReady}
        className={className}
        onClick={handleRunAll}
        disabled={running || disabled}
        title={
          beforeRun
            ? "This will fill the form, sign and verify, encrypt, and save the page."
            : undefined
        }
      >
        {/* Total 3 actions */}
        {running
          ? status || "Running..."
          : pageReady
            ? "Fill Sign Encrypt Save"
            : "Waiting for page..."}
      </PageActionButton>

      {import.meta.env.DEV && beforeRun && (
        <PageActionButton
          pageReady={pageReady}
          className={className}
          onClick={handleDecryptEncryptSave}
          disabled={running || disabled}
          title="Decrypt the saved form then encrypt and save."
        >
          Decrypt Encrypt Save
        </PageActionButton>
      )}
    </>
  );
}
