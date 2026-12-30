import { ltmTenderForms, restoreLtmForms } from "../../../data/ltmTenderForms";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth/web-extension";
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { tenantAuth, db } from "../../../firebase/config";
import { FillSignEncryptSave } from "../encrypt/actions/FillSignEncryptSave";
import { getActiveTabSafe } from "../../../utils/chrome";
import { sendLtmMessage } from "../../../utils/ltmMessaging";
import useCustomerSession from "../../../hooks/useCustomerSession";
import { tenantCustomersPath } from "../../../data/tenantCustomerPaths";
import { resolveTenderCustomer } from "../../../utils/tenderCustomer";
import { detectFormType } from "../../../content/detectFormType";

const DEFAULT_FORM_ORDER = Object.keys(ltmTenderForms.forms);

// Fields shown first in the panel (display order only; stored data order is unchanged).
const PINNED_FIELDS = {
  tenderer_information: { section: "financial_resources", field: "amount_available" },
};

const CANDIDATE_TYPES = ["Prime Candidate", "Alternative Candidate"];

function pinFirst(entries, key) {
  const index = entries.findIndex(([entryKey]) => entryKey === key);
  return index > 0 ? [entries[index], ...entries.slice(0, index), ...entries.slice(index + 1)] : entries;
}

function fieldLabel(key) {
  return key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

function storageError(error, fallback) {
  if (error.code === "permission-denied") {
    return "Firestore denied access to your LTM forms. Update the ltmTenderForms/{tenantUid} security rule to allow the signed-in owner, then retry.";
  }
  return error.message || fallback;
}

async function verifyLtmFormIdentifier(tabId, formKey) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: detectFormType,
  });
  const detectedFormType = execution?.result ?? null;
  const expectedFormType = formKey === "priced_bill_of_quantities"
    ? "priced_boq"
    : formKey;

  if (detectedFormType !== expectedFormType) {
    throw new Error(
      detectedFormType
        ? `This page was identified as ${detectedFormType}, not ${expectedFormType}.`
        : "Could not identify the form on this page.",
    );
  }

  return detectedFormType;
}

