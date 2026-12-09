// Serialized by executeScript during connection recovery. Keep all page logic inside.
export function tenderPageAction(action, tenderId, expectedOrigin) {
  /**
   * Opens the "My Tenders" page by clicking its link.
   * Called by the content-script message router.
   */
  function openTenders(expectedOrigin) {
    if (window.location.origin !== expectedOrigin) {
      return { ok: false, message: 'The tender page left eProcure.' };
    }
    const link =
      document.querySelector('a#openMyTenders') ||
      document.querySelector('a[href="/tenderer/MyTenders.jsp"]') ||
      [...document.querySelectorAll('a')].find(a => a.textContent.trim().replace(/\s+/g, ' ') === 'My Tenders');

    if (!link) {
      return { ok: false, message: 'My Tenders link not found on this page.' };
    }

    link.click();
    return { ok: true };
  }

  /**
   * Opens the "Restricted Tenders" page by clicking its link.
   * Separate from All Tenders and My Tenders.
   */
  function openRestrictedTenders(expectedOrigin) {
    if (window.location.origin !== expectedOrigin) {
      return { ok: false, message: 'The tender page left eProcure.' };
    }
    const link =
      document.querySelector('a[href="/tenderer/RestrictedTenders.jsp"]') ||
      [...document.querySelectorAll('a')].find(a => a.textContent.trim().replace(/\s+/g, ' ') === 'Restricted Tenders');

    if (!link) {
      return { ok: false, message: 'Restricted Tenders link not found on this page.' };
    }

    link.click();
    return { ok: true };
  }

  /**
   * Fills the Tender ID field for a given tender and clicks Search.
   * Called by the content-script message router.
   * @param {number|string} tenderId - the tender ID to search for
   */
  function searchTender(tenderId, expectedOrigin) {
    if (window.location.origin !== expectedOrigin) {
      return { ok: false, message: 'The tender page left eProcure.' };
    }
    const id = String(tenderId).trim();
    if (!/^\d+$/.test(id)) {
      throw new TypeError('tenderId must be numeric');
    }

    /**
     * Finds the Search submit button.
     * @returns {HTMLInputElement|null}
     */
    function findSearchButton() {
      return document.querySelector('table tbody tr td input[type="submit"]#btnSearch');
    }

    /**
     * Finds the Tender ID input field inside a table cell.
     * @returns {HTMLInputElement|null}
     */
    function findTenderIdField() {
      // Use an attribute selector because the page has duplicate tenderId IDs.
      return document.querySelector('table tbody tr td input[id="tenderId"]');
    }

    const field = findTenderIdField();
    const button = findSearchButton();
    if (!field || !button || button.disabled) {
      return { ok: false, retryable: true, message: 'The My Tenders search controls are unavailable. Check the eProcure tab and try again.' };
    }

    field.value = id;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    button.click();

    return {
      ok: true,
      message: `Search started for tender ${id}.`,
    };
  }

  if (action === "install") {
    if (window.InplyTenderListenerInstalled) return;
    window.InplyTenderListenerInstalled = true;
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!["openTenders", "openRestrictedTenders", "searchTender"].includes(message?.action)) return false;
      try {
        sendResponse(tenderPageAction(message.action, message.tenderId, message.expectedOrigin));
      } catch (error) {
        sendResponse({ ok: false, message: error.message });
      }
      return false;
    });
    return;
  }
  if (action === "openTenders") return openTenders(expectedOrigin);
  if (action === "openRestrictedTenders") return openRestrictedTenders(expectedOrigin);
  if (action === "searchTender") return searchTender(tenderId, expectedOrigin);
}

export function openTenders(expectedOrigin) {
  return tenderPageAction("openTenders", undefined, expectedOrigin);
}

export function openRestrictedTenders(expectedOrigin) {
  return tenderPageAction("openRestrictedTenders", undefined, expectedOrigin);
}

export function searchTender(tenderId, expectedOrigin) {
  return tenderPageAction("searchTender", tenderId, expectedOrigin);
}

// Passed directly to executeScript after the search page finishes loading.
export function openTenderDashboard() {
  const dashboardLink =
    document.querySelector('table tbody tr td a[title="Dashboard"]') ||
    document.querySelector('a[title="Dashboard"], a[href*="Dashboard.jsp"]') ||
    document.querySelector('img[alt="Dashboard"], img[title="Dashboard"]')?.closest("a");
  if (dashboardLink) {
    dashboardLink.click();
    return { ok: true };
  }
  console.log("Dashboard button not found.");
  return { ok: false, message: "Dashboard button not found." };
}

export function openTenderPreparation() {
  const link = document.querySelector('#hrfTendPrep');

  if (link) {
    link.click();
    return { ok: true };
  } else {
    console.log("Tender Preparation link not found.");
    return { ok: false, message: "Tender Preparation link not found." };
  }
}

