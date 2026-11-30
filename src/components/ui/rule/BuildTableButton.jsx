import { useEffect, useState } from "react";
import { Download, FileText, Table } from "lucide-react";
import { toast } from "react-toastify";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db, tenantAuth } from "../../../firebase/config";
import { tenantCustomersPath } from "../../../data/tenantCustomerPaths.js";
import useCustomerSession from "../../../hooks/useCustomerSession";
import { CUSTOMER_LOGIN_ACTION, waitForCustomerLogin } from "../../../utils/customerLogin.js";
import { isSiteUrl } from "../../../config/site.js";
import { clickAllTendersLink } from "../../../utils/prepareNoticeAction.js";

function parseNumericAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const normalized = String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

async function readTenderResult(tenderId) {
  const table = document.querySelector("#resultTable");
  if (!table) return null;

  const headers = [...table.querySelectorAll("thead th")].map((cell) =>
    cell.innerText.replace(/\s+/g, " ").trim(),
  );
  const resultRows = [...table.querySelectorAll("tbody tr")]
    .map((tableRow) => {
      const [, tenderCell, natureCell, organizationCell, methodCell, dateCell] =
        tableRow.querySelectorAll("td");
      const [publishingDate = "", closingDate = ""] = (
        dateCell?.innerText.replace(/\s+/g, " ").trim() ||
        dateCell?.querySelector("a[title]")?.title ||
        ""
      )
        .split(",")
        .map((date) => date.trim());
      const [procurementType = "", procurementMethod = ""] = (
        methodCell?.innerText.replace(/\s+/g, " ").trim() || ""
      )
        .split(",")
        .map((value) => value.trim());
      const [procurementNature = "", title = ""] = (
        natureCell?.innerText.replace(/\s+/g, " ").trim() || ""
      )
        .split(",")
        .map((value) => value.trim());
      const [ministry = "", division = "", organization = "", pe = ""] = (
        organizationCell?.innerText.replace(/\s+/g, " ").trim() || ""
      )
        .split(",")
        .map((value) => value.trim());
      return {
        tenderID:
          tenderCell?.querySelector('input[name="id"]')?.value ||
          tenderCell?.innerText.trim().split(",")[0].trim() ||
          "",
        procurementNature,
        title,
        ministry,
        division,
        organization,
        pe,
        procurementType,
        procurementMethod,
        publishingDate,
        closingDate,
        hasExpectedColumns:
          tableRow.querySelectorAll("td").length === headers.length,
      };
    })
    .filter((row) => row.hasExpectedColumns);

  const expectedId = String(tenderId).trim();
  const matchingRow = resultRows.find((row) => row.tenderID === expectedId);
  if (!matchingRow) {
    return null;
  }

  const { hasExpectedColumns, ...tenderData } = matchingRow;
  return { rows: [tenderData] };
}

function openTenderBrief(tenderId) {
  const expectedId = String(tenderId).trim();
  const rows = [...document.querySelectorAll("#resultTable tbody tr")];
  const matchingRow = rows.find((row) => {
    const id = row.querySelector('input[name="id"]')?.value
      || row.querySelectorAll("td")[1]?.innerText.trim().split(",")[0].trim();
    return id === expectedId;
  });
  if (!matchingRow) return { ok: false, message: "Tender row was not found." };

  const brief = matchingRow.querySelector('[id^="tenderBrief_"]');
  const anchor = brief?.closest("a");
  const formId = brief?.id.replace("tenderBrief_", "viewtenderform_");
  const form = formId ? document.getElementById(formId) : null;
  if (!anchor || !form) {
    return { ok: false, message: "Tender brief link was not found." };
  }

  form.target = "_self";
  anchor.click();
  return { ok: true };
}

