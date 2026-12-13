import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db, tenantAuth } from "../../../firebase/config";
import { tenantAwardTablesPath } from "../../../data/tenantCustomerPaths";

const amountFormat = new Intl.NumberFormat("en-US");

function formatAmount(value) {
  return typeof value === "number" ? amountFormat.format(value) : "";
}

function AwardTender({ tender }) {
  return (
    <li className="space-y-0.5 rounded-lg bg-white px-2 py-1.5 text-xs text-gray-700">
      <div className="flex items-baseline justify-between gap-2">
        <strong className="break-all text-sm text-gray-800">
          ID: {tender.tenderID}
        </strong>
        {tender.awardDate && (
          <span className="shrink-0 text-gray-500">{tender.awardDate}</span>
        )}
      </div>
      {tender.title && <p className="text-gray-800">{tender.title}</p>}
      {tender.contractorName && <p>{tender.contractorName}</p>}
      {tender.contractAmount != null && (
        <p>
          Contract: {formatAmount(tender.contractAmount)}
          {tender.estimatedCost != null &&
            ` / Estimated: ${formatAmount(tender.estimatedCost)}`}
        </p>
      )}
      {tender.noaRef && <p className="text-gray-500">NOA: {tender.noaRef}</p>}
    </li>
  );
}

function AwardTable({ table }) {
  const tenders = Object.values(table.tenders ?? {});
  return (
    <section className="space-y-2 rounded-lg bg-gray-50 p-2">
      <h4 className="text-sm font-semibold text-gray-800">
        {table.name || "Untitled award table"}
      </h4>
      {tenders.length ? (
        <ul className="space-y-1.5">
          {tenders.map((tender) => (
            <AwardTender key={tender.tenderID} tender={tender} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-500">No tenders in this table.</p>
      )}
    </section>
  );
}

/** Lists the signed-in tenant's award tables from awards/{uid}/awardTables. */
export default function AwardSection() {
  const tenantUid = tenantAuth.currentUser?.uid;
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!tenantUid) {
      setLoading(false);
      setError("Sign in again to view awards.");
      return undefined;
    }
    setLoading(true);
    setError("");
    return onSnapshot(
      collection(db, ...tenantAwardTablesPath(tenantUid)),
      (snapshot) => {
        const next = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        next.sort((a, b) =>
          String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")),
        );
        setTables(next);
        setLoading(false);
      },
      (err) => {
        console.error("Failed to load awards", err);
        setError("Could not load awards.");
        setLoading(false);
      },
    );
  }, [tenantUid]);

  return (
    <section
      aria-labelledby="award-heading"
      className="space-y-3 border-t border-gray-200 px-3 py-3"
    >
      <h3 id="award-heading" className="text-sm font-semibold text-gray-800">
        Awards
      </h3>
      {loading ? (
        <p className="text-xs text-gray-500">Loading awards…</p>
      ) : error ? (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : tables.length ? (
        tables.map((table) => <AwardTable key={table.id} table={table} />)
      ) : (
        <p className="text-xs text-gray-500">No awards yet.</p>
      )}
    </section>
  );
}
