import { useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { Bot, ClipboardList, Dock, LockKeyhole, Search, ShoppingBasket, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { db, tenantAuth } from "../../../../firebase/config";
import {
  tenantCustomerPath,
  tenantCustomersPath,
  tenantTenderBasketPath,
} from "../../../../data/tenantCustomerPaths";
import {
  normalizeTenderId,
  updateTenderBasket,
} from "../../../../utils/tenderBasket";
import { SITE_ORIGIN, SITE_URL, isSiteUrl } from "../../../../config/site";
import { waitForLoginTab } from "../../../../utils/customerLogin";
import {
  openMyTenders,
  openRestrictedTenders,
  enrollTender,
  searchMyTender,
} from "../../../../utils/tenderMessaging";
import { openTenderDashboard, tenderPageAction } from "../../../../content/tender";
import { getCustomerLtmForms } from "../../../../data/ltmTenderForms";
import { completeTenderAutomation } from "../../../../firebase/tenantWallet";
import { logTenderAgreement } from "../../../../firebase/auditLog";
import TenderIDForm from "./Form";

function TenderIdRow({ id, busy, onOpenDashboard, onSearch, onEnroll, onRemove }) {
  const [status, setStatus] = useState("pending");

  return (
    <li className="flex items-center gap-1 rounded-lg bg-white px-2 py-1.5">
      <div className="grow">
        <button
          type="button"
          onClick={() => onOpenDashboard(id)}
          disabled={busy}
          className="secondary flex shrink-0 gap-1 items-center justify-center py-1.5! px-2! text-xs!"
        >
          <ClipboardList size={14} /> {id}
        </button>
      </div>

      <button
        type="button"
        disabled={busy}
        aria-label={`Tender Enrollment for ${id}`}
        title="Tender Enrollment"
        className="secondary flex shrink-0 gap-1 items-center justify-center py-1.5! px-2! text-xs!"
        onClick={() => onEnroll(() => setStatus("completed"))}
      >
        I Agree
      </button>

      <button
        type="button"
        disabled={busy}
        aria-label={`Automate tender submission for ${id}`}
        title="Automate Tender Submission"
        className="secondary flex shrink-0 gap-1 items-center justify-center py-1.5! px-2! text-xs!"
        onClick={() => onSearch(() => setStatus("completed"))}
      >
        Auto Fill
      </button>

      {import.meta.env.DEV &&
        <button
          type="button"
          disabled={busy}
          aria-label={`Automate tender submission for ${id}`}
          title="Automate Tender Submission"
          className="secondary flex shrink-0 gap-1 items-center justify-center py-1.5! px-2! text-xs!"
          onClick={() => { }}
        >
          Encrypt
        </button>
      }

      <button
        type="button"
        onClick={onRemove}
        disabled={busy}
        aria-label={`Remove tender ${id}`}
        title={`Remove tender ${id}`}
        className="secondary flex shrink-0 items-center justify-center py-1.5! px-2!"
      >
        <Trash2 size={14} />
      </button>
    </li>
  );
}

export default function TenderBasket({ customer }) {
  const [tenderIds, setTenderIds] = useState([]);
  const [tenderId, setTenderId] = useState("");
  const [basketSearch, setBasketSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  const tenantUid = tenantAuth.currentUser?.uid;

  useEffect(() => {
    setLoading(true);
    setError("");
    setTenderIds([]);
    setBasketSearch("");
    if (!tenantUid) {
      setLoading(false);
      setError("Select a saved customer to manage tenders.");
      return;
    }
    let unsubscribe;
    let active = true;
    async function subscribeToBasket() {
      try {
        const basketRef = doc(db, ...tenantTenderBasketPath(tenantUid));
        const existing = await getDoc(basketRef);
        if (!active) return;
        if (!existing.exists()) {
          const legacyCustomers = await getDocs(
            collection(db, ...tenantCustomersPath(tenantUid)),
          );
          const legacyBasket = legacyCustomers.docs.reduce(
            (basket, customerSnapshot) => {
              const customerBasket = customerSnapshot.data();
              for (const id of customerBasket.tenderIds ?? []) {
                if (!basket.tenderIds.includes(id)) basket.tenderIds.push(id);
              }
              return basket;
            },
            { tenderIds: [] },
          );
          await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(basketRef);
            if (!snapshot.exists()) transaction.set(basketRef, legacyBasket);
          });
        }
        if (!active) return;
        unsubscribe = onSnapshot(
          basketRef,
          (snapshot) => {
            setLoading(false);
            setTenderIds(snapshot.data()?.tenderIds ?? []);
            setError("");
          },
          (err) => {
            setLoading(false);
            setError(err.message || "Could not load the tender basket.");
          },
        );
      } catch (err) {
        if (!active) return;
        setLoading(false);
        setError(err.message || "Could not load the tender basket.");
      }
    }
    subscribeToBasket();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [tenantUid]);

  function tenderBasketRef() {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
      throw new Error("Sign in again to manage this tender basket.");
    }
    return doc(db, ...tenantTenderBasketPath(tenantUid));
  }

  async function saveTenderChange(change) {
    const ref = tenderBasketRef();
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      transaction.set(
        ref,
        {
          ...updateTenderBasket(snapshot.data() ?? {}, change),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
  }

  async function changeTender(event, removedId) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const id = removedId ?? normalizeTenderId(tenderId);
      await saveTenderChange({
        action: removedId ? "remove" : "add",
        tenderId: id,
      });
      if (!removedId) setTenderId("");
      setMessage(`Tender ${id} ${removedId ? "removed" : "added"}.`);
    } catch (err) {
      setError(err.message || "Could not update the tender basket.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function runTenderAutomation(id, onCompleted) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setError("");
    setMessage("");
    try {
      const ref = doc(db, ...tenantCustomerPath(tenantUid, customer.id));
      const [ltmSnapshot, customerSnapshot] = await Promise.all([
        getDoc(doc(db, "ltmTenderForms", tenantUid)),
        getDoc(ref),
      ]);
      if (!customerSnapshot.exists())
        throw new Error("This customer has been removed.");
      const forms = getCustomerLtmForms(ltmSnapshot.data(), {
        ...customer,
        ...customerSnapshot.data(),
      });
      let tab;
      const tabId = customer.profileTabId;
      if (Number.isInteger(tabId)) {
        try {
          tab = await chrome.tabs.get(tabId);
        } catch {
          /* Find another eProcure tab if the login tab was closed. */
        }
      }
      if (!tab) {
        const tabs = await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` });
        tabs.sort(
          (first, second) =>
            Number(Boolean(second.active)) - Number(Boolean(first.active)),
        );
        tab =
          tabs[0] ||
          (await chrome.tabs.create({ url: SITE_URL, active: true }));
      }
      if (!tab?.id || !isSiteUrl(tab.url || tab.pendingUrl)) {
        throw new Error(
          "Open the customer's eProcure tab before opening My Tenders.",
        );
      }
      await chrome.tabs.update(tab.id, { active: true });
      await waitForLoginTab(tab.id);
      const result = await openMyTenders(tab.id, id);
      if (!result?.ok)
        throw new Error(result?.message || "Could not open My Tenders.");
      const search = await searchMyTender(tab.id, id, forms);
      if (!search?.ok)
        throw new Error(search?.message || "Could not search for this tender.");
      try {
        await completeTenderAutomation(tenantUid, id);
      } catch (cause) {
        throw new Error(
          `Tender ${id} automation finished, but its completion charge could not be saved. ${cause.message || "Check your wallet and retry."}`,
        );
      }
      onCompleted?.();
      setMessage(`Tender ${id} automation completed.`);
    } catch (error) {
      setError(error.message || "Could not open My Tenders.");
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  async function runTenderEnrollment(id, onCompleted) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setError("");
    setMessage("");
    try {
      let tab;
      if (Number.isInteger(customer.profileTabId)) {
        try {
          tab = await chrome.tabs.get(customer.profileTabId);
        } catch {
          /* locate an open eProcure tab */
        }
      }
      if (!tab) {
        const tabs = await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` });
        tabs.sort(
          (a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)),
        );
        tab =
          tabs[0] ||
          (await chrome.tabs.create({ url: SITE_URL, active: true }));
      }
      if (!tab?.id || !isSiteUrl(tab.url || tab.pendingUrl))
        throw new Error("Open the customer's eProcure tab before enrolling.");
      await chrome.tabs.update(tab.id, { active: true });
      await waitForLoginTab(tab.id);
      const opened = await openRestrictedTenders(tab.id, id);
      if (!opened?.ok)
        throw new Error(opened?.message || "Could not open My Tenders.");
      const result = await enrollTender(tab.id, id);
      if (!result?.ok)
        throw new Error(result?.message || "Could not enroll this tender.");
      try {
        await logTenderAgreement({ tenantUid, customer, tenderId: id });
      } catch (cause) {
        throw new Error(
          `Tender ${id} was accepted, but its agreement log could not be saved. ${cause.message || "Please try again."}`,
        );
      }
      onCompleted?.();
      setMessage(result.message);
    } catch (err) {
      toast.error(err.message || "Could not enroll this tender.");
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  async function runTenderDashboard(id) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setError("");
    setMessage("");
    try {
      let tab;
      if (Number.isInteger(customer.profileTabId)) {
        try {
          tab = await chrome.tabs.get(customer.profileTabId);
        } catch {
          /* locate an open eProcure tab */
        }
      }
      if (!tab) {
        const tabs = await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` });
        tabs.sort(
          (first, second) =>
            Number(Boolean(second.active)) - Number(Boolean(first.active)),
        );
        tab =
          tabs[0] ||
          (await chrome.tabs.create({ url: SITE_URL, active: true }));
      }
      if (!tab?.id || !isSiteUrl(tab.url || tab.pendingUrl)) {
        throw new Error("Open the customer's eProcure tab before opening the dashboard.");
      }
      await chrome.tabs.update(tab.id, { active: true });
      await waitForLoginTab(tab.id);
      const opened = await openMyTenders(tab.id, id);
      if (!opened?.ok)
        throw new Error(opened?.message || "Could not open My Tenders.");

      const deadline = Date.now() + 30000;
      let searched = false;
      while (Date.now() < deadline && !searched) {
        const currentTab = await chrome.tabs.get(tab.id);
        if (currentTab.status === "complete") {
          const [execution] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, frameIds: [0] },
            func: tenderPageAction,
            args: ["searchTender", id, SITE_ORIGIN],
          });
          const result = execution?.result;
          if (result?.ok) searched = true;
          else if (result && !result.retryable)
            throw new Error(result.message || "Could not search for this tender.");
        }
        if (!searched) await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (!searched)
        throw new Error("My Tenders took too long to load its search controls.");

      while (Date.now() < deadline) {
        const currentTab = await chrome.tabs.get(tab.id);
        if (currentTab.status === "complete") {
          const [execution] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, frameIds: [0] },
            func: openTenderDashboard,
          });
          const result = execution?.result;
          if (result?.ok) {
            setMessage(`Tender ${id} dashboard opened.`);
            return;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      throw new Error("Tender dashboard took too long to load.");
    } catch (err) {
      setError(err.message || "Could not open the tender dashboard.");
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  const busy = saving || opening;
  const normalizedBasketSearch = basketSearch.trim();
  const visibleTenderIds = normalizedBasketSearch
    ? tenderIds.filter((id) => String(id).includes(normalizedBasketSearch))
    : tenderIds;

  return (
    <section
      aria-label={`Tender basket for ${customer.businessName || customer.email}`}
      className="space-y-3 pt-3"
    >
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
        <ShoppingBasket size={14} aria-hidden="true" /> Tender basket
      </h3>

      <div className="rounded-xl border border-primary-100 bg-primary-50/50 p-3 shadow-sm">
        <div className="mb-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-primary-800">
            Add tender ID
          </h4>
          <p className="mt-0.5 text-xs text-gray-500">
            Add a tender to this customer&apos;s basket.
          </p>
        </div>
        <TenderIDForm
          tenderId={tenderId}
          onTenderIdChange={setTenderId}
          onSubmit={changeTender}
          disabled={busy || loading}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50/70 shadow-sm">
        <div className="space-y-3 border-b border-gray-200 bg-white p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-gray-800">
                Saved tender IDs
              </h4>
              <p className="mt-0.5 text-xs text-gray-500">
                {tenderIds.length}{" "}
                {tenderIds.length === 1 ? "tender" : "tenders"} in basket
              </p>
            </div>
            {normalizedBasketSearch && (
              <span className="shrink-0 rounded-full bg-primary-50 px-2 py-1 text-[11px] font-medium text-primary-800">
                {visibleTenderIds.length} found
              </span>
            )}
          </div>

          <label className="relative block">
            <span className="sr-only">Search tender basket by ID</span>
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="search"
              inputMode="numeric"
              value={basketSearch}
              onChange={(event) =>
                setBasketSearch(event.target.value.replace(/\D/g, ""))
              }
              placeholder="Search saved IDs"
              aria-label="Search tender basket by ID"
              disabled={busy || loading || tenderIds.length === 0}
              className="default pl-9! bg-gray-50 focus:bg-white"
            />
          </label>
        </div>

        <div className="py-1">
          {loading ? (
            <p role="status" className="p-2 text-xs text-gray-500">
              Loading tenders...
            </p>
          ) : tenderIds.length === 0 ? (
            <p className="p-2 text-xs text-gray-500">
              No tender IDs yet. Use the form above to add one.
            </p>
          ) : visibleTenderIds.length === 0 ? (
            <p className="p-2 text-xs text-gray-500">
              No tender IDs match &quot;{normalizedBasketSearch}&quot;.
            </p>
          ) : (
            <ul className="max-h-96 space-y-1 overflow-y-auto">
              {visibleTenderIds.map((id) => (
                <TenderIdRow
                  key={id}
                  id={id}
                  busy={busy}
                  onOpenDashboard={runTenderDashboard}
                  onSearch={(onCompleted) =>
                    runTenderAutomation(id, onCompleted)
                  }
                  onEnroll={(onCompleted) =>
                    runTenderEnrollment(id, onCompleted)
                  }
                  onRemove={(event) => changeTender(event, id)}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-xs text-green-700">
          {message}
        </p>
      )}
    </section>
  );
}
