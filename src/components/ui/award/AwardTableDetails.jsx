import { useMemo, useState } from "react";
import { Download, Sparkles, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { tenantAuth } from "../../../firebase/config";
import useCustomerSession from "../../../hooks/useCustomerSession";
import {
  collectAwardTenderInfo,
  openAwardGatherTab,
} from "../../../utils/awardAction";

/** Awarded contractor name, saved when the field loses focus or Enter is pressed. */
function ContractorNameInput({ tender, disabled, onSave }) {
  const saved = tender.contractor?.businessName ?? "";
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  // Follow updates from Firestore unless the user is mid-edit.
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }

  function commit() {
    if (draft.trim() === saved.trim()) return;
    onSave(draft).catch(() => setDraft(saved));
  }

  return (
    <input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(saved);
      }}
      disabled={disabled}
      maxLength={200}
      placeholder="M/S Contractor name"
      aria-label={`Awarded contractor for tender ${tender.tenderID}`}
      className="default w-full min-w-0 text-xs!"
    />
  );
}

function escapeAwardHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createAwardTableHtml(awardTable, tenders) {
  const title = escapeAwardHtml(awardTable.name || "Awarded Tenders");
  const rows = tenders.map((tender, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>
            <div>${escapeAwardHtml(tender.tenderID)}</div>
          </td>
          <td><strong>${escapeAwardHtml(tender.procurementNature)}</strong>${tender.title ? `<br>${escapeAwardHtml(tender.title)}` : ""}</td>
          <td>${escapeAwardHtml(tender.contractor?.businessName)}</td>
        </tr>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; color: #1f2937; }
    body { margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 16px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
    th:nth-child(1), td:nth-child(1) { width: 6%; }
    th:nth-child(2), td:nth-child(2) { width: 14%; }
    th:nth-child(3), td:nth-child(3) { width: 45%; }
    th:nth-child(4), td:nth-child(4) { width: 35%; }
    th { background: #f3f4f6; color: #374151; font-weight: 600; }
    tbody tr:nth-child(even) { background: #f9fafb; }
    @page { size: portrait; margin: 12mm; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="table-wrap">
    <table>
      <thead><tr><th>S. No.</th><th>Tender/Proposal ID</th><th>Procurement Nature, <br>Title</th><th>Awarded Contractor</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</body>
</html>`;
}

function downloadAwardTableHtml(awardTable, tenders) {
  const blob = new Blob([createAwardTableHtml(awardTable, tenders)], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safeName = String(awardTable.name || "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "-");
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName || "awarded-tenders"}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AwardTableDetails({
  awardTable,
  onAddAwardTender,
  onRemoveAwardTender,
  onSaveAwardTender,
  error,
}) {
  const { currentCustomer, recordCustomerLogin } = useCustomerSession();
  const [newTenderId, setNewTenderId] = useState("");
  const [gatheringId, setGatheringId] = useState("");
  const tenders = useMemo(
    () => Object.entries(awardTable.tenders ?? {})
      .map(([id, tender]) => ({ ...tender, tenderID: tender?.tenderID || id })),
    [awardTable.tenders],
  );
  const busy = Boolean(gatheringId);

  async function handleAddTender(event) {
    event.preventDefault();
    if (await onAddAwardTender(awardTable.id, newTenderId)) setNewTenderId("");
  }

  /** Signs in, searches My Tenders, reads the NOA tab, and saves the details. */
  async function handleGatherAwardTender(tenderId) {
    if (busy) return;
    setGatheringId(tenderId);
    try {
      const tabId = await openAwardGatherTab({
        tenantUid: tenantAuth.currentUser?.uid,
        customer: currentCustomer,
        recordCustomerLogin,
        onVerificationRequired: () =>
          toast.info("Complete the eProcure verification in its tab to continue."),
      });
      const info = await collectAwardTenderInfo(tabId, tenderId);
      if (!info) {
        toast.info(`Tender ${tenderId} was not found in My Tenders.`);
        return;
      }
      await onSaveAwardTender(awardTable.id, tenderId, info);
      if (info.contractor?.businessName) {
        toast.success(`Gathered tender ${tenderId}.`);
      } else {
        toast.info(`Gathered tender ${tenderId}, but its NOA page did not name a contractor.`);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.message || "Could not gather the tender. Try again.");
    } finally {
      setGatheringId("");
    }
  }

  return (
    <section className="space-y-3">
      <form className="flex items-center gap-2" onSubmit={handleAddTender}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">New tender ID</span>
          <input
            inputMode="numeric"
            pattern="[0-9]+"
            value={newTenderId}
            onChange={(event) => setNewTenderId(event.target.value)}
            placeholder="Tender ID (e.g. 1234567)"
            className="default w-full min-w-0"
          />
        </label>
        <button type="submit" className="secondary shrink-0" disabled={!newTenderId.trim()}>
          Add ID
        </button>
      </form>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded border border-gray-200">
        <table className="w-full min-w-150 text-left text-xs text-gray-600">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th className="w-12 px-2 py-1.5 font-medium">S. No.</th>
              <th className="w-40 whitespace-nowrap px-2 py-1.5 font-medium">Tender/Proposal ID</th>
              <th className="w-60 px-2 py-1.5 font-medium">Procurement Nature, <br />Title</th>
              <th className="w-48 px-2 py-1.5 font-medium">Awarded Contractor</th>
            </tr>
          </thead>
          <tbody>
            {tenders.length ? (
              tenders.map((tender, index) => (
                <tr key={tender.tenderID} className="border-t border-gray-200 align-top">
                  <td className="px-2 py-1.5">{index + 1}</td>
                  <td className="px-2 py-1.5">
                    <div className="text-sm font-bold">{tender.tenderID}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="secondary flex shrink-0 items-center gap-1 px-2 py-1 text-xs!"
                        aria-label={`Gather tender details for ${tender.tenderID}`}
                        title="Search My Tenders, then read the awarded contractor from the NOA tab"
                        onClick={() => handleGatherAwardTender(tender.tenderID)}
                        disabled={busy}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        {gatheringId === tender.tenderID ? "Gathering..." : "Gather"}
                      </button>
                      <button
                        type="button"
                        className="secondary shrink-0 p-1"
                        aria-label={`Remove tender ${tender.tenderID}`}
                        title={`Remove tender ${tender.tenderID}`}
                        onClick={() => onRemoveAwardTender(awardTable.id, tender.tenderID)}
                        disabled={busy}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <strong>{tender.procurementNature}</strong>
                    {tender.title && <><br />{tender.title}</>}
                  </td>
                  <td className="px-2 py-1.5">
                    <ContractorNameInput
                      tender={tender}
                      disabled={busy}
                      onSave={(businessName) =>
                        onSaveAwardTender(awardTable.id, tender.tenderID, { contractor: { businessName } })}
                    />
                  </td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-gray-200">
                <td colSpan={4} className="px-2 py-1.5">
                  Add a tender ID to this award table.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        className="secondary flex w-full items-center justify-center gap-2 whitespace-nowrap"
        onClick={() => downloadAwardTableHtml(awardTable, tenders)}
        disabled={!tenders.length}
      >
        <Download size={16} aria-hidden="true" /> Download HTML
      </button>
    </section>
  );
}
