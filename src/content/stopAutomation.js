(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || (button.innerText || button.textContent || "").trim().toLowerCase() !== "stop automation") return;

    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(
      button,
      "Stop Automation",
      () => window.TenddooFooterActions.stopAutomation(),
    );
  }, true);
})();
