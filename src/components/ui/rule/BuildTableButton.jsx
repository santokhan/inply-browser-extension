import { useEffect, useState } from "react";
import { Sparkles, Table, Trash2 } from "lucide-react";
import CopyForDocumentsButton from "./CopyForDocumentsButton";
import DownloadTableHtml from "./DownloadTableHtml";
import { toast } from "react-toastify";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db, tenantAuth } from "../../../firebase/config";
import { tenantCustomersPath } from "../../../data/tenantCustomerPaths.js";
import useCustomerSession from "../../../hooks/useCustomerSession";
import { CUSTOMER_LOGIN_ACTION, waitForCustomerLogin } from "../../../utils/customerLogin.js";
import { isSiteUrl } from "../../../config/site.js";
import { clickRestrictedTendersLink } from "../../../utils/prepareNoticeAction.js";
import { openTenderBrief, readTenderPage, readTenderResult } from "../../../content/noticeGather.js";
import { openTenderDashboard, openTenderDeclaration, openTenderDocuments, openTenderFormLink, openTenderNoticeSameTab } from "../../../content/tender.js";

function parseNumericAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const normalized = String(value ?? "").replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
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

/* function createTableHtml(rows) {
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
        <td>
          <div>${escapeHtml(row.tenderID)}</div>
        </td>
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
} */

const NOTICE_GATHER_TAB_KEY = "noticeGatherTabId";

