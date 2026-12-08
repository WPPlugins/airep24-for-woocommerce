/* AiRep24 local product alerts. GPL-3.0-or-later. Editable source; no build step. */
(() => {
  document.querySelectorAll("form[data-airep24-alerts]").forEach((form) => {
    const status = form.querySelector('[role="status"]');
    const button = form.querySelector('button[type="submit"]');
    const updateAvailability = () => {
      const available =
        form.elements.variantId.selectedOptions[0]?.dataset.available === "1";
      form.elements.kind.querySelector('[value="restock"]').disabled =
        available;
      if (available && form.elements.kind.value === "restock")
        form.elements.kind.value = "price";
    };
    form.elements.variantId.addEventListener("change", updateAvailability);
    updateAvailability();
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity() || button.disabled) return;
      button.disabled = true;
      status.textContent = "";
      try {
        const session = await fetch(form.dataset.session, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const auth = await session.json();
        if (!session.ok || !auth.csrf) throw new Error("session");
        const response = await fetch(form.dataset.endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-AiRep24-CSRF": auth.csrf,
          },
          body: JSON.stringify({
            variantId: form.elements.variantId.value,
            kind: form.elements.kind.value,
            email: form.elements.email.value,
            consent: form.elements.consent.checked,
            locale: form.elements.locale.value,
          }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error("request");
        status.textContent = status.dataset.success;
        form.elements.email.value = "";
        form.elements.consent.checked = false;
      } catch {
        status.textContent = status.dataset.error;
      } finally {
        button.disabled = false;
      }
    });
  });
})();