export default function LtmForm() {
  const { currentCustomer } = useCustomerSession();
  const [savedForms, setForms] = useState(ltmTenderForms.forms);
  const [customerDetails, setCustomerDetails] = useState({});
  const [customers, setCustomers] = useState([]);
  const formCustomer = resolveTenderCustomer(customers, currentCustomer);
  const customerKey = formCustomer?.id || formCustomer?.email || "";
  const details = customerKey ? customerDetails[customerKey] : null;
  const forms = {
    ...savedForms,
    tenderer_information: {
      ...savedForms.tenderer_information,
      values: {
        ...savedForms.tenderer_information.values,
        financial_resources: {
          ...savedForms.tenderer_information.values.financial_resources,
          source_of_financing: formCustomer?.bankName ?? "",
        },
        tenderer_details: {
          tenderers_legal_title: details?.tenderers_legal_title ?? formCustomer?.businessName ?? "",
          tenderers_registered_address: details?.tenderers_registered_address ?? formCustomer?.registeredAddress ?? "",
        },
      },
    },
  };
  const [tenantUid, setTenantUid] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null);
  const [runningForm, setRunningForm] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const highlightQueue = useRef(Promise.resolve());
  const highlightedTab = useRef(null);
  const autosaveTimers = useRef(new Map());
  const [requestedFormKey, setRequestedFormKey] = useState(null);

  // Content scripts cannot read Firestore directly. Keep the resolved form
  // values in extension-local storage so Fill LTM uses the same values shown
  // in this panel, including the active customer's tenderer details.
  useEffect(() => {
    if (!tenantUid) return;
    const tenddooLtmFormValues = Object.fromEntries(
      Object.entries(forms).map(([key, form]) => [key, form.values]),
    );
    chrome.storage.local.set({ tenddooLtmFormValues }).catch((error) => {
      console.warn("Could not cache LTM values for Fill LTM:", error);
    });
  }, [
    tenantUid,
    savedForms,
    customerDetails,
    customerKey,
    formCustomer?.businessName,
    formCustomer?.registeredAddress,
    formCustomer?.bankName,
  ]);

  function highlightField(formKey, form, section, field, focused) {
    highlightQueue.current = highlightQueue.current.then(async () => {
      if (highlightedTab.current !== null) {
        const tabId = highlightedTab.current;
        highlightedTab.current = null;
        await sendLtmMessage(tabId, { action: "highlightLtmField", focused: false }).catch(() => {});
      }
      if (!focused) return;
      const tab = await getActiveTabSafe();
      if (!tab?.id) return;
      highlightedTab.current = tab.id;
      await sendLtmMessage(tab.id, {
        action: "highlightLtmField", formKey, form, section, field, focused: true,
      });
    }).catch(() => {});
  }

  useEffect(() => () => {
    highlightField(null, null, null, null, false);
  }, []);

  useEffect(() => {
    let active = true;
    const acceptRequest = (request) => {
      if (active && DEFAULT_FORM_ORDER.includes(request?.formKey)) {
        setRequestedFormKey(request.formKey);
      }
    };
    chrome.storage.local.get("pendingLtmFormEditor").then(({ pendingLtmFormEditor }) => {
      acceptRequest(pendingLtmFormEditor);
    }).catch((err) => setError(err.message || "Could not read the requested LTM form."));
    const handleStorageChange = (changes, areaName) => {
      if (areaName === "local" && changes.pendingLtmFormEditor?.newValue) {
        acceptRequest(changes.pendingLtmFormEditor.newValue);
      }
    };
    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  useEffect(() => {
    if (!requestedFormKey || loading) return;
    const details = document.querySelector(`[data-ltm-form-key="${requestedFormKey}"]`);
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ block: "start" });
    chrome.storage.local.remove("pendingLtmFormEditor").catch((err) => {
      setError(err.message || "Could not clear the LTM form request.");
    });
    setRequestedFormKey(null);
  }, [requestedFormKey, loading]);

  useEffect(() => () => {
    autosaveTimers.current.forEach((timer) => window.clearTimeout(timer));
    autosaveTimers.current.clear();
  }, []);

  useEffect(() => {
    let active = true;
    let request = 0;
    const unsubscribe = onAuthStateChanged(tenantAuth, async (tenant) => {
      const currentRequest = ++request;
      setTenantUid(null);
      setLoading(true);
      setError("");
      setMessage("");
      setForms(ltmTenderForms.forms);
      setCustomerDetails({});
      setCustomers([]);
      try {
        if (!tenant) throw new Error("Sign in to your tenant account to load and save LTM forms.");
        const [snapshot, customerSnapshot] = await Promise.all([
          getDoc(doc(db, "ltmTenderForms", tenant.uid)),
          getDocs(collection(db, ...tenantCustomersPath(tenant.uid))),
        ]);
        if (!active || currentRequest !== request) return;
        setCustomers(customerSnapshot.docs.map((item) => {
          const data = item.data();
          return { id: item.id, email: data.email, businessName: data.businessName, registeredAddress: data.registeredAddress, bankName: data.bankName };
        }));
        const stored = snapshot.data()?.forms ?? {};
        const loaded = restoreLtmForms(stored);
        setForms(loaded);
        // Older saves may contain empty placeholders; let customer defaults fill them.
        setCustomerDetails(Object.fromEntries(Object.entries(snapshot.data()?.customerDetails ?? {}).map(([key, fields]) => [
          key, Object.fromEntries(Object.entries(fields ?? {}).filter(([, value]) => typeof value === "string" && value.trim())),
        ])));
        setTenantUid(tenant.uid);
      } catch (err) {
        if (active && currentRequest === request) setError(storageError(err, "Could not load LTM forms."));
      } finally {
        if (active && currentRequest === request) setLoading(false);
      }
    });
    return () => { active = false; unsubscribe(); };
  }, [reload]);

  function scheduleAutosave(key, section, field, value) {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
      setError("Sign in again to save LTM form changes.");
      return;
    }
    const timerKey = key === "tenderer_information" && section === "tenderer_details"
      ? `${key}.${customerKey}.${field}`
      : `${key}.${section}.${field}`;
    window.clearTimeout(autosaveTimers.current.get(timerKey));
    setMessage("Saving changes to Firestore...");
    const timer = window.setTimeout(async () => {
      const patch = key === "tenderer_information" && section === "tenderer_details"
        ? { customerDetails: { [customerKey]: { [field]: value } } }
        : { forms: { [key]: { values: { [section]: { [field]: value } } } } };
      try {
        if (tenantAuth.currentUser?.uid !== tenantUid) throw new Error("Sign in again to save LTM form changes.");
        await setDoc(doc(db, "ltmTenderForms", tenantUid), {
          ...patch,
          updatedAt: serverTimestamp(),
        }, { merge: true });
        setError("");
        setMessage(`${forms[key].name} changes saved to Firestore.`);
      } catch (err) {
        setError(storageError(err, "Could not save LTM form changes."));
        setMessage("");
      } finally {
        autosaveTimers.current.delete(timerKey);
      }
    }, 450);
    autosaveTimers.current.set(timerKey, timer);
  }

  function updateValue(key, section, field, value) {
    if (key === "tenderer_information" && section === "tenderer_details" && !customerKey) return;
    setMessage("");
    setError("");
    if (key === "tenderer_information" && section === "tenderer_details" && customerKey) {
      setCustomerDetails((current) => ({
        ...current,
        [customerKey]: { ...(current[customerKey] ?? forms[key].values.tenderer_details), [field]: value },
      }));
    } else {
      setForms((current) => ({
        ...current,
        [key]: {
          ...current[key],
          values: {
            ...current[key].values,
            [section]: { ...current[key].values[section], [field]: value },
          },
        },
      }));
    }
    scheduleAutosave(key, section, field, value);
  }

  async function saveForm(event, key) {
    event.preventDefault();
    setSaving(key);
    setError("");
    setMessage("");
    try {
      if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) throw new Error("Sign in again to save LTM forms.");
      if (key === "tenderer_information" && !customerKey) throw new Error("Log in with a customer to save tenderer details.");
      await setDoc(doc(db, "ltmTenderForms", tenantUid), {
        forms: { [key]: { values: savedForms[key].values } },
        ...(key === "tenderer_information" && customerKey ? {
          customerDetails: { [customerKey]: forms[key].values.tenderer_details },
        } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setMessage(`${forms[key].name} saved.`);
    } catch (err) {
      setError(storageError(err, "Could not save LTM form."));
    } finally {
      setSaving(null);
    }
  }

  if (loading) return <p role="status" className="p-3 text-sm text-gray-500">Loading LTM forms...</p>;

  return (
    <div className="p-3 space-y-2">
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      {message && <p role="status" className="text-xs text-green-700">{message}</p>}
      {!tenantUid ? (
        <button type="button" onClick={() => setReload((value) => value + 1)} className="secondary">Retry loading</button>
      ) : DEFAULT_FORM_ORDER.map((key) => {
        const form = forms[key];
        const saveDisabled = saving !== null || runningForm !== null || (key === "tenderer_information" && !customerKey);
        const saveLabel = saving === key ? "Saving..." : "Save values";
        return (
          <div key={key} className="flex items-start gap-2 bg-white rounded-xl p-3 shadow-sm">
            <details data-ltm-form-key={key} className="min-w-0 flex-1">
              <summary className="cursor-pointer text-sm font-medium text-gray-800">
                {form.name}
                <div className="flex gap-1 mt-1">
                  <FillSignEncryptSave
                    beforeRun={async (tabId) => {
                      const detectedFormType = await verifyLtmFormIdentifier(tabId, key);
                      return sendLtmMessage(tabId, {
                        action: "fillLtmForm", formKey: key, form, detectedFormType,
                      });
                    }}
                    className="sm whitespace-nowrap"
                    disabled={saving !== null || (runningForm !== null && runningForm !== key) || (key === "tenderer_information" && !customerKey)}
                    onRunningChange={(running) => setRunningForm(running ? key : null)}
                  />
                </div>
              </summary>
              <form onSubmit={(event) => saveForm(event, key)} className="mt-3 space-y-3">
                <fieldset className="space-y-3">
                  {form.values && (
                    <div className="sticky top-0 z-10 -mx-1 flex items-center justify-between gap-2 rounded-lg border border-gray-100 bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur">
                      <span className="text-xs font-semibold text-gray-600">Preset values</span>
                      <button type="submit" disabled={saveDisabled} className="sm">{saveLabel}</button>
                    </div>
                  )}
                  {form.values ? pinFirst(Object.entries(form.values), PINNED_FIELDS[key]?.section).map(([section, fields]) => (
                    <section key={section}>
                      <h2 className="text-xs font-semibold text-gray-500 mb-1">
                        {fieldLabel(section)}
                      </h2>
                      {key === "tenderer_information" && section === "tenderer_details" && (
                        <p className="mb-2 text-xs text-gray-600">
                          {formCustomer
                            ? `Logged-in customer: ${formCustomer.businessName || formCustomer.email}`
                            : "Log in with a customer to load tenderer details."}
                        </p>
                      )}
                      <div className="space-y-1">
                        {pinFirst(Object.entries(fields), PINNED_FIELDS[key]?.section === section ? PINNED_FIELDS[key].field : undefined).map(([field, value]) => (
                          <label
                            key={field}
                            className="block text-xs rounded-md bg-primary-50 px-2 py-2"
                          >
                            <span className="text-gray-600">{fieldLabel(field)}</span>
                            {key === "personnel_information" && section === "candidate_details" && field === "proposed_position_type" ? (
                              <select
                                value={value}
                                disabled={saving !== null || runningForm !== null}
                                onFocus={() => highlightField(key, form, section, field, true)}
                                onBlur={() => highlightField(key, form, section, field, false)}
                                onChange={(event) => updateValue(key, section, field, event.target.value)}
                                className="default mt-1 bg-white"
                              >
                                {CANDIDATE_TYPES.map((candidateType) => <option key={candidateType} value={candidateType}>{candidateType}</option>)}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={value}
                                disabled={saving !== null || runningForm !== null || (key === "tenderer_information" && section === "tenderer_details" && !customerKey)}
                                onFocus={() => highlightField(key, form, section, field, true)}
                                onBlur={() => highlightField(key, form, section, field, false)}
                                onChange={(event) => updateValue(key, section, field, event.target.value)}
                                className="default mt-1 bg-white"
                              />
                            )}
                          </label>
                        ))}
                      </div>
                    </section>
                  )) : (
                    <p className="text-xs text-gray-500">No preset values for this form.</p>
                  )}
                  {form.values && <button type="submit" disabled={saveDisabled} className="default w-full">{saveLabel}</button>}
                </fieldset>
              </form>
            </details>
          </div>
        );
      })}
    </div>
  );
}
