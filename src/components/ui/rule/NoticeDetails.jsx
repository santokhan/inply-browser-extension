import { useMemo, useState } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import BuildTableButton from "./BuildTableButton";

export default function NoticeDetails({
  notice,
  onAddTender,
  onRemoveTender,
  onSaveTenderResults,
  error,
}) {
  const [newTenderIds, setNewTenderIds] = useState([""]);
  const [copyStatus, setCopyStatus] = useState("");
  const [collectRequest, setCollectRequest] = useState(null);
  const [collectingTenderId, setCollectingTenderId] = useState("");
  const tenders = useMemo(() => Object.entries(notice.tenders || {}), [notice.tenders]);
  const tenderIds = useMemo(() => tenders.map(([id]) => id), [tenders]);
  const savedDataByTender = useMemo(
    () => Object.fromEntries(
      tenders.map(([id, details]) => [id, details.collectedData ?? details]),
    ),
    [tenders],
  );
  function downloadNoticePdf() {
    const rows = tenders.map(([tenderId, details], index) => {
      const saved = details?.collectedData ?? details ?? {};
      const tenderRows = Array.isArray(saved.rows)
        ? saved.rows
        : [saved.rows ? Object.values(saved.rows)[0] : saved];
      const tenderData = tenderRows[0] || {};
      const id = tenderData.tenderID || tenderId;
      return [
        index + 1,
        id,
        `${tenderData.procurementNature || ""}\n${tenderData.title || ""}`,
        [tenderData.ministry, tenderData.division, tenderData.organization, tenderData.pe].filter(Boolean).join("\n"),
        [tenderData.procurementType, tenderData.procurementMethod].filter(Boolean).join("\n"),
        [tenderData.publishingDate, tenderData.closingDate].filter(Boolean).join("\n"),
        [
          ["Price", tenderData.price],
          ["Security", tenderData.security],
          ["Credit", tenderData.credit],
          ["EST", tenderData.estimatedCost],
        ].map(([label, value]) => `${label}: ${value ?? "-"}`).join("\n"),
      ];
    });
    const headers = [
      "S. No.", "Tender/Proposal ID", "Procurement Nature, Title",
      "Ministry, Division, Organization, PE", "Type, Method",
      "Publishing Date, Closing Date", "Financial Details",
    ];

    const safeText = (value) => String(value)
      .replace(/[^\x20-\x7E]/g, "?")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
    const wrap = (value, width) => {
      const words = safeText(value).split(/\s+/);
      const wrapped = [];
      let line = "";
      for (const word of words) {
        if (!line) line = word;
        else if ((line.length + word.length + 1) <= width) line += ` ${word}`;
        else { wrapped.push(line); line = word; }
      }
      if (line) wrapped.push(line);
      return wrapped.length ? wrapped : [""];
    };
    const pageWidth = 792;
    const pageHeight = 612;
    const margin = 28;
    const columnWidths = [34, 76, 126, 132, 82, 104, 182];
    const rowHeight = (values) => Math.max(...values.map((value, index) =>
      Math.max(...String(value).split("\n").map((part) => wrap(part, Math.max(8, Math.floor(columnWidths[index] / 5.4))).length)),
    )) * 10 + 8;
    const pages = [];
    let pageRows = [];
    let usedHeight = 0;
    const headerHeight = 34;
    for (const row of rows) {
      const height = rowHeight(row);
      if (pageRows.length && usedHeight + height > 500) {
        pages.push(pageRows);
        pageRows = [];
        usedHeight = 0;
      }
      pageRows.push(row);
      usedHeight += height;
    }
    pages.push(pageRows);
    if (!rows.length) pages[0] = [["", "", "No tender details are available.", "", "", "", ""]];
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    const pageObjectNumbers = [];
    pages.forEach((pageRows, pageIndex) => {
      const content = ["0.75 w", "BT", "/F1 9 Tf", `${margin} ${pageHeight - margin - 18} Td`, `(${safeText(notice.name || "Notice")}) Tj`, "ET"];
      let y = pageHeight - margin - 34;
      const drawRow = (values, height, header = false) => {
        let x = margin;
        content.push("0.75 w");
        for (const width of columnWidths) {
          content.push(`${x} ${y - height} ${width} ${height} re S`);
          x += width;
        }
        x = margin;
        values.forEach((value, index) => {
          const parts = String(value).split("\n").flatMap((part) => wrap(part, Math.max(8, Math.floor(columnWidths[index] / 5.4))));
          content.push("BT", `/F1 ${header ? 8 : 7} Tf`, `${x + 3} ${y - 11} Td`);
          parts.forEach((part, lineIndex) => {
            if (lineIndex) content.push("0 -9 Td");
            content.push(`(${safeText(part)}) Tj`);
          });
          content.push("ET");
          x += columnWidths[index];
        });
        y -= height;
      };
      drawRow(headers, headerHeight, true);
      pageRows.forEach((row) => drawRow(row, rowHeight(row)));
      if (pageIndex < pages.length - 1) content.push("BT", "/F1 7 Tf", `${pageWidth - 70} 18 Td`, `(${pageIndex + 1}) Tj`, "ET");
      const contentText = content.join("\n");
      const contentObjectNumber = objects.length + 1;
      objects.push(`<< /Length ${contentText.length} >>\nstream\n${contentText}\nendstream`);
      const pageObjectNumber = objects.length + 1;
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`);
      pageObjectNumbers.push(pageObjectNumber);
    });
    objects[1] = `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pageObjectNumbers.length} >>`;
    const encoder = new TextEncoder();
    const chunks = ["%PDF-1.4\n"];
    const offsets = [0];
    let byteLength = encoder.encode(chunks[0]).length;
    objects.forEach((object, index) => {
      offsets[index + 1] = byteLength;
      const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
      chunks.push(chunk);
      byteLength += encoder.encode(chunk).length;
    });
    const xrefOffset = byteLength;
    chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
    for (let index = 1; index <= objects.length; index += 1) {
      chunks.push(`${String(offsets[index]).padStart(10, "0")} 00000 n \n`);
    }
    chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
    const blob = new Blob(chunks, { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (notice.name || "notice")
      .replace(/[<>:\"/\\|?*\u0000-\u001F]/g, "-")
      .trim();
    link.href = url;
    link.download = `${safeName || "notice"}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function copyNoticeForDocuments() {
    const escapeHtml = (value) =>
      String(value ?? "")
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
        id,
        `${escapeHtml(tenderData.procurementNature || "")}${tenderData.title ? `<br>${escapeHtml(tenderData.title)}` : ""}`,
        [tenderData.ministry, tenderData.division, tenderData.organization, tenderData.pe]
          .filter(Boolean)
          .map(escapeHtml)
          .join("<br>"),
        [tenderData.procurementType, tenderData.procurementMethod]
          .filter(Boolean)
          .map(escapeHtml)
          .join("<br>"),
        [tenderData.publishingDate, tenderData.closingDate]
          .filter(Boolean)
          .map(escapeHtml)
          .join("<br>"),
        [
          ["Price", tenderData.price],
          ["Security", tenderData.security],
          ["Credit", tenderData.credit],
          ["Estimated Cost", tenderData.estimatedCost],
        ]
          .filter(([, value]) => value !== null && value !== undefined && value !== "")
          .map(([label, value]) => `<strong>${label}:</strong> ${escapeHtml(value)}`)
          .join("<br>"),
      ];
      return `<tr>${values
        .map((value, cellIndex) => `<td style="border:1px solid #999;padding:6px;vertical-align:top">${cellIndex === 2 || cellIndex > 2 ? value : escapeHtml(value)}</td>`)
        .join("")}</tr>`;
    });
    const headers = [
      "S. No.",
      "Tender/Proposal ID",
      "Procurement Nature, Title",
      "Ministry, Division, Organization, PE",
      "Type, Method",
      "Publishing Date, Closing Date",
      "Financial Details",
    ];
    const html = `<html><body><h2>${escapeHtml(notice.name || "Notice")}</h2><table style="border-collapse:collapse"><thead><tr>${headers
      .map((header) => `<th style="border:1px solid #999;padding:6px;background:#f3f4f6;text-align:left">${escapeHtml(header)}</th>`)
      .join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></body></html>`;
    const plainText = [
      notice.name || "Notice",
      headers.join("\t"),
      ...tenders.map(([id, details], index) => {
        const saved = details?.collectedData ?? details ?? {};
        const tenderData = Array.isArray(saved.rows)
          ? saved.rows[0] || {}
          : saved.rows
            ? Object.values(saved.rows)[0] || {}
            : saved;
        return [index + 1, tenderData.tenderID || id, tenderData.title || ""].join("\t");
      }),
    ].join("\n");

    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("Rich clipboard access is unavailable.");
      }
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plainText], { type: "text/plain" }),
        }),
      ]);
      setCopyStatus("Copied. Paste into a document editor.");
    } catch {
      setCopyStatus("Could not copy. Check clipboard access and try again.");
    }
  }

  return (
    <section className="space-y-3">
      {tenders.length ? (
        <ul className="space-y-2">
          {tenders.map(([id, details]) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded bg-gray-50 p-2 text-gray-600"
            >
              <div className="min-w-0 flex-1 text-base font-semibold">Tender {id}</div>
              <button
                type="button"
                className="secondary flex shrink-0 items-center gap-1 px-2 py-1 text-xs!"
                aria-label={`Gather notice information for tender ${id}`}
                disabled={Boolean(collectingTenderId)}
                onClick={() => {
                  setCollectingTenderId(id);
                  setCollectRequest({ id, key: Date.now() });
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                {collectingTenderId === id ? "Gathering..." : "Gather"}
              </button>
              <button
                type="button"
                className="secondary shrink-0 p-1"
                aria-label={`Remove tender ${id}`}
                title={`Remove tender ${id}`}
                onClick={() => onRemoveTender(notice.id, id)}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-500">No tender IDs added.</p>
      )}

      <div className="flex items-center gap-2">
        {newTenderIds.map((id, index) => (
          <form
            key={index}
            className="flex min-w-0 flex-1 items-center gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!id.trim()) return;
              const added = await onAddTender(notice.id, id);
              if (added) {
                setNewTenderIds((current) =>
                  current.map((value, i) => (i === index ? "" : value)),
                );
              }
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">New tender ID {index + 1}</span>
              <input
                inputMode="numeric"
                pattern="[0-9]+"
                value={id}
                onChange={(event) =>
                  setNewTenderIds((current) =>
                    current.map((value, i) =>
                      i === index ? event.target.value : value,
                    ),
                  )
                }
                placeholder={`New tender ID ${index + 1}`}
                className="default min-w-0 w-full"
              />
            </label>
            <button type="submit" className="secondary shrink-0" disabled={!id.trim()}>
              Add ID
            </button>
          </form>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <BuildTableButton
        tenderIds={tenderIds}
        savedDataByTender={savedDataByTender}
        collectRequest={collectRequest}
        onCollectComplete={(id) => {
          setCollectingTenderId("");
          setCollectRequest(null);
        }}
        onSave={(tenderId, data) =>
          onSaveTenderResults(notice.id, tenderId, data)
        }
        onCopyForDocuments={copyNoticeForDocuments}
        showBuildButton={false}
      />
      {copyStatus && (
        <p role="status" className="text-xs text-gray-600">
          {copyStatus}
        </p>
      )}
    </section>
  );
}
