import { ConvexClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

declare const __PARLEY_API_BASE__: string;
declare const __PARLEY_CONVEX_URL__: string;

type WidgetMessage = {
  _id: string;
  role: "customer" | "bot" | "owner";
  content: string;
  streaming: boolean;
  audioUrl?: string | null;
  sources: Array<{ _id: string; statement: string }>;
};

type WidgetHistory = {
  conversation: {
    status: "open" | "handoff" | "owner" | "resolved";
    visitor: { name?: string; phone?: string; email?: string; label: string };
  };
  config: {
    botName: string;
    accent: string;
    position: "right" | "left";
    greeting: string;
    showSources: boolean;
    logoUrl: string | null;
    branding: {
      name: string;
      accent: string | null;
      logoUrl: string | null;
      customDomain: string | null;
    } | null;
  };
  messages: WidgetMessage[];
};

(function () {
  const script = document.currentScript as HTMLScriptElement | null;
  const publicKey = script?.dataset.bot ?? "";
  if (!publicKey) return;
  if (document.getElementById("parley-widget-host")) return;

  const host = document.createElement("div");
  host.id = "parley-widget-host";
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000;";
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  const storageKey = `parley-widget:${publicKey}`;
  let token: string | null = null;
  try {
    token = localStorage.getItem(storageKey);
  } catch {
    token = null;
  }

  const client = new ConvexClient(__PARLEY_CONVEX_URL__);
  let history: WidgetHistory | null = null;
  let historyLoading = true;
  let open = false;
  let sending = false;
  let errorText = "";
  let draft = "";
  let contactName = "";
  let contactPhone = "";
  let contactEmail = "";
  let contactSent = false;
  let contactError = "";
  let unsubscribe: (() => void) | null = null;
  let started = false;
  let recording = false;
  let voiceBusy = false;
  let mediaRecorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let recordStartedAt = 0;

  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    .wrap { position: fixed; bottom: 20px; pointer-events: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; }
    .wrap.left { left: 20px; align-items: flex-start; }
    .wrap.right { right: 20px; }
    .launcher { width: 56px; height: 56px; border-radius: 50%; border: 0; cursor: pointer; color: #fff; font-size: 22px; box-shadow: 0 6px 20px rgba(0,0,0,0.18); display: flex; align-items: center; justify-content: center; }
    .panel { width: 360px; max-width: calc(100vw - 32px); height: 520px; max-height: calc(100vh - 100px); background: #fff; color: #1a1c1e; border-radius: 16px; box-shadow: 0 12px 40px rgba(0,0,0,0.2); display: flex; flex-direction: column; overflow: hidden; }
    .head { padding: 14px 16px; color: #fff; display: flex; align-items: center; gap: 10px; }
    .head img { width: 28px; height: 28px; border-radius: 8px; object-fit: cover; background: rgba(255,255,255,0.2); }
    .head .name { font-size: 15px; font-weight: 600; flex: 1; }
    .head button { background: transparent; border: 0; color: #fff; font-size: 20px; cursor: pointer; line-height: 1; }
    .msgs { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: #f6f7f8; }
    .bubble { max-width: 85%; padding: 9px 12px; border-radius: 12px; font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-wrap: break-word; }
    .customer { align-self: flex-end; background: #1a1c1e; color: #fff; }
    .bot, .owner { align-self: flex-start; background: #fff; color: #1a1c1e; box-shadow: 0 0 0 1px rgba(0,0,0,0.06); }
    .sources { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 4px; }
    .source { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: #eef0f2; color: #555; }
    .note { font-size: 12px; color: #6b7280; text-align: center; }
    .composer { display: flex; gap: 8px; padding: 10px; background: #fff; border-top: 1px solid #e5e7eb; }
    .composer input { flex: 1; min-width: 0; border: 1px solid #d9dde3; border-radius: 10px; padding: 9px 11px; font-size: 14px; outline: none; }
    .composer input:focus { border-color: #1a1c1e; }
    .composer button { border: 0; border-radius: 10px; padding: 0 14px; color: #fff; font-size: 14px; cursor: pointer; }
    .composer button:disabled { opacity: 0.5; cursor: default; }
    .rec { background: #eef0f2; color: #1a1c1e; border: 0; border-radius: 10px; padding: 0 10px; font-size: 12px; cursor: pointer; }
    .rec.on { background: #b42318; color: #fff; }
    .bubble audio { display: block; width: 220px; max-width: 100%; margin-bottom: 4px; }
    .contact { background: #fff; border-top: 1px solid #e5e7eb; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
    .contact p { margin: 0; font-size: 12px; color: #555; }
    .contact input { border: 1px solid #d9dde3; border-radius: 8px; padding: 7px 9px; font-size: 13px; }
    .contact button { border: 0; border-radius: 8px; padding: 8px 10px; color: #fff; font-size: 13px; cursor: pointer; }
    .err { color: #b42318; font-size: 12px; padding: 0 10px 8px; background: #fff; }
    .foot { font-size: 10px; color: #8a8f98; text-align: center; padding: 4px 10px 8px; background: #fff; }
    @media (prefers-reduced-motion: no-preference) { .panel { transition: opacity 120ms ease; } }
  `;
  shadow.appendChild(style);

  const root = document.createElement("div");
  shadow.appendChild(root);

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render() {
    root.textContent = "";
    const config = history?.config;
    const accent = config?.branding?.accent ?? config?.accent ?? "#0E8F63";
    const wrap = el("div", `wrap ${config?.position ?? "right"}`);
    if (open) {
      const panel = el("div", "panel");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", config?.botName ?? "Chat");
      const head = el("div", "head");
      head.style.background = accent;
      if (config?.logoUrl) {
        const img = el("img");
        img.src = config.logoUrl;
        img.alt = "";
        head.appendChild(img);
      }
      head.appendChild(el("span", "name", config?.botName ?? "Chat"));
      const close = el("button", "", "×");
      close.setAttribute("aria-label", "Close chat");
      close.addEventListener("click", () => setOpen(false));
      head.appendChild(close);
      panel.appendChild(head);

      const msgs = el("div", "msgs");
      msgs.setAttribute("aria-live", "polite");
      if (historyLoading) {
        msgs.appendChild(el("div", "note", "Loading…"));
      } else if (!history) {
        msgs.appendChild(el("div", "note", "Chat is unavailable right now."));
      } else {
        if (history.messages.length === 0) {
          const greeting = el("div", "bubble bot", config?.greeting ?? "Hi! How can I help?");
          msgs.appendChild(greeting);
        }
        for (const message of history.messages) {
          const bubble = el("div", `bubble ${message.role === "customer" ? "customer" : message.role === "owner" ? "owner" : "bot"}`);
          if (message.audioUrl) {
            const audio = el("audio");
            audio.controls = true;
            audio.src = message.audioUrl;
            audio.setAttribute("aria-label", "Voice note");
            bubble.appendChild(audio);
          }
          const text = message.content || (message.streaming ? "…" : "");
          if (text) bubble.appendChild(document.createTextNode(text));
          if (message.sources.length > 0) {
            const sources = el("div", "sources");
            for (const source of message.sources) {
              sources.appendChild(el("span", "source", source.statement.slice(0, 60)));
            }
            bubble.appendChild(sources);
          }
          msgs.appendChild(bubble);
        }
      }
      panel.appendChild(msgs);

      if (
        history &&
        history.conversation.status === "handoff" &&
        !contactSent &&
        !history.conversation.visitor.phone &&
        !history.conversation.visitor.email
      ) {
        const contact = el("div", "contact");
        contact.appendChild(el("p", "", "Leave your phone or email and the team will reply here."));
        const nameInput = el("input");
        nameInput.placeholder = "Your name (optional)";
        nameInput.value = contactName;
        nameInput.setAttribute("aria-label", "Your name");
        nameInput.addEventListener("input", () => {
          contactName = nameInput.value;
        });
        const phoneInput = el("input");
        phoneInput.placeholder = "Phone number";
        phoneInput.value = contactPhone;
        phoneInput.setAttribute("aria-label", "Phone number");
        phoneInput.addEventListener("input", () => {
          contactPhone = phoneInput.value;
        });
        const emailInput = el("input");
        emailInput.placeholder = "Email";
        emailInput.value = contactEmail;
        emailInput.setAttribute("aria-label", "Email");
        emailInput.addEventListener("input", () => {
          contactEmail = emailInput.value;
        });
        const sendContact = el("button", "", "Send contact details");
        sendContact.style.background = accent;
        sendContact.addEventListener("click", async () => {
          if (!token) return;
          contactError = "";
          try {
            const result = await client.mutation(api.widget.captureContact, {
              token,
              name: contactName || undefined,
              phone: contactPhone || undefined,
              email: contactEmail || undefined,
            });
            if (result.ok) {
              contactSent = true;
            } else {
              contactError = result.error ?? "Could not save your details.";
            }
          } catch {
            contactError = "Could not save your details.";
          }
          render();
        });
        contact.appendChild(nameInput);
        contact.appendChild(phoneInput);
        contact.appendChild(emailInput);
        contact.appendChild(sendContact);
        panel.appendChild(contact);
      }
      if (contactError) panel.appendChild(el("div", "err", contactError));
      if (errorText) panel.appendChild(el("div", "err", errorText));

      const composer = el("form", "composer");
      const input = el("input");
      input.placeholder = "Ask a question";
      input.setAttribute("aria-label", "Message");
      input.value = draft;
      input.addEventListener("input", () => {
        draft = input.value;
      });
      const canRecord = typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
      if (canRecord) {
        const rec = el("button", `rec${recording ? " on" : ""}`, voiceBusy ? "…" : recording ? "Stop" : "Voice");
        rec.type = "button";
        rec.disabled = voiceBusy || sending;
        rec.setAttribute("aria-label", recording ? "Stop recording" : "Record voice note");
        rec.addEventListener("click", () => void toggleRecording());
        composer.appendChild(rec);
      }
      const send = el("button", "", sending ? "…" : "Send");
      send.type = "submit";
      send.disabled = sending || recording || voiceBusy || !draft.trim();
      send.style.background = accent;
      composer.appendChild(input);
      composer.appendChild(send);
      composer.addEventListener("submit", async (event) => {
        event.preventDefault();
        await submit();
      });
      panel.appendChild(composer);
      const footText = config?.branding?.name ? config.branding.name : "Powered by Parley";
      panel.appendChild(el("div", "foot", footText));
      wrap.appendChild(panel);
    }

    const launcher = el("button", "launcher");
    launcher.style.background = accent;
    launcher.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    launcher.textContent = open ? "×" : "";
    if (!open) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "26");
      svg.setAttribute("height", "26");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.8");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z");
      svg.appendChild(path);
      launcher.appendChild(svg);
    }
    launcher.addEventListener("click", () => setOpen(!open));
    wrap.appendChild(launcher);
    root.appendChild(wrap);
  }

  function pickAudioMime(): string {
    const candidates = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    }
    return "";
  }

  async function toggleRecording() {
    if (voiceBusy) return;
    if (recording && mediaRecorder) {
      mediaRecorder.stop();
      return;
    }
    if (!token) return;
    errorText = "";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickAudioMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recordedChunks = [];
      mediaRecorder = rec;
      rec.ondataavailable = (event) => {
        if (event.data.size > 0) recordedChunks.push(event.data);
      };
      rec.onstop = () => {
        recording = false;
        const durationMs = Date.now() - recordStartedAt;
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(recordedChunks, { type: rec.mimeType || mime || "audio/webm" });
        recordedChunks = [];
        mediaRecorder = null;
        render();
        void uploadVoice(blob, durationMs);
      };
      rec.start();
      recordStartedAt = Date.now();
      recording = true;
      render();
    } catch {
      errorText = "Microphone access was blocked. Allow it in your browser and try again.";
      render();
    }
  }

  async function uploadVoice(blob: Blob, durationMs: number) {
    if (!token) return;
    if (blob.size === 0) {
      errorText = "That recording was empty. Try again.";
      render();
      return;
    }
    voiceBusy = true;
    errorText = "";
    render();
    try {
      const upload = (await client.mutation(api.widget.createVoiceUpload, { token })) as {
        uploadUrl?: string;
        error?: string;
      };
      if (!upload.uploadUrl) {
        errorText = upload.error ?? "Could not upload your voice note.";
        return;
      }
      const response = await fetch(upload.uploadUrl, {
        method: "POST",
        headers: { "content-type": blob.type || "audio/webm" },
        body: blob,
      });
      if (!response.ok) {
        errorText = "Could not upload your voice note. Try again.";
        return;
      }
      const uploaded = (await response.json()) as { storageId?: string };
      if (!uploaded.storageId) {
        errorText = "Could not upload your voice note. Try again.";
        return;
      }
      const result = (await client.action(api.widget.sendVoice, {
        token,
        storageId: uploaded.storageId as never,
        durationMs,
      })) as { ok: boolean; error?: string };
      if (!result.ok) errorText = result.error ?? "Could not send your voice note.";
    } catch {
      errorText = "Could not send your voice note. Check your connection and try again.";
    } finally {
      voiceBusy = false;
      render();
    }
  }

  async function submit() {
    if (!token || !draft.trim() || sending || recording || voiceBusy) return;
    const text = draft.trim();
    draft = "";
    sending = true;
    errorText = "";
    render();
    try {
      const result = await client.action(api.widget.send, { token, text });
      if (!result.ok) errorText = result.error ?? "Could not send your message.";
    } catch {
      errorText = "Could not send your message. Check your connection and try again.";
    } finally {
      sending = false;
      render();
    }
  }

  function subscribe() {
    if (!token || unsubscribe) return;
    unsubscribe = client.onUpdate(api.widget.history, { token }, (value) => {
      history = (value as WidgetHistory | null) ?? null;
      historyLoading = false;
      if (!history) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // Ignore storage failures.
        }
        token = null;
        unsubscribe?.();
        unsubscribe = null;
        startSession();
        return;
      }
      render();
    });
  }

  async function startSession() {
    if (started && token) return;
    started = true;
    historyLoading = true;
    render();
    if (token) {
      subscribe();
      return;
    }
    try {
      const response = await fetch(`${__PARLEY_API_BASE__.replace(/\/$/, "")}/widget/session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publicKey }),
      });
      const data = (await response.json()) as { token?: string; error?: string };
      if (!response.ok || !data.token) {
        historyLoading = false;
        history = null;
        errorText = "";
        render();
        return;
      }
      token = data.token;
      try {
        localStorage.setItem(storageKey, token);
      } catch {
        // Ignore storage failures.
      }
      subscribe();
    } catch {
      historyLoading = false;
      history = null;
      render();
    }
  }

  function setOpen(next: boolean) {
    open = next;
    if (open) void startSession();
    render();
  }

  render();

  void client
    .mutation(api.widget.heartbeat, { publicKey, domain: location.hostname })
    .catch(() => undefined);

  (window as unknown as { ParleyWidget?: { version: string; open: () => void; close: () => void } }).ParleyWidget = {
    version: "1.0.0",
    open: () => setOpen(true),
    close: () => setOpen(false),
  };
})();
