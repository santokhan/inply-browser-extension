(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "less-5") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "Less-5", window.TenddooFooterActions.runForm(
      "Less-5", "tenderers_quoted_price", window.TenddooFooterActions.forms.tenderers_quoted_price,
    ));
  }, true);
})();