export function openTenderDeclaration() {
  const link = document.querySelector('a#hrfDeclaration[href*="LotPckDocs.jsp"]');
  if (!link) return { ok: false, message: "Tender Docs. link not found." };
  link.click();
  return { ok: true };
}

export function openTenderDocuments() {
  const link =
    document.querySelector('a[href*="TenderDocViewLTM.jsp"]') ||
    [...document.querySelectorAll("a")].find(
      (anchor) => anchor.textContent.trim().replace(/\s+/g, " ") === "Documents",
    );
  if (!link) return { ok: false, message: "Documents link not found." };
  link.click();
  return { ok: true };
}

export function openTenderFormLink() {
  const rows = [...document.querySelectorAll("table tr td table tbody tr")];
  const quotedPriceRow = rows.find((row) =>
    row.textContent.trim().replace(/\s+/g, " ").toLowerCase().includes("tenderer's quoted price"),
  );
  const link = quotedPriceRow?.querySelector('td a[href*="ViewTenderCompleteFormLTM.jsp"], td a[href*="ViewGrandSummaryLTM.jsp"]')
    || [...document.querySelectorAll(
      'table tr td table tbody tr td a[href*="ViewTenderCompleteFormLTM.jsp"], table tr td table tbody tr td a[href*="ViewGrandSummaryLTM.jsp"]',
    )].reverse()[0];
  if (!link) return { ok: false, message: "Tender form view link not found." };
  link.click();
  return { ok: true };
}

export function openTenderNoticeSameTab() {
  const link =
    document.querySelector('a.action-button-viewTender') ||
    [...document.querySelectorAll("a")].find(
      (anchor) => anchor.textContent.trim().replace(/\s+/g, " ") === "View Notice",
    );
  if (!link) return { ok: false, message: "View Notice link not found." };

  const target = link.getAttribute("onclick")?.match(/window\.open\(\s*['"]([^'"]+)['"]/)?.[1];
  if (!target) return { ok: false, message: "View Notice URL not found." };
  window.location.href = new URL(target, window.location.href).href;
  return { ok: true };
}

export function acceptTenderDeclaration(tenderId) {
  // Cross check the tender ID with the page URL, or else the page text, so a
  // page left open for another tender is never acted on. Inlined because
  // executeScript serializes only this function. No ID means no check.
  if (tenderId != null) {
    const wanted = String(tenderId).trim().replace(/^0+(?=\d)/, "");
    const urlId = [...new URL(window.location.href).searchParams]
      .find(([key]) => key.toLowerCase() === "tenderid")?.[1]?.trim().replace(/^0+(?=\d)/, "");
    const matches = urlId != null
      ? urlId === wanted
      : new RegExp(`(^|\\D)0*${wanted}(\\D|$)`).test(document.body?.innerText || "");
    if (!matches) return { ok: false, message: `This page is not for tender ${wanted}.` };
  }
  // The declaration page renders <input type="submit" name="btnAgree" id="btnAgree" value="I Agree">
  // inside form#frmLotPckDocs; clicking it submits the form with btnAgree set.
  const control =
    document.querySelector('form#frmLotPckDocs input#btnAgree[type="submit"]') ||
    document.querySelector('input#btnAgree, input[name="btnAgree"]') ||
    [...document.querySelectorAll('input[type="submit"], input[type="button"], button')]
      .find((element) => (element.value || element.textContent || "").trim().replace(/\s+/g, " ").toLowerCase() === "i agree");
  if (!control || control.disabled) return { ok: false, message: '"I Agree" button not found on tender documents.' };
  control.scrollIntoView({ block: "center" });
  control.click();
  return { ok: true };
}

export function openFirstFillLink(tenderId) {
  // Cross check the tender ID with the page URL, or else the page text, so a
  // page left open for another tender is never acted on. Inlined because
  // executeScript serializes only this function. No ID means no check.
  if (tenderId != null) {
    const wanted = String(tenderId).trim().replace(/^0+(?=\d)/, "");
    const urlId = [...new URL(window.location.href).searchParams]
      .find(([key]) => key.toLowerCase() === "tenderid")?.[1]?.trim().replace(/^0+(?=\d)/, "");
    const matches = urlId != null
      ? urlId === wanted
      : new RegExp(`(^|\\D)0*${wanted}(\\D|$)`).test(document.body?.innerText || "");
    if (!matches) return { ok: false, message: `This page is not for tender ${wanted}.` };
  }
  const firstFillLink = [...document.querySelectorAll(
    'table tbody tr td a[href^="BidFormLTM.jsp"]'
  )].find((link) => link.innerText.trim().toLowerCase() === "fill");

  if (firstFillLink) {
    firstFillLink.click();
    return { ok: true };
  } else {
    console.log("No Fill links found.");
    return { ok: false, noFillLinks: true, message: "No Fill links found." };
  }
}
