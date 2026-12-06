import { Download } from "lucide-react";

function createTableHtml(rows) {
  const escapeHtml = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const dash = "â€”";
  const htmlRows = rows.map((row, index) => `
      <tr>
        <td>${index + 1}</td>
        <td>
          <div>${escapeHtml(row.tenderID)}</div>
        </td>
        <td><strong>${escapeHtml(row.procurementNature)}</strong>${row.title ? `<br>${escapeHtml(row.title)}` : ""}</td>
        <td>${[row.ministry, row.division, row.organization, row.pe].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td>${[row.procurementType, row.procurementMethod].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td>${[row.publishingDate, row.closingDate].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td><strong>Price:</strong> ${escapeHtml(row.price ?? dash)}<br><strong>Security:</strong> ${escapeHtml(row.security || dash)}<br><strong>Credit:</strong> ${escapeHtml(row.credit || dash)}<br><strong>EST:</strong> ${escapeHtml(row.estimatedCost || dash)}</td>
      </tr>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tender Results</title>
  <style>
    :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; color: #1f2937; }
    body { margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 16px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
    th:nth-child(1), td:nth-child(1) { width: 5%; }
    th:nth-child(2), td:nth-child(2) { width: 12%; }
    th:nth-child(3), td:nth-child(3) { width: 22%; }
    th:nth-child(4), td:nth-child(4) { width: 22%; }
    th:nth-child(5), td:nth-child(5) { width: 12%; }
    th:nth-child(6), td:nth-child(6) { width: 13%; }
    th:nth-child(7), td:nth-child(7) { width: 14%; }
    th { background: #f3f4f6; color: #374151; font-weight: 600; }
    tbody tr:nth-child(even) { background: #f9fafb; }
    @page { size: landscape; margin: 12mm; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>Tender Results</h1>
  <div class="table-wrap">
    <table>
      <thead><tr><th>S. No.</th><th>Tender/Proposal ID</th><th>Procurement Nature, <br>Title</th><th>Ministry, Division, <br>Organization, PE</th><th>Type,<br>Method</th><th>Publishing Date, <br>Closing Date</th><th>Financial Details</th></tr></thead>
      <tbody>${htmlRows}</tbody>
    </table>
  </div>
</body>
</html>`;
}

export default function DownloadTableHtml({ rows = [] }) {
  function download() {
    const blob = new Blob([createTableHtml(rows)], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "tender-results.html";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button
      type="button"
      className="secondary flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
      onClick={download}
      disabled={!rows.length}
    >
      <Download size={16} aria-hidden="true" /> HTML
    </button>
  );
}
