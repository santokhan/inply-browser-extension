(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "activities") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "Activities", window.TenddooFooterActions.runActivities());
  }, true);
})();
