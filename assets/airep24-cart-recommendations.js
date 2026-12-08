(function () {
  function fingerprint(items) {
    return JSON.stringify(
      items
        .map((i) => [
          String(i.variant_id || i.product_id || i.handle || i.title),
          Number(i.quantity || 0),
        ])
        .sort((a, b) => a[0].localeCompare(b[0])),
    );
  }
  function createGate({ storage, locks, key, now = Date.now }) {
    return async function claim(items) {
      const signature = fingerprint(items);
      const check = () => {
        let previous;
        try {
          previous = JSON.parse(storage.getItem(key) || "null");
        } catch {}
        const time = now();
        if (previous?.signature === signature && time - previous.time < 300000)
          return false;
        storage.setItem(key, JSON.stringify({ signature, time }));
        return true;
      };
      return locks?.request ? locks.request(key, check) : check();
    };
  }
  window.AiRep24CartRecommendations = { createGate, fingerprint };
})();
