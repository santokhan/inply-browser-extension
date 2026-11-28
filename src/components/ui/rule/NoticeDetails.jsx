import { useMemo, useState } from "react";
import { Copy, FileDown, Sparkles, Trash2 } from "lucide-react";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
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
  const hasPricedRow = tenders.some(([, details]) => {
    const saved = details?.collectedData ?? details ?? {};
    const rows = Array.isArray(saved.rows)
      ? saved.rows
      : saved.rows
        ? Object.values(saved.rows)
        : [saved];
    return rows.some((row) => {
      const price = row?.price;
      return price !== null && price !== undefined && String(price).trim() !== "";
    });
  });

  async function downloadNotice() {
    const tenderFields = [
      ["Tender ID", "tenderID"],
      ["Procurement Nature", "procurementNature"],
      ["Title", "title"],
      ["Ministry", "ministry"],
      ["Division", "division"],
      ["Organization", "organization"],
      ["Procuring Entity", "pe"],
      ["Procurement Type", "procurementType"],
      ["Procurement Method", "procurementMethod"],
      ["Publishing Date", "publishingDate"],
      ["Closing Date", "closingDate"],
      ["Price", "price"],
      ["Security", "security"],
      ["Credit", "credit"],
      ["Estimated Cost", "estimatedCost"],
    ];
    const children = [
      new Paragraph({ text: notice.name || "Notice", heading: HeadingLevel.TITLE }),
    ];

    tenders.forEach(([tenderId, details], index) => {
      const saved = details?.collectedData ?? details ?? {};
      const tenderRows = Array.isArray(saved.rows)
        ? saved.rows
        : [saved.rows ? Object.values(saved.rows)[0] : saved];
      const tenderData = tenderRows[0] || {};
      const id = tenderData.tenderID || tenderId;
      children.push(
        new Paragraph({
          text: `Tender ${index + 1} - ${id}`,
          heading: HeadingLevel.HEADING_1,
        }),
      );
      for (const [label, key] of tenderFields) {
        const value = key === "tenderID" ? id : tenderData[key];
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${label}: `, bold: true }),
              new TextRun(String(value ?? "N/A")),
            ],
          }),
        );
      }
    });

    if (!tenders.length) {
      children.push(new Paragraph({ text: "No tender details are available." }));
    }

    const wordDocument = new Document({ sections: [{ children }] });
    const blob = await Packer.toBlob(wordDocument);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (notice.name || "notice")
      .replace(/[<>:\"/\\|?*\u0000-\u001F]/g, "-")
      .trim();
    link.href = url;
    link.download = `${safeName || "notice"}.docx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function copyNoticeForWord() {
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
      setCopyStatus("Copied. Paste into Word or Google Docs.");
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
              <div className="min-w-0 flex-1 font-semibold">Tender {id}</div>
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
        showBuildButton={false}
      />
      <button
        type="button"
        className="secondary flex w-full items-center justify-center gap-2"
        onClick={copyNoticeForWord}
      >
        <Copy size={16} aria-hidden="true" /> Copy for Word or Google Docs
      </button>
      {copyStatus && (
        <p role="status" className="text-xs text-gray-600">
          {copyStatus}
        </p>
      )}
      {hasPricedRow && (
        <button
          type="button"
          className="secondary flex w-full items-center justify-center gap-2"
          onClick={downloadNotice}
        >
          <FileDown size={16} aria-hidden="true" /> Download Word Document
        </button>
      )}
    </section>
  );
}
