(() => {
  const normalize = (value) =>
    String(value ?? "").replace(/[\u2018\u2019]/g, "'").replace(/\u200D/g, "").replace(/\s+/g, " ").trim();

  const formKeysByLabel = new Map([
    ["pw2b-2", "tenderer_information"],
    ["pw2b-3", "personnel_information"],
  ]);

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button) return;
    const formKey = formKeysByLabel.get(normalize(button.innerText || button.textContent).toLowerCase());
    if (!formKey) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    chrome.runtime.sendMessage({ action: "openLtmFormEditor", formKey }, (response) => {
      if (chrome.runtime.lastError) {
        window.alert(`Could not open the LTM form editor: ${chrome.runtime.lastError.message}`);
      } else if (!response?.ok) {
        window.alert(response?.message || "Could not open the LTM form editor.");
      }
    });
  }, true);
})();
