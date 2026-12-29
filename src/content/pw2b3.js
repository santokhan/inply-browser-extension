(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "pw2b-3") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "PW2B-3", () =>
      window.TenddooFooterActions.openEditor("personnel_information"),
    );
  }, true);
})();
