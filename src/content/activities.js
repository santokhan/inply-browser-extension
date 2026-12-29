(() => {
  const PENDING_REENCRYPT_KEY = "inply-activities-reencrypt-pending";

  function isTenderPreparationPage() {
    return /\/tenderer\/LotTendPrep\.jsp(?:;[^/?#]*)?$/i.test(window.location.pathname);
  }

  function runActivities() {
    const startDays = document.getElementById("tenddoo-activities-start-days")?.value;
    const durationDays = document.getElementById("tenddoo-activities-duration-days")?.value;
    const activityValues = window.TenddooFooterActions.forms.activities_form.values.activity;
    if (startDays !== "") activityValues.duration_of_activity_start_days = startDays;
    if (durationDays !== "") activityValues.activity_duration_days = durationDays;
    window.sessionStorage?.setItem(PENDING_REENCRYPT_KEY, "1");
    return window.TenddooFooterActions.runActivities()();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || button.innerText?.trim().toLowerCase() !== "activities") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "Activities", runActivities);
  }, true);

  if (window.sessionStorage?.getItem(PENDING_REENCRYPT_KEY) === "1" && isTenderPreparationPage()) {
    void window.TenddooReEncrypt?.queueFromPreparation()
      .then(() => window.sessionStorage?.removeItem(PENDING_REENCRYPT_KEY))
      .catch((error) => {
        console.error("[Activities] ReEncrypt failed:", error);
        window.alert(error?.message || "Activities ReEncrypt failed.");
      });
  }
})();
