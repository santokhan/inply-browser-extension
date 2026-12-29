function addFooterMenu() {
  const menuHost = document.createElement("div");
  menuHost.id = "tenddoo-footer-menu";
  menuHost.setAttribute("role", "region");
  menuHost.setAttribute("aria-label", "Tenddoo quick navigation");

  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "eProcure actions");

  const actions = [
    { label: "Auto Fill", action: "applyTenderRules", busyLabel: "Filling..." },
    { label: "Auto Encrypt", action: "onlyEncrypt", busyLabel: "Encrypting..." },
  ];

  for (const item of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.label;
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = item.busyLabel;
      try {
        const payload = {};
        if (item.action === "applyTenderRules") {
          const url = new URL(window.location.href);
          const tenderId = [...url.searchParams]
            .find(([name]) => name.toLowerCase() === "tenderid")?.[1];
          if (!tenderId) throw new Error("No tender ID was found in the page URL.");
          payload.tenderId = tenderId;
        }

        const result = await window.InplyContentRouter.invoke(item.action, payload);
        if (!result?.ok) throw new Error(result?.message || `${item.label} failed.`);
        button.textContent = "Done";
        button.title = result.message || `${item.label} completed.`;
      } catch (error) {
        console.error(`[Footer menu] ${item.label} failed:`, error);
        button.textContent = "Failed";
        button.title = error?.message || `${item.label} failed.`;
      } finally {
        window.setTimeout(() => {
          button.disabled = false;
          button.textContent = item.label;
        }, 1200);
      }
    });
    nav.append(button);
  }

  menuHost.append(nav);
  document.documentElement.append(menuHost);
}

if (window.location.hostname === "www.eprocure.gov.bd") {
  const syncFooterMenu = () => {
    const isLoggedIn = Boolean(document.querySelector('a[href="/Logout.jsp"][title="Logout"]'));
    const menu = document.getElementById("tenddoo-footer-menu");

    if (isLoggedIn && !menu) addFooterMenu();
    else if (!isLoggedIn && menu) menu.remove();
  };

  syncFooterMenu();
  const observer = new MutationObserver(syncFooterMenu);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "title"],
  });
}
