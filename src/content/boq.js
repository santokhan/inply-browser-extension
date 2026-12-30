(() => {
  const QUEUE_KEY = "inply-boq-queue";
  const CURRENT_KEY = "inply-boq-current";
  const PENDING_REENCRYPT_KEY = "inply-boq-reencrypt-pending";
  const FILL_LTM_BOQ_KEY = "inply-boq-fill-ltm";
  const WINDOW_STATE_PREFIX = "tenddoo-boq-state:";
  const FORM_KEY = "priced_bill_of_quantities";
  const FORM_LABEL = "BOQ";

  function readState() {
    if (!window.name?.startsWith(WINDOW_STATE_PREFIX)) return {};
    try {
      const state = JSON.parse(window.name.slice(WINDOW_STATE_PREFIX.length));
      return state && typeof state === "object" ? state : {};
    } catch {
      return {};
    }
  }

  function writeState(state) {
    const keys = Object.keys(state).filter((key) => state[key] !== undefined);
    window.name = keys.length
      ? `${WINDOW_STATE_PREFIX}${JSON.stringify(state)}`
      : "";
  }

  function setState(key, value) {
    const state = readState();
    if (value === undefined || value === null) delete state[key];
    else state[key] = value;
    writeState(state);
  }

  function getState(key) {
    return readState()[key];
  }

  async function waitForReEncryptCompletion(timeout = 120000) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const deadline = Date.now() + timeout;
    let sawPending = false;
    while (Date.now() < deadline) {
      const pending = (await chrome.storage.local.get("pendingDecryptNavigation"))
        ?.pendingDecryptNavigation;
      if (pending) sawPending = true;
      if (sawPending && !pending) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("BOQ ReEncrypt did not finish before the next form started.");
  }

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
    const result = links.filter((link) => {
      const href = link.href || link.getAttribute("href") || "";
      if (!href || seen.has(href)) return false;
      seen.add(href);
      return true;
    });
    console.info("[BOQ] Fill links detected", {
      fillLinks: fillLinks.length,
      boqLinks: boqLinks.length,
      selected: result.length,
      hrefs: result.map((link) => link.href || link.getAttribute("href") || ""),
    });
    return result;
  }

  function readQueue() {
    const queue = getState(QUEUE_KEY);
    return Array.isArray(queue) ? queue.filter((href) => typeof href === "string" && href) : [];
  }

  function writeQueue(queue) {
    setState(QUEUE_KEY, queue.length ? queue : undefined);
  }

  function openNextBoq() {
    const queue = readQueue();
    if (!queue.length) {
      console.info("[BOQ] Queue is empty");
      return false;
    }

    const nextHref = queue.shift();
    writeQueue(queue);
    const link = findBoqLinks().find((candidate) =>
      (candidate.href || candidate.getAttribute("href") || "") === nextHref,
    );
    if (!link) throw new Error("The next BOQ Fill link was not found on Tender Preparation.");
    console.info("[BOQ] Opening form", { href: nextHref, remaining: queue.length });
    setState(CURRENT_KEY, true);
    link.target = "_self";
    link.click();
    return true;
  }

  async function startBoqQueue() {
    const fromLtmQueue = window.sessionStorage?.getItem("tenddoo-fill-ltm") === "1";
    if (fromLtmQueue) window.sessionStorage.setItem(FILL_LTM_BOQ_KEY, "1");
    let queue = readQueue();
    if (!queue.length) {
      const links = findBoqLinks();
      if (!links.length) throw new Error("No BOQ Fill links were found on Tender Preparation.");
      queue = links.map((link) => link.href || link.getAttribute("href"));
      writeQueue(queue);
      console.info("[BOQ] BOQ steps queued", { count: queue.length });
    }

    setState(PENDING_REENCRYPT_KEY, undefined);
    openNextBoq();
    return {
      ok: true,
      message: queue.length > 1
        ? `Started 1 BOQ form. ${queue.length - 1} remaining.`
        : "Started 1 BOQ form.",
    };
  }

  async function fillCurrentBoq() {
    console.info("[BOQ] Filling current form", { url: window.location.href });
    return window.TenddooFooterActions.runForm(
      FORM_LABEL,
      FORM_KEY,
      window.TenddooFooterActions.forms[FORM_KEY],
    )();
  }

  async function resumeBoqQueue() {
    console.info("[BOQ] Resume check", {
      preparationPage: isTenderPreparationPage(),
      current: getState(CURRENT_KEY),
      queueLength: readQueue().length,
    });
    if (isTenderPreparationPage()) {
      if (getState(PENDING_REENCRYPT_KEY)) {
        try {
          if (!window.TenddooReEncrypt?.queueFromPreparation) {
            throw new Error("ReEncrypt is not ready yet.");
          }
          await window.TenddooReEncrypt.queueFromPreparation();
          setState(PENDING_REENCRYPT_KEY, undefined);
          await waitForReEncryptCompletion();
        } catch (error) {
          console.error("[BOQ] ReEncrypt failed:", error);
          window.alert(error?.message || "ReEncrypt failed.");
        }
      }
      if (window.sessionStorage?.getItem(FILL_LTM_BOQ_KEY) === "1") {
        if (readQueue().length) {
          openNextBoq();
        } else {
          window.sessionStorage.removeItem(FILL_LTM_BOQ_KEY);
          window.TenddooFooterActions?.resumeFillLtm?.();
        }
      }
      // Manual BOQ runs wait for the user to click BOQ again.
      return;
    }

    if (!getState(CURRENT_KEY)) return;
    try {
      await fillCurrentBoq();
      console.info("[BOQ] Current form completed");
      setState(CURRENT_KEY, undefined);
      setState(PENDING_REENCRYPT_KEY, true);
    } catch (error) {
      setState(CURRENT_KEY, undefined);
      console.error("[BOQ] Automation failed:", error);
      window.alert(error?.message || "BOQ automation failed.");
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "boq") return;
    console.info("[BOQ] Footer button clicked");
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, FORM_LABEL, startBoqQueue);
  }, true);

  void resumeBoqQueue();
})();