function readTenderPage() {
  if (!document.body?.innerText?.trim()) {
    return { ok: false, message: "Tender page text is empty." };
  }

  const normalize = (value) => value.replace(/\s+/g, " ").trim();
  const parseAmount = (value) => {
    const normalized = String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
    if (!normalized) return null;
    const amount = Number(normalized);
    return Number.isFinite(amount) ? amount : null;
  };
  const findLabeledValue = (pattern) => {
    for (const row of document.querySelectorAll("#print_area tr")) {
      const cells = [...row.cells];
      for (let index = 0; index < cells.length - 1; index += 1) {
        if (pattern.test(normalize(cells[index].innerText))) {
          const valueCell = cells.slice(index + 1).find((cell) => {
            const text = normalize(cell.innerText);
            return text && !cell.classList.contains("ff") && !/:$/.test(text);
          });
          return normalize(valueCell?.innerText || "");
        }
      }
    }
    return "";
  };

  let security = null;
  const securityTable = document.querySelector("#print_area table.tableList_1");
  if (securityTable) {
    const headerRow = [...securityTable.rows].find((row) =>
      [...row.cells].some((cell) => {
        const header = normalize(cell.innerText);
        return /tender\/proposal security/i.test(header) && /amount in bdt/i.test(header);
      }),
    );
    const securityColumn = headerRow
      ? [...headerRow.cells].findIndex((cell) => {
          const header = normalize(cell.innerText);
          return /tender\/proposal security/i.test(header) && /amount in bdt/i.test(header);
        })
      : -1;
    if (headerRow && securityColumn >= 0) {
      const amounts = [...securityTable.rows]
        .filter((row) => row !== headerRow && row.cells.length > securityColumn)
        .map((row) => parseAmount(row.cells[securityColumn]?.innerText));
      const validAmounts = amounts.filter((amount) => amount !== null);
      security = validAmounts.length
        ? validAmounts.reduce((total, amount) => total + amount, 0)
        : null;
    }
  }

  const price = parseAmount(findLabeledValue(/(?:tender\/proposal )?price(?: amount)?(?:\s*\(in bdt\))?/i)
    || findLabeledValue(/tender\/proposal document price\s*\(in bdt\)/i)
    || findLabeledValue(/bank draft(?: amount)?/i));
  const estimatedCost = parseAmount(findLabeledValue(
    /(?:estimated\s+(?:project\s+)?cost|estimated\s+(?:tender\s+)?value|project\s+cost|engineer(?:'s)?\s+estimate)/i,
  ));

  return {
    ok: true,
    security,
    price,
    estimatedCost,
  };
}

function restoreCollectedData(data) {
  if (!data?.rows) {
    return { rows: data?.tenderID ? [data] : [] };
  }

  const rows = Array.isArray(data.rows)
    ? data.rows.map((row, index) => [`r${index}`, row])
    : Object.entries(data.rows || {}).sort(
        ([first], [second]) => Number(first.slice(1)) - Number(second.slice(1)),
      );

  return {
    rows: rows.map(([, row]) => {
      const { dashboard, sd, bd, est, bankDraft, ...fields } = row;
      const dateParts = fields.publishingDate
        ?.split(",")
        .map((date) => date.trim());
      return {
        ...fields,
        security: parseNumericAmount(fields.security),
        price: parseNumericAmount(fields.price ?? bankDraft),
        credit: parseNumericAmount(fields.credit),
        estimatedCost: parseNumericAmount(fields.estimatedCost),
        ...(!fields.closingDate && dateParts?.length > 1
          ? { publishingDate: dateParts[0], closingDate: dateParts[1] }
          : {}),
      };
    }),
  };
}

function initialTable(tenderIds, savedDataByTender = {}) {
  const saved = tenderIds
    .map((id) => savedDataByTender[id])
    .filter((data) => data?.rows || data?.tenderID);
  if (saved.length) {
    const restored = saved.map(restoreCollectedData);
    return {
      rows: restored.flatMap((data) => data.rows),
    };
  }
  return {
    rows: tenderIds.map((id) => ({
      tenderID: String(id),
      procurementNature: "",
      title: "",
      ministry: "",
      division: "",
      procurementType: "",
      organization: "",
      pe: "",
      procurementMethod: "",
      publishingDate: "",
      closingDate: "",
      security: null,
      price: null,
      credit: null,
      estimatedCost: null,
    })),
  };
}

function createTableHtml(rows) {
  const escapeHtml = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const dash = "—";
  const htmlRows = rows.map((row, index) => `
      <tr>
        <td>${index + 1}</td>
        <td>${escapeHtml(row.tenderID)}</td>
        <td><strong>${escapeHtml(row.procurementNature)}</strong>${row.title ? `<br>${escapeHtml(row.title)}` : ""}</td>
        <td>${[row.ministry, row.division, row.organization, row.pe].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td>${[row.procurementType, row.procurementMethod].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td>${[row.publishingDate, row.closingDate].map(escapeHtml).filter(Boolean).join("<br>")}</td>
        <td><strong>Price:</strong> ${escapeHtml(row.price ?? dash)}<br><strong>Security:</strong> ${escapeHtml(row.security || dash)}<br><strong>Credit:</strong> ${escapeHtml(row.credit || dash)}<br><strong>EST:</strong> ${escapeHtml(row.estimatedCost || dash)}</td>
      </tr>`).join("");
  const html = `<!doctype html>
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
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>Tender Results</h1>
  <div class="table-wrap">
    <table>
      <thead><tr><th>S. No.</th><th>Tender/Proposal ID</th><th>Procurement Nature, Title</th><th>Ministry, Division, Organization, PE</th><th>Type, Method</th><th>Publishing Date, Closing Date</th><th>Financial Details</th></tr></thead>
      <tbody>${htmlRows}</tbody>
    </table>
  </div>
</body>
</html>`;
  return html;
}

function downloadTableHtml(rows) {
  const html = createTableHtml(rows);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tender-results.html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BuildTableButton({
  tenderIds = [],
  savedDataByTender,
  collectRequest,
  onCollectComplete,
  onSave,
  onCopyForDocuments,
  onDownloadWord,
  showBuildButton = true,
}) {
  const { recordCustomerLogin } = useCustomerSession();
  const [building, setBuilding] = useState(false);
  const [buildStage, setBuildStage] = useState("");
  const [table, setTable] = useState(() =>
    initialTable(tenderIds, savedDataByTender),
  );

  useEffect(() => {
    setTable(initialTable(tenderIds, savedDataByTender));
  }, [tenderIds, savedDataByTender]);

  async function buildTable(tenderIdsToCollect = tenderIds) {
    if (building) return;
    if (!tenderIdsToCollect.length) {
      toast.info("Add a tender ID to this notice first.");
      return;
    }

    const collectingSingleTender = tenderIdsToCollect.length === 1;
    setBuilding(true);
    setBuildStage(collectingSingleTender ? "Collecting..." : "Signing in...");
    if (!collectingSingleTender) setTable(initialTable(tenderIds));
    try {
      const tenantUid = tenantAuth.currentUser?.uid;
      if (!tenantUid) throw new Error("Sign in to Tenddoo before building the table.");

      const customersSnapshot = await getDocs(
        collection(db, ...tenantCustomersPath(tenantUid)),
      );
      const customers = customersSnapshot.docs.map((customerDoc) => ({
        id: customerDoc.id,
        ...customerDoc.data(),
      }));
      let customer = customers.find((item) => item.email?.trim() && item.password);

      if (!customer) {
        const legacyCustomer = await getDoc(doc(db, "customerProfiles", tenantUid));
        if (legacyCustomer.exists()) {
          const legacy = legacyCustomer.data();
          if (legacy.email?.trim() && legacy.password) {
            customer = { ...legacy, id: null };
          }
        }
      }

      if (!customer) {
        throw new Error("Save a customer email and password before building the tender table.");
      }

      let loginResult = await chrome.runtime.sendMessage({
        action: CUSTOMER_LOGIN_ACTION,
        email: customer.email,
        password: customer.password,
      });
      if (!loginResult?.ok) {
        throw new Error(loginResult?.message || "Could not sign in to the customer account.");
      }
      if (!loginResult.submitted) {
        toast.info("Complete the eProcure verification in its tab to continue.");
        await waitForCustomerLogin(loginResult.tabId, { timeout: 120000 });
        loginResult = { ...loginResult, submitted: true };
      }

      await recordCustomerLogin(customer, loginResult);
      let tab = await chrome.tabs.get(loginResult.tabId);
      if (!tab?.id || !isSiteUrl(tab.url || tab.pendingUrl)) {
        throw new Error("Customer sign-in finished, but its eProcure tab is unavailable.");
      }
      // Login can be confirmed as soon as the site's session control appears,
      // while the same tab is still navigating to its post-login page.
      const pageLoadDeadline = Date.now() + 30000;
      while (tab.status !== "complete" && Date.now() < pageLoadDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        try {
          tab = await chrome.tabs.get(loginResult.tabId);
        } catch {
          throw new Error("The eProcure tab closed before it finished loading.");
        }
        if (!isSiteUrl(tab.url || tab.pendingUrl)) {
          throw new Error("Customer sign-in stopped because the tab left eProcure.");
        }
      }
      if (tab.status !== "complete") throw new Error("eProcure took too long to finish loading. Try building the table again.");

      setBuildStage("Building table...");
      const collected = [];
      const missing = [];
      let lastCollectedTenderId = "";
      for (const tenderId of tenderIdsToCollect) {
        const search = await clickAllTendersLink(tab.id, { tenderId });
        if (!search?.ok) {
          missing.push(tenderId);
          continue;
        }

        const deadline = Date.now() + 30000;
        let result = null;
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 900));
          const currentTab = await chrome.tabs.get(tab.id);
          if (
            !currentTab?.id ||
            !isSiteUrl(currentTab.url) ||
            currentTab.status !== "complete"
          )
            continue;

          const [execution] = await chrome.scripting.executeScript({
            target: { tabId: currentTab.id, frameIds: [0] },
            func: readTenderResult,
            args: [tenderId],
          });
          if (execution?.result) {
            result = execution.result;
            break;
          }
        }

        if (!result) {
          missing.push(tenderId);
          continue;
        }
        const savedTender = savedDataByTender?.[String(tenderId)];
        const savedCredit = parseNumericAmount(
          savedTender?.credit ?? savedTender?.rows?.[0]?.credit,
        );
        const resultWithCredit = {
          rows: result.rows.map((row) => ({
            ...row,
            credit: parseNumericAmount(row.credit) ?? savedCredit,
          })),
        };
        const existingTenderIds = new Set(collected.map((row) => row.tenderID));
        for (const row of resultWithCredit.rows) {
          if (!existingTenderIds.has(row.tenderID)) {
            collected.push(row);
            existingTenderIds.add(row.tenderID);
          }
        }
        setTable({
          rows: collectingSingleTender
            ? [
                ...table.rows.filter((row) => row.tenderID !== String(tenderId)),
                ...collected,
              ]
            : [...collected],
        });
        lastCollectedTenderId = tenderId;
        try {
          await onSave?.(tenderId, resultWithCredit);
        } catch (error) {
          console.error(`Could not save tender ${tenderId} results:`, error);
          toast.error(
            `Tender ${tenderId} was collected, but could not be saved to Firebase.`,
          );
        }
      }
      if (lastCollectedTenderId) {
        const currentTab = await chrome.tabs.get(tab.id);
        if (currentTab?.id && isSiteUrl(currentTab.url)) {
          const [execution] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, frameIds: [0] },
            func: openTenderBrief,
            args: [lastCollectedTenderId],
          });
          if (!execution?.result?.ok) {
            console.warn("Could not open the collected tender brief:", execution?.result?.message);
          } else {
            const previousUrl = currentTab.url;
            const deadline = Date.now() + 30000;
            let page = null;
            while (Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 900));
              const tenderTab = await chrome.tabs.get(tab.id);
              if (
                !tenderTab?.url ||
                tenderTab.url === previousUrl ||
                tenderTab.status !== "complete" ||
                !isSiteUrl(tenderTab.url)
              ) continue;

              try {
                const [pageExecution] = await chrome.scripting.executeScript({
                  target: { tabId: tab.id, frameIds: [0] },
                  func: readTenderPage,
                });
                if (pageExecution?.result?.ok) {
                  page = pageExecution.result;
                  break;
                }
              } catch {
                // The tab may still be transitioning between eProcure pages.
              }
            }

            if (page) {
              const collectedRow = collected.find(
                (row) => row.tenderID === String(lastCollectedTenderId).trim(),
              );
              if (collectedRow) {
                const tenderDetails = {
                  ...collectedRow,
                  security: page.security,
                  price: page.price,
                  estimatedCost: page.estimatedCost,
                };
                setTable({
                  rows: collected.map((row) =>
                    row.tenderID === collectedRow.tenderID ? tenderDetails : row,
                  ),
                });
                try {
                  await onSave?.(lastCollectedTenderId, {
                    rows: [tenderDetails],
                  });
                } catch (error) {
                  console.error(`Could not save tender ${lastCollectedTenderId} details:`, error);
                  toast.error(`Tender ${lastCollectedTenderId} was opened, but its details could not be saved.`);
                }
              }
            } else {
              console.warn("Could not read the collected tender brief before the timeout.");
            }
          }
        }
      }
      if (missing.length) {
        toast.info(
          `No result found for tender ID${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`,
        );
      }
    } catch (error) {
      console.error(error);
      toast.error(error.message || "Could not build the tender table. Try again.");
    } finally {
      setBuilding(false);
      setBuildStage("");
    }
  }

  useEffect(() => {
    if (!collectRequest?.id) return;
    let active = true;
    buildTable([String(collectRequest.id)]).finally(() => {
      if (active) onCollectComplete?.(collectRequest.id);
    });
    return () => {
      active = false;
    };
  }, [collectRequest]);

  return (
    <div className="space-y-2">
      {showBuildButton && (
        <button
          type="button"
          className="secondary flex w-full items-center justify-center gap-2"
          onClick={buildTable}
          disabled={building}
        >
          <Table size={16} aria-hidden="true" />{" "}
          {building ? buildStage || "Building..." : "Build Table"}
        </button>
      )}
      <div className="overflow-x-auto rounded border border-gray-200">
        <table className="w-full min-w-300 text-left text-xs text-gray-600">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th className="w-12 px-2 py-1.5 font-medium">S. No.</th>
              <th className="w-32 px-2 py-1.5 font-medium whitespace-nowrap">Tender/Proposal ID</th>
              <th className="w-60 px-2 py-1.5 font-medium">
                Procurement Nature,
                <br/>Title
              </th>
              <th className="w-48 px-2 py-1.5 font-medium">
                Ministry, Division,
                <br/>Organization, PE
              </th>
              <th className="w-32 px-2 py-1.5 font-medium">Type, Method</th>
              <th className="w-40 px-2 py-1.5 font-medium">
                Publishing Date,
                <br /> Closing Date
              </th>
              <th className="w-48 px-2 py-1.5 font-medium">Financial Details</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.length ? (
              table.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-gray-200">
                  <td className="px-2 py-1.5">{rowIndex + 1}</td>
                  <td className="px-2 py-1.5">{row.tenderID}</td>
                  <td className="px-2 py-1.5">
                    <strong>{row.procurementNature}</strong>,
                    <br />{row.title}
                  </td>
                  <td className="px-2 py-1.5">
                    {row.ministry},
                    <br />{row.division},
                    <br />{row.organization},
                    <br />{row.pe}
                  </td>
                  <td className="px-2 py-1.5">
                    {row.procurementType},
                    <br />{row.procurementMethod}
                  </td>
                  <td className="px-2 py-1.5">
                    {row.publishingDate},
                    <br />{row.closingDate}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="space-y-0.5">
                      <p title="Tender Price">
                        <strong>Price:</strong> {row.price ?? "—"}
                      </p>
                      <p title="Tender Security">
                        <strong>Security:</strong> {row.security || "—"}
                      </p>
                      <p title="Credit">
                        <strong>Credit:</strong> {row.credit || "—"}
                      </p>
                      <p title="Estimated Project Cost">
                        <strong>EST:</strong> {row.estimatedCost || "—"}
                      </p>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-gray-200">
                <td colSpan={7} className="px-2 py-1.5">
                  Add a tender ID to this notice.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex w-full flex-nowrap gap-2">
        <button
          type="button"
          className="secondary flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
          onClick={() => downloadTableHtml(table.rows)}
          disabled={!table.rows.length}
        >
          <Download size={16} aria-hidden="true" /> HTML
        </button>
        <button
          type="button"
          className="secondary flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
          onClick={onCopyForDocuments}
          disabled={!table.rows.length}
        >
          Copy for Docs
        </button>
        <button
          type="button"
          className="secondary flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
          onClick={onDownloadWord}
          disabled={!table.rows.length}
        >
          <FileText size={16} aria-hidden="true" /> Word
        </button>
      </div>
    </div>
  );
}
