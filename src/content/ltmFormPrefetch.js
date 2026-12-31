import { detectFormType } from "./detectFormType.js";

(() => {
  const PREFETCH_KEY = "tenddoo-ltm-form-prefetch";
  const MAX_WAIT_MS = 15000;
  const formHtmlCache = new Map();
  window.TenddooLtmFormCache = formHtmlCache;
  const state = {
    status: "idle",
    endpoint: "",
    tabId: null,
    forms: [],
    promise: null,
    load: null,
  };
  window.TenddooLtmForms = state;

  function publishState() {
    window.postMessage({
      source: "tenddoo-ltm-forms",
      state: {
        status: state.status,
        endpoint: state.endpoint,
        tabId: state.tabId,
        forms: state.forms,
      },
    }, "*");
  }

  function parsePageUrl() {
    const url = new URL(window.location.href);
    const endpoint = url.pathname.split("/").filter(Boolean).pop()?.split(";")[0] || "";
    return {
      url,
      endpoint: endpoint.toLowerCase(),
      tabId: url.searchParams.get("tab"),
    };
  }

  function isTenderPreparationTab() {
    const { endpoint, tabId } = parsePageUrl();
    return endpoint === "lottendprep.jsp" && tabId === "4";
  }

  function getFillLinks() {
    return [...document.querySelectorAll('a[href*="BidFormLTM.jsp"]')]
      .filter((link) => !/action=/i.test(link.getAttribute("href") || ""))
      .filter((link) => /^\s*fill\s*$/i.test(link.textContent || ""));
  }

  function waitForFillLinks() {
    const existing = getFillLinks();
    if (existing.length) return Promise.resolve(existing);

    return new Promise((resolve) => {
      const deadline = Date.now() + MAX_WAIT_MS;
      const check = () => {
        const links = getFillLinks();
        if (links.length || Date.now() >= deadline) {
          resolve(links);
          return;
        }
        window.setTimeout(check, 250);
      };
      check();
    });
  }

  function formLabel(link) {
    return String(link.closest("tr")?.textContent || link.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function summarizeForm(form) {
    return {
      fieldCount: form.querySelectorAll("input, textarea, select").length,
      matrixCount: form.querySelectorAll("#FormMatrix").length,
      title: String(form.querySelector("#divFormName, h1, h2, h3")?.textContent || "")
        .replace(/\s+/g, " ")
        .trim(),
    };
  }

  async function fetchAndParse(link, { force = false, includeHtml = false } = {}) {
    const href = new URL(link.getAttribute("href"), window.location.href).href;
    const result = { href, label: formLabel(link), formKey: null, form: null };
    try {
      let html = force ? undefined : formHtmlCache.get(href);
      if (html === undefined) {
        const response = await fetch(href, { credentials: "include" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        html = await response.text();
        formHtmlCache.set(href, html);
      } else {
        result.cached = true;
      }
      const parsed = new DOMParser().parseFromString(html, "text/html");
      const form = parsed.querySelector("#frmBidSubmit")
        || [...parsed.querySelectorAll("form")]
          .find((candidate) => candidate.querySelector("#FormMatrix"));
      if (!form) throw new Error("Tender submit form was not found in the response.");
      result.formKey = detectFormType(form);
      result.form = summarizeForm(form);
      if (includeHtml) result.html = html;
    } catch (error) {
      result.error = error?.message || "Could not fetch or parse the LTM form.";
    }
    return result;
  }

  async function createOneByOneFetcher() {
    const page = parsePageUrl();
    state.endpoint = page.endpoint;
    state.tabId = page.tabId;
    if (!isTenderPreparationTab()) {
      throw new Error("Open Tender Preparation tab 4 before running the LTM fetch test.");
    }

    const links = await waitForFillLinks();
    if (!links.length) throw new Error("No LTM Fill links were found on Tender Preparation.");

    const results = [];
    let index = 0;
    state.status = "testing";
    state.forms = [];
    publishState();
    return {
      total: links.length,
      async next() {
        if (index >= links.length) return { done: true, index, total: links.length };
        const result = await fetchAndParse(links[index], { force: true, includeHtml: true });
        index += 1;
        results.push(result);
        state.forms = [...results];
        publishState();
        if (index === links.length) {
          state.status = "ready";
          publishState();
        }
        return { done: false, index, total: links.length, result };
      },
    };
  }

  async function prefetchForms() {
    const page = parsePageUrl();
    state.endpoint = page.endpoint;
    state.tabId = page.tabId;
    if (!isTenderPreparationTab()) {
      state.status = "skipped";
      publishState();
      return [];
    }
    state.status = "loading";
    publishState();
    const links = await waitForFillLinks();
    const results = await Promise.all(links.map(fetchAndParse));
    state.status = "ready";
    state.forms = results;
    publishState();
    window.sessionStorage.setItem(PREFETCH_KEY, JSON.stringify({
      url: window.location.href,
      endpoint: page.endpoint,
      tabId: page.tabId,
      createdAt: Date.now(),
      forms: results,
    }));
    window.TenddooLtmFormPrefetch = results;
    window.dispatchEvent(new CustomEvent("tenddoo:ltm-forms-ready", {
      detail: results,
    }));
    return results;
  }

  state.load = () => {
    state.promise = window.TenddooLtmFormPrefetchPromise = prefetchForms().catch((error) => {
      state.status = "error";
      state.error = error?.message || "Could not prefetch LTM forms.";
      publishState();
      console.warn("[LTM] Could not prefetch forms:", error);
      return [];
    });
    return state.promise;
  };
  state.createOneByOneFetcher = createOneByOneFetcher;
  state.load();
})();
