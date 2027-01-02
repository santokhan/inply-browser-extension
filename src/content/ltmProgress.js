(() => {
  "use strict";

  const STEPS = ["Sign", "Encrypt", "Save"];
  const FINAL_STEPS = ["Decrypt", "Encrypt and Save"];
  const isPreparation = () => /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(window.location.pathname);
  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const progressState = {};
  let syncing = false;

  function read() {
    return progressState;
  }

  function write() {}

  function formIdFromLink(link) {
    try {
      return new URL(link.getAttribute("href"), window.location.href).searchParams.get("formId") || "";
    } catch {
      return "";
    }
  }

  function linksFor(formId) {
    return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => formIdFromLink(link) === String(formId));
  }

  function rowIsEncrypted(link) {
    const row = link.closest("tr");
    return /\bencrypted\b/i.test(clean(row?.textContent));
  }

  function isProgressLink(link) {
    return /^(?:fill|encrypt)$/i.test(clean(link.textContent));
  }

  function removeBadge(link) {
    const formId = formIdFromLink(link);
    const badge = link.nextElementSibling;
    if (badge?.classList.contains("tenddoo-ltm-progress") && badge.dataset.formId === formId) {
      badge.remove();
    }
  }

  function renderBadge(link, entry) {
    if (!entry || rowIsEncrypted(link)) {
      removeBadge(link);
      return;
    }
    const formId = formIdFromLink(link);
    if (!formId) return;
    const existing = link.nextElementSibling?.classList.contains("tenddoo-ltm-progress")
      && link.nextElementSibling.dataset.formId === formId
      ? link.nextElementSibling
      : null;
    if (existing?.dataset.step === String(entry.step)
      && existing?.dataset.total === String(entry.total || STEPS.length)
      && existing.dataset.label === entry.label) return;
    removeBadge(link);
    const badge = document.createElement("span");
    badge.className = "tenddoo-ltm-progress";
    badge.dataset.formId = formId;
    badge.dataset.step = String(entry.step);
    badge.dataset.total = String(entry.total || STEPS.length);
    badge.dataset.label = entry.label;
    badge.title = `${entry.step}/5 — ${entry.label}`;
    badge.setAttribute("aria-label", `Progress ${entry.step} of ${entry.total || STEPS.length}: ${entry.label}`);
    badge.title = `${entry.step}/${entry.total || STEPS.length} completed`;
    const dots = document.createElement("span");
    dots.className = "tenddoo-ltm-progress-dots";
    for (let index = 1; index <= Math.min(STEPS.length, Number(entry.step) || 0); index += 1) {
      const dot = document.createElement("i");
      dot.className = "is-complete";
      dots.append(dot);
    }
    badge.append(dots);
    link.insertAdjacentElement("afterend", badge);
  }

  function sync() {
    if (!isPreparation() || syncing) return;
    syncing = true;
    try {
      const state = read();
      const liveIds = new Set();
      let changed = false;
      for (const link of document.querySelectorAll('a[href*="BidFormLTM.jsp"]')) {
        const formId = formIdFromLink(link);
        if (!formId) continue;
        if (!isProgressLink(link)) {
          removeBadge(link);
          continue;
        }
        liveIds.add(formId);
        if (/^encrypt$/i.test(clean(link.textContent)) && state[formId]?.step > 3 && state[formId]?.total !== 5) {
          state[formId] = { step: 3, label: STEPS[2], updatedAt: Date.now() };
          changed = true;
        }
        if (rowIsEncrypted(link)) {
          delete state[formId];
          removeBadge(link);
        } else if (state[formId]) {
          renderBadge(link, state[formId]);
        }
      }
      for (const formId of Object.keys(state)) {
        if (!liveIds.has(formId)) {
          delete state[formId];
          changed = true;
        }
      }
      if (changed) write(state);
    } finally {
      syncing = false;
    }
  }

  function set(formId, step) {
    const id = String(formId || "");
    if (!id || !STEPS[step - 1]) return;
    const state = read();
    state[id] = { step, label: STEPS[step - 1], updatedAt: Date.now() };
    write(state);
    if (isPreparation()) sync();
  }

  function setFinal(formId, step) {
    const id = String(formId || "");
    const completed = Math.max(3, Math.min(5, Number(step) || 3));
    if (!id) return;
    const state = read();
    state[id] = {
      step: completed,
      total: 5,
      label: completed >= 5 ? FINAL_STEPS[1] : completed >= 4 ? FINAL_STEPS[0] : STEPS[2],
      updatedAt: Date.now(),
    };
    write(state);
    if (isPreparation()) sync();
  }

  function setFromLink(link, step) {
    set(formIdFromLink(link), step);
  }

  function currentFormId() {
    return document.getElementById("hdnFormId")?.value
      || new URL(window.location.href).searchParams.get("formId")
      || "";
  }

  function clear(formId = currentFormId()) {
    const state = read();
    delete state[String(formId || "")];
    write(state);
    sync();
  }

  window.TenddooLtmProgress = { steps: STEPS, finalSteps: FINAL_STEPS, set, setFinal, setFromLink, currentFormId, clear, sync };

  if (isPreparation()) {
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
