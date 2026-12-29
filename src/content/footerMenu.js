// Fill LTM button
function createFillLTMButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.innerText = "Fill LTM";

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    const url = "/BidFormLTM.jsp?tenderId=1396637&formId=1888612";

    try {
      const response = await fetch(url, {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "text/html",
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      const html = await response.text();

      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      const forms = [...doc.forms].map((form, index) => ({
        formNumber: index + 1,
        action: form.action,
        method: form.method,
        fields: [...form.elements].map((el) => ({
          name: el.name,
          id: el.id,
          type: el.type,
          value: el.type === "password" ? "[REDACTED]" : el.value,
        })),
      }));

      console.log("========== FORM DETAILS ==========");
      console.log(forms);

      return forms;
    } catch (error) {
      console.error("Failed to fetch form:", error);
      return null;
    }
  });

  return button;
}

// Activities button
function createActivitiesButton() {
  const container = document.createElement("div");
  container.className = "flex items-center gap-2";

  // Tender ID input
  const tenderInput = document.createElement("input");
  tenderInput.type = "number";
  tenderInput.className = "footer-input activities-input";
  tenderInput.placeholder = "Enter Tender ID";
  tenderInput.value = "5";

  // Form ID input
  const formInput = document.createElement("input");
  formInput.type = "number";
  formInput.className = "footer-input activities-input";
  formInput.placeholder = "Enter Form ID";
  formInput.value = "20";

  // Activities button
  const button = document.createElement("button");
  button.type = "button";
  button.innerText = "Activities";

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    const tenderId = tenderInput.value;
    const formId = formInput.value;

    if (!tenderId || !formId) {
      alert("Please enter both Tender ID and Form ID.");
      return;
    }

    const url = `/BidFormLTM.jsp?tenderId=${encodeURIComponent(tenderId)}&formId=${encodeURIComponent(formId)}`;

    try {
      const response = await fetch(url, {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "text/html",
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      const html = await response.text();

      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      const forms = [...doc.forms].map((form, index) => ({
        formNumber: index + 1,
        action: form.action,
        method: form.method,
        fields: [...form.elements].map((el) => ({
          name: el.name,
          id: el.id,
          type: el.type,
          value: el.type === "password" ? "[REDACTED]" : el.value,
        })),
      }));

      console.log("========== FORM DETAILS ==========");
      console.log(forms);

      return forms;
    } catch (error) {
      console.error("Failed to fetch form:", error);
      return null;
    }
  });

  container.appendChild(tenderInput);
  container.appendChild(formInput);
  container.appendChild(button);

  return container;
}

// Tenderer Information (PW2B-2) button
function createPW2B2Button() {
  const container = document.createElement("div");
  container.className = "flex items-center gap-2";

  const amountInput = document.createElement("input");
  amountInput.type = "text";
  amountInput.inputMode = "numeric";
  amountInput.className = "footer-input";
  amountInput.placeholder = "3000000";
  amountInput.setAttribute("aria-label", "PW2B-2 amount");
  amountInput.addEventListener("input", () => {
    amountInput.value = amountInput.value.replace(/\D/g, "");
  });

  const button = document.createElement("button");
  button.type = "button";
  button.innerText = "PW2B-2";

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    const amount = Number.parseInt(amountInput.value, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      alert("Please enter a valid positive whole-number amount.");
      return;
    }

    const form = {
      name: "Tenderer Information Form (Form e-PW2B-2)",
      encrypted: false,
      expectedFieldCount: 13,
      values: {
        personnel: {
          sl_no: "1",
          name: "Copy Enclosed",
          position: "Copy Enclosed",
          years_of_general_experience: "Copy Enclosed",
          years_of_specific_experience: "Copy Enclosed",
        },
        equipment: {
          type_of_equipment: "Copy Enclosed",
          condition: "Copy Enclosed",
          owned_leased_or_to_be_purchased: "Copy Enclosed",
        },
        financial_resources: {
          no: "1",
          source_of_financing: "Copy Enclosed",
          amount_available: String(amount),
        },
        tenderer_details: {
          tenderers_legal_title: "",
          tenderers_registered_address: "",
        },
      },
    };

    try {
      await window.InplyContentRouter?.invoke("fillLtmForm", {
        formKey: "tenderer_information",
        form,
      });
    } catch (error) {
      console.error("Failed to fill PW2B-2:", error);
    }
  });

  container.append(amountInput, button);
  return container;
}

