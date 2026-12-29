(() => {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "boq") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "BOQ", window.TenddooFooterActions.runForm(
      "BOQ", "priced_bill_of_quantities", window.TenddooFooterActions.forms.priced_bill_of_quantities,
    ));
  }, true);
})();
