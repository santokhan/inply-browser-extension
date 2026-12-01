import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import OpenEncryptLink from "./actions/OpenEncryptLink";
import DecryptEncryptSave from "./actions/DecryptEncryptSave";
import SignEncryptSave from "./actions/SignEncryptSave";
import SignAndVerifyAction from "./actions/Sign";
import EncryptSignedLetter from "./actions/Encrypt";
import SaveAction from "./actions/SaveEncrypted";

const ENCRYPT_PASSWORD_KEY = "encryptPassword";
const PAGE_SETTLE_DELAY = 300;

export default function Encrypt() {
  const [password, setPassword] = useState("");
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
  async function handleSavePassword(event) {
    event.preventDefault();
    if (!password) {
      toast.info("Enter a password first.");
      return;
    }

    try {
      await chrome.storage.local.set({ [ENCRYPT_PASSWORD_KEY]: password });
    } catch (error) {
      console.error(error);
      toast.info("Could not save the password.");
    }
  }

  return (
    <div className="px-3 py-2 space-y-3">
      <form onSubmit={handleSavePassword} className="p-3 bg-white rounded-xl border border-gray-200 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Encrypt / Decrypt</h2>
          <p className="text-xs text-gray-500 mt-1">
            Save your password locally and reuse for encrypt & decrypt.
          </p>
        </div>

        <div className="flex items-center gap-4">

          <input
            className="default"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="current-password"
          />


          <button type="submit" className="default" >
            Save
          </button>
        </div>
      </form>

      {password &&
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-800">Encrypt Actions</h3>
          <div className="flex gap-2">
          {/* <SignAndVerifyAction pageReady={pageReady} /> */}
          {/* <EncryptSignedLetter buttonLabel="Encrypt" pageReady={pageReady} /> */}
          {/* <SaveAction pageReady={pageReady} /> */}
          </div>
          <SignEncryptSave pageReady={pageReady} />
          {isEncryptAction ? (
            <DecryptEncryptSave pageReady={pageReady} />
          ) : (
            <div className="flex gap-2">
              <OpenEncryptLink className="flex-1" pageReady={pageReady} />
              <OpenEncryptLink
                className="flex-1"
                pageReady={pageReady}
                linkText="Tender Enrollment"
                buttonLabel="Tender Enrollment"
                queueWorkflow={false}
              />
            </div>
          )}
        </section>
      }
    </div>
  );
}
