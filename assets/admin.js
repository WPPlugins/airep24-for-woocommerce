(() => {
  "use strict";
  const ctx = window.AiRep24Admin,
    root = document.getElementById("airep24-admin");
  if (!ctx || !root) return;
  const main = root.querySelector("main"),
    nav = root.querySelector("nav"),
    notice = root.querySelector("[role=status]");
  const e = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const label = (name, html) => `<label>${e(name)}${html}</label>`,
    input = (name, value = "", type = "text") =>
      `<input name="${e(name)}" type="${type}" value="${e(value)}">`,
    text = (name, value = "") =>
      `<textarea name="${name}">${e(value)}</textarea>`;
  const check = (name, title, on) =>
    `<label class="ar-check"><input type="checkbox" name="${name}" ${on ? "checked" : ""}>${e(title)}</label>`;
  const button = (title, attrs = "", primary = false) =>
    `<button type="button" ${attrs} class="${primary ? "primary" : ""}">${e(title)}</button>`;
  const date = (v) => (v ? new Date(v).toLocaleString() : "");
  const frame = (c) => {
    let f = c?.animations?.idle?.frames?.[0] || "";
    return f.startsWith("/")
      ? "https://web.airep24.com" + f
      : /^https:\/\/(?:web|app)\.airep24\.com\//.test(f)
        ? f
        : "https://web.airep24.com/characters/anna-v8/idle-1.png";
  };
  let state = null,
    timer = null,
    generation = 0,
    conversation = null,
    knowledge = [],
    profiles = [],
    rules = [],
    syncTimer = null;
  const pages = [
    ["overview", "Overview"],
    ["conversations", "Conversations"],
    ["knowledge", "Knowledge"],
    ["widget", "Widget"],
    ["settings", "Settings"],
  ];
  function say(message, error = false) {
    notice.hidden = false;
    notice.classList.toggle("error", error);
    notice.textContent = message;
  }
  async function api(operation, args = {}) {
    const r = await fetch(ctx.url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-WP-Nonce": ctx.nonce },
      body: JSON.stringify({ operation, args }),
    });
    const data = await r.json();
    if (!r.ok)
      throw Error(
        data.message ||
          data.error ||
          "Could not complete this action. Please retry.",
      );
    return data;
  }
  function bind(selector, callback) {
    main
      .querySelectorAll(selector)
      .forEach((el) =>
        el.addEventListener("click", () => task(el, () => callback(el))),
      );
  }
  async function task(el, fn) {
    el.disabled = true;
    try {
      await fn();
    } catch (error) {
      say(error.message, true);
    } finally {
      el.disabled = false;
    }
  }
  async function bootstrap() {
    state = await api("bootstrap");
    ctx.connected = true;
  }
  function title(name, description) {
    return `<h1>${e(name)}</h1><p class="muted">${e(description)}</p>`;
  }
  function panel(content) {
    return `<section class="ar-panel">${content}</section>`;
  }
  function rowsTable(headers, rows) {
    return `<div class="ar-table"><table><thead><tr>${headers.map((x) => `<th>${e(x)}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${headers.length}" class="ar-empty">Nothing here yet.</td></tr>`}</tbody></table></div>`;
  }
  function route() {
    return location.hash.slice(1).split("?")[0] || "overview";
  }
  function gated(flag, feature) {
    if (state.plan[flag]) return false;
    main.innerHTML =
      title(feature, `${feature} is included in Growth and Scale.`) +
      panel('<a class="ar-button" href="#pricing">View plans</a>');
    return true;
  }
  async function save(args) {
    const result = await api("settings", { revision: state.revision, ...args });
    state.revision = result.revision;
    await bootstrap();
    say("Changes saved.");
  }
  async function render() {
    clearInterval(timer);
    generation++;
    const g = generation;
    notice.hidden = true;
    conversation = null;
    nav.innerHTML = ctx.connected
      ? pages
          .map(
            ([id, name]) =>
              `<a href="#${id}" ${route() === id ? 'aria-current="page"' : ""}>${name}</a>`,
          )
          .join("")
      : '<a href="#overview">Connect assistant</a><a href="#analytics">Product engagement</a><a href="#diagnostics">Local alerts</a>';
    main.setAttribute("aria-busy", "true");
    try {
      if (!ctx.connected) {
        if (route() === "analytics") {
          await analytics();
          return;
        }
        if (route() === "diagnostics") {
          await diagnostics(g);
          return;
        }
        onboarding();
        return;
      }
      if (!state) await bootstrap();
      if (g !== generation) return;
      const views = {
        overview,
        conversations: inbox,
        knowledge: knowledgePage,
        widget,
        settings,
        permissions,
        memory,
        recommendations,
        telegram,
        pricing,
        test,
        analytics,
        diagnostics,
      };
      await (views[route()] || overview)(g);
    } catch (error) {
      main.innerHTML = panel(
        `<p>${e(error.message)}</p>${button("Retry", "data-retry")}`,
      );
      bind("[data-retry]", async () => {
        state = null;
        await render();
      });
    } finally {
      main.setAttribute("aria-busy", "false");
    }
  }
  function onboarding() {
    main.innerHTML =
      title(
        "Meet your store assistant",
        "Product answers, guided shopping and live support, powered by your store knowledge.",
      ) +
      panel(
        `<h2>Connect ${e(ctx.store)}</h2><p>AiRep24 sends your selected public store information to its hosted service to answer customers. Products, pages, policies, shipping and payment descriptions are enabled initially. Private coupons and order history are off. You can review all sources before the first sync.</p><p>Chat messages and consented shopping preferences are processed by AiRep24. <a href="https://airep24.com/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy policy</a></p><p>Your 14-day Growth trial includes 100 AI replies. No payment is taken on connection.</p>${check("service-consent", "Allow AiRep24 to process selected store data and customer conversations", false)}${button("Connect store", "data-connect", true)}`,
      );
    bind("[data-connect]", async () => {
      if (!main.querySelector("[name=service-consent]").checked)
        throw Error("Allow data processing to connect your assistant.");
      state = await api("connect", { consent: true });
      ctx.connected = true;
      location.hash = "permissions";
      await render();
    });
  }
  async function overview() {
    const b = state.billing || {},
      n = state.stats;
    const count = n.knowledge.reduce((a, x) => a + x._count._all, 0);
    main.innerHTML =
      title("Overview", "See how your assistant is helping customers.") +
      `<div class="ar-grid">${panel(
        `<h2>Store activity</h2><div class="ar-metrics">${[
          [n.conversations, "Active conversations"],
          [count, "Knowledge items"],
          [n.visitors, "Remembered customers"],
          [b.credits ?? 0, "AI replies remaining"],
        ]
          .map(
            ([v, t]) =>
              `<div class="ar-metric"><strong>${e(v)}</strong><span>${e(t)}</span></div>`,
          )
          .join(
            "",
          )}</div><p class="muted">Connected to ${e(ctx.store)}. Last sync: ${e(date(state.lastSync?.finishedAt) || "Not synced yet")}.</p>`,
      )}${panel(`<h2>${e(state.name)}</h2><p>${state.widget.enabled ? "Enabled on storefront" : "Hidden on storefront"}</p><a href="#widget">Customize widget</a><hr><h3>${e(state.plan.name)}</h3><p>${e(b.credits ?? 0)} / ${e(b.monthlyCredits ?? 0)} AI replies</p><progress max="${e(Math.max(1, b.monthlyCredits || 1))}" value="${e(b.credits || 0)}"></progress><p><a href="#pricing">Manage plan</a></p>`)}</div><div class="ar-actions"><a class="ar-button" href="#test">Test your assistant</a><a class="ar-button" href="#conversations">Open conversations</a><a class="ar-button" href="#analytics">Product engagement</a><a class="ar-button" href="${e(ctx.shopUrl)}" target="_blank" rel="noopener">View store</a></div>`;
  }
  async function permissions() {
    const descriptions = {
      products: "Product descriptions, prices, stock, variants and categories",
      pages: "Published pages and blog posts",
      policies: "Privacy, terms and returns pages",
      shipping: "Delivery zones and public shipping costs",
      discounts: "Public coupons without email restrictions",
      payments: "Enabled payment descriptions and tax display",
      orders: "Use a signed-in customer’s own past orders after their consent",
    };
    main.innerHTML =
      title(
        "Data sources",
        "Choose what your assistant can use. Removing a source removes it from store knowledge.",
      ) +
      panel(
        `<form id="sources">${Object.entries(descriptions)
          .map(([k, v]) => check(k, v, state.dataSources[k]))
          .join(
            "",
          )}<button class="primary" type="submit">Save data sources</button></form><p class="ar-help">Customer account details, payment credentials and unpublished content are never included in the store sync.</p>`,
      );
    main.querySelector("form").onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        const dataSources = {};
        Object.keys(descriptions).forEach(
          (k) => (dataSources[k] = ev.target.elements[k].checked),
        );
        await save({ dataSources });
        await api("sync");
        say("Sources saved. Background sync started.");
      });
    };
  }
  async function knowledgePage(g) {
    let cursor = null,
      filter = "",
      q = "";
    main.innerHTML =
      title("Knowledge", "Review the store information your assistant uses.") +
      panel(
        `<div class="ar-row"><div class="ar-actions">${button("Sync store", "data-sync", true)}<a class="ar-button" href="#permissions">Data sources</a><a class="ar-button" href="#diagnostics">Readiness</a>${button("Add note", "data-add-note")}${button("Knowledge gaps", "data-gaps")}</div><span data-sync-state class="muted"></span></div><div class="ar-two">${label("Search", input("search"))}${label("Source", '<select name="source"><option value="">All sources</option>' + state.stats.knowledge.map((x) => `<option value="${e(x.sourceType)}">${e(x.sourceType.replaceAll("_", " "))}</option>`).join("") + "</select>")}</div><div data-items></div><div class="ar-actions">${button("Load more", "data-more")}</div><div data-editor></div>`,
      );
    const load = async (append) => {
      const data = await api("knowledge", {
        limit: 25,
        sourceType: filter,
        q,
        ...(append && cursor ? { cursor } : {}),
      });
      if (g !== generation) return;
      knowledge = append ? [...knowledge, ...data.items] : data.items;
      cursor = data.nextCursor;
      main.querySelector("[data-more]").hidden = !cursor;
      main.querySelector("[data-items]").innerHTML = rowsTable(
        ["Title", "Source", "Updated", ""],
        knowledge.map(
          (x, i) =>
            `<tr><td>${e(x.title)}</td><td>${e(x.sourceType)}</td><td>${e(date(x.updatedAt))}</td><td>${button("Edit", `data-edit="${i}"`)}</td></tr>`,
        ),
      );
      bind("[data-edit]", (el) =>
        editKnowledge(knowledge[Number(el.dataset.edit)]),
      );
    };
    await load(false);
    bind("[data-more]", () => load(true));
    bind("[data-sync]", async () => {
      await api("sync");
      say(
        "Background sync started. Your current knowledge stays available until it completes.",
      );
    });
    bind("[data-add-note]", () => editKnowledge(null));
    bind("[data-gaps]", async () => {
      const d = await api("gaps");
      main.querySelector("[data-editor]").innerHTML = panel(
        "<h2>Knowledge gaps</h2>" +
          rowsTable(
            ["Question", "Status", ""],
            (d.gaps || d.items || []).map(
              (x) =>
                `<tr><td>${e(x.question || x.topic)}</td><td>${e(x.status)}</td><td>${button("Resolve", `data-resolve="${e(x.id)}"`)}</td></tr>`,
            ),
          ),
      );
      bind("[data-resolve]", async (el) => {
        await api("gaps.resolve", { id: el.dataset.resolve });
        el.closest("tr").remove();
      });
    });
    main.querySelector("[name=source]").onchange = (ev) => {
      filter = ev.target.value;
      load(false).catch((err) => say(err.message, true));
    };
    main.querySelector("[name=search]").oninput = (ev) => {
      q = ev.target.value;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(
        () => load(false).catch((err) => say(err.message, true)),
        300,
      );
    };
    timer = setInterval(async () => {
      try {
        const s = await api("sync.status");
        const slot = main.querySelector("[data-sync-state]");
        if (slot)
          slot.textContent = s.status
            ? `${s.status} · ${s.uploaded || 0} / ${s.count || 0} items${s.error ? " · " + s.error : ""}`
            : "";
      } catch {}
    }, 5000);
  }
  function editKnowledge(item) {
    const slot = main.querySelector("[data-editor]");
    slot.innerHTML = panel(
      `<h2>${item ? "Edit knowledge" : "Add note"}</h2><form>${label("Title", input("title", item?.title))}${label("Content", text("content", item?.content))}<details><summary>Structured data</summary>${label("Source", input("sourceType", item?.sourceType || "manual_note"))}${label("External ID", input("externalId", item?.externalId || ""))}${label("Attributes (JSON)", text("attributes", JSON.stringify(typeof item?.attributes === "string" ? JSON.parse(item.attributes || "{}") : item?.attributes || {}, null, 2)))}</details><div class="ar-actions"><button class="primary" type="submit">Save knowledge</button>${item ? button("Delete", "data-delete-note") : ""}${button("Close", "data-close-note")}</div></form>`,
    );
    slot.scrollIntoView({ block: "nearest" });
    slot.querySelector("form").onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        await api("knowledge.save", {
          ...(item ? { itemId: item.id } : {}),
          title: ev.target.elements.title.value,
          content: ev.target.elements.content.value,
          sourceType: ev.target.elements.sourceType.value,
          ...(ev.target.elements.externalId.value
            ? { externalId: ev.target.elements.externalId.value }
            : {}),
          attributes: JSON.parse(ev.target.elements.attributes.value),
        });
        await render();
        say("Knowledge saved.");
      });
    };
    bind("[data-close-note]", () => {
      slot.innerHTML = "";
    });
    bind("[data-delete-note]", async () => {
      if (!confirm("Delete this knowledge item?")) return;
      await api("knowledge.delete", { itemId: item.id });
      await render();
      say("Knowledge deleted.");
    });
  }
  async function inbox(g) {
    let cursor = null,
      list = [];
    main.innerHTML =
      title(
        "Conversations",
        "Read messages, join a conversation and hand it back to your assistant.",
      ) +
      `<div class="ar-actions"><select aria-label="Conversation status" name="status"><option value="ACTIVE">Active</option><option value="HUMAN">With operator</option><option value="RESOLVED">Resolved</option><option value="ALL">All</option></select>${button("Refresh", "data-refresh")}</div><div class="ar-chat-grid"><aside class="ar-chat-list" data-list></aside><section class="ar-thread-shell" data-thread><p class="ar-empty">Choose a conversation to read or reply.</p></section></div>${button("Load more conversations", "data-more")}`;
    const load = async (append) => {
      const d = await api("conversations", {
        status: main.querySelector("[name=status]").value,
        limit: 30,
        ...(append && cursor ? { cursor } : {}),
      });
      if (g !== generation) return;
      list = append ? [...list, ...d.conversations] : d.conversations;
      cursor = d.nextCursor;
      main.querySelector("[data-more]").hidden = !cursor;
      main.querySelector("[data-list]").innerHTML =
        list
          .map(
            (c, i) =>
              `<button class="ar-chat-item" data-chat="${i}" aria-pressed="${c.externalId === conversation}">${e((c.visitorId || "Visitor").slice(-12))}<small>${e(c.lastMessage?.content || "No messages")}</small><small>${e(date(c.lastActive))} ${c.humanModeEnabled ? "· Operator" : ""}</small></button>`,
          )
          .join("") ||
        '<p class="ar-empty">No conversations in this view yet.</p>';
      bind("[data-chat]", (el) =>
        openConversation(list[Number(el.dataset.chat)], g),
      );
    };
    await load(false);
    bind("[data-more]", () => load(true));
    bind("[data-refresh]", () => load(false));
    main.querySelector("[name=status]").onchange = () =>
      load(false).catch((err) => say(err.message, true));
  }
  async function openConversation(c, g) {
    conversation = c.externalId;
    let older = null;
    const slot = main.querySelector("[data-thread]");
    slot.innerHTML = `<div class="ar-row"><h2>Customer conversation</h2><span>${e(c.status)}</span></div><div class="ar-actions">${button(c.humanModeEnabled ? "Return to assistant" : "Take over", "data-mode")}${button(c.status === "RESOLVED" ? "Reopen" : "Resolve", "data-resolve")}</div>${button("Earlier messages", "data-older")}<div class="ar-thread" data-messages></div><form><label>Reply as operator<textarea name="reply" required maxlength="5000"></textarea></label><button class="primary" type="submit">Send reply</button></form>`;
    const load = async (before) => {
      const d = await api("messages", {
        conversation: c.externalId,
        pageMode: before ? "before" : "latest",
        limit: 60,
        ...(before ? { cursor: older } : {}),
      });
      if (g !== generation || conversation !== c.externalId) return;
      older = d.olderCursor;
      slot.querySelector("[data-older]").hidden = !older;
      const target = slot.querySelector("[data-messages]"),
        html = d.messages
          .map(
            (m) =>
              `<div class="ar-message ${e(m.role)}">${e(m.content)}<time>${e(m.role)} · ${e(date(m.createdAt))}</time></div>`,
          )
          .join("");
      if (before) target.insertAdjacentHTML("afterbegin", html);
      else {
        target.innerHTML = html;
        target.scrollTop = target.scrollHeight;
      }
    };
    await load(false);
    bind("[data-older]", () => load(true));
    bind("[data-mode]", async () => {
      await api("humanMode", {
        conversation: c.externalId,
        enabled: !c.humanModeEnabled,
      });
      c.humanModeEnabled = !c.humanModeEnabled;
      await openConversation(c, g);
      say(
        c.humanModeEnabled
          ? "You are handling this conversation."
          : "Assistant resumed.",
      );
    });
    bind("[data-resolve]", async () => {
      await api("conversation.status", {
        conversation: c.externalId,
        status: c.status === "RESOLVED" ? "ACTIVE" : "RESOLVED",
      });
      await render();
    });
    slot.querySelector("form").onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        await api("reply", {
          conversation: c.externalId,
          content: ev.target.elements.reply.value,
        });
        ev.target.reset();
        await load(false);
      });
    };
    clearInterval(timer);
    timer = setInterval(() => {
      if (g === generation && conversation === c.externalId && !document.hidden)
        load(false).catch(() => {});
    }, 8000);
  }
  async function widget() {
    const w = state.widget,
      p = state.persona || {},
      behavior = p.behavior || {};
    main.innerHTML =
      title("Widget", "Make your assistant feel at home in your store.") +
      `<form id="widget"><div class="ar-two">${panel(
        `<h2>Appearance</h2>${check("enabled", "Show widget on storefront", w.enabled)}${label("Assistant name", input("name", state.name))}<div class="ar-two">${label("Primary color", input("primaryColor", w.primaryColor || "#3448a5", "color"))}${label("Background color", input("backgroundColor", w.backgroundColor || "#ffffff", "color"))}</div>${label("Position", `<select name="position"><option value="bottom-right" ${w.position === "bottom-right" ? "selected" : ""}>Bottom right</option><option value="bottom-left" ${w.position === "bottom-left" ? "selected" : ""}>Bottom left</option></select>`)}${label("Launcher", `<select name="minimizedStyle"><option value="avatar" ${w.minimizedStyle === "avatar" ? "selected" : ""}>Animated character</option><option value="compact" ${w.minimizedStyle === "compact" ? "selected" : ""}>Compact button</option></select>`)}${check("showAnimatedAvatar", "Animate character", w.showAnimatedAvatar !== false)}${check("showAskMeText", "Show “Ask me” label", w.showAskMeText)}<details><summary>Launcher and display options</summary>${label("Primary gradient (optional)", input("primaryGradient", w.primaryGradient))}${label("Text color", input("textColor", w.textColor || "#20313f", "color"))}${label("Corner radius", input("borderRadius", w.borderRadius ?? 18, "number"))}${label("Opacity (0.5–1)", input("opacity", w.opacity ?? 1, "number"))}${label("Closed avatar height (180–360 px)", input("launcherAvatarHeight", w.launcherAvatarHeight ?? 291, "number"))}${check("shadow", "Show shadow", w.shadow !== false)}</details><details><summary>Voice, product cards and privacy</summary>${check("voiceModeEnabled", "Enable voice conversations", w.voiceModeEnabled)}${label("Voice playback speed (0.85–1.35)", input("playbackRate", w.voice?.playbackRate ?? 1.2, "number"))}${label("Typing delay, ms (40–220)", input("typingDelayMs", w.voice?.typingDelayMs ?? 100, "number"))}${check("cards", "Enable product cards in chat", w.capabilities?.cards !== false)}${check("privacyConsent", "Offer consent-based shopping memory", w.capabilities?.privacyConsent !== false)}${label("Consent prompt", text("consentPrompt", w.privacyTexts?.consentPrompt || "Can I remember your sizes and preferences in this browser?"))}${label("Consent details", text("consentDetails", w.privacyTexts?.consentDetails || "I can remember your preferences for better recommendations. You can forget everything anytime."))}${label("Declined consent reply", text("deniedMessage", w.privacyTexts?.deniedMessage || "No problem. I will not remember anything."))}</details><h2>Personality</h2>${label("Welcome message", text("welcomeMessage", p.welcomeMessage))}${label("Tone", `<select name="tone">${["friendly", "professional", "playful", "sophisticated", "empathetic"].map((t) => `<option ${t === p.tone ? "selected" : ""}>${t}</option>`).join("")}</select>`)}${Object.entries(
          {
            initiative: ["low", "medium", "high"],
            verbosity: ["short", "balanced", "long"],
            style: ["benefit", "tech", "fomo"],
            ethics: ["advisor", "medium_sales", "sales"],
          },
        )
          .map(([key, values]) =>
            label(
              key[0].toUpperCase() + key.slice(1),
              `<select name="${key}">${values.map((value) => `<option ${behavior[key] === value ? "selected" : ""}>${value}</option>`).join("")}</select>`,
            ),
          )
          .join(
            "",
          )}${label("Instructions", text("systemPrompt", p.systemPrompt))}${label("Additional store context", text("additionalContext", p.additionalContext))}`,
      )}${panel(`<h2>Preview</h2><div class="ar-preview"><div class="ar-preview-chat"><header>${e(state.name)}</header><p>${e(p.welcomeMessage || "How can I help you?")}</p><p class="muted">Ask about products, delivery or your cart.</p></div></div><p class="muted">Voice, memory and all 12 characters are included in Growth and Scale.</p><h2>Character library</h2><div class="ar-characters">${state.characters.map((c) => `<label class="ar-character"><img src="${e(frame(c))}" alt="" loading="lazy"><span>${e(c.name)}</span><input type="radio" name="characterId" value="${e(c.id || c.avatarId)}" ${(c.id || c.avatarId) === (w.characterId || "anna") ? "checked" : ""} aria-label="${e(c.name)}"></label>`).join("")}</div>`)}</div><button class="primary" type="submit">Save changes</button></form>`;
    const form = main.querySelector("form");
    const previewFrame = main.querySelector(".ar-preview");
    const previewControls = document.createElement("div");
    previewControls.className = "ar-actions";
    previewControls.innerHTML = `${label("Device", '<select data-preview-device><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select>')}${label("View", '<select data-preview-view><option value="chat">Chat</option><option value="consent">Consent</option></select>')}`;
    previewFrame.before(previewControls);
    const consentPreview = document.createElement("div");
    consentPreview.className = "ar-preview-consent";
    consentPreview.hidden = true;
    consentPreview.innerHTML =
      '<p></p><div></div><footer><button type="button" data-consent-accept disabled></button><button type="button" data-consent-decline disabled></button></footer>';
    previewFrame.querySelector(".ar-preview-chat").appendChild(consentPreview);
    const launcher = document.createElement("div");
    launcher.className = "ar-preview-launcher";
    launcher.innerHTML = '<img alt=""><span></span>';
    previewFrame.appendChild(launcher);
    const paletteSlot = document.createElement("div");
    paletteSlot.className = "ar-theme-tools";
    paletteSlot.innerHTML = `<div class="ar-actions">${button("Theme colors", "data-palette")}${button("Check storefront", "data-visibility")}</div><div data-palette-values class="ar-actions"></div><p data-visibility-state role="status"></p>`;
    form.prepend(paletteSlot);
    form.elements.consentDetails
      .closest("label")
      .insertAdjacentHTML(
        "afterend",
        label(
          "Accept button",
          input("consentAccept", w.privacyTexts?.consentAccept || "Allow"),
        ) +
          label(
            "Decline button",
            input(
              "consentDecline",
              w.privacyTexts?.consentDecline || "Not now",
            ),
          ),
      );
    bind("[data-palette]", async () => {
      const palette = await api("theme.palette");
      const values = [
        ...palette.colors.map((x) => ({ ...x, kind: "primaryColor" })),
        ...palette.gradients.map((x) => ({ ...x, kind: "primaryGradient" })),
      ];
      const slot = form.querySelector("[data-palette-values]");
      slot.replaceChildren();
      for (const token of values) {
        const swatch = document.createElement("button");
        swatch.type = "button";
        swatch.className = "ar-swatch";
        swatch.title = token.name;
        swatch.setAttribute("aria-label", token.name);
        swatch.style.background = token.value;
        swatch.onclick = () => {
          form.elements[token.kind].value = token.value;
          if (token.kind === "primaryColor")
            form.elements.primaryGradient.value = "";
          preview();
        };
        slot.appendChild(swatch);
      }
      if (!values.length) slot.textContent = "No theme colors found.";
    });
    bind("[data-visibility]", async () => {
      const result = await api("widget.visibility");
      form.querySelector("[data-visibility-state]").textContent = {
        disabled: "Widget is disabled or disconnected.",
        unverified: "The public page could not be verified.",
        script_present:
          "Widget script found on the public page. Open the storefront to verify display.",
        script_not_found:
          "Widget script not found. Check page caching and the active theme.",
      }[result.status];
    });
    for (const [name, min, max, step] of [
      ["borderRadius", 0, 30, 1],
      ["opacity", 0.5, 1, 0.05],
      ["launcherAvatarHeight", 180, 360, 1],
      ["playbackRate", 0.85, 1.35, 0.05],
      ["typingDelayMs", 40, 220, 10],
    ]) {
      const field = form.elements[name];
      field.min = min;
      field.max = max;
      field.step = step;
    }
    form.querySelectorAll("[name=characterId]").forEach((r) =>
      r.addEventListener("change", () => {
        const profile = state.profiles?.find((p) => p.characterId === r.value);
        if (!profile) return;
        for (const key of [
          "name",
          "welcomeMessage",
          "tone",
          "systemPrompt",
          "additionalContext",
        ])
          form.elements[key].value = profile[key] || "";
        for (const key of ["initiative", "verbosity", "style", "ethics"])
          form.elements[key].value = profile.behavior[key];
        preview();
      }),
    );
    const preview = () => {
      const box = main.querySelector(".ar-preview-chat");
      box.querySelector("header").style.background =
        form.elements.primaryGradient.value || form.elements.primaryColor.value;
      box.style.borderRadius = form.elements.borderRadius.value + "px";
      box.style.background = form.elements.backgroundColor.value;
      box.style.color = form.elements.textColor.value;
      box.style.opacity = form.elements.opacity.value;
      box.querySelector("header").textContent = form.elements.name.value;
      box.querySelector("p").textContent = form.elements.welcomeMessage.value;
      const isConsent =
        previewControls.querySelector("[data-preview-view]").value ===
        "consent";
      previewFrame.dataset.device = previewControls.querySelector(
        "[data-preview-device]",
      ).value;
      box.querySelectorAll(":scope > p").forEach((el) => {
        el.hidden = isConsent;
      });
      consentPreview.hidden = !isConsent;
      consentPreview.querySelector("p").textContent =
        form.elements.consentPrompt.value;
      consentPreview.querySelector("div").textContent =
        form.elements.consentDetails.value;
      consentPreview.querySelector("[data-consent-accept]").textContent =
        form.elements.consentAccept.value;
      consentPreview.querySelector("[data-consent-decline]").textContent =
        form.elements.consentDecline.value;
      const character = state.characters.find(
        (c) => (c.id || c.avatarId) === form.elements.characterId.value,
      );
      launcher.querySelector("img").src = frame(character);
      launcher.querySelector("img").hidden =
        form.elements.minimizedStyle.value === "compact";
      launcher.querySelector("span").textContent = form.elements.name.value;
      launcher.style.background =
        form.elements.primaryGradient.value || form.elements.primaryColor.value;
      launcher.style.flexDirection =
        form.elements.position.value === "bottom-left" ? "row" : "row-reverse";
    };
    form.addEventListener("input", preview);
    previewControls.addEventListener("change", preview);
    preview();
    form.onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        const f = form.elements;
        await save({
          name: f.name.value,
          widget: {
            enabled: f.enabled.checked,
            primaryColor: f.primaryColor.value,
            backgroundColor: f.backgroundColor.value,
            position: f.position.value,
            minimizedStyle: f.minimizedStyle.value,
            showAnimatedAvatar: f.showAnimatedAvatar.checked,
            showAskMeText: f.showAskMeText.checked,
            voiceModeEnabled: f.voiceModeEnabled.checked,
            characterId: f.characterId.value,
            primaryGradient: f.primaryGradient.value,
            textColor: f.textColor.value,
            borderRadius: Number(f.borderRadius.value),
            opacity: Number(f.opacity.value),
            launcherAvatarHeight: Number(f.launcherAvatarHeight.value),
            shadow: f.shadow.checked,
            capabilities: {
              cards: f.cards.checked,
              privacyConsent: f.privacyConsent.checked,
            },
            privacyTexts: {
              consentAccept: f.consentAccept.value,
              consentDecline: f.consentDecline.value,
              consentPrompt: f.consentPrompt.value,
              consentDetails: f.consentDetails.value,
              deniedMessage: f.deniedMessage.value,
            },
            voice: {
              playbackRate: Number(f.playbackRate.value),
              typingDelayMs: Number(f.typingDelayMs.value),
            },
          },
          persona: {
            welcomeMessage: f.welcomeMessage.value,
            tone: f.tone.value,
            systemPrompt: f.systemPrompt.value,
            additionalContext: f.additionalContext.value,
            behavior: {
              initiative: f.initiative.value,
              verbosity: f.verbosity.value,
              style: f.style.value,
              ethics: f.ethics.value,
            },
          },
        });
      });
    };
  }
  function settings() {
    const links = [
      [
        "diagnostics",
        "Readiness & alerts",
        "Store sources, automatic sync and local notification health.",
      ],
      [
        "permissions",
        "Data sources",
        "Control what information your assistant can use.",
      ],
      [
        "memory",
        "Customer memory",
        "Review consented preferences and shopping history.",
      ],
      [
        "recommendations",
        "Recommendations",
        "Approve cross-sell and upsell rules for your products.",
      ],
      [
        "telegram",
        "Operators & Telegram",
        "Connect your support team and receive notifications.",
      ],
      [
        "pricing",
        "Plan & billing",
        "Manage your subscription and AI reply allowance.",
      ],
      [
        "analytics",
        "Product engagement",
        "Product cards, clicks, cart actions and favorites.",
      ],
      [
        "test",
        "Test assistant",
        "Check answers before customers use the widget.",
      ],
    ];
    main.innerHTML =
      title("Settings", "Manage your assistant and store connection.") +
      panel(
        links
          .map(
            ([id, name, description]) =>
              `<div class="ar-row" style="padding:16px 0;border-bottom:1px solid var(--ar-line)"><div><h3>${e(name)}</h3><p class="muted">${e(description)}</p></div><a class="ar-button" href="#${id}">Manage</a></div>`,
          )
          .join(""),
      ) +
      panel(
        `<h2>Store connection</h2><p>${e(ctx.store)}</p>${button("Disconnect store", "data-disconnect")}`,
      );
    bind("[data-disconnect]", async () => {
      if (
        !confirm(
          "Disable the widget and disconnect this store? Existing records remain in your AiRep24 account.",
        )
      )
        return;
      await api("disconnect");
      ctx.connected = false;
      state = null;
      await render();
    });
  }
  async function diagnostics(g) {
    const d = await api("diagnostics");
    if (g !== generation) return;
    const counts = Object.fromEntries(
      (state?.stats?.knowledge || []).map((x) => [
        x.sourceType,
        Number(x._count?._all ?? x.count ?? x._count ?? 0),
      ]),
    );
    const checks = [
      ["Service connection", d.connected ? "Connected" : "Disconnected"],
      ["Public products", String(d.publicProducts)],
      ["Product knowledge", String(counts.product || 0)],
      ["Navigation and forms", String(counts.action_link || 0)],
      [
        "Policies",
        d.privacyPolicy && d.termsPage
          ? "Privacy and terms configured"
          : "Privacy or terms page missing",
      ],
      ["Last sync", d.sync.status || "Not started"],
      ["Failed updates", String(d.sync.failedUpdates || 0)],
      ["Notification transport", d.alerts.transport],
      ["Last notification check", date(d.alerts.lastCheck) || "Not run yet"],
      ["Alerts with exhausted send attempts", String(d.alerts.failed || 0)],
      [
        "Recipient delivery confirmed",
        "Not available from WordPress mail transport",
      ],
      [
        "Next notification check",
        d.alerts.nextCheck ? date(d.alerts.nextCheck * 1000) : "Not scheduled",
      ],
      [
        "WordPress cron",
        d.alerts.cronDisabled ? "Site cron required" : "Traffic-driven cron",
      ],
      ...Object.entries(d.alerts.counts).map(([key, value]) => [
        "Alerts: " + key,
        String(value),
      ]),
    ];
    main.innerHTML =
      title("Readiness & alerts", "") +
      panel(
        `<form data-sync-settings>${check("autoSync", "Automatically sync store changes", d.autoSync)}<button type="submit" class="primary">Save</button></form>`,
      ) +
      rowsTable(
        ["Check", "Status"],
        checks.map(
          ([key, value]) => `<tr><td>${e(key)}</td><td>${e(value)}</td></tr>`,
        ),
      ) +
      `<div class="ar-actions">${ctx.connected ? button("Check knowledge", "data-check-knowledge") : ""}</div><div data-knowledge-audit></div>`;
    bind("[data-check-knowledge]", async () => {
      const { facts: f } = await api("knowledge.audit");
      const rows = [
        ["Product records", f.productTotal],
        ["Products missing variant IDs", f.productsMissingVariantIds],
        ["Products with incomplete options", f.productsWithLowOptionCoverage],
        ["Products without specification fields", f.productsMissingSpecs],
        ["Privacy policy", f.policyPrivacy ? "Available" : "Not found"],
        ["Returns policy", f.policyRefund ? "Available" : "Not found"],
        ["Purchase terms", f.policyTerms ? "Available" : "Not found"],
        ["Delivery policy", f.policyShipping ? "Available" : "Not found"],
      ];
      main.querySelector("[data-knowledge-audit]").innerHTML = rowsTable(
        ["Knowledge check", "Result"],
        rows.map(
          ([key, value]) => `<tr><td>${e(key)}</td><td>${e(value)}</td></tr>`,
        ),
      );
    });
    main.querySelector("form").onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        await api("sync.settings", {
          autoSync: ev.target.elements.autoSync.checked,
        });
        say("Sync setting saved.");
      });
    };
  }
  async function memory() {
    if (gated("customerMemory", "Customer memory")) return;
    const data = await api("memory", { limit: 250 });
    profiles = data.profiles;
    main.innerHTML =
      title(
        "Customer memory",
        "Only preferences saved with the customer’s consent are shown here.",
      ) +
      panel(
        rowsTable(
          ["Visitor", "Preferences", "Last visit", ""],
          profiles.map(
            (p, i) =>
              `<tr><td>${e(p.visitorId.slice(-12))}</td><td>${e(p.memorySummary || JSON.stringify(p.preferences))}</td><td>${e(date(p.lastSeenAt))}</td><td>${button("Review", `data-profile="${i}"`)}</td></tr>`,
          ),
        ),
      ) +
      "<div data-profile-editor></div>";
    bind("[data-profile]", (el) => {
      const p = profiles[Number(el.dataset.profile)],
        slot = main.querySelector("[data-profile-editor]");
      slot.innerHTML = panel(
        `<h2>Shopping preferences</h2><form>${label("Summary", text("summary", p.memorySummary))}${label("Preferences (JSON)", text("preferences", JSON.stringify(p.preferences, null, 2)))}<div class="ar-actions"><button class="primary" type="submit">Save preferences</button>${button("Forget customer", "data-forget")}</div></form>`,
      );
      slot.querySelector("form").onsubmit = (ev) => {
        ev.preventDefault();
        task(ev.submitter, async () => {
          const preferences = JSON.parse(ev.target.elements.preferences.value);
          await api("memory.save", {
            visitorId: p.visitorId,
            summary: ev.target.elements.summary.value,
            preferences,
          });
          await render();
          say("Preferences saved.");
        });
      };
      bind("[data-forget]", async () => {
        if (!confirm("Forget this customer’s saved shopping preferences?"))
          return;
        await api("memory.forget", { visitorId: p.visitorId });
        await render();
        say("Customer memory removed.");
      });
    });
  }
  async function recommendations() {
    if (gated("recommendationRules", "Recommendations")) return;
    const g = generation;
    const [d, j] = await Promise.all([
      api("recommendations"),
      api("recommendations.job"),
    ]);
    if (g !== generation) return;
    rules = d.items;
    let cursor = d.nextCursor;
    const job = j.job;
    const active = job && ["QUEUED", "RUNNING"].includes(job.status);
    main.innerHTML =
      title(
        "Recommendations",
        "Analyze your complete catalog, then review product matching, bundles, cross-sell and upsell before your assistant uses them.",
      ) +
      panel(
        `<div class="ar-actions">${button(job?.status === "PAUSED_BUDGET" ? "Continue analysis (20 batches)" : "Analyze catalog", `data-generate ${active ? "disabled" : ""}`, true)}${button("Create rule", "data-create-rule")}</div><p class="muted">Each analysis authorizes up to 20 AI batches. Large catalogs pause for you to continue. Suggestions stay drafts until approved.</p><p data-job role="status"></p>`,
      ) +
      panel(
        rowsTable(
          ["Rule", "Type", "Status", ""],
          rules.map(
            (r, i) =>
              `<tr><td>${e(r.title)}<p class="muted">${e(r.attributes.customerBenefit || r.attributes.aiReasoning || "")}</p></td><td>${e(r.attributes.ruleType)}</td><td>${e(r.attributes.status)}</td><td><div class="ar-actions">${button("Review", `data-rule="${i}"`)}${r.attributes.status !== "approved" ? button("Approve", `data-rule-status="approved" data-rule-id="${e(r.id)}"`) : button("Reject", `data-rule-status="rejected" data-rule-id="${e(r.id)}"`)}${button("Delete", `data-rule-delete="${e(r.id)}"`)}</div></td></tr>`,
          ),
        ),
      ) +
      `<div class="ar-actions">${button("Load more recommendations", `data-more-rules ${!cursor ? "hidden" : ""}`)}</div><div data-rule-editor></div>`;
    const showJob = (value) => {
      const slot = main.querySelector("[data-job]");
      if (slot)
        slot.textContent = value
          ? `${value.status}: ${value.processedProducts} / ${value.totalProducts} products analyzed; ${value.createdRules} draft rules; ${value.modelCallsReserved} / ${value.modelCallBudget} AI batches${value.error ? " — " + value.error : ""}`
          : "No analysis has been started yet.";
    };
    showJob(job);
    bind("[data-more-rules]", async (el) => {
      const next = await api("recommendations", { cursor, limit: 50 });
      cursor = next.nextCursor;
      el.hidden = !cursor;
      for (const r of next.items) {
        const index = rules.length;
        rules.push(r);
        const row = document.createElement("tr");
        row.innerHTML = `<td>${e(r.title)}<p class="muted">${e(r.attributes.customerBenefit || r.attributes.aiReasoning || "")}</p></td><td>${e(r.attributes.ruleType)}</td><td>${e(r.attributes.status)}</td><td>${button("Review", `data-rule="${index}"`)}</td>`;
        row.querySelector("[data-rule]").onclick = () =>
          task(row.querySelector("button"), () => ruleEditor(r));
        main.querySelector("tbody").appendChild(row);
      }
    });
    bind("[data-generate]", async () => {
      await api("recommendations.generate");
      await render();
    });
    bind("[data-create-rule]", () => ruleEditor());
    bind("[data-rule]", (el) => ruleEditor(rules[Number(el.dataset.rule)]));
    bind("[data-rule-status]", async (el) => {
      await api("recommendations.status", {
        id: el.dataset.ruleId,
        status: el.dataset.ruleStatus,
      });
      await render();
      say("Recommendation " + el.dataset.ruleStatus + ".");
    });
    bind("[data-rule-delete]", async (el) => {
      if (!confirm("Delete this recommendation?")) return;
      await api("recommendations.delete", { id: el.dataset.ruleDelete });
      await render();
      say("Recommendation deleted.");
    });
    if (active)
      timer = setInterval(async () => {
        try {
          const current = await api("recommendations.job");
          if (g !== generation) return;
          showJob(current.job);
          if (!["QUEUED", "RUNNING"].includes(current.job?.status))
            await render();
        } catch (error) {
          say(error.message, true);
        }
      }, 5000);
  }
  async function ruleEditor(rule) {
    const a = rule?.attributes || {},
      targetRefs = (a.targets || []).map(
        (t) => t.externalId || (t.id ? "woo:product:" + t.id : ""),
      ),
      triggerRefs = a.trigger?.productIds || [];
    let products = (
      await api("recommendations.products", {
        externalIds: [...new Set([...triggerRefs, ...targetRefs])].slice(0, 16),
      })
    ).items;
    const selectedTriggers = new Set(
        products
          .filter((p) => triggerRefs.includes(p.externalId))
          .map((p) => p.id),
      ),
      selectedTargets = new Set(
        products
          .filter((p) => targetRefs.includes(p.externalId))
          .map((p) => p.id),
      );
    const slot = main.querySelector("[data-rule-editor]");
    if (!slot) return;
    slot.innerHTML = panel(
      `<h2>${rule ? "Review recommendation" : "Create recommendation"}</h2><form>${label("Rule name", input("title", rule?.title))}${label(
        "Type",
        `<select name="ruleType">${[
          ["cross_sell", "Cross-sell"],
          ["upsell", "Upsell"],
          ["bundle", "Bundle"],
          ["replacement", "Alternative"],
          ["global", "Global recommendation"],
        ]
          .map(
            ([id, name]) =>
              `<option value="${id}" ${a.ruleType === id ? "selected" : ""}>${name}</option>`,
          )
          .join("")}</select>`,
      )}${label("Applies to", `<select name="triggerScope">${["product", "category", "intent", "global"].map((s) => `<option ${s === (a.triggerScope || "product") ? "selected" : ""}>${s}</option>`).join("")}</select>`)}${label("Category or collection", input("triggerCategory", a.trigger?.category))}${label("When to recommend", text("triggerLabel", a.trigger?.label))}${label("Find products", input("productSearch"))}${button("Search products", "data-search-products")}<p class="muted">Search the full catalog by name. Up to 80 matches are shown; selected products stay visible.</p>${label("Trigger products (up to 8)", '<select name="triggerIds" multiple size="5"></select>')}${label("Recommended products (up to 8)", '<select name="targetIds" multiple size="6" required></select>')}${label("Customer benefit", text("benefit", a.customerBenefit))}${label("Compatibility and merchandising notes", text("compatibilityNotes", a.compatibilityNotes || a.aiReasoning))}${label("Status", `<select name="status">${["draft", "approved", "rejected"].map((s) => `<option ${s === a.status ? "selected" : ""}>${s}</option>`).join("")}</select>`)}<button class="primary" type="submit">Save rule</button></form>`,
    );
    const form = slot.querySelector("form"),
      fill = () => {
        for (const [name, selected] of [
          ["triggerIds", selectedTriggers],
          ["targetIds", selectedTargets],
        ])
          form.elements[name].innerHTML = products
            .map(
              (p) =>
                `<option value="${e(p.id)}" ${selected.has(p.id) ? "selected" : ""}>${e(p.title)}</option>`,
            )
            .join("");
      };
    fill();
    bind("[data-search-products]", async () => {
      for (const [name, selected] of [
        ["triggerIds", selectedTriggers],
        ["targetIds", selectedTargets],
      ]) {
        selected.clear();
        Array.from(form.elements[name].selectedOptions).forEach((o) =>
          selected.add(o.value),
        );
      }
      const keep = products.filter(
        (p) => selectedTriggers.has(p.id) || selectedTargets.has(p.id),
      );
      const d = await api("recommendations.products", {
        q: form.elements.productSearch.value,
        externalIds: keep.map((p) => p.externalId),
      });
      products = [
        ...new Map([...keep, ...d.items].map((p) => [p.id, p])).values(),
      ];
      fill();
    });
    form.onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        const f = form.elements;
        await api("recommendations.save", {
          ...(rule ? { id: rule.id } : {}),
          title: f.title.value,
          ruleType: f.ruleType.value,
          triggerScope: f.triggerScope.value,
          triggerIds: Array.from(f.triggerIds.selectedOptions).map(
            (o) => o.value,
          ),
          triggerCategory: f.triggerCategory.value,
          triggerLabel: f.triggerLabel.value,
          targetIds: Array.from(f.targetIds.selectedOptions).map(
            (o) => o.value,
          ),
          benefit: f.benefit.value,
          compatibilityNotes: f.compatibilityNotes.value,
          status: f.status.value,
        });
        await render();
        say("Recommendation saved.");
      });
    };
    slot.scrollIntoView({ block: "nearest" });
  }
  function telegram() {
    main.innerHTML =
      title(
        "Operators & Telegram",
        "Join conversations in your store admin or connect your own Telegram bot.",
      ) +
      panel(
        `<h2>Store operators</h2><p>WordPress administrators and shop managers with the manage_woocommerce capability can use Conversations to reply and return a chat to the assistant.</p><a class="ar-button" href="#conversations">Open conversations</a>`,
      ) +
      panel(
        `<h2>Notification bot</h2><p>Use the AiRep24 shared bot or connect your own bot from BotFather. Changing the bot disconnects its current operators; connect them again using the new link.</p><p>Current: ${e(state.telegram.mode === "private" ? "Your own bot" : "AiRep24 shared bot")} ${e(state.telegram.username ? "@" + state.telegram.username : "")} (${e(state.telegram.state)})</p>${state.plan.telegramOperators ? `<form id="telegram-bot">${label("Bot", `<select name="mode"><option value="shared">AiRep24 shared bot</option><option value="private" ${state.telegram.mode === "private" ? "selected" : ""}>My own bot</option></select>`)}${label("BotFather token", input("token", "", "password"))}<p class="muted">The token is stored only on the AiRep24 server and is never shown in the storefront. Leave blank to keep the current private token.</p><button class="primary" type="submit">Save notification bot</button>${button("Check connection", "data-bot-status")}</form>` : '<a href="#pricing">View plans</a>'}`,
      ) +
      panel(
        `<h2>Telegram operators</h2><p>${state.plan.telegramOperators ? `Your plan supports ${state.plan.telegramOperators} Telegram operator${state.plan.telegramOperators > 1 ? "s" : ""}.` : "Telegram is included in Growth and Scale."}</p><p>${e(state.telegram.operators.length)} connected.</p>${state.telegram.operators.map((id, index) => `<div class="ar-row"><span>Operator ${index + 1}</span>${button("Disconnect", `data-remove-operator="${index}"`)}</div>`).join("")}${state.plan.telegramOperators ? button("Connect Telegram operator", "data-pair", true) : ""}<div data-pairing></div>`,
      );
    const form = main.querySelector("#telegram-bot");
    if (form) {
      form.elements.token.autocomplete = "off";
      form.onsubmit = (ev) => {
        ev.preventDefault();
        task(ev.submitter, async () => {
          if (
            state.telegram.operators.length &&
            !confirm(
              "Changing the notification bot disconnects current Telegram operators. Continue?",
            )
          )
            return;
          const result = await api("telegram.bot", {
            mode: form.elements.mode.value,
            ...(form.elements.token.value
              ? { token: form.elements.token.value }
              : {}),
          });
          form.elements.token.value = "";
          await bootstrap();
          await render();
          say(
            result.state === "active"
              ? "Notification bot connected. Connect your operators below."
              : "Connection is pending. Check the connection and retry.",
          );
        });
      };
    }
    bind("[data-bot-status]", async () => {
      const status = await api("telegram.botStatus");
      await bootstrap();
      await render();
      say(
        status.state === "active"
          ? "Telegram connection is active."
          : "Telegram connection needs attention. Save the bot again to retry.",
      );
    });
    bind("[data-remove-operator]", async (el) => {
      const chatIds = state.telegram.operators.filter(
        (_, i) => i !== Number(el.dataset.removeOperator),
      );
      await api("telegram.save", { chatIds });
      await bootstrap();
      await render();
      say("Operator disconnected.");
    });
    bind("[data-pair]", async () => {
      const result = await api("telegram.pair");
      const url = result.startUrl;
      const slot = main.querySelector("[data-pairing]");
      if (url && /^https:\/\/t\.me\//.test(url))
        slot.innerHTML = `<p><a class="ar-button" href="${e(url)}" target="_blank" rel="noopener">Open Telegram to connect</a></p><p>After connecting, reload this screen to see your operators.</p>`;
      else
        throw Error(
          "Telegram link is unavailable. Check your notification bot connection.",
        );
    });
  }
  function pricing() {
    const b = state.billing || {};
    const billingNote =
      state.billingProvider === "stripe"
        ? "Subscriptions are processed securely by Stripe. Promotion codes can be entered at checkout."
        : "Subscriptions are processed by WooCommerce Marketplace.";
    main.innerHTML =
      title(
        "Plan & billing",
        "The same plans and AI reply allowances as AiRep24 for Shopify.",
      ) +
      panel(
        `<div class="ar-row"><div><h2>${e(state.plan.name)}</h2><p>${e(b.credits ?? 0)} replies remaining. ${e(b.status || "FREE")}.</p></div>${button("Refresh billing", "data-refresh-billing")}</div>`,
      ) +
      `<div class="ar-actions"><label>Billing period<select name="billing-period"><option value="month">Monthly</option><option value="year">Yearly (two months free)</option></select></label></div><div class="ar-plans">${state.plans.map((p) => panel(`<h2>${e(p.name)}</h2><strong data-price="${e(p.id)}">$${e(p.price)}<small>/month</small></strong><ul><li>${e(p.monthlyCredits)} AI replies / month</li><li>${e(p.chatHistoryDays)} days of chat history</li><li>${p.customerMemory ? "Customer memory and wishlist" : "1 animated character"}</li>${p.voice ? "<li>Voice conversations</li><li>Cross-sell & upsell rules</li>" : ""}${p.telegramOperators ? `<li>${e(p.telegramOperators)} Telegram operator${p.telegramOperators > 1 ? "s" : ""}</li>` : ""}</ul>${button("Choose " + p.name, `data-plan="${e(p.id)}" ${!state.billingReady ? "disabled" : ""}`, true)}`)).join("")}</div><p class="muted">USD. ${e(billingNote)} The 14-day Growth trial includes 100 replies.</p>${!state.billingReady ? panel("<p>Paid checkout is not configured yet. Your existing trial is unchanged.</p>") : panel(button("Cancel renewal", "data-cancel-billing"))}`;
    main.querySelector("[name=billing-period]").onchange = (ev) => {
      state.plans.forEach((p) => {
        main.querySelector(`[data-price="${p.id}"]`).innerHTML =
          `$${ev.target.value === "year" ? p.price * 10 : p.price}<small>/${e(ev.target.value)}</small>`;
      });
    };
    bind("[data-plan]", async (el) => {
      const result = await api("billing.checkout", {
        plan: el.dataset.plan,
        interval: main.querySelector("[name=billing-period]").value,
      });
      const u = new URL(result.confirmationUrl);
      if (
        ![
          "woocommerce.com",
          "sandbox.woocommerce.com",
          "checkout.stripe.com",
          "billing.stripe.com",
        ].includes(u.hostname) ||
        u.protocol !== "https:" ||
        u.username ||
        u.password
      )
        throw Error("Invalid billing confirmation URL.");
      location.href = u.href;
    });
    bind("[data-refresh-billing]", async () => {
      await api("billing.refresh");
      await bootstrap();
      await render();
      say("Billing refreshed.");
    });
    bind("[data-cancel-billing]", async () => {
      if (
        !confirm(
          "Cancel renewal? You keep your plan until the prepaid period ends.",
        )
      )
        return;
      await api("billing.cancel");
      await bootstrap();
      await render();
      say("Renewal canceled.");
    });
  }
  async function analytics() {
    const d = await api("analytics", { days: 30 });
    const names = {
      product_cards_shown: "Product cards shown",
      product_card_open: "Product opens",
      product_card_add_to_cart: "Adds to cart",
      product_card_add_to_cart_failed: "Cart actions declined",
      product_card_wishlist: "Saved favorites",
    };
    main.innerHTML =
      title(
        "Product engagement",
        `Storefront activity during the last ${d.days} days. Operator tests are excluded.`,
      ) +
      panel(
        `<div class="ar-metrics">${Object.entries(d.totals)
          .map(
            ([k, v]) =>
              `<div class="ar-metric"><strong>${e(v)}</strong><span>${e(names[k] || k)}</span></div>`,
          )
          .join("")}</div>`,
      ) +
      panel(
        rowsTable(
          ["Day", "Activity", "Count"],
          d.series.map(
            (x) =>
              `<tr><td>${e(x.day)}</td><td>${e(names[x.event_type] || x.event_type)}</td><td>${e(x.value)}</td></tr>`,
          ),
        ),
      );
  }
  function test() {
    main.innerHTML =
      title(
        "Test your assistant",
        "Ask a store question using the same knowledge and Core runtime as your storefront.",
      ) +
      panel(
        `<p class="muted">Tests use your AI reply allowance. Test questions do not write customer memory.</p><form>${label("Question", text("message"))}<button class="primary" type="submit">Ask assistant</button></form><div data-answer class="ar-message" hidden></div>`,
      );
    main.querySelector("form").onsubmit = (ev) => {
      ev.preventDefault();
      task(ev.submitter, async () => {
        const d = await api("test", {
          message: ev.target.elements.message.value,
        });
        let answer = "",
          used = [],
          suggestions = [];
        for (const block of (d.stream || "").split("\n\n")) {
          const line = block.split("\n").find((x) => x.startsWith("data:"));
          if (!line) continue;
          try {
            const x = JSON.parse(line.slice(5));
            if (block.includes("event: knowledge"))
              used = Array.isArray(x.used) ? x.used : [];
            if (block.includes("event: suggestion")) suggestions.push(x);
            if (block.includes("event: message_done"))
              answer = x.text || answer;
            else if (block.includes("event: error"))
              throw Error(x.error || "Assistant request failed.");
          } catch (err) {
            if (err instanceof SyntaxError) continue;
            throw err;
          }
        }
        const slot = main.querySelector("[data-answer]");
        slot.hidden = false;
        slot.textContent =
          answer ||
          "No answer received. Check your available replies and retry.";
        if (answer) {
          const info = document.createElement("div");
          info.innerHTML = `<p>${used.length ? "Answered with store knowledge" : "No supporting source returned"}</p>${used.length ? `<details><summary>Sources checked</summary><ul>${used.map((x) => `<li><a href="#knowledge">${e(x.title || x.sourceType || "Store knowledge")}</a></li>`).join("")}</ul></details>` : ""}${suggestions.length ? `<p>${suggestions.length} suggestions returned</p>` : ""}`;
          slot.appendChild(info);
        }
      });
    };
  }
  window.addEventListener("hashchange", () => render());
  render();
})();
