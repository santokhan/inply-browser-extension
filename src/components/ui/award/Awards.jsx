import { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { ArrowLeft, CircleHelp, Plus } from "lucide-react";
import { useLocation, useRoute } from "wouter";
import { db, tenantAuth } from "../../../firebase/config";
import { tenantAwardTablesPath } from "../../../data/tenantCustomerPaths";
import { normalizeTenderId } from "../../../utils/tenderBasket";
import { cleanAwardTenderFields } from "../../../utils/awardAction";
import AwardTableList from "./AwardTableList";
import NewAwardTableForm from "./NewAwardTableForm";
import AwardTableDetails from "./AwardTableDetails";

const AWARD_GUIDE_URL = "https://tenddoo.netlify.app/features/award";

// createdAt/updatedAt may be Firestore timestamps or ISO strings (older data).
function awardTime(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? 0 : time;
}

export default function Awards() {
  const tenantUid = tenantAuth.currentUser?.uid;
  const [awardTables, setAwardTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [, navigate] = useLocation();
  const [, awardRoute] = useRoute("/awards/:awardId");
  const routeAwardId = awardRoute?.awardId || "";

  useEffect(() => {
    if (!tenantUid) {
      setAwardTables([]);
      setLoading(false);
      setLoadFailed(true);
      setError("Sign in again to view awards.");
      return undefined;
    }
    setLoading(true);
    return onSnapshot(
      collection(db, ...tenantAwardTablesPath(tenantUid)),
      (snapshot) => {
        const tables = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        tables.sort((a, b) =>
          awardTime(b.updatedAt ?? b.createdAt) - awardTime(a.updatedAt ?? a.createdAt));
        setAwardTables(tables);
        setLoading(false);
        setLoadFailed(false);
        setError("");
      },
      (err) => {
        // Shown as the empty state rather than a second status line.
        console.error("Failed to load awards", err);
        setAwardTables([]);
        setLoading(false);
        setLoadFailed(false);
      },
    );
  }, [tenantUid]);

  function awardTableRef(awardId) {
    if (!tenantUid || tenantAuth.currentUser?.uid !== tenantUid) {
      throw new Error("Sign in again to manage awards.");
    }
    return doc(db, ...tenantAwardTablesPath(tenantUid), awardId);
  }

  /** Runs a Firestore change, reporting failures in the section's error line. */
  async function runAwardChange(fallbackMessage, change) {
    setError("");
    try {
      await change();
      return true;
    } catch (err) {
      setError(err.message || fallbackMessage);
      return false;
    }
  }

  async function handleCreateAwardTable(name) {
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    const ref = doc(collection(db, ...tenantAwardTablesPath(tenantUid ?? "-")));
    const created = await runAwardChange("Could not create award table.", () =>
      setDoc(awardTableRef(ref.id), {
        id: ref.id,
        name: trimmed,
        tenders: {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
    setCreating(false);
    if (created) {
      setFormOpen(false);
      navigate(`/awards/${encodeURIComponent(ref.id)}`);
    }
  }

  function handleRenameAwardTable(awardId, name) {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter an award table name.");
      return Promise.resolve(false);
    }
    return runAwardChange("Could not rename award table.", () =>
      updateDoc(awardTableRef(awardId), { name: trimmed, updatedAt: serverTimestamp() }));
  }

  async function handleDeleteAwardTable(awardId) {
    const table = awardTables.find((item) => item.id === awardId);
    if (!window.confirm(`Delete "${table?.name || "this award table"}" and its tenders?`)) return;
    const deleted = await runAwardChange("Could not delete award table.", () =>
      deleteDoc(awardTableRef(awardId)));
    if (deleted && routeAwardId === awardId) navigate("/");
  }

  async function handleAddAwardTender(awardId, value) {
    const table = awardTables.find((item) => item.id === awardId);
    let id;
    try {
      id = normalizeTenderId(value);
    } catch (err) {
      setError(err.message);
      return false;
    }
    if (Object.hasOwn(table?.tenders ?? {}, id)) {
      setError(`Tender ${id} is already in this award table.`);
      return false;
    }
    return runAwardChange("Could not add tender ID.", () =>
      updateDoc(awardTableRef(awardId), {
        [`tenders.${id}`]: { tenderID: id },
        updatedAt: serverTimestamp(),
      }));
  }

  function handleRemoveAwardTender(awardId, tenderId) {
    return runAwardChange("Could not remove tender ID.", () =>
      updateDoc(awardTableRef(awardId), {
        [`tenders.${tenderId}`]: deleteField(),
        updatedAt: serverTimestamp(),
      }));
  }

  /**
   * Merges fields into one tender. Each field is written on its own path so
   * gathered search details never overwrite award details and vice versa.
   */
  async function handleSaveAwardTender(awardId, tenderId, fields) {
    const cleaned = cleanAwardTenderFields(fields);
    delete cleaned.tenderID;
    if (!Object.keys(cleaned).length) return true;
    const update = { updatedAt: serverTimestamp() };
    for (const [field, value] of Object.entries(cleaned)) {
      update[`tenders.${tenderId}.${field}`] = value;
    }
    const saved = await runAwardChange("Could not save award details.", () =>
      updateDoc(awardTableRef(awardId), update));
    if (!saved) throw new Error(`Could not save tender ${tenderId}.`);
    return true;
  }

  const routeAwardTable = awardTables.find((item) => item.id === routeAwardId);

  if (routeAwardId) {
    return (
      <section aria-label="Award table" className="space-y-3">
        <button
          type="button"
          className="flex items-center gap-2 truncate font-semibold text-gray-800"
          onClick={() => navigate("/")}
        >
          <ArrowLeft size={14} /> {routeAwardTable?.name || "Award table"}
        </button>
        {routeAwardTable ? (
          <AwardTableDetails
            awardTable={routeAwardTable}
            onAddAwardTender={handleAddAwardTender}
            onRemoveAwardTender={handleRemoveAwardTender}
            onSaveAwardTender={handleSaveAwardTender}
            error={error}
          />
        ) : (
          <p role="status" className="text-xs text-gray-500">
            {loading ? "Loading award table…" : "Award table not found."}
          </p>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="awards-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <h2 id="awards-heading" className="text-sm font-semibold text-gray-800">
            Manage Awards
          </h2>
          <a
            href={AWARD_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Learn how award tables work on the Tenddoo website"
            className="secondary-gradient inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-neutral-900 px-1.5 py-0.5 text-[10px] font-medium leading-none text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500"
          >
            <CircleHelp size={11} aria-hidden="true" /> How it works
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
        {!formOpen && (
          <button
            type="button"
            aria-expanded={false}
            aria-controls="new-award-table-form"
            onClick={() => setFormOpen(true)}
            className="secondary flex items-center gap-2"
          >
            <Plus size={16} aria-hidden="true" /> New Award Table
          </button>
        )}
      </div>
      {formOpen && (
        <NewAwardTableForm
          creating={creating}
          onCreate={handleCreateAwardTable}
          onCancel={() => setFormOpen(false)}
        />
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <AwardTableList
        awardTables={awardTables}
        loading={loading}
        loadFailed={loadFailed}
        onOpen={(id) => navigate(`/awards/${encodeURIComponent(id)}`)}
        onRename={handleRenameAwardTable}
        onDelete={handleDeleteAwardTable}
      />
    </section>
  );
}