function createFooterDivider() {
  const divider = document.createElement("div");
  divider.className = "footer-divider";
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-orientation", "vertical");
  return divider;
}

function createPW2B1Button() {
  const button = document.createElement("button");
  button.type = "button";
  button.innerText = "PW2B-1";

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    const form = {
      name: "e-Tender Submission Letter (Form e-PW2B-1)",
      encrypted: false,
      expectedFieldCount: null,
    };

    try {
      await window.InplyContentRouter?.invoke("fillLtmForm", {
        formKey: "e_tender_submission_letter",
        form,
      });
    } catch (error) {
      console.error("Failed to fill PW2B-1:", error);
    }
  });

  return button;
}

function createPW2B3Button() {
  const button = document.createElement("button");
  button.type = "button";
  button.innerText = "PW2B-3";

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    const form = {
      name: "Personnel Information Form (Form e-PW2B-3)",
      encrypted: false,
      expectedFieldCount: 23,
      values: {
        professional_experience: {
          serial_no: "1",
          from: "Copy Enclosed",
          to: "Copy Enclosed",
          company_project_position_experience: "Copy Enclosed",
          project: "Copy Enclosed",
          position: "Copy Enclosed",
          relevant_technical_and_management_experience: "Copy Enclosed",
        },
        present_employment: {
          procuring_entity_name: "Copy Enclosed",
          procuring_entity_address: "Copy Enclosed",
          present_job_title: "Copy Enclosed",
          years_with_present_entity: "Copy Enclosed",
          telephone_number: "Copy Enclosed",
          fax_number: "Copy Enclosed",
          email_address: "Copy Enclosed",
          contact_person: "Copy Enclosed",
        },
        candidate_details: {
          proposed_position: "Copy Enclosed",
          proposed_position_type: "Prime Candidate",
          name: "Copy Enclosed",
          date_of_birth: "Copy Enclosed",
          years_overall_experience: "Copy Enclosed",
          national_id_number: "Copy Enclosed",
          years_of_employment_with_tenderer: "Copy Enclosed",
          professional_qualifications: "Copy Enclosed",
        },
      },
    };

    try {
      await window.InplyContentRouter?.invoke("fillLtmForm", {
        formKey: "personnel_information",
        form,
      });
    } catch (error) {
      console.error("Failed to fill PW2B-3:", error);
    }
  });

  return button;
}

function createLtmFormButton(label, formKey, form) {
  const button = document.createElement("button");
  button.type = "button";
  button.innerText = label;

  button.addEventListener("click", async (e) => {
    e.preventDefault();

    try {
      await window.InplyContentRouter?.invoke("fillLtmForm", { formKey, form });
    } catch (error) {
      console.error(`Failed to fill ${label}:`, error);
    }
  });

  return button;
}

// Footer menu
function addFooterMenu() {
  const menuHost = document.createElement("div");
  menuHost.id = "tenddoo-footer-menu";
  menuHost.setAttribute("role", "region");
  menuHost.setAttribute("aria-label", "Tenddoo quick navigation");

  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "eProcure actions");

  nav.append(
    createPW2B1Button(),
    createFooterDivider(),
    createPW2B2Button(),
    createFooterDivider(),
    createPW2B3Button(),
    createFooterDivider(),
    createActivitiesButton(),
    createFooterDivider(),
    createLtmFormButton("BOQ", "priced_bill_of_quantities", {
      name: "Priced Bill of Quantities (BOQ)",
      encrypted: false,
      expectedFieldCount: null,
      values: { select_fields: { all: "Yes" } },
    }),
    createLtmFormButton("Less-5", "tenderers_quoted_price", {
      name: "Tenderer's Quoted Price",
      encrypted: false,
      expectedFieldCount: 1,
      values: { quoted_price: { percentage: "-5" } },
    }),
    createFooterDivider(),
    createFillLTMButton(),
  );

  menuHost.append(nav);
  document.documentElement.append(menuHost);
}

if (window.location.hostname === "www.eprocure.gov.bd") {
  const syncFooterMenu = () => {
    const isLoggedIn = Boolean(
      document.querySelector('a[href="/Logout.jsp"][title="Logout"]'),
    );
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
