import { useEffect, useState } from "react";
import OpenEncryptLink from "./actions/OpenEncryptLink";
import DecryptEncryptSave from "./actions/DecryptEncryptSave";
import SignEncryptSave from "./actions/SignEncryptSave";

export const ENCRYPT_PASSWORD_KEY = "encryptPassword";
const PAGE_SETTLE_DELAY = 300;

// Tracks whether the active tab has finished loading and whether it is an Encrypt action page.
function useActiveTabState() {
  const [pageReady, setPageReady] = useState(false);
  const [isEncryptAction, setIsEncryptAction] = useState(false);

  useEffect(() => {
    let settleTimeout;
    let activeTabId;

    const clearReadyState = () => {
      window.clearTimeout(settleTimeout);
      setPageReady(false);
    };

    const checkActiveTab = async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      activeTabId = tab?.id;
      setIsEncryptAction(new URL(tab?.url || "", window.location.href).searchParams.get("action") === "Encrypt");

      clearReadyState();
      if (tab?.status !== "complete") return;

      settleTimeout = window.setTimeout(() => {
        setPageReady(true);
      }, PAGE_SETTLE_DELAY);
    };

    const handleTabUpdated = (tabId, changeInfo) => {
      if (tabId !== activeTabId) return;
      if (changeInfo.status === "loading") clearReadyState();
      if (changeInfo.status === "complete") checkActiveTab();
    };

    checkActiveTab();
    chrome.tabs.onActivated.addListener(checkActiveTab);
    chrome.tabs.onUpdated.addListener(handleTabUpdated);

    return () => {
      window.clearTimeout(settleTimeout);
      chrome.tabs.onActivated.removeListener(checkActiveTab);
      chrome.tabs.onUpdated.removeListener(handleTabUpdated);
    };
  }, []);

  return { pageReady, isEncryptAction };
}

// Reads the saved encrypt password from local storage and follows changes to it.
export function useStoredEncryptPassword() {
  const [password, setPassword] = useState("");

  useEffect(() => {
    let active = true;
    let changed = false;
    const onPasswordChanged = (changes, area) => {
      if (area === "local" && changes[ENCRYPT_PASSWORD_KEY]) {
        changed = true;
        setPassword(changes[ENCRYPT_PASSWORD_KEY].newValue || "");
      }
    };
    chrome.storage.onChanged.addListener(onPasswordChanged);
    chrome.storage.local.get(ENCRYPT_PASSWORD_KEY).then((result) => {
      if (active && !changed) setPassword(result?.[ENCRYPT_PASSWORD_KEY] || "");
    });
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onPasswordChanged);
    };
  }, []);

  return [password, setPassword];
}

export default function EncryptActions({ className = "" }) {
  const { pageReady, isEncryptAction } = useActiveTabState();

  return (
    <section className={`space-y-3 ${className}`}>
      <h3 className="text-sm font-semibold text-gray-800">Encrypt Actions</h3>
      <SignEncryptSave pageReady={pageReady} />
      {isEncryptAction ? (
        import.meta.env.DEV && <DecryptEncryptSave pageReady={pageReady} />
      ) : (
        <OpenEncryptLink className="w-full" pageReady={pageReady} />
      )}
    </section>
  );
}
