(() => {
  const QUEUE_KEY = "inply-boq-queue";
  const CURRENT_KEY = "inply-boq-current";
  const PENDING_REENCRYPT_KEY = "inply-boq-reencrypt-pending";
  const FORM_KEY = "priced_bill_of_quantities";
  const FORM_LABEL = "BOQ";

  function isTenderPreparationPage() {
    return /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(window.location.pathname);
  }

  function findBoqLinks() {
    const fillLinks = [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => !/action=/i.test(link.getAttribute("href") || ""))
      .filter((link) => /^\s*fill\s*$/i.test(link.textContent || ""));
    const boqLinks = fillLinks.filter((link) =>
      /boq|priced\s+bill|bill\s+of\s+quantit|foundation\s+part|ground\s+floor|1st\s+floor|roof\s+chilacotha|tubewell/i.test(
        link.closest("tr")?.textContent || "",
      ),
    );
    const links = boqLinks.length
      ? boqLinks
      : fillLinks.filter((link) =>
          !/activit|e-pw2b|tenderer\s+information|personnel\s+information|quoted\s+price|less\s*-?\s*5/i.test(
            link.closest("tr")?.textContent || "",
          ),
        );
    const seen = new Set();
    return links.filter((link) => {
      const href = link.href || link.getAttribute("href") || "";
      if (!href || seen.has(href)) return false;
      seen.add(href);
      return true;
    });
  }

  function readQueue() {
    try {
      const queue = JSON.parse(window.sessionStorage?.getItem(QUEUE_KEY) || "[]");
      return Array.isArray(queue) ? queue.filter((href) => typeof href === "string" && href) : [];
    } catch {
      return [];
    }
  }

  function writeQueue(queue) {
    if (queue.length) window.sessionStorage?.setItem(QUEUE_KEY, JSON.stringify(queue));
    else window.sessionStorage?.removeItem(QUEUE_KEY);
  }

  function openNextBoq() {
    const queue = readQueue();
    if (!queue.length) return false;

    const nextHref = queue.shift();
    writeQueue(queue);
    const link = findBoqLinks().find((candidate) =>
      (candidate.href || candidate.getAttribute("href") || "") === nextHref,
    );
    if (!link) throw new Error("The next BOQ Fill link was not found on Tender Preparation.");
    window.sessionStorage?.setItem(CURRENT_KEY, "1");
    link.target = "_self";
    link.click();
    return true;
  }

  async function startBoqQueue() {
    const links = findBoqLinks();
    if (!links.length) throw new Error("No BOQ Fill links were found on Tender Preparation.");
    writeQueue(links.map((link) => link.href || link.getAttribute("href")));
    openNextBoq();
    return { ok: true, message: `Started ${links.length} BOQ form${links.length === 1 ? "" : "s"}.` };
  }

  async function fillCurrentBoq() {
    return window.TenddooFooterActions.runForm(
      FORM_LABEL,
      FORM_KEY,
      window.TenddooFooterActions.forms[FORM_KEY],
    )();
  }

  async function resumeBoqQueue() {
    if (isTenderPreparationPage()) {
      if (readQueue().length) {
        openNextBoq();
        return;
      }
      if (window.sessionStorage?.getItem(PENDING_REENCRYPT_KEY) === "1") {
        await window.TenddooReEncrypt.queueFromPreparation();
        window.sessionStorage?.removeItem(PENDING_REENCRYPT_KEY);
      }
      return;
    }

    if (window.sessionStorage?.getItem(CURRENT_KEY) !== "1") return;
    if (window.sessionStorage?.getItem("inply-boq-running") === "1") return;
    window.sessionStorage?.setItem("inply-boq-running", "1");
    try {
      await fillCurrentBoq();
      window.sessionStorage?.removeItem("inply-boq-running");
      window.sessionStorage?.removeItem(CURRENT_KEY);
      if (!readQueue().length) window.sessionStorage?.setItem(PENDING_REENCRYPT_KEY, "1");
    } catch (error) {
      window.sessionStorage?.removeItem("inply-boq-running");
      window.sessionStorage?.removeItem(CURRENT_KEY);
      console.error("[BOQ] Automation failed:", error);
      window.alert(error?.message || "BOQ automation failed.");
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "boq") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, FORM_LABEL, startBoqQueue);
  }, true);

  void resumeBoqQueue();
})();
