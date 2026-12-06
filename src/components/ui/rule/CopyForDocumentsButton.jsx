import { Copy } from "lucide-react";
import { toast } from "react-toastify";

export default function CopyForDocumentsButton({ notice, tenders = [] }) {
  async function copyForDocuments() {
    const escapeHtml = (value) => String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
    const rows = tenders.map(([tenderId, details], index) => {
      const saved = details?.collectedData ?? details ?? {};
      const tenderData = Array.isArray(saved.rows)
        ? saved.rows[0] || {}
        : saved.rows
          ? Object.values(saved.rows)[0] || {}
          : saved;
      const id = tenderData.tenderID || tenderId;
      const values = [
        index + 1,
        escapeHtml(id),
        `${escapeHtml(tenderData.procurementNature || "")}${tenderData.title ? `<br>${escapeHtml(tenderData.title)}` : ""}`,
        [tenderData.ministry, tenderData.division, tenderData.organization, tenderData.pe].filter(Boolean).map(escapeHtml).join("<br>"),
        [tenderData.procurementType, tenderData.procurementMethod].filter(Boolean).map(escapeHtml).join("<br>"),
        [tenderData.publishingDate, tenderData.closingDate].filter(Boolean).map(escapeHtml).join("<br>"),
        [["Price", tenderData.price], ["Security", tenderData.security], ["Credit", tenderData.credit], ["Estimated Cost", tenderData.estimatedCost]]
          .filter(([, value]) => value !== null && value !== undefined && value !== "")
          .map(([label, value]) => `<strong>${label}:</strong> ${escapeHtml(value)}`)
          .join("<br>"),
      ];
      return `<tr>${values.map((value, cellIndex) => `<td style="border:1px solid #999;padding:6px;vertical-align:top">${cellIndex >= 1 ? value : escapeHtml(value)}</td>`).join("")}</tr>`;
    });
    const headers = ["S. No.", "Tender/Proposal ID", "Procurement Nature, Title", "Ministry, Division, Organization, PE", "Type, Method", "Publishing Date, Closing Date", "Financial Details"];
    const html = `<html><body><h2>${escapeHtml(notice.name || "Notice")}</h2><table style="border-collapse:collapse"><thead><tr>${headers.map((header) => `<th style="border:1px solid #999;padding:6px;background:#f3f4f6;text-align:left">${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></body></html>`;
    const plainText = [
      notice.name || "Notice",
      headers.join("\t"),
      ...tenders.map(([id, details], index) => {
        const saved = details?.collectedData ?? details ?? {};
        const tenderData = Array.isArray(saved.rows) ? saved.rows[0] || {} : saved.rows ? Object.values(saved.rows)[0] || {} : saved;
        return [index + 1, tenderData.tenderID || id, tenderData.title || ""].join("\t");
      }),
    ].join("\n");

    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("Rich clipboard access is unavailable.");
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plainText], { type: "text/plain" }),
      })]);
      toast.success("Copied. Paste into a document editor.");
    } catch {
      toast.error("Could not copy. Check clipboard access and try again.");
    }
  }

  return (
    <button
      type="button"
      className="secondary flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
      onClick={copyForDocuments}
      disabled={!tenders.length}
    >
      <Copy size={16} aria-hidden="true" /> Copy for Docs
    </button>
  );
}
