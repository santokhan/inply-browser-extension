(() => {
  const PENDING_REENCRYPT_KEY = "inply-less-reencrypt-pending";
  const FORM_KEY = "tenderers_quoted_price";
  const FORM_LABEL = "Less-5";

  function isTenderPreparationPage() {
    return /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(window.location.pathname);
  }

  function runLess() {
    window.sessionStorage?.setItem(PENDING_REENCRYPT_KEY, "1");
    return window.TenddooFooterActions.runForm(
      FORM_LABEL,
      FORM_KEY,
      window.TenddooFooterActions.forms[FORM_KEY],
    )();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "less-5") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, FORM_LABEL, runLess);
  }, true);

  if (window.sessionStorage?.getItem(PENDING_REENCRYPT_KEY) === "1" && isTenderPreparationPage()) {
    void window.TenddooReEncrypt?.queueFromPreparation()
      .then(() => window.sessionStorage?.removeItem(PENDING_REENCRYPT_KEY))
      .catch((error) => {
        console.error("[Less-5] ReEncrypt failed:", error);
        window.alert(error?.message || "Less-5 ReEncrypt failed.");
      });
  }
})();
