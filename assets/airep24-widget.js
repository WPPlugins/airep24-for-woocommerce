document.addEventListener(
  "DOMContentLoaded",
  function () {
    (function () {
      const i18n = window.AiRep24I18n || {
        locale: "en",
        t: (key, vars) =>
          (
            ({
              askMe: "Ask me",
              online: "Online",
              typeMessage: "Type a message...",
              voice: "Voice",
              off: "Off",
              unavailable: "I am having trouble checking data right now.",
            })[key] || key
          ).replace("{name}", vars?.name || ""),
      };
      const t = i18n.t;
      const {
        SHOP_DOMAIN,
        SHOP_CURRENCY,
        SHOPIFY_CUSTOMER_ID,
        SHOPIFY_COLLECTIONS_URL,
        SHOPIFY_PAGE_CONTEXT,
      } = window.AiRep24StorefrontContext;
      const context = window.AiRep24StorefrontContext;
      const CONFIG_API_BASE = "https://web.airep24.com";
      const endpoints = context.endpoints;
      const CONFIG_URL = endpoints.config,
        CHAT_URL = endpoints.chat,
        STATUS_URL = endpoints.status,
        HISTORY_URL = endpoints.history;
      const FORGET_URL = endpoints.forget,
        MEMORY_URL = endpoints.memory,
        ALERTS_URL = endpoints.alerts,
        ANALYTICS_URL = endpoints.analytics;
      const ASSETS_BASE = `${CONFIG_API_BASE}/anna-assets`;
      let csrf = "";
      // Scoped transport adapter; never changes window.fetch or another plugin's requests.
      const fetch = async (url, options = {}) => {
        const headers = new Headers(options.headers || {});
        if (context.restNonce) headers.set("X-WP-Nonce", context.restNonce);
        if (csrf) headers.set("X-AiRep24-CSRF", csrf);
        return window.fetch(url, {
          ...options,
          headers,
          credentials: "same-origin",
          cache: "no-store",
        });
      };
      const withQuery = (url, values) => {
        const u = new URL(url);
        Object.entries(values).forEach(([k, v]) => u.searchParams.set(k, v));
        return u.href;
      };
      const STORAGE_NS = "airep24:";
      const STORAGE = {
        memoryVersion: `${STORAGE_NS}memory_version`,
        consent: `${STORAGE_NS}consent`,
        orderHistoryConsent: `${STORAGE_NS}order_history_consent`,
        incognito: `${STORAGE_NS}incognito`,
        preferences: `${STORAGE_NS}preferences`,
        viewedProducts: `${STORAGE_NS}viewed_products`,
        recentOrdersRef: `${STORAGE_NS}recent_orders_ref`,
        wishlist: `${STORAGE_NS}wishlist_${SHOP_DOMAIN}`,
        recentActions: `${STORAGE_NS}recent_actions_${SHOP_DOMAIN}`,
        visitorId: `${STORAGE_NS}visitor_${SHOP_DOMAIN}`,
        sessionId: `${STORAGE_NS}chat_session_${SHOP_DOMAIN}`,
        personaSignature: `${STORAGE_NS}persona_signature_${SHOP_DOMAIN}`,
        chatOpen: `${STORAGE_NS}chat_open_${SHOP_DOMAIN}`,
        minimized: `${STORAGE_NS}anna_minimized_${SHOP_DOMAIN}`,
        localHistory: `${STORAGE_NS}anna_local_history_${SHOP_DOMAIN}`,
        voiceOutput: `${STORAGE_NS}voice_output_${SHOP_DOMAIN}`,
        voiceMode: `${STORAGE_NS}voice_mode_${SHOP_DOMAIN}`,
        avatarCollapsed: `${STORAGE_NS}avatar_collapsed_${SHOP_DOMAIN}`,
      };
      const defaultCapabilities = {
        cards: true,
        wishlist: false,
        privacyConsent: true,
        incognito: true,
        forgetMe: true,
        whatIKnow: true,
      };
      const defaultPrivacyTexts = {
        consentPrompt:
          "Can I remember your sizes and preferences in this browser?",
        consentDetails:
          "I can remember your preferences for better recommendations. You can forget everything anytime.",
        consentAccept: "Allow",
        consentDecline: "No thanks",
        orderHistoryPrompt: "Use my past orders",
        orderHistoryDetails:
          "If you are logged in, I can use your previous orders to recommend better products.",
        deniedMessage: "No problem. I will not remember anything.",
      };
      const defaultAnimations = {
        idle: { frames: ["mus1.svg", "mus2.svg", "mus4.svg"], speed: 800 },
        idle_open: { frames: ["mus10.svg"], speed: 0 },
        thinking: { frames: ["mus5.svg", "mus6.svg", "mus7.svg"], speed: 150 },
        talking: { frames: ["mus8.svg", "mus9.svg"], speed: 2500 },
        compact: { frames: ["mus10.svg"], speed: 0 },
        launcher: { frames: ["mus10.svg"], speed: 0 },
      };
      let visitorId = localStorage.getItem(STORAGE.visitorId);
      if (!visitorId) {
        visitorId = `visitor_${SHOP_DOMAIN}_${Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem(STORAGE.visitorId, visitorId);
      }
      let sessionId = localStorage.getItem(STORAGE.sessionId);
      if (!sessionId) {
        sessionId = `shop_${SHOP_DOMAIN}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(STORAGE.sessionId, sessionId);
      }
      [
        "mus1.svg",
        "mus2.svg",
        "mus3.svg",
        "mus4.svg",
        "mus5.svg",
        "mus6.svg",
        "mus7.svg",
        "mus8.svg",
        "mus9.svg",
        "mus10.svg",
        "logo.png",
      ].forEach((file) => {
        const img = new Image();
        img.src = `${ASSETS_BASE}/${file}`;
      });
      function safeJsonParse(value, fallback) {
        try {
          return value ? JSON.parse(value) : fallback;
        } catch (_e) {
          return fallback;
        }
      }
      function frameUrl(frame) {
        if (!frame) return `${ASSETS_BASE}/mus10.svg`;
        if (/^https?:\/\//i.test(frame)) return frame;
        if (frame.startsWith("/")) return `${CONFIG_API_BASE}${frame}`;
        return `${ASSETS_BASE}/${frame}`;
      }
      function normalizeAnimations(raw) {
        const merged = {};
        Object.keys(defaultAnimations).forEach((key) => {
          const incoming = raw[key] || {};
          const base = defaultAnimations[key];
          merged[key] = {
            frames:
              Array.isArray(incoming.frames) && incoming.frames.length
                ? incoming.frames
                : base.frames,
            speed: Number.isFinite(incoming.speed)
              ? incoming.speed
              : base.speed,
          };
        });
        if (
          !Array.isArray(raw.launcher?.frames) ||
          !raw.launcher.frames.length
        ) {
          merged.launcher = {
            ...merged.idle_open,
            frames: [...merged.idle_open.frames],
          };
        }
        return merged;
      }
      function parseColorToken(token) {
        const value = String(token || "").trim();
        if (!value) return null;
        const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
        if (hex) {
          let raw = hex[1];
          if (raw.length === 3)
            raw = raw
              .split("")
              .map((char) => char + char)
              .join("");
          return {
            r: parseInt(raw.slice(0, 2), 16),
            g: parseInt(raw.slice(2, 4), 16),
            b: parseInt(raw.slice(4, 6), 16),
          };
        }
        const rgb = value.match(/rgba?\(([^)]+)\)/i);
        if (rgb) {
          const parts = rgb[1]
            .split(/[\s,/]+/)
            .filter(Boolean)
            .map((part) => Number.parseFloat(part));
          if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
            return { r: parts[0], g: parts[1], b: parts[2] };
          }
        }
        return null;
      }
      function extractRepresentativeColor(value) {
        const text = String(value || "");
        const matches = text.match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)/gi) || [];
        const colors = matches.map(parseColorToken).filter(Boolean);
        if (!colors.length) return parseColorToken(text);
        const total = colors.reduce(
          (acc, color) => ({
            r: acc.r + color.r,
            g: acc.g + color.g,
            b: acc.b + color.b,
          }),
          { r: 0, g: 0, b: 0 },
        );
        return {
          r: total.r / colors.length,
          g: total.g / colors.length,
          b: total.b / colors.length,
        };
      }
      function relativeLuminance(color) {
        const channel = (value) => {
          const normalized = Math.max(0, Math.min(255, value)) / 255;
          return normalized <= 0.03928
            ? normalized / 12.92
            : Math.pow((normalized + 0.055) / 1.055, 2.4);
        };
        return (
          0.2126 * channel(color.r) +
          0.7152 * channel(color.g) +
          0.0722 * channel(color.b)
        );
      }
      function contrastRatio(first, second) {
        const lighter = Math.max(
          relativeLuminance(first),
          relativeLuminance(second),
        );
        const darker = Math.min(
          relativeLuminance(first),
          relativeLuminance(second),
        );
        return (lighter + 0.05) / (darker + 0.05);
      }
      function contrastTextFor(
        background,
        dark = "#0f172a",
        light = "#ffffff",
      ) {
        const color = extractRepresentativeColor(background);
        if (!color) return light;
        const darkColor = parseColorToken(dark);
        const lightColor = parseColorToken(light);
        if (!darkColor || !lightColor)
          return relativeLuminance(color) > 0.56 ? dark : light;
        return contrastRatio(color, darkColor) >=
          contrastRatio(color, lightColor)
          ? dark
          : light;
      }
      function rgbString(color, fallback = "#9333ea") {
        if (!color) return fallback;
        return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
      }
      function applyThemeColors(container, config) {
        const primary = config.primaryColor || "#9333ea";
        const primarySurface = config.primaryGradient || primary;
        const background = config.backgroundColor || "rgba(20, 20, 30, 0.85)";
        const requestedText = parseColorToken(config.textColor),
          backgroundColor = extractRepresentativeColor(background);
        const bgText =
          requestedText &&
          backgroundColor &&
          contrastRatio(backgroundColor, requestedText) >= 4.5
            ? config.textColor
            : contrastTextFor(background);
        const surface =
          bgText === "#ffffff"
            ? "rgba(255, 255, 255, 0.95)"
            : "rgba(15, 23, 42, 0.9)";
        const primarySolid = rgbString(
          extractRepresentativeColor(primarySurface) ||
            extractRepresentativeColor(primary),
        );
        container.style.setProperty("--anna-primary", primary);
        container.style.setProperty("--anna-primary-solid", primarySolid);
        container.style.setProperty("--anna-primary-surface", primarySurface);
        container.style.setProperty("--anna-bg", background);
        container.style.setProperty(
          "--anna-bg-solid",
          rgbString(extractRepresentativeColor(background), "#ffffff"),
        );
        container.style.setProperty(
          "--anna-primary-text",
          contrastTextFor(primarySurface),
        );
        container.style.setProperty("--anna-bg-text", bgText);
        container.style.setProperty("--anna-surface", surface);
        container.style.setProperty(
          "--anna-surface-text",
          contrastTextFor(surface),
        );
        container.style.setProperty("--anna-action-bg", primarySolid);
        container.style.setProperty(
          "--anna-action-text",
          contrastTextFor(primarySolid),
        );
      }
      fetch(CONFIG_URL)
        .then((res) => res.json())
        .then((data) => {
          if (data?.identity) {
            visitorId = data.identity.visitorId;
            sessionId = data.identity.sessionId;
            csrf = data.csrf;
            localStorage.setItem(STORAGE.visitorId, visitorId);
            localStorage.setItem(STORAGE.sessionId, sessionId);
          }
          if (data && data.enabled) initWidget(data);
        })
        .catch(console.error);
      /* Lucide Icons v1.70.0 - ISC License
       * Copyright (c) 2026 Lucide Icons and Contributors
       * Permission to use, copy, modify, and/or distribute this software for any
       * purpose with or without fee is hereby granted, provided that the above
       * copyright notice and this permission notice appear in all copies.
       * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
       * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
       * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
       * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
       * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
       * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
       * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
       *
       * Arrow/chevron icons derived from Feather - MIT License
       * Copyright (c) 2013-present Cole Bemis
       * Permission is hereby granted, free of charge, to any person obtaining a copy
       * of this software and associated documentation files (the "Software"), to deal
       * in the Software without restriction, including without limitation the rights
       * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
       * copies of the Software, and to permit persons to whom the Software is
       * furnished to do so, subject to the following conditions:
       * The above copyright notice and this permission notice shall be included in all
       * copies or substantial portions of the Software.
       * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
       * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
       * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
       * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
       * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
       * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
       * SOFTWARE.
       */
      function productIcon(name) {
        const shapes = {
          cart: '<path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"/><path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"/><circle cx="18" cy="20" r="2"/><circle cx="8" cy="20" r="2"/>',
          open: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
          heart:
            '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>',
          bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
          previous: '<path d="m15 18-6-6 6-6"/>',
          next: '<path d="m9 18 6-6-6-6"/>',
          loading: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
        };
        return `<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[name] || shapes.cart}</svg>`;
      }
      function productButtonState(button, label, busy = false) {
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-busy", String(busy));
        button.title = label;
        button.classList.toggle("is-loading", busy);
        button.innerHTML = productIcon(busy ? "loading" : "cart");
      }

      function initWidget(data) {
        const config = data.config || {};
        if (data.voiceEndpoints?.synthesize)
          data.voiceEndpoints.synthesize = endpoints.voice;
        const char = data.character || {};
        const capabilities = {
          ...defaultCapabilities,
          ...(data.capabilities || {}),
        };
        const wishlistEnabled = capabilities.wishlist === true;
        const privacyTexts = {
          ...defaultPrivacyTexts,
          ...(data.privacyTexts || {}),
        };
        const animations = normalizeAnimations(char.animations || {});
        // Apply the appearance controls stored by the native Woo editor.

        const showAnimatedAvatar = config.showAnimatedAvatar !== false;
        const minimizedStyle =
          config.minimizedStyle === "avatar" ? "avatar" : "compact";
        const showAskMeText = config.showAskMeText === true;
        const launcherAvatarHeight = Math.max(
          180,
          Math.min(360, Number(config.launcherAvatarHeight) || 291),
        );
        const root = document.getElementById("airep24-root");
        const displayName = char.name || "Anna";
        const bubbleLabel = char.bubbleLabel || "Expert Online";
        const welcomeMessage =
          char.welcomeMessages?.[i18n.locale] ||
          (i18n.locale === "en" && char.welcomeMessage) ||
          t("welcome", { name: displayName });
        const presets =
          Array.isArray(char.presets) && char.presets.length
            ? char.presets
            : [];
        const personaSignature = [
          char.avatarId || char.id || "",
          displayName,
          welcomeMessage,
          (animations.idle.frames || [])[0] || "",
        ].join("|");
        if (
          localStorage.getItem(STORAGE.personaSignature) !== personaSignature
        ) {
          sessionId = data.identity.sessionId;
          localStorage.setItem(STORAGE.sessionId, sessionId);
          localStorage.setItem(STORAGE.personaSignature, personaSignature);
          localStorage.removeItem(STORAGE.localHistory);
        }
        const container = document.createElement("div");
        container.className = "anna-widget-container";
        container.classList.toggle(
          "is-left",
          config.position === "bottom-left",
        );
        container.style.setProperty(
          "--anna-launcher-avatar-height",
          `${launcherAvatarHeight}px`,
        );
        applyThemeColors(container, config);
        document.body.appendChild(container);
        container.style.setProperty(
          "--anna-radius",
          `${Math.max(0, Math.min(30, Number(config.borderRadius ?? 18)))}px`,
        );
        container.style.setProperty(
          "--anna-shadow",
          config.shadow === false ? "none" : "0 16px 50px rgba(0,0,0,.18)",
        );

        container.innerHTML = `
      <button id="anna-launcher" type="button" aria-label="${escapeHtml(t("openChat", { name: displayName }))}" aria-expanded="false" aria-controls="anna-window">
        <img src="${frameUrl(animations.idle.frames[0])}" id="anna-mascot" alt="${escapeHtml(displayName)}">
        <canvas id="anna-mascot-gl" aria-hidden="true"></canvas>
      </button>
      <div id="anna-bubble">
        <div class="online-dot"></div>
        <span id="anna-bubble-text" style="font-size: 11px; font-weight: 800; color: #334155;">${escapeHtml(bubbleLabel)}</span>
        <button id="anna-minimize-btn" type="button" aria-label="${escapeHtml(t("hideAvatar", { name: displayName }))}" title="${escapeHtml(t("hideAvatar", { name: displayName }))}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 13l5 5 5-5M7 6l5 5 5-5"/></svg>
        </button>
      </div>
      <button id="anna-compact" type="button" aria-label="${escapeHtml(t("openChat", { name: displayName }))}" title="${escapeHtml(t("openChat", { name: displayName }))}">
        ${showAskMeText ? `<span class="anna-compact-label">${escapeHtml(t("askMe"))}</span>` : ""}
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-1.9 5.4A8.5 8.5 0 1 1 16.6 3.4 8.38 8.38 0 0 1 21 11.5Z"></path><path d="M8 10h.01"></path><path d="M12 10h.01"></path><path d="M16 10h.01"></path></svg>
        <div class="online-dot" style="position: absolute; top: 0; right: 0; border: 2px solid #14141e;"></div>
      </button>
      <div id="anna-window" role="dialog" aria-modal="false" aria-label="${escapeHtml(t("chatWith", { name: displayName }))}" aria-hidden="true">
        <div id="anna-header">
          <div class="anna-header-info">
            <div class="anna-header-text">
              <h3>${escapeHtml(displayName)}</h3>
              <div class="anna-header-status"><span class="online-dot"></span><span>${escapeHtml(t("online"))}</span></div>
            </div>
          </div>
          <div class="anna-header-actions">
            <button id="anna-voice-toggle" type="button" hidden aria-pressed="false" aria-label="${escapeHtml(t("voice"))}">
              <span aria-hidden="true">🔊</span>
              <span class="anna-voice-switch" aria-hidden="true"></span>
              <span>${escapeHtml(t("voice"))}</span>
            </button>
            <button id="anna-close" type="button" aria-label="${escapeHtml(t("closeChat"))}">✕</button>
          </div>
        </div>
        <div id="anna-messages" role="log" aria-live="polite" aria-relevant="additions text"></div>
        <div id="anna-presets" style="padding: 10px 20px; display: flex; flex-wrap: wrap; gap: 8px;"></div>
        <div id="anna-input-area">
          <input type="text" id="anna-input" aria-label="${escapeHtml(t("typeMessage"))}" placeholder="${escapeHtml(t("typeMessage"))}">
          <button id="anna-voice-input" type="button" hidden aria-label="${escapeHtml(t("speak"))}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><path d="M12 19v3"></path></svg>
          </button>
          <button id="anna-send" aria-label="${escapeHtml(t("send"))}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
          </button>
        </div>
      </div>
    `;
        const launcher = document.getElementById("anna-launcher");
        const mascot = document.getElementById("anna-mascot");
        const mascotGlCanvas = document.getElementById("anna-mascot-gl");
        const compactImg = document.querySelector("#anna-compact img");
        const win = document.getElementById("anna-window");
        const msgContainer = document.getElementById("anna-messages");
        const input = document.getElementById("anna-input");
        const sendBtn = document.getElementById("anna-send");
        const voiceInputBtn = document.getElementById("anna-voice-input");
        const voiceToggleBtn = document.getElementById("anna-voice-toggle");
        const closeBtn = document.getElementById("anna-close");
        const bubble = document.getElementById("anna-bubble");
        const presetContainer = document.getElementById("anna-presets");
        const minimizeBtn = document.getElementById("anna-minimize-btn");
        const compactLauncher = document.getElementById("anna-compact");
        const toolbar = null;
        msgContainer.addEventListener("click", (event) => {
          const link =
            event.target.closest && event.target.closest("a[data-airep24-nav]");
          if (!link) return;
          event.preventDefault();
          navigateWithChat(link.getAttribute("href"));
        });
        const voiceSettings = {
          enabled: false,
          playbackRate: 1.2,
          typingDelayMs: 100,
          ...(data.voice || {}),
        };
        const voiceEndpoints = data.voiceEndpoints || {};
        const voiceModeEnabled =
          voiceSettings.enabled === true && Boolean(voiceEndpoints.synthesize);
        const savedAudioEnabled = localStorage.getItem(STORAGE.voiceOutput);
        const savedVoiceMode = localStorage.getItem(STORAGE.voiceMode);
        let voiceMode =
          savedVoiceMode === "off" || savedAudioEnabled === "0"
            ? "off"
            : "voice";
        let audioEnabled = voiceMode === "voice";
        function setVoiceMode(nextMode) {
          voiceMode = nextMode === "off" ? "off" : "voice";
          audioEnabled = voiceMode === "voice";
          localStorage.setItem(STORAGE.voiceMode, voiceMode);
          localStorage.setItem(STORAGE.voiceOutput, audioEnabled ? "1" : "0");
          if (audioEnabled) unlockAudioPlayback();
          else {
            stopLiveVoice();
            stopAssistantAudio();
          }
          updateVoiceControls();
        }
        function nextVoiceMode() {
          return voiceMode === "off" ? "voice" : "off";
        }
        let activeAudio = null;
        let audioUnlocked = false;
        let speechQueue = [];
        let speechQueueRunning = false;
        let mediaStream = null;
        let mediaRecorder = null;
        let audioChunks = [];
        let audioContext = null;
        let silenceTimer = null;
        let maxRecordTimer = null;
        let isListening = false;
        let isTranscribing = false;
        let isPreparingMic = false;
        let liveSocket = null;
        let liveStream = null;
        let liveInputContext = null;
        let liveSource = null;
        let liveProcessor = null;
        let liveSilenceTimer = null;
        let liveMaxTimer = null;
        let liveStartedAt = 0;
        let liveQuietSince = 0;
        let liveHeardSpeech = false;
        let liveContinuousActive = false;
        let liveAwaitingResponse = false;
        let liveAcceptingInput = false;
        let liveOutputContext = null;
        let liveOutputTime = 0;
        let liveAssistantDiv = null;
        let liveAssistantText = "";
        let liveTranscriptRendered = false;
        const TECHNICAL_MESSAGES = new Set([
          "A human operator is now handling this chat.",
        ]);
        function isTechnicalMessage(content) {
          return TECHNICAL_MESSAGES.has(String(content || "").trim());
        }
        function splitStructuredAssistantPayload(value) {
          const text = typeof value === "string" ? value : "";
          const knownKeys = ["suggestions", "commands", "memory_update"];
          let marker = -1;
          for (let index = 0; index < text.length; index += 1) {
            if (text[index] !== "{") continue;
            const tail = text.slice(index);
            const keyMatch = tail.match(/^\{\s*"([a-z_]*)/i);
            if (!keyMatch) continue;
            const partialKey = (keyMatch[1] || "").toLowerCase();
            if (knownKeys.some((key) => key.startsWith(partialKey))) {
              marker = index;
              break;
            }
          }
          if (marker < 0) {
            return { text, suggestions: [], commands: [], memoryUpdate: null };
          }
          const visibleText = text
            .slice(0, marker)
            .replace(/```(?:json)?\s*$/i, "")
            .trim();
          const jsonText = text
            .slice(marker)
            .replace(/```\s*$/i, "")
            .trim();
          try {
            const payload = JSON.parse(jsonText);
            return {
              text: visibleText,
              suggestions: Array.isArray(payload?.suggestions)
                ? payload.suggestions
                : [],
              commands: Array.isArray(payload?.commands)
                ? payload.commands
                : [],
              memoryUpdate: payload?.memory_update || null,
            };
          } catch (_e) {
            // The structured suffix may still be streaming. Never expose it in the customer UI.
            return {
              text: visibleText,
              suggestions: [],
              commands: [],
              memoryUpdate: null,
            };
          }
        }
        function actionsFromStructuredPayload(payload) {
          const suggestionActions = (payload.suggestions || [])
            .filter((item) => item && (item.prompt || item.label))
            .map((item) => ({
              type: "reply",
              label: item.label || item.prompt,
              payload: item.prompt || item.label,
            }));
          const commandActions = (payload.commands || [])
            .filter(
              (item) =>
                item && item.type && (item.url || item.payload || item.label),
            )
            .map((item) => ({
              ...item,
              type: item.type === "navigate" ? "navigate" : item.type,
              label: item.label || "View",
            }));
          return [...suggestionActions, ...commandActions];
        }
        function cleanHistory(items) {
          return (Array.isArray(items) ? items : []).filter(
            (item) => !isTechnicalMessage(item?.content),
          );
        }
        function saveHistory() {
          history = cleanHistory(history);
          localStorage.setItem(STORAGE.localHistory, JSON.stringify(history));
        }
        let history = cleanHistory(
          safeJsonParse(localStorage.getItem(STORAGE.localHistory), []),
        );
        saveHistory();
        let lastHumanMsgTime = 0;
        let pollingTimer = null;
        let isOpen = false;
        let avatarCollapsed =
          localStorage.getItem(STORAGE.avatarCollapsed) === "true";
        const storedMinimized = localStorage.getItem(STORAGE.minimized);
        let isMinimized =
          storedMinimized === null ? true : storedMinimized === "true";
        let animationState = null;
        let animationInterval = null;
        let currentFrame = 0;
        let currentCartItems = [];
        let currentCartSummary = {};
        let knownCartItemCount = null;
        let cartWatchTimer = null;
        localStorage.setItem(STORAGE.memoryVersion, "1");
        function setMascot(frame) {
          mascot.src = frameUrl(frame);
          if (compactImg) {
            const compactFrames =
              animations.compact.frames ||
              animations.idle_open.frames ||
              animations.idle.frames;
            compactImg.src = frameUrl(
              animationState === "compact" ? frame : compactFrames[0],
            );
          }
        }
    const rig3dController = (function initRig3d() {
      const rigMeta = char && char.rig3d;
      if (!mascotGlCanvas || !rigMeta || !rigMeta.rigUrl) return null;
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
      const gl = mascotGlCanvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true });
      if (!gl) return null;
      let ready = false;
      let rafId = 0;
      let currentState = "idle";
      let pointerX = 0;
      let resumeTick = null;
      launcher.addEventListener("pointermove", (ev) => {
        const rect = launcher.getBoundingClientRect();
        if (rect.width > 0) pointerX = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width - 0.5) * 2));
      });
      launcher.addEventListener("pointerleave", () => { pointerX = 0; });
      mascotGlCanvas.addEventListener("webglcontextlost", (ev) => {
        ev.preventDefault();
        ready = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        launcher.classList.remove("has-3d-rig");
      });
      function loadCrossOriginTex(url) {
        if (!url) return Promise.resolve(null);
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            try {
              const tex = gl.createTexture();
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
              resolve(tex);
            } catch (err) {
              reject(err);
            }
          };
          img.onerror = () => reject(new Error("rig3d_tex_load_failed"));
          img.src = frameUrl(url);
        });
      }
      window.fetch(frameUrl(rigMeta.rigUrl), { mode: "cors", credentials: "omit" })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("rig3d_json_" + res.status))))
        .then((DATA) => {
          if (!DATA || !Array.isArray(DATA.poses) || DATA.poses.length < 2) throw new Error("rig3d_invalid");
          return Promise.all([
            Promise.resolve(DATA),
            loadCrossOriginTex(DATA.atlasUrl || rigMeta.atlasUrl),
            loadCrossOriginTex(DATA.blinkUrl || rigMeta.blinkUrl),
            ...DATA.poses.map((p) => (p.talkUrl ? loadCrossOriginTex(p.talkUrl).catch(() => null) : Promise.resolve(null))),
          ]);
        })
        .then(([DATA, atlasTex, blinkTex, ...talkTexList]) => {
          if (!atlasTex) return;
          const CW = DATA.cellW || 310;
          const CH = DATA.cellH || 620;
          const PAD_X = 24;
          const PAD_Y = 12;
          const STAGE_W = CW + PAD_X * 2;
          const STAGE_H = CH + PAD_Y * 2;
          mascotGlCanvas.width = STAGE_W;
          mascotGlCanvas.height = STAGE_H;

          const vsSrc = [
            "attribute vec2 a_pos; attribute vec2 a_uvA; attribute vec2 a_uvB;",
            "uniform vec2 u_stage; uniform vec2 u_pad;",
            "uniform float u_headTop, u_neckY, u_footY, u_swayX, u_upperX, u_breath, u_headTilt, u_centerX;",
            "varying vec2 v_uvA; varying vec2 v_uvB;",
            "void main(){",
            "  float span = max(1.0, u_footY - u_headTop);",
            "  float hNorm = clamp((u_footY - a_pos.y) / span, 0.0, 1.15);",
            "  vec2 p = a_pos;",
            "  if (p.y < u_neckY + 14.0) {",
            "    float hw = smoothstep(u_neckY + 14.0, u_neckY - 8.0, p.y);",
            "    float ang = u_headTilt * hw; float c = cos(ang); float s = sin(ang);",
            "    vec2 rel = p - vec2(u_centerX, u_neckY);",
            "    p = vec2(u_centerX, u_neckY) + vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);",
            "  }",
            "  float chestBand = smoothstep(0.38, 0.78, hNorm) * (1.0 - smoothstep(0.84, 0.98, hNorm));",
            "  p.x = u_centerX + (p.x - u_centerX) * (1.0 + u_breath * 0.014 * chestBand);",
            "  p.y -= u_breath * 2.0 * smoothstep(0.36, 0.92, hNorm);",
            "  p.x += u_swayX * smoothstep(0.0, 0.55, hNorm) + u_upperX * smoothstep(0.32, 0.95, hNorm);",
            "  vec2 scr = p + u_pad;",
            "  gl_Position = vec4((scr.x / u_stage.x) * 2.0 - 1.0, 1.0 - (scr.y / u_stage.y) * 2.0, 0.0, 1.0);",
            "  v_uvA = a_uvA; v_uvB = a_uvB;",
            "}"
          ].join("\n");
          const fsSrc = [
            "precision mediump float;",
            "varying vec2 v_uvA; varying vec2 v_uvB;",
            "uniform sampler2D u_texA; uniform sampler2D u_texB;",
            "uniform float u_morph; uniform float u_opacity;",
            "void main(){",
            "  vec4 cA = texture2D(u_texA, v_uvA); vec4 cB = texture2D(u_texB, v_uvB);",
            "  float overlap = cA.a * cB.a;",
            "  float mEff = mix(smoothstep(0.22, 0.78, u_morph), u_morph, overlap);",
            "  gl_FragColor = mix(cA, cB, mEff) * u_opacity;",
            "}"
          ].join("\n");
          function compile(type, src) {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
            return s;
          }
          const vs = compile(gl.VERTEX_SHADER, vsSrc);
          const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
          if (!vs || !fs) return;
          const prog = gl.createProgram();
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

          const locPos = gl.getAttribLocation(prog, "a_pos");
          const locUvA = gl.getAttribLocation(prog, "a_uvA");
          const locUvB = gl.getAttribLocation(prog, "a_uvB");
          const uLocs = {};
          ["u_stage","u_pad","u_headTop","u_neckY","u_footY","u_swayX","u_upperX","u_breath","u_headTilt","u_centerX","u_texA","u_texB","u_morph","u_opacity"].forEach((n) => {
            uLocs[n] = gl.getUniformLocation(prog, n);
          });

          const GX = 24;
          const GY = DATA.gy || 40;
          const vTotal = (GX + 1) * (GY + 1);
          const gridPos = new Float32Array(vTotal * 2);
          const dynUvA = new Float32Array(vTotal * 2);
          const dynUvB = new Float32Array(vTotal * 2);
          let vp = 0;
          for (let r = 0; r <= GY; r++) {
            for (let c = 0; c <= GX; c++) {
              gridPos[vp++] = (c / GX) * CW;
              gridPos[vp++] = (r / GY) * CH;
            }
          }
          const gridIdx = new Uint16Array(GX * GY * 6);
          let ip = 0;
          for (let r = 0; r < GY; r++) {
            for (let c = 0; c < GX; c++) {
              const i00 = r * (GX + 1) + c, i10 = i00 + 1, i01 = i00 + (GX + 1), i11 = i01 + 1;
              gridIdx[ip++] = i00; gridIdx[ip++] = i10; gridIdx[ip++] = i11;
              gridIdx[ip++] = i00; gridIdx[ip++] = i11; gridIdx[ip++] = i01;
            }
          }
          function createBuf(target, arr, usage) {
            const b = gl.createBuffer();
            gl.bindBuffer(target, b);
            gl.bufferData(target, arr, usage || gl.STATIC_DRAW);
            return b;
          }
          const posBuf = createBuf(gl.ARRAY_BUFFER, gridPos, gl.STATIC_DRAW);
          const uvABuf = createBuf(gl.ARRAY_BUFFER, dynUvA, gl.DYNAMIC_DRAW);
          const uvBBuf = createBuf(gl.ARRAY_BUFFER, dynUvB, gl.DYNAMIC_DRAW);
          const idxBuf = createBuf(gl.ELEMENT_ARRAY_BUFFER, gridIdx, gl.STATIC_DRAW);

          function makeQuad(rect) {
            if (!rect) return null;
            const [qx, qy, qw, qh] = rect;
            return {
              pos: createBuf(gl.ARRAY_BUFFER, new Float32Array([qx, qy, qx + qw, qy, qx + qw, qy + qh, qx, qy + qh])),
              uv: createBuf(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])),
              idx: createBuf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3])),
            };
          }
          const poseRes = DATA.poses.map((pose, idx) => ({
            meta: pose,
            blinkQuad: makeQuad(pose.blinkRect),
            talkQuad: makeQuad(pose.talkRect),
            talkTex: talkTexList[idx] || null,
          }));
          const poseCount = poseRes.length;
          const thinkIdx = Math.min(1, poseCount - 1);
          const speakA = Math.min(4, poseCount - 1);
          const speakB = Math.min(5, poseCount - 1);

          function updateFlowUVs(pA, pB, m) {
            const [uxA, uyA] = pA.uv;
            const [uxB, uyB] = pB.uv;
            const neckY = pA.landmarks.neckY;
            const hipY = pA.landmarks.hipY;
            let k = 0;
            for (let r = 0; r <= GY; r++) {
              const y = (r / GY) * CH;
              let wFlow = 0.0;
              if (y >= neckY && y < hipY) wFlow = 0.28 * ((y - neckY) / Math.max(1.0, hipY - neckY));
              else if (y >= hipY) wFlow = Math.min(0.88, 0.28 + 0.60 * ((y - hipY) / 85.0));
              const caEff = (CW * 0.5) * (1.0 - wFlow) + pA.profCx[r] * wFlow;
              const cbEff = (CW * 0.5) * (1.0 - wFlow) + pB.profCx[r] * wFlow;
              const haEff = (CW * 0.5) * (1.0 - wFlow) + pA.profHw[r] * wFlow;
              const hbEff = (CW * 0.5) * (1.0 - wFlow) + pB.profHw[r] * wFlow;
              const cm = caEff * (1.0 - m) + cbEff * m;
              const hm = haEff * (1.0 - m) + hbEff * m;
              for (let c = 0; c <= GX; c++) {
                const x = (c / GX) * CW;
                const uRel = (x - cm) / Math.max(1.0, hm);
                const xa = Math.max(0.5, Math.min(CW - 0.5, caEff + uRel * haEff));
                const xb = Math.max(0.5, Math.min(CW - 0.5, cbEff + uRel * hbEff));
                dynUvA[k] = (uxA + xa) / DATA.atlasW;
                dynUvA[k + 1] = (uyA + y) / DATA.atlasH;
                dynUvB[k] = (uxB + xb) / DATA.atlasW;
                dynUvB[k + 1] = (uyB + y) / DATA.atlasH;
                k += 2;
              }
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, uvABuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynUvA);
            gl.bindBuffer(gl.ARRAY_BUFFER, uvBBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynUvB);
          }

          function drawOverlayQuad(quad, texA, texB, morph, opacity) {
            if (!quad || !texA || opacity <= 0.005) return;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texA);
            gl.uniform1i(uLocs.u_texA, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, texB || texA);
            gl.uniform1i(uLocs.u_texB, 1);
            gl.uniform1f(uLocs.u_morph, texB ? morph : 0.0);
            gl.uniform1f(uLocs.u_opacity, opacity);
            gl.bindBuffer(gl.ARRAY_BUFFER, quad.pos);
            gl.enableVertexAttribArray(locPos);
            gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, quad.uv);
            gl.enableVertexAttribArray(locUvA);
            gl.vertexAttribPointer(locUvA, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(locUvB);
            gl.vertexAttribPointer(locUvB, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quad.idx);
            gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
          }

          let activeIdx = 0;
          let prevIdx = 0;
          let transitionStart = -10;
          const TRANSITION_DUR = 0.25;
          let seqCursor = 0;
          let lastT = performance.now() * 0.001;
          let nextAutoSwitchAt = lastT + 3.2;
          let nextSpeakSwitchAt = 0;
          let nextBlinkAt = lastT + 2.8;
          let blinkStart = -10;
          let smoothMouth = 0;

          function switchToPose(newIdx, nowSec, force) {
            if (newIdx === activeIdx) return;
            if (!force && nowSec - transitionStart < TRANSITION_DUR * 0.85) return;
            prevIdx = activeIdx;
            activeIdx = newIdx;
            transitionStart = nowSec;
          }

          function isVoiceAudioPlaying() {
            if (!voiceModeEnabled || !audioEnabled) return false;
            const ttsActive = Boolean(activeAudio && !activeAudio.paused && !activeAudio.ended);
            const liveActive = Boolean(
              liveOutputContext &&
              liveOutputContext.state === "running" &&
              liveOutputTime > liveOutputContext.currentTime + 0.02
            );
            return ttsActive || liveActive;
          }

          function tick(nowMs) {
            if (!ready) { rafId = 0; return; }
            if (document.hidden || currentState === "compact" || launcher.classList.contains("minimized-state")) {
              rafId = 0;
              return;
            }
            const tNow = nowMs * 0.001;
            const dt = Math.min(0.05, Math.max(0.001, tNow - lastT));
            lastT = tNow;

            const voiceSpeaking = isVoiceAudioPlaying();
            if (voiceSpeaking) {
              if (activeIdx !== speakA && activeIdx !== speakB) {
                switchToPose(speakA, tNow, true);
                nextSpeakSwitchAt = tNow + 2.6;
              } else if (tNow >= nextSpeakSwitchAt) {
                switchToPose(activeIdx === speakA ? speakB : speakA, tNow, false);
                nextSpeakSwitchAt = tNow + 2.6;
              }
            } else if (currentState === "thinking") {
              if (activeIdx !== thinkIdx) switchToPose(thinkIdx, tNow, true);
            } else if (currentState === "talking") {
              if (tNow >= nextAutoSwitchAt) {
                const nextTalkBody = activeIdx === speakA ? speakB : speakA;
                switchToPose(nextTalkBody, tNow, false);
                nextAutoSwitchAt = tNow + 2.6;
              }
            } else if (tNow >= nextAutoSwitchAt) {
              seqCursor = (seqCursor + 1) % poseCount;
              switchToPose(seqCursor, tNow, false);
              nextAutoSwitchAt = tNow + 3.4 + Math.random() * 0.7;
            }

            const trElapsed = tNow - transitionStart;
            let m = 1.0;
            if (trElapsed >= 0 && trElapsed < TRANSITION_DUR && prevIdx !== activeIdx) {
              const u = trElapsed / TRANSITION_DUR;
              m = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
            }

            const resA = poseRes[m < 1.0 ? prevIdx : activeIdx];
            const resB = poseRes[activeIdx];
            updateFlowUVs(resA.meta, resB.meta, m);

            const breath = Math.sin(tNow * 2.0);
            const swayX = Math.sin(tNow * 1.25) * 3.0;
            const upperX = Math.sin(tNow * 1.25 - 0.5) * 2.2 + pointerX * 3.0;
            const headTilt = Math.sin(tNow * 1.05 + 0.4) * 0.022 + pointerX * 0.038;

            if (tNow >= nextBlinkAt) {
              blinkStart = tNow;
              nextBlinkAt = tNow + 3.6 + Math.random() * 2.2;
            }
            const bEl = tNow - blinkStart;
            let blinkW = 0.0;
            if (bEl >= 0 && bEl < 0.17) {
              blinkW = bEl < 0.07 ? bEl / 0.07 : 1.0 - (bEl - 0.07) / 0.10;
              blinkW = Math.max(0, Math.min(1, blinkW));
            }

            let targetMouth = 0.0;
            if (voiceSpeaking) {
              const s1 = Math.sin(tNow * 15.6) * 0.5 + 0.5;
              const s2 = Math.sin(tNow * 9.4 + 0.9) * 0.5 + 0.5;
              const gate = Math.sin(tNow * 3.7) > -0.62 ? 1.0 : 0.12;
              targetMouth = Math.min(1.0, (0.24 + 0.76 * s1 * s2) * gate);
            }
            smoothMouth += (targetMouth - smoothMouth) * (1.0 - Math.exp(-dt * 22.0));
            if (!voiceSpeaking && smoothMouth < 0.01) smoothMouth = 0.0;

            gl.viewport(0, 0, STAGE_W, STAGE_H);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

            gl.useProgram(prog);
            const lmA = resA.meta.landmarks;
            const lmB = resB.meta.landmarks;
            gl.uniform2f(uLocs.u_stage, STAGE_W, STAGE_H);
            gl.uniform2f(uLocs.u_pad, PAD_X, PAD_Y);
            gl.uniform1f(uLocs.u_headTop, lmA.headTop * (1 - m) + lmB.headTop * m);
            gl.uniform1f(uLocs.u_neckY, lmA.neckY * (1 - m) + lmB.neckY * m);
            gl.uniform1f(uLocs.u_footY, lmA.footY);
            gl.uniform1f(uLocs.u_swayX, swayX);
            gl.uniform1f(uLocs.u_upperX, upperX);
            gl.uniform1f(uLocs.u_breath, breath);
            gl.uniform1f(uLocs.u_headTilt, headTilt);
            gl.uniform1f(uLocs.u_centerX, CW * 0.5);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, atlasTex);
            gl.uniform1i(uLocs.u_texA, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, atlasTex);
            gl.uniform1i(uLocs.u_texB, 1);
            gl.uniform1f(uLocs.u_morph, m);
            gl.uniform1f(uLocs.u_opacity, 1.0);

            gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
            gl.enableVertexAttribArray(locPos);
            gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, uvABuf);
            gl.enableVertexAttribArray(locUvA);
            gl.vertexAttribPointer(locUvA, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, uvBBuf);
            gl.enableVertexAttribArray(locUvB);
            gl.vertexAttribPointer(locUvB, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
            gl.drawElements(gl.TRIANGLES, gridIdx.length, gl.UNSIGNED_SHORT, 0);

            if (blinkW > 0.01 && blinkTex) {
              drawOverlayQuad(resB.blinkQuad, blinkTex, null, 0.0, blinkW);
            }
            if (smoothMouth > 0.01) {
              const activeTalkTex = resB.talkTex || resA.talkTex;
              const activeTalkQuad = resB.talkQuad || resA.talkQuad;
              if (activeTalkTex && activeTalkQuad) {
                drawOverlayQuad(activeTalkQuad, activeTalkTex, resA.talkTex && resB.talkTex ? resB.talkTex : null, m, smoothMouth);
              }
            }
            rafId = requestAnimationFrame(tick);
          }

          resumeTick = () => {
            if (!ready || rafId) return;
            if (document.hidden || currentState === "compact" || launcher.classList.contains("minimized-state")) return;
            lastT = performance.now() * 0.001;
            rafId = requestAnimationFrame(tick);
          };
          document.addEventListener("visibilitychange", resumeTick);

          ready = true;
          if (animationInterval) {
            clearInterval(animationInterval);
            animationInterval = null;
          }
          launcher.classList.add("has-3d-rig");
          resumeTick();
        })
        .catch(() => {
          ready = false;
          launcher.classList.remove("has-3d-rig");
        });

      return {
        isActive() { return ready; },
        setState(nextState) {
          currentState = nextState || "idle";
          if (resumeTick) resumeTick();
        },
      };
    })();
        function setAnimationState(newState) {
          if (animationState === newState) return;
          animationState = newState;
          launcher.classList.remove(
            "state-idle",
            "state-idle_open",
            "state-thinking",
            "state-talking",
          );
          launcher.classList.add(`state-${newState}`);
          compactLauncher.classList.toggle(
            "state-compact",
            newState === "compact",
          );
          currentFrame = 0;
          if (animationInterval) {
            clearInterval(animationInterval);
            animationInterval = null;
          }
          if (rig3dController) rig3dController.setState(newState);
          const anim = animations[animationState] || animations.idle;
          setMascot(anim.frames[0]);
          if ((!rig3dController || !rig3dController.isActive()) && anim.speed > 0 && anim.frames.length > 1) {
            animationInterval = setInterval(() => {
              currentFrame = (currentFrame + 1) % anim.frames.length;
              setMascot(anim.frames[currentFrame]);
            }, anim.speed);
          }
        }
        function hasConsent() {
          return localStorage.getItem(STORAGE.consent) === "true";
        }
        function isIncognito() {
          return localStorage.getItem(STORAGE.incognito) === "true";
        }
        function hasOrderHistoryConsent() {
          return localStorage.getItem(STORAGE.orderHistoryConsent) === "true";
        }
        function setConsent(value) {
          localStorage.setItem(STORAGE.consent, value ? "true" : "false");
          if (!value) localStorage.removeItem(STORAGE.orderHistoryConsent);
        }
        function setIncognito(value) {
          localStorage.setItem(STORAGE.incognito, value ? "true" : "false");
        }
        function setOrderHistoryConsent(value) {
          if (value) setConsent(true);
          localStorage.setItem(
            STORAGE.orderHistoryConsent,
            value ? "true" : "false",
          );
        }
        function forgetAll() {
          [
            STORAGE.consent,
            STORAGE.orderHistoryConsent,
            STORAGE.incognito,
            STORAGE.preferences,
            STORAGE.viewedProducts,
            STORAGE.recentOrdersRef,
            STORAGE.wishlist,
            STORAGE.recentActions,
          ].forEach((k) => localStorage.removeItem(k));
          fetch(FORGET_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              shop: SHOP_DOMAIN,
              sessionId,
              visitorId,
              shopifyCustomerId: SHOPIFY_CUSTOMER_ID
                ? String(SHOPIFY_CUSTOMER_ID)
                : undefined,
            }),
          }).catch(() => null);
          renderMessage(
            "assistant",
            "Done. I forgot everything stored for this browser.",
          );
        }
        function applyMemoryUpdate(update) {
          if (!update || !hasConsent() || isIncognito()) return;
          if (update.preferences && typeof update.preferences === "object") {
            const current = safeJsonParse(
              localStorage.getItem(STORAGE.preferences),
              {},
            );
            localStorage.setItem(
              STORAGE.preferences,
              JSON.stringify({ ...current, ...update.preferences }),
            );
            if (Array.isArray(update.preferences.wishlistProducts)) {
              const favorites = new Set(
                update.preferences.wishlistProducts.map((value) =>
                  String(value).toLowerCase(),
                ),
              );
              localStorage.setItem(
                STORAGE.wishlist,
                JSON.stringify(
                  wishlistItems().filter((item) =>
                    favorites.has(String(item.title || "").toLowerCase()),
                  ),
                ),
              );
              container
                .querySelectorAll("[data-wishlist-title]")
                .forEach((button) => {
                  const liked = favorites.has(
                    String(
                      button.getAttribute("data-wishlist-title") || "",
                    ).toLowerCase(),
                  );
                  button.classList.toggle("active", liked);
                  button.textContent = liked ? "♥" : "♡";
                  button.setAttribute(
                    "aria-label",
                    t(liked ? "savedFavorite" : "saveFavorite"),
                  );
                  button.title = t(liked ? "savedFavorite" : "saveFavorite");
                });
            }
          }
          if (Array.isArray(update.events)) {
            const viewed = safeJsonParse(
              localStorage.getItem(STORAGE.viewedProducts),
              [],
            );
            const productEvents = update.events
              .filter(
                (event) =>
                  ["viewed_product", "asked_about"].includes(event?.type) &&
                  event?.value,
              )
              .map((event) => ({
                value: event.value,
                ts: Date.now(),
                meta: event.meta || {},
              }));
            if (productEvents.length)
              localStorage.setItem(
                STORAGE.viewedProducts,
                JSON.stringify([...productEvents, ...viewed].slice(0, 30)),
              );
          }
        }
        function memoryPayload() {
          const consent = hasConsent();
          const incognito = isIncognito();
          if (!consent || incognito) {
            return {
              consent,
              incognito,
              preferences: {},
              viewed: [],
              cart_items: currentCartItems,
              recent_orders_ref: [],
              order_history_consent: false,
            };
          }
          const preferences = safeJsonParse(
            localStorage.getItem(STORAGE.preferences),
            {},
          );
          return {
            consent,
            incognito,
            preferences: {
              ...preferences,
              orderHistoryConsent: hasOrderHistoryConsent(),
            },
            viewed: safeJsonParse(
              localStorage.getItem(STORAGE.viewedProducts),
              [],
            ),
            cart_items: currentCartItems,
            cart: currentCartSummary,
            recent_orders_ref: hasOrderHistoryConsent()
              ? safeJsonParse(localStorage.getItem(STORAGE.recentOrdersRef), [])
              : [],
            order_history_consent: hasOrderHistoryConsent(),
          };
        }
        function recentActions() {
          return safeJsonParse(localStorage.getItem(STORAGE.recentActions), []);
        }
        function trackCustomerAction(type, value, meta = {}) {
          const action = {
            type,
            value: String(value || "").slice(0, 300),
            meta: {
              path: window.location.pathname,
              pageType: SHOPIFY_PAGE_CONTEXT.type || "",
              ...meta,
            },
            ts: new Date().toISOString(),
          };
          localStorage.setItem(
            STORAGE.recentActions,
            JSON.stringify([action, ...recentActions()].slice(0, 30)),
          );
          return action;
        }
        function pageContextPayload() {
          const product = SHOPIFY_PAGE_CONTEXT.product || null;
          const collection = SHOPIFY_PAGE_CONTEXT.collection || null;
          return {
            type: SHOPIFY_PAGE_CONTEXT.type || "unknown",
            title: SHOPIFY_PAGE_CONTEXT.title || document.title || "",
            path: window.location.pathname,
            url: window.location.href,
            referrer: SHOPIFY_PAGE_CONTEXT.referrer || "",
            search: SHOPIFY_PAGE_CONTEXT.search || "",
            productId: product?.id ? String(product.id) : "",
            variantId: product?.variantId ? String(product.variantId) : "",
            handle: product?.handle || collection?.handle || "",
            product,
            collection,
            searchQuery: SHOPIFY_PAGE_CONTEXT.searchQuery || "",
          };
        }
        function wishlistItems() {
          return safeJsonParse(localStorage.getItem(STORAGE.wishlist), []);
        }
        function wishlistKey(card) {
          return String(
            card?.variant_id ||
              card?.product_id ||
              card?.url ||
              card?.product_url ||
              card?.title ||
              card?.name ||
              "",
          ).trim();
        }
        function isWishlisted(card) {
          const key = wishlistKey(card);
          if (!key) return false;
          const title = String(card?.title || card?.name || "").toLowerCase();
          const prefs = safeJsonParse(
            localStorage.getItem(STORAGE.preferences),
            {},
          );
          return (
            wishlistItems().some((item) => item.key === key) ||
            (hasConsent() &&
              !isIncognito() &&
              Array.isArray(prefs.wishlistProducts) &&
              prefs.wishlistProducts.some(
                (value) => String(value).toLowerCase() === title,
              ))
          );
        }
        async function saveWishlistProduct(card) {
          if (!hasConsent() || isIncognito()) {
            renderMessage("assistant", t("favoriteConsent"));
            if (toolbar) renderToolbar();
            return false;
          }
          const oldItems = localStorage.getItem(STORAGE.wishlist),
            oldPrefs = localStorage.getItem(STORAGE.preferences);
          const title = String(card?.title || card?.name || "Product").trim();
          const key = wishlistKey(card);
          if (!key || !title) return false;
          const url = safeStoreUrl(card?.url || card?.product_url || "");
          const ref = {
            key,
            title,
            url,
            image: card?.image || card?.image_url || "",
            price: card?.price || card?.formatted_price || "",
            product_id: card?.product_id || "",
            variant_id: card?.variant_id || card?.id || "",
            addedAt: new Date().toISOString(),
          };
          const currentItems = wishlistItems().filter(
            (item) => item.key !== key,
          );
          localStorage.setItem(
            STORAGE.wishlist,
            JSON.stringify([ref, ...currentItems].slice(0, 80)),
          );
          const currentPrefs = safeJsonParse(
            localStorage.getItem(STORAGE.preferences),
            {},
          );
          const productRefs =
            currentPrefs.wishlistProductRefs &&
            typeof currentPrefs.wishlistProductRefs === "object"
              ? currentPrefs.wishlistProductRefs
              : {};
          const nextPrefs = {
            ...currentPrefs,
            wishlistProducts: Array.from(
              new Set([
                title,
                ...(Array.isArray(currentPrefs.wishlistProducts)
                  ? currentPrefs.wishlistProducts
                  : []),
              ]),
            ).slice(0, 80),
            wishlistProductRefs: { ...productRefs, [title]: ref },
          };
          localStorage.setItem(STORAGE.preferences, JSON.stringify(nextPrefs));
          let confirmed = false;
          try {
            const response = await fetch(MEMORY_URL, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                shop: SHOP_DOMAIN,
                sessionId,
                visitorId,
                shopifyCustomerId: SHOPIFY_CUSTOMER_ID
                  ? String(SHOPIFY_CUSTOMER_ID)
                  : undefined,
                memory: {
                  ...memoryPayload(),
                  preferences: nextPrefs,
                  summary: `Wishlist: ${title}`,
                  events: [{ type: "wishlist_add", value: title, meta: ref }],
                },
              }),
            });
            const result = await response.json();
            confirmed = response.ok && result.ok && Boolean(result.memory);
          } catch (_e) {}
          if (!confirmed) {
            if (oldItems === null) localStorage.removeItem(STORAGE.wishlist);
            else localStorage.setItem(STORAGE.wishlist, oldItems);
            if (oldPrefs === null) localStorage.removeItem(STORAGE.preferences);
            else localStorage.setItem(STORAGE.preferences, oldPrefs);
            renderMessage("assistant", t("favoriteFailed"));
            return false;
          }
          trackCustomerAction("wishlist_add", title, ref);
          logAnalytics("product_card_wishlist", title, { card: ref });
          renderMessage("assistant", t("favoriteSaved", { title }));
          return true;
        }
        async function removeWishlistProduct(card) {
          if (!hasConsent() || isIncognito()) {
            renderMessage("assistant", t("favoriteConsent"));
            if (toolbar) renderToolbar();
            return false;
          }
          const oldItems = localStorage.getItem(STORAGE.wishlist),
            oldPrefs = localStorage.getItem(STORAGE.preferences);
          const title = String(card?.title || card?.name || "Product").trim();
          const key = wishlistKey(card);
          if (!key || !title) return false;
          const remainingItems = wishlistItems().filter(
            (item) => item.key !== key,
          );
          localStorage.setItem(
            STORAGE.wishlist,
            JSON.stringify(remainingItems),
          );
          const currentPrefs = safeJsonParse(
            localStorage.getItem(STORAGE.preferences),
            {},
          );
          const withoutTitle = (values) =>
            Array.isArray(values)
              ? values.filter(
                  (value) =>
                    String(value || "")
                      .trim()
                      .toLowerCase() !== title.toLowerCase(),
                )
              : [];
          const productRefs =
            currentPrefs.wishlistProductRefs &&
            typeof currentPrefs.wishlistProductRefs === "object"
              ? { ...currentPrefs.wishlistProductRefs }
              : {};
          for (const refTitle of Object.keys(productRefs)) {
            if (refTitle.toLowerCase() === title.toLowerCase())
              delete productRefs[refTitle];
          }
          const nextPrefs = {
            ...currentPrefs,
            wishlistProducts: withoutTitle(currentPrefs.wishlistProducts),
            wishlistProductRefs: productRefs,
          };
          localStorage.setItem(STORAGE.preferences, JSON.stringify(nextPrefs));
          const ref = {
            key,
            title,
            url: safeStoreUrl(card?.url || card?.product_url || ""),
            product_id: card?.product_id || "",
            variant_id: card?.variant_id || card?.id || "",
          };
          let confirmed = false;
          try {
            const response = await fetch(MEMORY_URL, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                shop: SHOP_DOMAIN,
                sessionId,
                visitorId,
                shopifyCustomerId: SHOPIFY_CUSTOMER_ID
                  ? String(SHOPIFY_CUSTOMER_ID)
                  : undefined,
                memory: {
                  ...memoryPayload(),
                  preferences: nextPrefs,
                  summary: `Removed from wishlist: ${title}`,
                  events: [
                    { type: "wishlist_remove", value: title, meta: ref },
                  ],
                },
              }),
            });
            const result = await response.json();
            confirmed = response.ok && result.ok && Boolean(result.memory);
          } catch (_e) {}
          if (!confirmed) {
            if (oldItems === null) localStorage.removeItem(STORAGE.wishlist);
            else localStorage.setItem(STORAGE.wishlist, oldItems);
            if (oldPrefs === null) localStorage.removeItem(STORAGE.preferences);
            else localStorage.setItem(STORAGE.preferences, oldPrefs);
            renderMessage("assistant", t("favoriteFailed"));
            return false;
          }
          trackCustomerAction("wishlist_remove", title, ref);
          logAnalytics("product_card_wishlist_remove", title, { card: ref });
          renderMessage("assistant", t("favoriteRemoved", { title }));
          return true;
        }
        async function refreshCartContext() {
          try {
            const resp = await fetch(endpoints.cart, {
              headers: { Accept: "application/json" },
            });
            if (!resp.ok) return currentCartItems;
            const cart = await resp.json();
            const currency = cart.currency || SHOP_CURRENCY;
            currentCartSummary = {
              item_count: Number(cart.item_count || 0),
              currency,
              total_price_cents: Number(cart.total_price || 0),
              total_price: Number(cart.total_price || 0) / 100,
              items_subtotal_price_cents: Number(
                cart.items_subtotal_price || cart.total_price || 0,
              ),
              items_subtotal_price:
                Number(cart.items_subtotal_price || cart.total_price || 0) /
                100,
            };
            currentCartItems = (Array.isArray(cart.items) ? cart.items : [])
              .slice(0, 12)
              .map((item) => ({
                title: item.product_title || item.title || "",
                variant_title: item.variant_title || "",
                handle: item.handle || "",
                product_id: item.product_id ? String(item.product_id) : "",
                variant_id: item.variant_id ? String(item.variant_id) : "",
                quantity: item.quantity || 1,
                price: Number(item.price || 0) / 100,
                final_price: Number(item.final_price || item.price || 0) / 100,
                line_price: Number(item.line_price || 0) / 100,
                final_line_price:
                  Number(item.final_line_price || item.line_price || 0) / 100,
                currency,
              }))
              .filter((item) => item.title);
            knownCartItemCount = Number(
              cart.item_count ||
                currentCartItems.reduce(
                  (sum, item) => sum + Number(item.quantity || 0),
                  0,
                ),
            );
          } catch (_e) {}
          return currentCartItems;
        }
        const claimCartRecommendation =
          window.AiRep24CartRecommendations.createGate({
            storage: localStorage,
            locks: navigator.locks,
            key: STORAGE_NS + "cart_recommendation_" + SHOP_DOMAIN,
          });
        async function recommendCurrentCart() {
          if (document.visibilityState !== "visible") return;
          if (!(await claimCartRecommendation(currentCartItems))) return;
          if (!isOpen) setChatOpen(true);
          sendQuickQuestion(t("cartRecommendations"), i18n.locale);
        }
        async function watchCartForRecommendations() {
          try {
            const previousCount = knownCartItemCount;
            await refreshCartContext();
            const nextCount = knownCartItemCount;
            if (
              previousCount === null ||
              nextCount === null ||
              nextCount <= previousCount ||
              !currentCartItems.length
            )
              return;
            trackCustomerAction(
              "cart_quantity_increased",
              currentCartItems[0]?.title || "cart",
              { cart_items: currentCartItems },
            );
            await recommendCurrentCart();
          } catch (_e) {}
        }
        function startCartWatch() {
          if (cartWatchTimer) return;
          cartWatchTimer = setInterval(watchCartForRecommendations, 4500);
        }
        function logAnalytics(eventType, topic, meta = {}) {
          fetch(ANALYTICS_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              shop: SHOP_DOMAIN,
              sessionId,
              visitorId,
              eventType,
              topic,
              source: "theme_widget",
              currentPath: window.location.pathname,
              page: pageContextPayload(),
              actions: recentActions().slice(0, 8),
              meta,
            }),
          }).catch(() => null);
        }
        function escapeHtml(text) {
          if (text === null || text === undefined) return "";
          return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\"/g, "&quot;")
            .replace(/'/g, "&#039;");
        }
        function parseMarkdown(text) {
          if (!text) return "";
          const source = String(text);
          const markdownLink = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
          const formatText = (value) =>
            escapeHtml(value).replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
          let html = "";
          let cursor = 0;
          let match;
          while ((match = markdownLink.exec(source)) !== null) {
            html += formatText(source.slice(cursor, match.index));
            const safeUrl = safeStoreUrl(match[2]);
            const label = formatText(match[1]);
            html += safeUrl
              ? `<a href="${escapeHtml(safeUrl)}" data-airep24-nav="1">${label}</a>`
              : label;
            cursor = match.index + match[0].length;
          }
          html += formatText(source.slice(cursor));
          return html.replace(/\n/g, "<br>");
        }
        function renderToolbar() {
          if (!toolbar) return;
          toolbar.innerHTML = "";
          if (capabilities.incognito) {
            const incBtn = document.createElement("button");
            incBtn.className = `airep24-mini-btn ${isIncognito() ? "active" : ""}`;
            incBtn.textContent = isIncognito() ? "Incognito: ON" : "Incognito";
            incBtn.onclick = () => {
              setIncognito(!isIncognito());
              renderToolbar();
            };
            toolbar.appendChild(incBtn);
          }
          if (capabilities.forgetMe) {
            const forgetBtn = document.createElement("button");
            forgetBtn.className = "airep24-mini-btn";
            forgetBtn.textContent = "Forget me";
            forgetBtn.onclick = forgetAll;
            toolbar.appendChild(forgetBtn);
          }
          if (SHOPIFY_CUSTOMER_ID && capabilities.privacyConsent) {
            const ordersBtn = document.createElement("button");
            ordersBtn.className = `airep24-mini-btn ${hasOrderHistoryConsent() ? "active" : ""}`;
            ordersBtn.textContent = hasOrderHistoryConsent()
              ? "Past orders: ON"
              : "Use past orders";
            ordersBtn.title = privacyTexts.orderHistoryDetails;
            ordersBtn.onclick = () => {
              const nextValue = !hasOrderHistoryConsent();
              setOrderHistoryConsent(nextValue);
              renderMessage(
                "assistant",
                nextValue
                  ? "Thanks. I can use your previous orders for better recommendations."
                  : "Past order history will not be used anymore.",
              );
              renderToolbar();
            };
            toolbar.appendChild(ordersBtn);
          }
          if (capabilities.whatIKnow) {
            const knowBtn = document.createElement("button");
            knowBtn.className = "airep24-mini-btn";
            knowBtn.textContent = "What I know";
            knowBtn.onclick = async () => {
              const localMemory = memoryPayload();
              try {
                const resp = await fetch(MEMORY_URL, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    shop: SHOP_DOMAIN,
                    sessionId,
                    visitorId,
                    shopifyCustomerId: SHOPIFY_CUSTOMER_ID
                      ? String(SHOPIFY_CUSTOMER_ID)
                      : undefined,
                  }),
                });
                const serverMemory = resp.ok ? await resp.json() : null;
                const combinedMemory = {
                  local: localMemory,
                  server: serverMemory,
                };
                renderMessage(
                  "assistant",
                  '<pre style="white-space:pre-wrap;margin:0">' +
                    escapeHtml(JSON.stringify(combinedMemory, null, 2)) +
                    "</pre>",
                );
              } catch (_error) {
                renderMessage(
                  "assistant",
                  '<pre style="white-space:pre-wrap;margin:0">' +
                    escapeHtml(
                      JSON.stringify(
                        { local: localMemory, server: null },
                        null,
                        2,
                      ),
                    ) +
                    "</pre>",
                );
              }
            };
            toolbar.appendChild(knowBtn);
          }
        }
        function ensureConsentBanner() {
          if (!capabilities.privacyConsent || hasConsent()) return;
          const box = document.createElement("div");
          box.className = "airep24-consent-box msg msg-assistant";
          box.innerHTML = `
        <div style="font-weight:600;margin-bottom:5px">${escapeHtml(privacyTexts.consentPrompt)}</div>
        <div style="font-size:12px;color:inherit;opacity:.72">${escapeHtml(privacyTexts.consentDetails)}</div>
        <div class="airep24-consent-actions">
          <button class="primary" data-yes="1">${escapeHtml(privacyTexts.consentAccept)}</button>
          <button data-no="1">${escapeHtml(privacyTexts.consentDecline)}</button>
        </div>
      `;
          msgContainer.appendChild(box);
          box.querySelector("[data-yes]").onclick = () => {
            setConsent(true);
            box.remove();
            renderMessage(
              "assistant",
              "Thanks. I can remember your preferences in this browser.",
            );
            renderToolbar();
          };
          box.querySelector("[data-no]").onclick = () => {
            setConsent(false);
            box.remove();
            renderMessage("assistant", escapeHtml(privacyTexts.deniedMessage));
            renderToolbar();
          };
        }
        function safeStoreUrl(url) {
          const raw = String(url || "").trim();
          if (!raw || raw === "#") return "";
          try {
            const parsed = new URL(raw, window.location.origin);
            const isCurrentHost = parsed.hostname === window.location.hostname;
            const isPermanentShopHost = parsed.hostname === SHOP_DOMAIN;
            if (!isCurrentHost && !isPermanentShopHost) return "";
            return `${parsed.pathname}${parsed.search}${parsed.hash}`;
          } catch (_e) {
            return raw.startsWith("/") ? raw : "";
          }
        }
        function linkifyStoreUrls(html) {
          const template = document.createElement("template");
          template.innerHTML = html;
          const walker = document.createTreeWalker(
            template.content,
            NodeFilter.SHOW_TEXT,
          );
          const textNodes = [];
          while (walker.nextNode()) textNodes.push(walker.currentNode);
          textNodes.forEach((node) => {
            const text = node.nodeValue || "";
            if (
              !/https?:\/\/|\/(?:products|collections|pages|policies|blogs|cart)\b/i.test(
                text,
              )
            )
              return;
            const frag = document.createDocumentFragment();
            const parts = text.split(
              /((?:https?:\/\/[^\s<)]+)|(?:\/(?:products|collections|pages|policies|blogs|cart)[^\s<)]*))/gi,
            );
            parts.forEach((part) => {
              const safeUrl = safeStoreUrl(part);
              if (safeUrl) {
                const a = document.createElement("a");
                a.href = safeUrl;
                a.textContent = part;
                a.dataset.airep24Nav = "1";
                frag.appendChild(a);
              } else {
                frag.appendChild(document.createTextNode(part));
              }
            });
            node.parentNode.replaceChild(frag, node);
          });
          template.content.querySelectorAll("a[href]").forEach((a) => {
            const safeUrl = safeStoreUrl(a.getAttribute("href"));
            if (!safeUrl) {
              a.replaceWith(document.createTextNode(a.textContent || ""));
              return;
            }
            a.setAttribute("href", safeUrl);
            a.dataset.airep24Nav = "1";
          });
          return template.innerHTML;
        }
        function parseCommands(text) {
          return linkifyStoreUrls(parseMarkdown(text || ""));
        }
        function renderMessage(role, text, id) {
          if (id && msgContainer.querySelector(`[data-msg-id="${id}"]`)) return;
          const div = document.createElement("div");
          div.className = `msg ${role === "user" ? "msg-user" : "msg-assistant"}`;
          if (id) div.dataset.msgId = String(id);
          div.innerHTML =
            role === "user" ? escapeHtml(text) : parseCommands(text);
          msgContainer.appendChild(div);
          msgContainer.scrollTop = msgContainer.scrollHeight;
        }
        async function addVariantToCart(variantId, quantity = 1) {
          const id = String(variantId || "")
            .split("/")
            .pop();
          if (!id) throw new Error("missing_variant_id");
          const res = await fetch(endpoints.add, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: Number(id), quantity }),
          });
          if (!res.ok) throw new Error("cart_add_failed");
          const cart = await res.json();
          // Refresh classic theme fragments and let Woo Blocks invalidate their cart.
          const fragments = cart.fragments || {};
          Object.entries(fragments).forEach(([selector, html]) => {
            if (typeof html !== "string") return;
            const template = document.createElement("template");
            template.innerHTML = html;
            document.querySelectorAll(selector).forEach((element) => {
              element.replaceWith(template.content.cloneNode(true));
            });
          });
          if (window.jQuery) {
            window
              .jQuery(document.body)
              .trigger("added_to_cart", [
                fragments,
                cart.cart_hash || "",
                window.jQuery(),
              ]);
          } else {
            document.body.dispatchEvent(
              new CustomEvent("wc-blocks_added_to_cart", {
                bubbles: true,
                detail: { preserveCartData: false },
              }),
            );
          }
          return cart;
        }
        function extractVariantIdFromCartUrl(url) {
          try {
            const parsed = new URL(url, window.location.origin);
            if (!parsed.pathname.includes("/cart/add")) return "";
            return parsed.searchParams.get("id") || "";
          } catch (_e) {
            return "";
          }
        }
        function quickReplyNavigationUrl(action) {
          const text = [action.label, action.prompt, action.payload, action.url]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!text) return "";
          if (/https?:\/\//i.test(action.url || action.payload || ""))
            return "";
          const catalogHints = [
            "show products",
            "view products",
            "see products",
            "browse products",
            "open catalog",
            "catalog",
            "shop now",
            "посмотреть товары",
            "показать товары",
            "смотреть товары",
            "перейти к товарам",
            "каталог",
            "товары",
            "асортимент",
            "ассортимент",
          ];
          return catalogHints.some((hint) => text.includes(hint))
            ? SHOPIFY_COLLECTIONS_URL || "/collections"
            : "";
        }
        function navigateWithChat(url) {
          if (!url) return;
          const targetUrl = safeStoreUrl(url);
          if (!targetUrl) return;
          localStorage.setItem(STORAGE.chatOpen, "true");
          localStorage.setItem(STORAGE.minimized, "false");
          window.location.href = targetUrl;
        }
        const productOptionsCache = new Map();
        let latestProductCards = [];
        async function loadProductOptions(url) {
          const parsed = new URL(url, window.location.origin);
          if (parsed.origin !== window.location.origin)
            throw Error("invalid_product_url");
          const path = withQuery(endpoints.options, { url: parsed.href });
          if (!productOptionsCache.has(path))
            productOptionsCache.set(
              path,
              fetch(path, { headers: { Accept: "application/json" } })
                .then(async (r) => {
                  if (!r.ok) throw Error("product_options_unavailable");
                  return window.AiRep24ProductOptions.choices(await r.json());
                })
                .catch((e) => {
                  productOptionsCache.delete(path);
                  throw e;
                }),
            );
          return productOptionsCache.get(path);
        }

        function renderProductAlertForm(wrap, url) {
          const opener = wrap.querySelector("[data-alert-open]");
          if (!opener) return;
          opener.setAttribute("aria-expanded", "false");
          opener.onclick = async () => {
            const slot = wrap.querySelector("[data-alert-slot]"),
              existing = slot.querySelector("form");
            if (existing) {
              slot.hidden = !slot.hidden;
              opener.setAttribute("aria-expanded", String(!slot.hidden));
              if (!slot.hidden)
                existing.scrollIntoView({
                  block: "nearest",
                  inline: "nearest",
                });
              return;
            }
            opener.disabled = true;
            slot.hidden = false;
            try {
              const model = await loadProductOptions(url);
              slot.innerHTML =
                '<form class="airep24-alert-form"><label>' +
                escapeHtml(t("alertVariant")) +
                '<select name="variant" required aria-label="' +
                escapeHtml(t("alertVariant")) +
                '"><option value="">' +
                escapeHtml(t("chooseOptions")) +
                "</option>" +
                model.variants
                  .map(
                    (v) =>
                      '<option value="' +
                      escapeHtml(v.id) +
                      '">' +
                      escapeHtml(
                        v.title + (v.available ? "" : " — " + t("outOfStock")),
                      ) +
                      "</option>",
                  )
                  .join("") +
                "</select></label><label>" +
                escapeHtml(t("alertKind")) +
                '<select name="kind" aria-label="' +
                escapeHtml(t("alertKind")) +
                '"><option value="price">' +
                escapeHtml(t("alertPrice")) +
                '</option><option value="restock">' +
                escapeHtml(t("alertRestock")) +
                "</option></select></label><label>" +
                escapeHtml(t("alertEmail")) +
                '<input name="email" type="email" inputmode="email" placeholder="you@example.com" required autocomplete="email" maxlength="254" aria-label="' +
                escapeHtml(t("alertEmail")) +
                '"></label><label class="airep24-alert-consent"><input name="consent" type="checkbox" required><span>' +
                escapeHtml(t("alertConsent")) +
                "</span></label>" +
                (i18n.locale === "en"
                  ? '<p class="airep24-alert-consent-note">' +
                    escapeHtml(t("alertConsentNote")) +
                    "</p>"
                  : "") +
                "<p>" +
                escapeHtml(t("alertCurrency", { currency: SHOP_CURRENCY })) +
                '</p><button type="submit" class="primary">' +
                escapeHtml(t("alertSubmit")) +
                '</button><p role="status"></p></form>';
              opener.setAttribute("aria-expanded", "true");
              const form = slot.querySelector("form"),
                variant = form.elements.variant,
                kind = form.elements.kind,
                status = form.querySelector('[role="status"]');
              const chooseKind = () => {
                const v = model.variants.find((v) => v.id === variant.value);
                kind.querySelector('[value="restock"]').disabled =
                  !v || v.available;
                if (v && !v.available) kind.value = "restock";
                else kind.value = "price";
              };
              if (model.variants.length === 1) {
                variant.value = model.variants[0].id;
                variant.closest("label").style.display = "none";
              }
              variant.onchange = chooseKind;
              chooseKind();
              form.scrollIntoView({ block: "nearest", inline: "nearest" });
              form.onsubmit = async (e) => {
                e.preventDefault();
                if (!form.reportValidity()) return;
                const button = form.querySelector('button[type="submit"]');
                button.disabled = true;
                status.textContent = "";
                try {
                  const response = await fetch(ALERTS_URL, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      shop: SHOP_DOMAIN,
                      visitorId,
                      variantId: variant.value,
                      kind: kind.value,
                      email: form.elements.email.value,
                      consent: form.elements.consent.checked,
                      locale: i18n.locale,
                    }),
                  });
                  const result = await response.json();
                  if (!response.ok || !result.ok) {
                    const key =
                      result.error === "already_available"
                        ? "alertAlreadyAvailable"
                        : result.error === "too_many_requests"
                          ? "alertRateLimit"
                          : "alertFailed";
                    throw Object.assign(Error(t(key)), { uiMessage: true });
                  }
                  form.reset();
                  form.innerHTML =
                    '<p role="status">' +
                    escapeHtml(t("alertCheckEmail")) +
                    "</p>";
                } catch (error) {
                  status.textContent = error.uiMessage
                    ? error.message
                    : t("alertFailed");
                } finally {
                  button.disabled = false;
                }
              };
            } catch {
              slot.textContent = t("alertFailed");
            } finally {
              opener.disabled = false;
            }
          };
        }

        function renderProductCarousel(cards, { historical = false } = {}) {
          if (!Array.isArray(cards) || !cards.length || !capabilities.cards)
            return;
          latestProductCards = cards;
          let index = 0,
            renderNumber = 0;
          const wrap = document.createElement("div");
          wrap.className = "airep24-products";
          logAnalytics("product_cards_shown", "product_cards", {
            count: cards.length,
            products: cards.slice(0, 8).map((card) => ({
              title: cardValue(card, ["title", "name"], ""),
              url: cardValue(card, ["url", "product_url"], ""),
              variant_id: cardValue(card, ["variant_id", "id"], ""),
            })),
          });
          function cardValue(card, keys, fallback = "") {
            for (const k of keys) {
              if (
                card &&
                card[k] !== undefined &&
                card[k] !== null &&
                card[k] !== ""
              )
                return card[k];
            }
            return fallback;
          }
          function renderCurrent() {
            const currentRender = ++renderNumber;
            const c = cards[index] || {};
            const title = cardValue(c, ["title", "name"], "Product");
            const image = cardValue(c, ["image", "image_url"], "");
            const price = cardValue(
              c,
              ["price", "formatted_price"],
              "Price on request",
            );
            const stock = t(c.in_stock === false ? "outOfStock" : "inStock");
            const url = safeStoreUrl(cardValue(c, ["url", "product_url"], "#"));
            const variantId = cardValue(c, ["variant_id", "id"], "");
            const details = cardValue(c, ["details", "description"], "");
            const liked = wishlistEnabled && isWishlisted(c);
            const cardKey = wishlistKey(c);
            const cartMatch = currentCartItems.some((item) => {
              const itemVariant = String(item.variant_id || "");
              const itemProduct = String(item.product_id || "");
              const itemHandle = String(item.handle || "").toLowerCase();
              return (
                (variantId &&
                  itemVariant === String(variantId).split("/").pop()) ||
                (c.product_id &&
                  itemProduct === String(c.product_id).split("/").pop()) ||
                (url &&
                  itemHandle &&
                  url.toLowerCase().includes(`/products/${itemHandle}`)) ||
                (cardKey &&
                  [itemVariant, itemProduct, itemHandle].includes(
                    String(cardKey).toLowerCase(),
                  ))
              );
            });
            const badges = [
              cartMatch ? { text: t("cartBadge"), className: "cart" } : null,
              c.in_stock === false
                ? { text: t("checkAvailability"), className: "alert" }
                : null,
              c.source === "recommendation_rule" || c.recommendation_rule
                ? { text: t("recommendedBadge"), className: "" }
                : null,
            ].filter(Boolean);
            const badgeHtml = badges.length
              ? `<div class="airep24-product-badges">${badges.map((badge) => `<span class="airep24-product-badge ${escapeHtml(badge.className)}">${escapeHtml(badge.text)}</span>`).join("")}</div>`
              : "";
            wrap.innerHTML = `
          <div class="airep24-product-main">
            ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(title)}" decoding="async"/>` : '<div class="airep24-product-image-empty" aria-hidden="true"></div>'}
            <div class="airep24-product-body">
              ${badgeHtml}
              <div class="airep24-product-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
              <div class="airep24-product-summary">
                <span class="airep24-product-price" data-product-price>${escapeHtml(String(price))}</span>
                <span class="airep24-product-stock${c.in_stock === false ? " is-unavailable" : ""}">${escapeHtml(stock)}</span>
              </div>
              ${details ? `<div class="airep24-product-details" title="${escapeHtml(details)}">${escapeHtml(details)}</div>` : ""}
              <div data-product-options></div>
              <div class="airep24-product-actions">
                <button type="button" class="primary" data-add="1" title="${escapeHtml(t(c.in_stock === false ? "unavailableProduct" : "addToCart"))}" aria-label="${escapeHtml(t(c.in_stock === false ? "unavailableProduct" : "addToCart"))}"${c.in_stock === false ? ' disabled aria-disabled="true"' : ""}>${productIcon("cart")}</button>
                ${url ? `<a href="${escapeHtml(url)}" data-product-open="1" title="${escapeHtml(t("openProduct"))}" aria-label="${escapeHtml(t("openProduct"))}">${productIcon("open")}</a>` : ""}
                ${wishlistEnabled ? `<button type="button" class="wishlist ${liked ? "active" : ""}" data-wishlist="1" data-wishlist-title="${escapeHtml(title)}" title="${escapeHtml(t(liked ? "savedFavorite" : "saveFavorite"))}" aria-label="${escapeHtml(t(liked ? "savedFavorite" : "saveFavorite"))}" aria-pressed="${liked}">${productIcon("heart")}</button>` : ""}
                ${capabilities.productAlerts && url ? `<button type="button" data-alert-open="1" title="${escapeHtml(t("alertOpen"))}" aria-label="${escapeHtml(t("alertOpen"))}">${productIcon("bell")}</button>` : ""}
              </div>
              ${capabilities.productAlerts && url ? `<div data-alert-slot></div>` : ""}
            </div>
          </div>
          <div class="airep24-product-nav"${cards.length === 1 ? ` hidden style="display:none"` : ""}>
            <button type="button" data-prev="1" title="${escapeHtml(t("previousProduct"))}" aria-label="${escapeHtml(t("previousProduct"))}">${productIcon("previous")}</button>
            <span aria-live="polite">${index + 1} / ${cards.length}</span>
            <button type="button" data-next="1" title="${escapeHtml(t("nextProduct"))}" aria-label="${escapeHtml(t("nextProduct"))}">${productIcon("next")}</button>
          </div>
        `;
            wrap.querySelector("[data-prev]").onclick = () => {
              index = (index - 1 + cards.length) % cards.length;
              renderCurrent();
            };
            wrap.querySelector("[data-next]").onclick = () => {
              index = (index + 1) % cards.length;
              renderCurrent();
            };
            if (historical) {
              const note = document.createElement("div");
              note.className = "airep24-product-meta";
              note.textContent = t("cardHistoryNote");
              wrap.querySelector(".airep24-product-body").appendChild(note);
            }
            renderProductAlertForm(wrap, url);
            const openLink = wrap.querySelector("[data-product-open]");
            if (openLink) {
              openLink.onclick = (e) => {
                e.preventDefault();
                logAnalytics("product_card_open", title, { url, card: c });
                navigateWithChat(openLink.getAttribute("href"));
              };
            }
            const wishlistButton = wrap.querySelector("[data-wishlist]");
            if (wishlistButton) {
              wishlistButton.onclick = async () => {
                if (wishlistButton.disabled) return;
                wishlistButton.disabled = true;
                try {
                  const changed = isWishlisted(c)
                    ? await removeWishlistProduct(c)
                    : await saveWishlistProduct(c);
                  if (changed) renderCurrent();
                } finally {
                  wishlistButton.disabled = false;
                }
              };
            }
            const addButton = wrap.querySelector("[data-add]");
            let selectedId = "",
              optionsModel = null;
            const optionBox = wrap.querySelector("[data-product-options]");
            if (addButton && c.in_stock !== false) {
              addButton.disabled = true;
              productButtonState(addButton, t("loadingOptions"), true);
              loadProductOptions(url)
                .then((model) => {
                  if (currentRender !== renderNumber) return;
                  optionsModel = model;
                  selectedId = model.initialId;
                  if (model.requiresSelection) {
                    const label = document.createElement("label");
                    label.className = "airep24-product-option";
                    const caption = document.createElement("span");
                    caption.textContent = model.label || t("productOptions");
                    const select = document.createElement("select");
                    select.setAttribute(
                      "aria-label",
                      model.label || t("productOptions"),
                    );
                    const placeholder = document.createElement("option");
                    placeholder.value = "";
                    placeholder.textContent = t("chooseOptions");
                    select.appendChild(placeholder);
                    model.variants.forEach((v) => {
                      const option = document.createElement("option");
                      option.value = v.id;
                      option.textContent =
                        v.title +
                        (v.available ? "" : " — " + t("unavailableProduct"));
                      option.disabled = !v.available;
                      select.appendChild(option);
                    });
                    select.onchange = () => {
                      selectedId = select.value;
                      const v = window.AiRep24ProductOptions.selected(
                        model,
                        selectedId,
                      );
                      addButton.disabled = !v;
                      productButtonState(
                        addButton,
                        t(v ? "addToCart" : "chooseOptions"),
                      );
                      if (v)
                        wrap.querySelector("[data-product-price]").textContent =
                          window.AiRep24ProductOptions.price(
                            v.price,
                            SHOP_CURRENCY,
                            i18n.locale,
                          );
                    };
                    label.append(caption, select);
                    optionBox.appendChild(label);
                  }
                  const chosen = window.AiRep24ProductOptions.selected(
                    model,
                    selectedId,
                  );
                  addButton.disabled = !chosen;
                  productButtonState(
                    addButton,
                    t(chosen ? "addToCart" : "chooseOptions"),
                  );
                  const prices = model.variants
                    .filter((v) => v.available)
                    .map((v) => v.price);
                  if (prices.length)
                    wrap.querySelector("[data-product-price]").textContent =
                      window.AiRep24ProductOptions.price(
                        Math.min(...prices),
                        SHOP_CURRENCY,
                        i18n.locale,
                      );
                })
                .catch(() => {
                  if (currentRender !== renderNumber) return;
                  addButton.disabled = true;
                  productButtonState(addButton, t("chooseOnProductPage"));
                  optionBox.textContent = t("optionsUnavailable");
                });
              addButton.onclick = async () => {
                const chosen =
                  optionsModel &&
                  window.AiRep24ProductOptions.selected(
                    optionsModel,
                    selectedId,
                  );
                if (!chosen) return;
                addButton.disabled = true;
                try {
                  await addVariantToCart(chosen.id, 1);
                  renderMessage("assistant", t("addedToCart"));
                  await refreshCartContext();
                  trackCustomerAction("add_to_cart", title, {
                    variant_id: chosen.id,
                    url,
                  });
                  logAnalytics("product_card_add_to_cart", title, {
                    variant_id: chosen.id,
                    url,
                    card: c,
                    cart: currentCartSummary,
                  });
                  await recommendCurrentCart();
                } catch (_e) {
                  logAnalytics("product_card_add_to_cart_failed", title, {
                    reason: "cart_add_failed",
                    variant_id: chosen.id,
                    card: c,
                  });
                  renderMessage("assistant", t("cartAddFailed"));
                } finally {
                  if (addButton.isConnected) addButton.disabled = false;
                }
              };
            }
          }
          renderCurrent();
          const block = document.createElement("div");
          block.className = "msg msg-assistant airep24-product-message";
          block.appendChild(wrap);
          msgContainer.appendChild(block);
          msgContainer.scrollTop = msgContainer.scrollHeight;
        }
        function productTitleTokens(value) {
          const stopWords = new Set([
            "and",
            "the",
            "for",
            "with",
            "skin",
            "sensitive",
            "product",
            "item",
          ]);
          return String(value || "")
            .toLowerCase()
            .replace(/[^a-z0-9\u00c0-\u024f\u0400-\u04ff]+/g, " ")
            .split(/\s+/)
            .filter((token) => token.length > 2 && !stopWords.has(token));
        }
        function productCardMatchesAnswer(card, answerText) {
          const title = card?.title || card?.name || "";
          const normalizedAnswer = String(answerText || "").toLowerCase();
          if (!title || !normalizedAnswer) return false;
          if (normalizedAnswer.includes(String(title).toLowerCase()))
            return true;
          const tokens = productTitleTokens(title);
          const overlap = tokens.filter((token) =>
            normalizedAnswer.includes(token),
          ).length;
          return overlap >= Math.min(2, tokens.length);
        }
        function reconcileProductCards(cards, answerText) {
          if (!Array.isArray(cards) || !cards.length) return [];
          const matched = cards.filter((card) =>
            productCardMatchesAnswer(card, answerText),
          );
          return matched.length ? matched : [];
        }
        function reconcileSuggestedActions(
          actions,
          originalCards,
          visibleCards,
          answerText,
        ) {
          if (!Array.isArray(actions) || !actions.length) return [];
          const hiddenCards = (originalCards || []).filter(
            (card) => !(visibleCards || []).includes(card),
          );
          return actions.filter((action) => {
            const actionText = [
              action?.label,
              action?.prompt,
              action?.payload,
              action?.url,
            ]
              .filter(Boolean)
              .join(" ");
            if (
              originalCards?.length &&
              /^add(?: it| this)? to cart$/i.test(
                String(action?.label || "").trim(),
              )
            )
              return false;
            const pointsToHiddenProduct = hiddenCards.some((card) =>
              productCardMatchesAnswer(card, actionText),
            );
            if (
              pointsToHiddenProduct &&
              !productCardMatchesAnswer(
                hiddenCards.find((card) =>
                  productCardMatchesAnswer(card, actionText),
                ),
                answerText,
              )
            )
              return false;
            return true;
          });
        }
        function renderSuggestedActions(actions) {
          if (!Array.isArray(actions) || !actions.length) return;
          const block = document.createElement("div");
          block.className = "msg msg-assistant airep24-suggestions-message";
          const wrap = document.createElement("div");
          wrap.className = "anna-btns";
          actions.slice(0, 3).forEach((a) => {
            const btn = document.createElement("button");
            const fullLabel = String(
              (a.type === "reply" && (a.payload || a.prompt)) ||
                a.label ||
                a.prompt ||
                "Action",
            );
            btn.type = "button";
            btn.title = fullLabel;
            btn.setAttribute("aria-label", fullLabel);
            const label = document.createElement("span");
            label.textContent = fullLabel;
            btn.appendChild(label);
            const icon = document.createElement("span");
            icon.className = "anna-action-icon";
            icon.innerHTML = productIcon(
              ["navigate", "open_url", "link"].includes(a.type)
                ? "open"
                : "next",
            );
            btn.appendChild(icon);
            btn.onclick = () => {
              const quickNavUrl = quickReplyNavigationUrl(a);
              if (quickNavUrl) {
                navigateWithChat(quickNavUrl);
              } else if ((a.type || "") === "reply") {
                sendQuickQuestion(a.payload || a.prompt || a.label || "");
              } else if (
                (a.type || "") === "link" &&
                (a.payload || "").startsWith("http")
              ) {
                window.open(a.payload, "_blank", "noopener");
              } else if (
                (a.type || "") === "navigate" ||
                (a.type || "") === "open_url"
              ) {
                const url = a.url || a.payload || "";
                const variantId = extractVariantIdFromCartUrl(url);
                if (variantId) {
                  const card = latestProductCards.find(
                    (c) =>
                      String(c.variant_id || c.id || "")
                        .split("/")
                        .pop() === String(variantId),
                  );
                  renderMessage("assistant", t("chooseProductOption"));
                  if (card) renderProductCarousel([card]);
                  return;
                }
                if (url) navigateWithChat(url);
              } else if ((a.type || "") === "scroll_to") {
                const selector = a.selector || a.payload || "";
                const target = selector
                  ? document.querySelector(selector)
                  : null;
                if (target)
                  target.scrollIntoView({ behavior: "smooth", block: "start" });
              } else {
                sendQuickQuestion(a.prompt || a.payload || a.label || "");
              }
            };
            wrap.appendChild(btn);
          });
          block.appendChild(wrap);
          msgContainer.appendChild(block);
          msgContainer.scrollTop = msgContainer.scrollHeight;
        }
        let historyHydrated = false,
          historyHydration = null;
        async function hydrateHistory() {
          if (historyHydrated) return;
          if (historyHydration) return historyHydration;
          const revision = history.length,
            hydrationSession = sessionId;
          historyHydration = (async () => {
            try {
              const resp = await fetch(HISTORY_URL);
              if (!resp.ok) return;
              const items = await resp.json();
              if (!Array.isArray(items)) return;
              // A slow history response must not replace a reply or form added in the meantime.
              if (
                history.length !== revision ||
                sessionId !== hydrationSession
              ) {
                historyHydrated = true;
                return;
              }
              historyHydrated = true;
              if (!items.length) return;
              msgContainer.innerHTML = "";
              history = [];
              for (const item of items) {
                const role = item.role === "human" ? "assistant" : item.role;
                if (isTechnicalMessage(item.content)) continue;
                const structuredPayload =
                  role === "assistant"
                    ? splitStructuredAssistantPayload(item.content)
                    : { text: item.content, suggestions: [], commands: [] };
                renderMessage(role, structuredPayload.text, item.id);
                if (
                  role === "assistant" &&
                  Array.isArray(item.product_cards) &&
                  item.product_cards.length
                ) {
                  const matched = reconcileProductCards(
                    item.product_cards,
                    structuredPayload.text,
                  );
                  if (matched.length)
                    renderProductCarousel(matched, { historical: true });
                }
                renderSuggestedActions(
                  role === "assistant" &&
                    Array.isArray(item.suggested_actions) &&
                    item.suggested_actions.length
                    ? item.suggested_actions
                    : actionsFromStructuredPayload(structuredPayload),
                );
                history.push({
                  role: item.role === "human" ? "assistant" : item.role,
                  content: structuredPayload.text,
                });
                if (item.role === "human" && item.id > lastHumanMsgTime)
                  lastHumanMsgTime = item.id;
              }
              saveHistory();
            } catch (_e) {
            } finally {
              historyHydration = null;
            }
          })();
          return historyHydration;
        }
        async function pollStatus() {
          try {
            const resp = await fetch(
              withQuery(STATUS_URL, { since: lastHumanMsgTime }),
            );
            if (!resp.ok) return;
            const data = await resp.json();
            if (!data || !Array.isArray(data.messages)) return;
            for (const msg of data.messages) {
              if (isTechnicalMessage(msg.content)) continue;
              const structuredPayload = splitStructuredAssistantPayload(
                msg.content,
              );
              renderMessage("assistant", structuredPayload.text, msg.id);
              renderSuggestedActions(
                actionsFromStructuredPayload(structuredPayload),
              );
              history.push({
                role: "assistant",
                content: structuredPayload.text,
              });
              if (msg.id > lastHumanMsgTime) lastHumanMsgTime = msg.id;
            }
            saveHistory();
          } catch (_e) {}
        }
        function ensurePolling() {
          if (pollingTimer) return;
          pollStatus();
          pollingTimer = setInterval(pollStatus, 3000);
        }
        function stopPolling() {
          if (!pollingTimer) return;
          clearInterval(pollingTimer);
          pollingTimer = null;
        }
        function parseSseChunk(state, chunk) {
          const events = [];
          state.buffer += chunk;
          const parts = state.buffer.split("\n\n");
          state.buffer = parts.pop() || "";
          for (const raw of parts) {
            const lines = raw.split("\n");
            let eventName = "message";
            let dataLine = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              if (line.startsWith("data:")) dataLine += line.slice(5).trim();
              if (line.startsWith("0:")) {
                try {
                  events.push({
                    event: "token",
                    data: JSON.parse(line.slice(2).trim()),
                  });
                } catch (_e) {}
              }
            }
            if (dataLine) {
              try {
                events.push({ event: eventName, data: JSON.parse(dataLine) });
              } catch (_e) {
                events.push({ event: eventName, data: dataLine });
              }
            }
          }
          return events;
        }
        function showTyping() {
          removeTyping();
          const div = document.createElement("div");
          div.className = "msg msg-assistant typing-msg";
          div.innerHTML = `
        <div class="typing-indicator">
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
        </div>
      `;
          msgContainer.appendChild(div);
          requestAnimationFrame(() => {
            msgContainer.scrollTop = msgContainer.scrollHeight;
          });
          return div;
        }
        function removeTyping() {
          const typingMsgs = msgContainer.querySelectorAll(".typing-msg");
          typingMsgs.forEach((el) => el.remove());
        }
        function startChat() {
          if (!history.length) {
            renderMessage("assistant", welcomeMessage);
            history.push({ role: "assistant", content: welcomeMessage });
            localStorage.setItem(STORAGE.localHistory, JSON.stringify(history));
          }
          showPresets();
        }
        function showPresets() {
          presetContainer.innerHTML = "";
          presets.slice(0, 3).forEach((p) => {
            const chip = document.createElement("div");
            chip.className = "preset-chip";
            chip.innerText = p.label || p.l || "Preset";
            chip.onclick = () => {
              const quickNavUrl = quickReplyNavigationUrl({
                label: p.label || p.l,
                prompt: p.query || p.q,
                payload: p.payload,
                url: p.url,
              });
              if (quickNavUrl) {
                navigateWithChat(quickNavUrl);
                return;
              }
              sendQuickQuestion(p.query || p.q || p.label || p.l || "");
            };
            presetContainer.appendChild(chip);
          });
        }
        function unlockAudioPlayback() {
          if (audioUnlocked) return;
          audioUnlocked = true;
          try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) {
              const ctx = new Ctx();
              if (ctx.state === "suspended" && ctx.resume)
                ctx.resume().catch(() => {});
              const gain = ctx.createGain();
              gain.gain.value = 0;
              gain.connect(ctx.destination);
              const osc = ctx.createOscillator();
              osc.connect(gain);
              osc.start(0);
              osc.stop(ctx.currentTime + 0.01);
            }
          } catch (_e) {}
        }
        function voiceInputSupported() {
          return Boolean(
            navigator.mediaDevices &&
              navigator.mediaDevices.getUserMedia &&
              (window.AudioContext || window.webkitAudioContext),
          );
        }
        function setVoiceStatus(text) {
          input.placeholder = text || t("typeMessage");
        }
        function updateVoiceControls() {
          const liveActive = Boolean(
            liveSocket || liveContinuousActive || liveAwaitingResponse,
          );
          const preparing = isPreparingMic && voiceMode === "voice";
          if (voiceToggleBtn) {
            voiceToggleBtn.hidden = !voiceModeEnabled;
            voiceToggleBtn.classList.toggle("is-on", voiceMode === "voice");
            voiceToggleBtn.setAttribute(
              "aria-pressed",
              voiceMode !== "off" ? "true" : "false",
            );
            voiceToggleBtn.setAttribute(
              "aria-label",
              voiceMode === "voice" ? t("voiceOn") : t("voiceOff"),
            );
            const voiceIcon = voiceToggleBtn.querySelector("span:first-child");
            const voiceLabel = voiceToggleBtn.querySelector("span:last-child");
            if (voiceIcon)
              voiceIcon.textContent = voiceMode === "voice" ? "🔊" : "🔈";
            if (voiceLabel)
              voiceLabel.textContent =
                voiceMode === "voice" ? t("voice") : t("off");
          }
          if (voiceInputBtn) {
            voiceInputBtn.hidden =
              !voiceModeEnabled ||
              voiceMode !== "voice" ||
              !voiceInputSupported() ||
              !voiceEndpoints.live;
            voiceInputBtn.disabled = isTranscribing;
            voiceInputBtn.classList.toggle(
              "is-listening",
              !preparing && (isListening || liveActive),
            );
            voiceInputBtn.classList.toggle("is-preparing", preparing);
            voiceInputBtn.style.setProperty(
              "--anna-voice-level",
              isListening
                ? voiceInputBtn.style.getPropertyValue("--anna-voice-level") ||
                    "0"
                : "0",
            );
            if (preparing) {
              voiceInputBtn.innerHTML =
                '<span class="anna-voice-dots" aria-hidden="true"><span></span><span></span><span></span></span>';
              voiceInputBtn.title = t("preparingMic");
              voiceInputBtn.setAttribute("aria-label", t("preparingMic"));
            } else if (isListening || liveActive) {
              voiceInputBtn.innerHTML =
                '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"></path><path d="M19 11a7 7 0 0 1-14 0"></path><path d="M12 18v3"></path><path d="M8 21h8"></path></svg><span class="anna-voice-stop-label">Stop</span>';
              voiceInputBtn.title = "Stop voice";
              voiceInputBtn.setAttribute("aria-label", "Stop voice");
            } else {
              voiceInputBtn.innerHTML =
                '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"></path><path d="M19 11a7 7 0 0 1-14 0"></path><path d="M12 18v3"></path><path d="M8 21h8"></path></svg>';
              voiceInputBtn.title = "Speak message";
              voiceInputBtn.setAttribute("aria-label", "Speak message");
            }
          }
        }
        function cleanSpeechText(text) {
          const div = document.createElement("div");
          div.innerHTML = parseCommands(String(text || ""));
          return (div.textContent || div.innerText || "")
            .replace(/\s+/g, " ")
            .trim();
        }
        function isSpeechSentenceEnd(text, index) {
          const ch = text.charAt(index);
          if (!/[.!?…。！？]/.test(ch)) return false;
          const prev = text.charAt(index - 1);
          const next = text.charAt(index + 1);
          if (ch === "." && /\d/.test(prev) && /\d/.test(next)) return false;
          return !next || /\s|["')\]»”]/.test(next);
        }
        function findSpeechChunkCut(text, firstQueued, force) {
          const minSentences = firstQueued ? 2 : 2;
          const maxSentences = firstQueued ? 3 : 3;
          const maxChars = firstQueued ? 520 : 520;
          let count = 0;
          let lastEnd = -1;
          for (let i = 0; i < text.length; i += 1) {
            if (isSpeechSentenceEnd(text, i)) {
              let j = i + 1;
              while (/["')\]»”]/.test(text.charAt(j))) j += 1;
              lastEnd = j;
              count += 1;
              if ((count >= minSentences && j >= 140) || count >= maxSentences)
                return j;
            }
            if (i >= maxChars && lastEnd > 80) return lastEnd;
          }
          if (force) {
            if (lastEnd > 0) return lastEnd;
            if (text.length <= maxChars || !firstQueued) return text.length;
            const slice = text.slice(0, maxChars);
            const soft = Math.max(
              slice.lastIndexOf(", "),
              slice.lastIndexOf("; "),
              slice.lastIndexOf(": "),
              slice.lastIndexOf(" - "),
              slice.lastIndexOf(" "),
            );
            return soft > 120 ? soft : text.length;
          }
          return -1;
        }
        function stopAssistantAudio() {
          speechQueue = [];
          speechQueueRunning = false;
          if (activeAudio) {
            try {
              activeAudio.pause();
              activeAudio.currentTime = 0;
            } catch (_e) {}
            activeAudio = null;
          }
        }
        async function fetchSpeechAudio(item) {
          const clean =
            typeof item === "string" ? item : String((item && item.text) || "");
          const res = await fetch(voiceEndpoints.synthesize, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: clean }),
          });
          if (!res.ok) throw new Error(`tts_http_${res.status}`);
          const payload = await res.json();
          if (!payload?.audioContent) throw new Error("tts_empty_audio");
          const audio = new Audio(
            `data:${payload.mimeType || "audio/mpeg"};base64,${payload.audioContent}`,
          );
          const rate = Number(
            payload.playbackRate || voiceSettings.playbackRate || 1.2,
          );
          if (Number.isFinite(rate) && rate > 0)
            audio.playbackRate = Math.max(0.85, Math.min(1.35, rate));
          return { audio, onStart: item && item.onStart };
        }
        async function playSpeechQueue() {
          if (speechQueueRunning) return;
          speechQueueRunning = true;
          let nextAudioPromise = null;
          while (voiceModeEnabled && audioEnabled) {
            try {
              if (!nextAudioPromise) {
                const next = speechQueue.shift();
                if (!next) break;
                nextAudioPromise =
                  next && typeof next.then === "function"
                    ? next
                    : fetchSpeechAudio(next);
              }
              const item = await nextAudioPromise;
              nextAudioPromise = null;
              activeAudio = item?.audio || item;
              if (!activeAudio || typeof activeAudio.play !== "function") {
                if (item?.onStart) item.onStart();
                continue;
              }
              if (speechQueue.length) {
                const next = speechQueue.shift();
                nextAudioPromise =
                  next && typeof next.then === "function"
                    ? next
                    : fetchSpeechAudio(next);
              }
              await new Promise((resolve) => {
                let started = false;
                const markStarted = () => {
                  if (started) return;
                  started = true;
                  if (item?.onStart) item.onStart();
                };
                activeAudio.onplaying = markStarted;
                activeAudio.onended = resolve;
                activeAudio.onerror = resolve;
                activeAudio.play().then(markStarted).catch(resolve);
              });
            } catch (_e) {
              nextAudioPromise = null;
            }
          }
          speechQueueRunning = false;
          if (voiceModeEnabled && audioEnabled && speechQueue.length)
            playSpeechQueue();
        }
        function createAssistantSpeechStreamer(onFirstAudioReady) {
          let source = "";
          let spokenChars = 0;
          let firstChunkQueued = false;
          let firstAudioStarted = false;
          const firstStartHandler = () => {
            if (firstAudioStarted) return;
            firstAudioStarted = true;
            if (onFirstAudioReady) onFirstAudioReady();
          };
          const queueSpeechChunk = (chunk) => {
            if (!chunk) return;
            if (!firstChunkQueued) {
              firstChunkQueued = true;
              speechQueue.push(
                fetchSpeechAudio({
                  text: chunk,
                  onStart: firstStartHandler,
                }).catch(() => ({ audio: null, onStart: firstStartHandler })),
              );
            } else {
              speechQueue.push(fetchSpeechAudio(chunk));
            }
            playSpeechQueue();
          };
          const maybeQueue = (force) => {
            if (!voiceModeEnabled || !audioEnabled) return;
            const clean = cleanSpeechText(source);
            const trimmed = clean.slice(spokenChars).trimStart();
            if (!trimmed) return;
            const skipped = clean.length - trimmed.length;
            const cut = findSpeechChunkCut(trimmed, firstChunkQueued, force);
            if (cut < 0) return;
            const chunk = trimmed.slice(0, cut).trim();
            if (chunk) {
              queueSpeechChunk(chunk);
              spokenChars = skipped + trimmed.slice(0, cut).length;
            }
          };
          return {
            append(token) {
              source += String(token || "");
              maybeQueue(false);
            },
            setFinal(text) {
              source = String(text || source || "");
              maybeQueue(false);
            },
            finish(text) {
              if (text) source = String(text || "");
              maybeQueue(true);
            },
          };
        }
        function bytesToBase64(bytes) {
          let binary = "";
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode.apply(
              null,
              bytes.subarray(i, i + chunkSize),
            );
          }
          return btoa(binary);
        }
        function base64ToBytes(base64) {
          const binary = atob(String(base64 || ""));
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1)
            bytes[i] = binary.charCodeAt(i);
          return bytes;
        }
        function downsampleBuffer(buffer, inputRate, outputRate) {
          if (outputRate === inputRate) return buffer;
          const ratio = inputRate / outputRate;
          const length = Math.round(buffer.length / ratio);
          const result = new Float32Array(length);
          let offset = 0;
          for (let i = 0; i < length; i += 1) {
            const nextOffset = Math.round((i + 1) * ratio);
            let accum = 0;
            let count = 0;
            for (let j = offset; j < nextOffset && j < buffer.length; j += 1) {
              accum += buffer[j];
              count += 1;
            }
            result[i] = count ? accum / count : 0;
            offset = nextOffset;
          }
          return result;
        }
        function floatToPcm16Base64(floatSamples, sampleRate) {
          const samples = downsampleBuffer(
            floatSamples,
            sampleRate || 16000,
            16000,
          );
          const bytes = new Uint8Array(samples.length * 2);
          const view = new DataView(bytes.buffer);
          for (let i = 0; i < samples.length; i += 1) {
            const value = Math.max(-1, Math.min(1, samples[i]));
            view.setInt16(
              i * 2,
              value < 0 ? value * 0x8000 : value * 0x7fff,
              true,
            );
          }
          return bytesToBase64(bytes);
        }
        function playLivePcmAudio(base64, mimeType) {
          if (!voiceModeEnabled || !audioEnabled || !base64) return;
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return;
          liveOutputContext = liveOutputContext || new Ctx();
          if (
            liveOutputContext.state === "suspended" &&
            liveOutputContext.resume
          ) {
            liveOutputContext.resume().catch(() => {});
          }
          const match = String(mimeType || "").match(/rate=(\d+)/i);
          const sampleRate = match ? Number(match[1]) : 24000;
          const bytes = base64ToBytes(base64);
          const sampleCount = Math.floor(bytes.length / 2);
          if (!sampleCount) return;
          const view = new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
          );
          const audioBuffer = liveOutputContext.createBuffer(
            1,
            sampleCount,
            sampleRate || 24000,
          );
          const channel = audioBuffer.getChannelData(0);
          for (let i = 0; i < sampleCount; i += 1) {
            channel[i] = view.getInt16(i * 2, true) / 32768;
          }
          const source = liveOutputContext.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(liveOutputContext.destination);
          const startAt = Math.max(
            liveOutputContext.currentTime + 0.02,
            liveOutputTime || 0,
          );
          source.start(startAt);
          liveOutputTime = startAt + audioBuffer.duration;
        }
        function cleanupLiveInput() {
          if (silenceTimer) clearTimeout(silenceTimer);
          if (maxRecordTimer) clearTimeout(maxRecordTimer);
          if (liveSilenceTimer) clearTimeout(liveSilenceTimer);
          if (liveMaxTimer) clearTimeout(liveMaxTimer);
          silenceTimer = null;
          maxRecordTimer = null;
          liveSilenceTimer = null;
          liveMaxTimer = null;
          liveAcceptingInput = false;
          if (voiceInputBtn)
            voiceInputBtn.style.setProperty("--anna-voice-level", "0");
          if (liveProcessor) {
            try {
              liveProcessor.disconnect();
            } catch (_e) {}
            liveProcessor = null;
          }
          if (liveSource) {
            try {
              liveSource.disconnect();
            } catch (_e) {}
            liveSource = null;
          }
          if (liveInputContext) {
            try {
              liveInputContext.close();
            } catch (_e) {}
            liveInputContext = null;
          }
          if (liveStream) {
            liveStream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch (_e) {}
            });
            liveStream = null;
          }
          mediaStream = null;
          audioContext = null;
          isListening = false;
        }
        function renderLiveTranscript(text) {
          const clean = String(text || "").trim();
          if (!clean || liveTranscriptRendered) return;
          liveTranscriptRendered = true;
          renderMessage("user", clean);
          history.push({ role: "user", content: clean });
          localStorage.setItem(STORAGE.localHistory, JSON.stringify(history));
        }
        function ensureLiveAssistantMessage() {
          removeTyping();
          if (liveAssistantDiv) return liveAssistantDiv;
          liveAssistantDiv = document.createElement("div");
          liveAssistantDiv.className = "msg msg-assistant";
          msgContainer.appendChild(liveAssistantDiv);
          msgContainer.scrollTop = msgContainer.scrollHeight;
          return liveAssistantDiv;
        }
        function appendLiveAssistantText(text) {
          if (!text) return;
          const div = ensureLiveAssistantMessage();
          liveAssistantText += String(text);
          div.innerHTML = parseCommands(liveAssistantText);
          msgContainer.scrollTop = msgContainer.scrollHeight;
        }
        function resetLiveTurnState() {
          liveAssistantDiv = null;
          liveAssistantText = "";
          liveTranscriptRendered = false;
        }
        function finishLiveTurn() {
          cleanupLiveInput();
          removeTyping();
          if (liveAssistantText.trim()) {
            history.push({
              role: "assistant",
              content: liveAssistantText.trim(),
            });
            localStorage.setItem(STORAGE.localHistory, JSON.stringify(history));
          }
          liveAwaitingResponse = false;
          setAnimationState("idle");
          setVoiceStatus();
          updateVoiceControls();
          if (
            liveContinuousActive &&
            audioEnabled &&
            liveSocket &&
            liveSocket.readyState === WebSocket.OPEN
          ) {
            setTimeout(() => {
              if (
                liveContinuousActive &&
                audioEnabled &&
                !isListening &&
                !liveAwaitingResponse
              )
                startLiveCapture();
            }, 120);
          }
        }
        function handleLiveError(message) {
          cleanupLiveInput();
          liveAwaitingResponse = false;
          liveContinuousActive = false;
          isPreparingMic = false;
          setVoiceStatus();
          removeTyping();
          renderMessage(
            "assistant",
            message ||
              "I could not complete the live voice response. Please try again.",
          );
          setAnimationState("idle");
          updateVoiceControls();
        }
        function openLiveSocket() {
          return new Promise((resolve, reject) => {
            if (liveSocket && liveSocket.readyState === WebSocket.OPEN) {
              resolve(liveSocket);
              return;
            }
            if (!voiceEndpoints.live) {
              reject(new Error("live_endpoint_missing"));
              return;
            }
            const ws = new WebSocket(voiceEndpoints.live);
            let settled = false;
            const fail = (error) => {
              if (!settled) {
                settled = true;
                reject(
                  error instanceof Error
                    ? error
                    : new Error("live_socket_failed"),
                );
              }
            };
            ws.onopen = () => {
              liveSocket = ws;
            };
            ws.onmessage = (event) => {
              let payload = null;
              try {
                payload = JSON.parse(event.data);
              } catch (_e) {
                return;
              }
              if (!payload || !payload.type) return;
              if (
                (payload.type === "ready" ||
                  payload.type === "setup_complete") &&
                !settled
              ) {
                settled = true;
                resolve(ws);
                return;
              }
              if (payload.type === "transcript")
                renderLiveTranscript(payload.text || payload.transcript || "");
              if (payload.type === "text") {
                setAnimationState("talking");
                appendLiveAssistantText(payload.text || payload.delta || "");
              }
              if (payload.type === "audio")
                playLivePcmAudio(
                  payload.data || payload.audioContent,
                  payload.mimeType,
                );
              if (payload.type === "turn_complete") finishLiveTurn();
              if (payload.type === "error")
                handleLiveError(
                  payload.message ||
                    "I could not complete the live voice response. Please try again.",
                );
            };
            ws.onerror = () => fail(new Error("live_socket_error"));
            ws.onclose = () => {
              if (!settled) fail(new Error("live_socket_closed"));
              liveSocket = null;
              if (liveContinuousActive || liveAwaitingResponse || isListening) {
                liveContinuousActive = false;
                liveAwaitingResponse = false;
                cleanupLiveInput();
                isPreparingMic = false;
                setVoiceStatus();
                updateVoiceControls();
              }
            };
            setTimeout(() => fail(new Error("live_socket_timeout")), 12000);
          });
        }
        function scheduleLiveSilenceCheck() {
          if (liveSilenceTimer) clearTimeout(liveSilenceTimer);
          liveSilenceTimer = setTimeout(() => {
            if (!isListening || !liveAcceptingInput) return;
            const elapsed = Date.now() - liveStartedAt;
            const silenceLimit = liveHeardSpeech ? 1400 : 3200;
            if (elapsed > 900 && Date.now() - liveQuietSince > silenceLimit) {
              stopLiveUtterance();
              return;
            }
            scheduleLiveSilenceCheck();
          }, 90);
        }
        async function startLiveCapture() {
          if (
            !liveSocket ||
            liveSocket.readyState !== WebSocket.OPEN ||
            isListening ||
            liveAwaitingResponse
          )
            return;
          try {
            isPreparingMic = true;
            setVoiceStatus(t("preparingMic"));
            updateVoiceControls();
            liveStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
            const Ctx = window.AudioContext || window.webkitAudioContext;
            liveInputContext = new Ctx({ sampleRate: 16000 });
            if (
              liveInputContext.state === "suspended" &&
              liveInputContext.resume
            )
              await liveInputContext.resume().catch(() => {});
            liveSource = liveInputContext.createMediaStreamSource(liveStream);
            liveProcessor = liveInputContext.createScriptProcessor(2048, 1, 1);
            resetLiveTurnState();
            liveStartedAt = Date.now();
            liveQuietSince = liveStartedAt;
            liveHeardSpeech = false;
            liveAcceptingInput = true;
            isPreparingMic = false;
            isListening = true;
            setVoiceStatus(t("listening"));
            setAnimationState("idle");
            updateVoiceControls();
            try {
              liveSocket.send(JSON.stringify({ type: "start" }));
            } catch (_e) {}
            liveProcessor.onaudioprocess = (event) => {
              if (
                !liveAcceptingInput ||
                !liveSocket ||
                liveSocket.readyState !== WebSocket.OPEN
              )
                return;
              const inputData = event.inputBuffer.getChannelData(0);
              let sum = 0;
              for (let i = 0; i < inputData.length; i += 1)
                sum += inputData[i] * inputData[i];
              const rms = Math.sqrt(sum / inputData.length);
              const level = Math.max(0, Math.min(1, rms * 18));
              if (voiceInputBtn)
                voiceInputBtn.style.setProperty(
                  "--anna-voice-level",
                  String(level),
                );
              if (rms > 0.012) {
                liveQuietSince = Date.now();
                liveHeardSpeech = true;
              }
              const audio = floatToPcm16Base64(
                inputData,
                liveInputContext.sampleRate,
              );
              try {
                liveSocket.send(
                  JSON.stringify({
                    type: "audio",
                    data: audio,
                    mimeType: "audio/pcm;rate=16000",
                  }),
                );
              } catch (_e) {}
            };
            liveSource.connect(liveProcessor);
            liveProcessor.connect(liveInputContext.destination);
            scheduleLiveSilenceCheck();
            liveMaxTimer = setTimeout(stopLiveUtterance, 20000);
          } catch (_e) {
            isPreparingMic = false;
            cleanupLiveInput();
            setVoiceStatus();
            updateVoiceControls();
            renderMessage(
              "assistant",
              "Microphone access is not available. Please check your browser microphone permissions or type your message.",
            );
          }
        }
        async function startVoiceInput() {
          if (!voiceModeEnabled || !voiceInputSupported() || isTranscribing)
            return;
          if (
            liveSocket ||
            liveContinuousActive ||
            liveAwaitingResponse ||
            isListening
          ) {
            stopLiveVoice();
            return;
          }
          try {
            unlockAudioPlayback();
            liveContinuousActive = true;
            showTyping();
            setAnimationState("thinking");
            isPreparingMic = true;
            setVoiceStatus(t("preparingMic"));
            updateVoiceControls();
            await openLiveSocket();
            isPreparingMic = false;
            removeTyping();
            await startLiveCapture();
          } catch (_e) {
            handleLiveError(
              "I could not start live voice. Please check your browser microphone permissions and try again, or type your message.",
            );
          }
        }
        function stopLiveUtterance() {
          if (!isListening && !liveAcceptingInput) return;
          cleanupLiveInput();
          liveAwaitingResponse = true;
          setVoiceStatus(t("thinking"));
          showTyping();
          setAnimationState("thinking");
          updateVoiceControls();
          if (liveSocket && liveSocket.readyState === WebSocket.OPEN) {
            try {
              liveSocket.send(JSON.stringify({ type: "end" }));
            } catch (_e) {}
          }
        }
        function stopLiveVoice() {
          liveContinuousActive = false;
          liveAwaitingResponse = false;
          isPreparingMic = false;
          cleanupLiveInput();
          removeTyping();
          setVoiceStatus();
          if (liveSocket) {
            try {
              if (liveSocket.readyState === WebSocket.OPEN)
                liveSocket.send(JSON.stringify({ type: "close" }));
              liveSocket.close();
            } catch (_e) {}
            liveSocket = null;
          }
          if (liveOutputContext) {
            try {
              liveOutputContext.close();
            } catch (_e) {}
            liveOutputContext = null;
          }
          liveOutputTime = 0;
          setAnimationState("idle");
          updateVoiceControls();
        }
        function stopVoiceInput() {
          stopLiveVoice();
        }
        async function renderPacedAssistantText(target, getText, isDone) {
          let rendered = "";
          let renderedIndex = 0;
          let paragraphLength = 0;
          while (!isDone() || renderedIndex < getText().length) {
            const source = getText();
            if (renderedIndex < source.length) {
              const remaining = source.length - renderedIndex;
              const chunkSize = Math.min(2, remaining);
              const chunk = source.substring(
                renderedIndex,
                renderedIndex + chunkSize,
              );
              const newlineIndex = chunk.indexOf("\n");
              const actualChunk =
                newlineIndex !== -1
                  ? chunk.substring(0, newlineIndex + 1)
                  : chunk;
              rendered += actualChunk;
              renderedIndex += actualChunk.length;
              paragraphLength += actualChunk.length;
              target.innerHTML = parseCommands(rendered, true);
              msgContainer.scrollTop = msgContainer.scrollHeight;
              if (actualChunk.includes("\n")) {
                showTyping();
                const pause = Math.min(220, 80 + paragraphLength * 2);
                paragraphLength = 0;
                await new Promise((resolve) => setTimeout(resolve, pause));
                removeTyping();
              } else {
                await new Promise((resolve) =>
                  setTimeout(
                    resolve,
                    Number(voiceSettings.typingDelayMs) || 100,
                  ),
                );
              }
            } else {
              await new Promise((resolve) =>
                setTimeout(resolve, Number(voiceSettings.typingDelayMs) || 100),
              );
            }
          }
          return rendered;
        }
        async function sendMessage(responseLanguage) {
          const text = input.value.trim();
          if (!text) return;
          if (voiceModeEnabled && audioEnabled) unlockAudioPlayback();
          stopAssistantAudio();
          input.value = "";
          renderMessage("user", text);
          history.push({ role: "user", content: text });
          localStorage.setItem(STORAGE.localHistory, JSON.stringify(history));
          presetContainer.innerHTML = "";
          showTyping();
          setAnimationState("thinking");
          try {
            const res = await fetch(CHAT_URL, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId,
                shop: SHOP_DOMAIN,
                visitorId,
                shopifyCustomerId: SHOPIFY_CUSTOMER_ID
                  ? String(SHOPIFY_CUSTOMER_ID)
                  : undefined,
                uiLocale: i18n.locale,
                messages: history.slice(-20),
                ...(typeof responseLanguage === "string"
                  ? { responseLanguage }
                  : {}),
                currentPath: window.location.pathname,
                page: pageContextPayload(),
                actions: recentActions(),
                memory: memoryPayload(),
              }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const contentType = (
              res.headers.get("content-type") || ""
            ).toLowerCase();
            let finalText = "";
            let productCards = null;
            let suggestedActions = [];
            let gotHandoff = false;
            let humanModeActive = false;
            let productCardsRendered = false;
            const renderProductCardsOnce = () => {
              if (productCardsRendered || !productCards || !productCards.length)
                return;
              const visibleCards = reconcileProductCards(
                productCards,
                finalText,
              );
              productCardsRendered = true;
              if (visibleCards.length) renderProductCarousel(visibleCards);
              suggestedActions = reconcileSuggestedActions(
                suggestedActions,
                productCards,
                visibleCards,
                finalText,
              );
            };
            removeTyping();
            const assistDiv = document.createElement("div");
            assistDiv.className = "msg msg-assistant";
            msgContainer.appendChild(assistDiv);
            const voiceGate = voiceModeEnabled && audioEnabled;
            let typingReleased = !voiceGate;
            let releaseTypingTimer = null;
            const releaseTyping = () => {
              if (typingReleased) return;
              typingReleased = true;
              if (releaseTypingTimer) clearTimeout(releaseTypingTimer);
              releaseTypingTimer = null;
            };
            const speech = createAssistantSpeechStreamer(releaseTyping);
            if (voiceGate) {
              assistDiv.innerHTML = `
            <div class="typing-indicator">
              <div class="typing-dot"></div>
              <div class="typing-dot"></div>
              <div class="typing-dot"></div>
            </div>
          `;
              releaseTypingTimer = setTimeout(releaseTyping, 3500);
            }
            setAnimationState("talking");
            if (contentType.includes("application/json")) {
              const payload = await res.json();
              if (payload.humanMode) {
                humanModeActive = true;
                const humanModeText = (payload.text || "").trim();
                if (humanModeText) {
                  assistDiv.innerHTML = parseCommands(humanModeText);
                  history.push({ role: "assistant", content: humanModeText });
                  localStorage.setItem(
                    STORAGE.localHistory,
                    JSON.stringify(history),
                  );
                } else {
                  assistDiv.remove();
                }
                setAnimationState("idle_open");
                ensurePolling();
                return;
              }
              if (payload.text) finalText = payload.text;
              const structuredPayload =
                splitStructuredAssistantPayload(finalText);
              finalText = structuredPayload.text;
              suggestedActions.push(
                ...actionsFromStructuredPayload(structuredPayload),
              );
              if (structuredPayload.memoryUpdate)
                applyMemoryUpdate(structuredPayload.memoryUpdate);
              speech.setFinal(finalText);
              speech.finish(finalText);
              if (!voiceGate) releaseTyping();
              if (voiceGate && !releaseTypingTimer)
                releaseTypingTimer = setTimeout(releaseTyping, 3500);
              if (Array.isArray(payload.product_cards))
                productCards = payload.product_cards;
              if (Array.isArray(payload.suggested_actions))
                suggestedActions = payload.suggested_actions;
              if (payload.memory_update)
                applyMemoryUpdate(payload.memory_update);
              if (payload.handoff_suggested) gotHandoff = true;
              await renderPacedAssistantText(
                assistDiv,
                () => (typingReleased ? finalText || "" : ""),
                () => typingReleased,
              );
            } else if (res.body && res.body.getReader) {
              const reader = res.body.getReader();
              const decoder = new TextDecoder();
              const state = { buffer: "" };
              let streamDone = false;
              const applyStreamEvents = (events) => {
                for (const e of events) {
                  if (e.event === "token") {
                    const token =
                      typeof e.data === "string" ? e.data : e.data?.token || "";
                    const previousVisibleText =
                      splitStructuredAssistantPayload(finalText).text;
                    finalText += token;
                    const nextVisibleText =
                      splitStructuredAssistantPayload(finalText).text;
                    if (nextVisibleText.length > previousVisibleText.length) {
                      speech.append(
                        nextVisibleText.slice(previousVisibleText.length),
                      );
                    }
                  } else if (
                    e.event === "message_done" ||
                    e.event === "message"
                  ) {
                    if (typeof e.data === "string") finalText = e.data;
                    if (e.data && e.data.text) finalText = e.data.text;
                    speech.setFinal(
                      splitStructuredAssistantPayload(finalText).text,
                    );
                    if (Array.isArray(e.data?.product_cards))
                      productCards = e.data.product_cards;
                    if (Array.isArray(e.data?.suggested_actions))
                      suggestedActions = e.data.suggested_actions;
                    if (e.data?.memory_update)
                      applyMemoryUpdate(e.data.memory_update);
                    if (e.data?.human_mode || e.data?.humanMode)
                      humanModeActive = true;
                  } else if (e.event === "human_mode") {
                    humanModeActive = true;
                    if (
                      !finalText.trim() &&
                      e.data?.message &&
                      !isTechnicalMessage(e.data.message)
                    )
                      finalText = e.data.message;
                  } else if (e.event === "product_cards") {
                    if (Array.isArray(e.data)) productCards = e.data;
                    if (Array.isArray(e.data?.cards))
                      productCards = e.data.cards;
                  } else if (e.event === "action" || e.event === "command") {
                    if (e.data) suggestedActions.push(e.data);
                  } else if (e.event === "suggestion") {
                    if (e.data)
                      suggestedActions.push({
                        type: "reply",
                        label: e.data.label,
                        payload: e.data.prompt,
                      });
                  } else if (e.event === "handoff_suggested") {
                    gotHandoff = true;
                  }
                }
              };
              const readStream = (async () => {
                try {
                  while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    applyStreamEvents(
                      parseSseChunk(
                        state,
                        decoder.decode(value, { stream: true }),
                      ),
                    );
                  }
                  applyStreamEvents(parseSseChunk(state, decoder.decode()));
                } finally {
                  speech.finish(
                    splitStructuredAssistantPayload(finalText).text,
                  );
                  if (!voiceGate) releaseTyping();
                  if (voiceGate && !typingReleased)
                    setTimeout(releaseTyping, 1200);
                  streamDone = true;
                }
              })();
              await renderPacedAssistantText(
                assistDiv,
                () =>
                  typingReleased
                    ? splitStructuredAssistantPayload(finalText).text
                    : "",
                () => streamDone && typingReleased,
              );
              await readStream;
            }
            const structuredPayload =
              splitStructuredAssistantPayload(finalText);
            finalText = structuredPayload.text;
            suggestedActions.push(
              ...actionsFromStructuredPayload(structuredPayload),
            );
            if (structuredPayload.memoryUpdate)
              applyMemoryUpdate(structuredPayload.memoryUpdate);
            if (humanModeActive) {
              finalText = finalText.trim();
              if (finalText) {
                assistDiv.innerHTML = parseCommands(finalText);
              } else {
                assistDiv.remove();
              }
              ensurePolling();
            } else if (!finalText.trim()) {
              finalText = t("unavailable");
              assistDiv.innerHTML = parseCommands(finalText);
              logAnalytics("request_failed", "empty_core_response");
            }
            if (finalText.trim() && !isTechnicalMessage(finalText)) {
              history.push({ role: "assistant", content: finalText });
              saveHistory();
            }
            renderProductCardsOnce();
            if (suggestedActions && suggestedActions.length)
              renderSuggestedActions(suggestedActions);
            if (gotHandoff) logAnalytics("handoff_suggested", "runtime_flag");
            if (releaseTypingTimer) clearTimeout(releaseTypingTimer);
            setAnimationState("idle_open");
          } catch (_e) {
            removeTyping();
            const errorDiv = document.createElement("div");
            errorDiv.className = "msg msg-assistant";
            errorDiv.innerText = t("unavailable");
            msgContainer.appendChild(errorDiv);
            msgContainer.scrollTop = msgContainer.scrollHeight;
            logAnalytics("request_failed", "request_failed");
            setAnimationState("idle_open");
          }
        }
        function sendQuickQuestion(text, responseLanguage) {
          const normalized = String(text || "").trim();
          if (!normalized) return;
          input.value = normalized;
          sendMessage(responseLanguage);
        }
        const toggleMinimize = (e) => {
          if (e) {
            e.preventDefault();
            e.stopPropagation();
          }
          isMinimized = true;
          localStorage.setItem(STORAGE.minimized, "true");
          setChatOpen(false);
        };
        function setChatOpen(nextOpen) {
          const wasOpen = isOpen;
          isOpen = Boolean(nextOpen);
          if (wasOpen && !isOpen) {
            avatarCollapsed = false;
            localStorage.removeItem(STORAGE.avatarCollapsed);
          }
          const showClosedAvatar =
            !isOpen && minimizedStyle === "avatar" && !avatarCollapsed;
          const showLauncher =
            (isOpen && showAnimatedAvatar) || showClosedAvatar;
          localStorage.setItem(STORAGE.chatOpen, isOpen ? "true" : "false");
          win.classList.toggle("active", isOpen);
          win.setAttribute("aria-hidden", isOpen ? "false" : "true");
          launcher.setAttribute("aria-expanded", isOpen ? "true" : "false");
          launcher.classList.toggle("window-open", isOpen);
          bubble.style.display = "none";
          launcher.style.display = showLauncher ? "block" : "none";
          launcher.classList.toggle("minimized-state", !showLauncher);
          launcher.classList.toggle("closed-avatar", showClosedAvatar);
          launcher.style.opacity = showLauncher ? "1" : "0";
          launcher.style.transform = showLauncher ? "scale(1)" : "scale(0)";
          compactLauncher.style.display = isOpen ? "none" : "flex";
          compactLauncher.style.opacity = isOpen ? "0" : "1";
          compactLauncher.style.transform = isOpen ? "scale(0)" : "scale(1)";
          setAnimationState(
            isOpen ? "idle_open" : showClosedAvatar ? "launcher" : "compact",
          );
          if (isOpen) {
            input.focus();
            hydrateHistory();
            ensureConsentBanner();
            renderToolbar();
            ensurePolling();
            if (history.length === 0) startChat();
          } else {
            stopLiveVoice();
            stopAssistantAudio();
            stopPolling();
          }
        }
        launcher.onclick = () => {
          if (isOpen) setChatOpen(false);
          else {
            avatarCollapsed = true;
            localStorage.setItem(STORAGE.avatarCollapsed, "true");
            setChatOpen(false);
            compactLauncher.focus();
          }
        };
        closeBtn.onclick = (e) => {
          e.stopPropagation();
          setChatOpen(false);
        };
        bubble.onclick = toggleMinimize;
        minimizeBtn.onclick = toggleMinimize;
        compactLauncher.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          setChatOpen(true);
        };
        if (voiceToggleBtn) {
          voiceToggleBtn.onclick = () => {
            setVoiceMode(nextVoiceMode());
          };
        }
        if (voiceInputBtn) voiceInputBtn.onclick = startVoiceInput;
        updateVoiceControls();
        sendBtn.onclick = sendMessage;
        input.onkeypress = (e) => {
          if (e.key === "Enter") sendMessage();
        };
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape" && isOpen) {
            event.preventDefault();
            setChatOpen(false);
            compactLauncher.focus();
          }
        });
        setChatOpen(false);
        if (history.length > 0) {
          history.forEach((m) => renderMessage(m.role, m.content));
        }
        renderToolbar();
        trackCustomerAction(
          SHOPIFY_PAGE_CONTEXT.product ? "view_product" : "page_view",
          SHOPIFY_PAGE_CONTEXT.product?.title ||
            SHOPIFY_PAGE_CONTEXT.collection?.title ||
            SHOPIFY_PAGE_CONTEXT.title ||
            window.location.pathname,
          pageContextPayload(),
        );
        refreshCartContext();
        startCartWatch();
        if (localStorage.getItem(STORAGE.chatOpen) === "true") {
          isMinimized = false;
          localStorage.setItem(STORAGE.minimized, "false");
          launcher.style.display = "block";
          launcher.classList.remove("minimized-state");
          bubble.style.display = "none";
          compactLauncher.style.display = "none";
          setChatOpen(true);
        } else {
          setAnimationState(
            minimizedStyle === "avatar" && !avatarCollapsed
              ? "launcher"
              : "compact",
          );
        }
      }
    })();
  },
  { once: true },
);
