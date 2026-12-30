(() => {
  const state = {
    status: "idle",
    endpoint: "",
    tabId: null,
    forms: [],
  };

  window.TenddooLtmForms = state;

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "tenddoo-ltm-forms") return;
    const next = event.data.state;
    if (!next || typeof next !== "object") return;
    state.status = next.status || state.status;
    state.endpoint = next.endpoint || "";
    state.tabId = next.tabId ?? null;
    state.forms = Array.isArray(next.forms) ? next.forms : [];
  });
})();
