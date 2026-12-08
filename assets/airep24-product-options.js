(function () {
  function price(cents, currency, locale) {
    const n = Number(cents) / 100;
    if (!Number.isFinite(n)) return "";
    try {
      return new Intl.NumberFormat(locale || "en", {
        style: "currency",
        currency: currency || "USD",
      }).format(n);
    } catch {
      return n.toFixed(2) + " " + String(currency || "");
    }
  }
  function choices(p) {
    if (!p || !Array.isArray(p.variants) || !p.variants.length)
      throw Error("product_options_unavailable");
    const variants = p.variants.map((v) => ({
      id: String(v.id),
      title: String(v.title || ""),
      available: v.available === true,
      price: Number(v.price),
    }));
    return {
      variants,
      requiresSelection: variants.length > 1,
      initialId:
        variants.length === 1 && variants[0].available ? variants[0].id : "",
      label: (p.options || [])
        .map((o) => (typeof o === "string" ? o : o?.name || ""))
        .filter(Boolean)
        .join(" / "),
    };
  }
  function selected(model, id) {
    return (
      model.variants.find((v) => v.id === String(id) && v.available) || null
    );
  }
  window.AiRep24ProductOptions = { price, choices, selected };
})();
