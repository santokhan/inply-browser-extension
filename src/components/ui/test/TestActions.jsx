import { useState } from "react";
import { isSiteUrl } from "../../../config/site";
import { ltmTenderForms } from "../../../data/ltmTenderForms";
import { openFirstFillLink, openTenderDashboard, openTenderPreparation } from "../../../content/tender";
import { openTenderBrief, readTenderPage, readTenderResult } from "../../../content/noticeGather";
import { detectFormType } from "../../../content/detectFormType";
import { resolveCustomerLogout } from "../../../content/customerLogout";
import { sendLtmMessage } from "../../../utils/ltmMessaging";
import { clickAllTendersLink } from "../../../utils/prepareNoticeAction";
import { sendSignAndVerifyMessage, sendEncryptMessage, sendSaveMessage } from "../../../utils/pageActionMessaging";
import { decryptInPage, encryptAndSaveInPage } from "../encrypt/actions/DecryptEncryptSave";
import { openPageLinkInPage } from "../encrypt/actions/OpenEncryptLink";

function TestButton({ children, onClick, disabled }) {
  return <button type="button" className="secondary" onClick={onClick} disabled={disabled}>{children}</button>;
}

export default function TestActions() {
  const [running, setRunning] = useState("");
  const [result, setResult] = useState(null);
  const [tenderId, setTenderId] = useState("");
  const [filters, setFilters] = useState({ procurementNature: "", procurementType: "", procurementMethod: "" });

  async function runTest(name, action) {
    setRunning(name);
    setResult(null);
    try {
      const message = await action();
      setResult({ ok: true, message: typeof message === "string" ? message : JSON.stringify(message, null, 2) });
    } catch (error) {
      setResult({ ok: false, message: error.message || `${name} failed.` });
    } finally {
      setRunning("");
    }
  }

  async function getEgpTab() {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id || !isSiteUrl(tab.url)) throw new Error("Open the e-GP page you want to test in the active tab.");
    if (tab.status !== "complete") throw new Error("Wait for the e-GP page to finish loading, then retry.");
    return tab;
  }

  async function executePageScript(tabId, func, args = [], { allowNull = false } = {}) {
    const [execution] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func,
      args,
    });
    const pageResult = execution?.result;
    if ((!allowNull && pageResult == null) || pageResult?.ok === false) {
      throw new Error(pageResult?.message || "The e-GP page script failed.");
    }
    return pageResult;
  }

  function requirePageAction(response, fallback) {
    if (!response?.ok) throw new Error(response?.message || fallback);
    return response;
  }

  const action = (name, fn) => () => runTest(name, async () => fn(await getEgpTab()));
  const disabled = Boolean(running);
  const formEntries = Object.entries(ltmTenderForms.forms);

  return (
    <div className="space-y-2 p-3">
      <p className="text-xs text-gray-500">These controls run scripts on the active e-GP page. They do not call Firebase or save application data.</p>

      <details open className="rounded-lg border border-gray-200 p-2">
        <summary className="cursor-pointer text-sm font-semibold">Notice gathering scripts</summary>
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <select aria-label="Procurement nature" className="default" value={filters.procurementNature} onChange={(event) => setFilters((current) => ({ ...current, procurementNature: event.target.value }))}>
              <option value="">Any nature</option><option value="1">Goods</option><option value="2">Works</option><option value="3">Service</option><option value="4">Physical Services</option>
            </select>
            <select aria-label="Procurement type" className="default" value={filters.procurementType} onChange={(event) => setFilters((current) => ({ ...current, procurementType: event.target.value }))}>
              <option value="">Any type</option><option value="NCT">NCT</option><option value="ICT">ICT</option>
            </select>
            <select aria-label="Procurement method" className="default" value={filters.procurementMethod} onChange={(event) => setFilters((current) => ({ ...current, procurementMethod: event.target.value }))}>
              <option value="">Any method</option>{[["1", "RFQ"], ["2", "OTM"], ["3", "LTM"], ["5", "TSTM"], ["6", "QCBS"], ["7", "LCS"], ["8", "SFB"], ["9", "DC"], ["10", "SBCQ"], ["11", "SSS"], ["12", "IC"], ["13", "CSO"], ["14", "DPM"], ["15", "OSTETM"], ["16", "RFQU"], ["17", "RFQL"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <TestButton disabled={disabled} onClick={() => runTest("Search All Tenders", async () => {
              const tab = await getEgpTab();
              const response = await clickAllTendersLink(tab.id, filters);
              if (!response?.ok) throw new Error(response?.message || "Could not run the All Tenders page script.");
              return response;
            })}>Open / search All Tenders</TestButton>
            <TestButton disabled={disabled} onClick={action("Open tender dashboard", (tab) => executePageScript(tab.id, openTenderDashboard))}>Open tender dashboard</TestButton>
            <TestButton disabled={disabled} onClick={action("Open tender preparation", (tab) => executePageScript(tab.id, openTenderPreparation))}>Open tender preparation</TestButton>
            <TestButton disabled={disabled} onClick={action("Open first Fill link", (tab) => executePageScript(tab.id, openFirstFillLink))}>Open first Fill link</TestButton>
            <TestButton disabled={disabled} onClick={action("Inspect e-GP session", async (tab) => {
              const response = await executePageScript(tab.id, resolveCustomerLogout, ["inspectCustomerSession", new URL(tab.url).origin]);
              return { ok: true, message: `Logout control ${response.hasLogoutControl ? "found" : "not found"}; login form ${response.loginForm ? "found" : "not found"}.` };
            })}>Inspect login/logout controls</TestButton>
          </div>
          <label className="flex items-center gap-2 text-xs text-gray-600">
            Tender ID
            <input className="default max-w-48" value={tenderId} onChange={(event) => setTenderId(event.target.value)} placeholder="Enter tender ID" />
          </label>
          <div className="flex flex-wrap gap-2">
            <TestButton disabled={disabled || !tenderId.trim()} onClick={action("Read tender result", (tab) => executePageScript(tab.id, readTenderResult, [tenderId]))}>Read matching tender row</TestButton>
            <TestButton disabled={disabled || !tenderId.trim()} onClick={action("Open tender brief", (tab) => executePageScript(tab.id, openTenderBrief, [tenderId]))}>Open tender brief</TestButton>
            <TestButton disabled={disabled} onClick={action("Read tender brief", (tab) => executePageScript(tab.id, readTenderPage))}>Read tender brief values</TestButton>
          </div>
        </div>
      </details>

      <details className="rounded-lg border border-gray-200 p-2">
        <summary className="cursor-pointer text-sm font-semibold">LTM page filling scripts</summary>
        <p className="mt-1 text-xs text-gray-500">Each button runs only the selected form filling script on the matching e-GP form.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <TestButton disabled={disabled} onClick={action("Form identifier", async (tab) => {
            const identifier = await executePageScript(tab.id, detectFormType, [], { allowNull: true });
            return identifier
              ? { ok: true, identifier }
              : { ok: true, message: "No form identifier detected on this page." };
          })}>Form identifier</TestButton>
          {formEntries.map(([formKey, form]) => (
            <TestButton key={formKey} disabled={disabled} onClick={action(`Fill ${form.name}`, async (tab) => {
              const response = await sendLtmMessage(tab.id, { action: "fillLtmForm", formKey, form });
              if (!response?.ok) throw new Error(response?.message || `Could not fill ${form.name}.`);
              return response;
            })}>Fill {form.name}</TestButton>
          ))}
        </div>
      </details>

      <details className="rounded-lg border border-gray-200 p-2">
        <summary className="cursor-pointer text-sm font-semibold">Signing and encryption page scripts</summary>
        <p className="mt-1 text-xs text-gray-500">Run each e-GP control script on its own. Sign uses the locally saved extension password.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <TestButton disabled={disabled} onClick={action("Open Encrypt link", (tab) => executePageScript(tab.id, openPageLinkInPage, ["Encrypt"]))}>Open Encrypt link</TestButton>
          <TestButton disabled={disabled} onClick={action("Open Tender Enrollment link", (tab) => executePageScript(tab.id, openPageLinkInPage, ["Tender Enrollment"]))}>Open Tender Enrollment link</TestButton>
          <TestButton disabled={disabled} onClick={action("Sign and verify", async (tab) => {
            const response = await sendSignAndVerifyMessage(tab.id);
            if (!response?.ok || !response.verified) throw new Error(response?.message || "Sign verification did not complete.");
            return response;
          })}>Sign and verify</TestButton>
          <TestButton disabled={disabled} onClick={action("Encrypt", async (tab) => requirePageAction(await sendEncryptMessage(tab.id), "The e-GP Encrypt script failed."))}>Encrypt</TestButton>
          <TestButton disabled={disabled} onClick={action("Save", async (tab) => requirePageAction(await sendSaveMessage(tab.id), "The e-GP Save script failed."))}>Save</TestButton>
          <TestButton disabled={disabled} onClick={action("Decrypt", (tab) => executePageScript(tab.id, decryptInPage))}>Decrypt</TestButton>
          <TestButton disabled={disabled} onClick={action("Encrypt & Save", (tab) => executePageScript(tab.id, encryptAndSaveInPage))}>Encrypt & Save</TestButton>
        </div>
      </details>

      {running && <p role="status" className="text-xs text-gray-500">Running {running} script...</p>}
      {result && <div role={result.ok ? "status" : "alert"} className={`whitespace-pre-wrap break-words text-xs ${result.ok ? "text-green-700" : "text-red-600"}`}>{result.message}</div>}
    </div>
  );
}