export default function BuildTableButton({
  tenderIds = [],
  savedDataByTender,
  collectRequest,
  onCollectComplete,
  onSave,
  notice,
  tenders,
  onGatherTender,
  onDeleteTender,
  collectingTenderId = "",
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
    const normalizedTenderIds = tenderIdsToCollect
      .map((id) => String(id ?? "").trim())
      .filter(Boolean);
    if (!normalizedTenderIds.length) {
      toast.info("Add a tender ID to this notice first.");
      return;
    }

    const collectingSingleTender = normalizedTenderIds.length === 1;
    setBuilding(true);
    setBuildStage(collectingSingleTender ? "Collecting..." : "Signing in...");
    if (!collectingSingleTender) setTable(initialTable(normalizedTenderIds));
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
      await chrome.storage.local.set({
        [NOTICE_GATHER_TAB_KEY]: loginResult.tabId,
      });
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
      for (const tenderId of normalizedTenderIds) {
        const search = await clickRestrictedTendersLink(tab.id, { tenderId });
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
          let detailNavigation = execution?.result;
          let openDocsAfterDashboard = false;
          if (!detailNavigation?.ok) {
            const [dashboardExecution] = await chrome.scripting.executeScript({
              target: { tabId: tab.id, frameIds: [0] },
              func: openTenderDashboard,
            });
            detailNavigation = dashboardExecution?.result;
            openDocsAfterDashboard = Boolean(detailNavigation?.ok);
          }
          if (!detailNavigation?.ok) {
            console.warn("Could not open the collected tender details:", detailNavigation?.message);
          } else {
            const deadline = Date.now() + 30000;
            const waitForNavigation = async (previousUrl) => {
              while (Date.now() < deadline) {
                await new Promise((resolve) => setTimeout(resolve, 900));
                const tenderTab = await chrome.tabs.get(tab.id);
                if (
                  tenderTab?.url &&
                  tenderTab.url !== previousUrl &&
                  tenderTab.status === "complete" &&
                  isSiteUrl(tenderTab.url)
                ) return tenderTab;
              }
              return null;
            };
            let detailTab = await waitForNavigation(currentTab.url);
            let formPage = null;
            if (openDocsAfterDashboard && detailTab) {
              const [docsExecution] = await chrome.scripting.executeScript({
                target: { tabId: tab.id, frameIds: [0] },
                func: openTenderDeclaration,
              });
              if (docsExecution?.result?.ok) {
                detailTab = await waitForNavigation(detailTab.url);
                if (detailTab) {
                  const [documentsExecution] = await chrome.scripting.executeScript({
                    target: { tabId: tab.id, frameIds: [0] },
                    func: openTenderDocuments,
                  });
                  detailTab = documentsExecution?.result?.ok
                    ? await waitForNavigation(detailTab.url)
                    : null;
                  if (detailTab) {
                    const [formExecution] = await chrome.scripting.executeScript({
                      target: { tabId: tab.id, frameIds: [0] },
                      func: openTenderFormLink,
                    });
                    detailTab = formExecution?.result?.ok
                      ? await waitForNavigation(detailTab.url)
                      : null;
                    if (detailTab) {
                      try {
                        const [formPageExecution] = await chrome.scripting.executeScript({
                          target: { tabId: tab.id, frameIds: [0] },
                          func: readTenderPage,
                        });
                        if (formPageExecution?.result?.ok) {
                          formPage = formPageExecution.result;
                        }
                      } catch {
                        // Continue to View Notice; the form page may still be settling.
                      }
                      const [noticeExecution] = await chrome.scripting.executeScript({
                        target: { tabId: tab.id, frameIds: [0] },
                        func: openTenderNoticeSameTab,
                      });
                      detailTab = noticeExecution?.result?.ok
                        ? await waitForNavigation(detailTab.url)
                        : null;
                    }
                  }
                }
              } else {
                detailTab = null;
              }
            }
            let page = null;
            if (detailTab) {
              try {
                const [pageExecution] = await chrome.scripting.executeScript({
                  target: { tabId: tab.id, frameIds: [0] },
                  func: readTenderPage,
                });
                if (pageExecution?.result?.ok) {
                  page = pageExecution.result;
                  page = {
                    ...page,
                    security: page.security ?? formPage?.security,
                    price: page.price ?? formPage?.price,
                    estimatedCost: page.estimatedCost ?? formPage?.estimatedCost,
                  };
                }
              } catch {
                // The tab may still be transitioning between eProcure pages.
              }
            }
            if (!page && formPage) page = formPage;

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
      if (missing.filter(Boolean).length) {
        const missingTenderIds = missing.filter(Boolean);
        toast.info(
          `No result found for tender ID${missingTenderIds.length > 1 ? "s" : ""}: ${missingTenderIds.join(", ")}.`,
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
                Procurement Nature, <br/>Title
              </th>
              <th className="w-48 px-2 py-1.5 font-medium">Ministry, Division, <br/>Organization, PE</th>
              <th className="w-32 px-2 py-1.5 font-medium">Type, <br/>Method</th>
              <th className="w-40 px-2 py-1.5 font-medium">Publishing Date, <br /> Closing Date</th>
              <th className="w-48 px-2 py-1.5 font-medium">Financial Details</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.length ? (
              table.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-gray-200">
                  <td className="px-2 py-1.5">{rowIndex + 1}</td>
                  <td className="px-2 py-1.5">
                    <div className="text-sm font-bold">{row.tenderID}</div>
                    <div className="mt-1 flex gap-1">
                      <button
                        type="button"
                        className="secondary flex shrink-0 items-center gap-1 px-2 py-1 text-xs!"
                        aria-label={`Gather notice information for tender ${row.tenderID}`}
                        onClick={() => onGatherTender?.(row.tenderID)}
                        disabled={!onGatherTender || Boolean(collectingTenderId)}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        {collectingTenderId === row.tenderID ? "Gathering..." : "Gather"}
                      </button>
                      <button
                        type="button"
                        className="secondary shrink-0 p-1"
                        aria-label={`Remove tender ${row.tenderID}`}
                        title={`Remove tender ${row.tenderID}`}
                        onClick={() => onDeleteTender?.(row.tenderID)}
                        disabled={!onDeleteTender}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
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
        <DownloadTableHtml rows={table.rows} />
        <CopyForDocumentsButton notice={notice} tenders={tenders} />
      </div>
    </div>
  );
}
