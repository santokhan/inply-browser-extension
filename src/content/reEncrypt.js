(() => {
  const PENDING_DECRYPT_NAVIGATION_KEY = "pendingDecryptNavigation";

  function normalize(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function findEncryptLink() {
    return [...document.querySelectorAll('a[href*="action=Encrypt"], a')]
      .filter((link) => !link.closest("#tenddoo-footer-menu"))
      .find((link) => normalize(link.textContent) === "encrypt");
  }

  async function queueReEncrypt() {
    const link = findEncryptLink();
    if (!link) {
      throw new Error("No Encrypt link was found on this Tender Preparation page.");
    }

    window.TenddooLtmProgress?.setFromLink(link, 4);
    await chrome.storage.local.set({
      [PENDING_DECRYPT_NAVIGATION_KEY]: { createdAt: Date.now() },
    });
    link.target = "_self";
    link.click();
    return { ok: true, message: "Started ReEncrypt." };
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#tenddoo-footer-menu button");
    if (!button || normalize(button.innerText || button.textContent) !== "reencrypt") return;

    event.preventDefault();
    event.stopImmediatePropagation();
    window.TenddooFooterActions.run(button, "ReEncrypt", queueReEncrypt);
  }, true);

  window.TenddooReEncrypt = {
    queueFromPreparation: queueReEncrypt,
  };
})();
