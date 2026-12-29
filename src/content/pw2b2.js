(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "pw2b-2") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "PW2B-2", () =>
      window.TenddooFooterActions.openEditor("tenderer_information"),
    );
  }, true);
})();
