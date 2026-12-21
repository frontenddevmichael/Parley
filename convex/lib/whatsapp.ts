const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  let out = "";
  for (const b of new Uint8Array(buffer)) out += b.toString(16).padStart(2, "0");
  return out;
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | undefined,
): Promise<boolean> {
  if (!appSecret || !signatureHeader) return false;
  const provided = signatureHeader.trim().toLowerCase();
  if (!provided.startsWith("sha256=")) return false;
  const hex = provided.slice("sha256=".length);
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  return safeEqual(toHex(signature), hex);
}

export function verifyChallenge(params: {
  mode: string | null;
  token: string | null;
  challenge: string | null;
  verifyToken: string | undefined;
}): string | null {
  if (!params.verifyToken) return null;
  if (params.mode !== "subscribe") return null;
  if (!params.token || !params.challenge) return null;
  if (!safeEqual(params.token, params.verifyToken)) return null;
  return params.challenge;
}

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WHATSAPP_WINDOW_CLOSED_MESSAGE =
  "The 24-hour window is closed. WhatsApp only allows an approved template message until the customer writes again.";

/** True while free-form text may be sent: 24 hours after the customer's last message. */
export function isWithinServiceWindow(
  lastCustomerMessageAt: number | null | undefined,
  now = Date.now(),
): boolean {
  if (!lastCustomerMessageAt) return false;
  return now - lastCustomerMessageAt < WHATSAPP_WINDOW_MS;
}

type MetaErrorBody = { error?: { message?: string; code?: number; error_subcode?: number } };

/** Turn a Meta Graph API error response into a short, actionable message. */
export function whatsAppErrorMessage(status: number, bodyText: string): string {
  let parsed: MetaErrorBody | null = null;
  try {
    parsed = JSON.parse(bodyText) as MetaErrorBody;
  } catch {
    parsed = null;
  }
  const code = parsed?.error?.code;
  const detail = parsed?.error?.message?.trim().slice(0, 200);
  if (code === 131047) return WHATSAPP_WINDOW_CLOSED_MESSAGE;
  if (status === 401 || code === 190) {
    return "WhatsApp rejected the access token. Reconnect WhatsApp on the Channels screen.";
  }
  if (code === 132000 || code === 132001 || code === 132005 || code === 132007 || code === 132012) {
    return "WhatsApp rejected the template. Check that it is approved and that its parameters match.";
  }
  if (detail) return `WhatsApp could not send the message: ${detail}`;
  return `WhatsApp could not send the message (HTTP ${status}).`;
}

/** Normalize an owner phone number to WhatsApp digits (E.164 without the plus). */
export function normalizeOwnerPhone(value: string): string | null {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("0") && digits.length === 11) return `234${digits.slice(1)}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export type InboundWhatsAppAudio = {
  id: string;
  mimeType: string;
};

export type InboundWhatsAppMessage = {
  phoneNumberId: string;
  messageId: string;
  from: string;
  profileName?: string;
  text: string;
  audio?: InboundWhatsAppAudio;
};

const MEDIA_LABELS: Record<string, string> = {
  image: "an image",
  document: "a document",
  audio: "a voice note or audio",
  video: "a video",
  sticker: "a sticker",
  location: "a location",
  contacts: "a contact card",
};

type WebhookPayload = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: unknown };
        contacts?: Array<{ wa_id?: unknown; profile?: { name?: unknown } }>;
        messages?: Array<{
          id?: unknown;
          from?: unknown;
          type?: unknown;
          text?: { body?: unknown };
          audio?: { id?: unknown; mime_type?: unknown };
        }>;
      };
    }>;
  }>;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function parseInboundMessages(payload: unknown): InboundWhatsAppMessage[] {
  const messages: InboundWhatsAppMessage[] = [];
  const data = payload as WebhookPayload;
  if (!data || !Array.isArray(data.entry)) return messages;
  for (const entry of data.entry) {
    if (!entry || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      const value = change?.value;
      if (!value) continue;
      const phoneNumberId = asString(value.metadata?.phone_number_id);
      if (!phoneNumberId) continue;
      const names = new Map<string, string>();
      for (const contact of value.contacts ?? []) {
        const waId = asString(contact?.wa_id);
        const name = asString(contact?.profile?.name);
        if (waId && name) names.set(waId, name);
      }
      for (const message of value.messages ?? []) {
        const messageId = asString(message?.id);
        const from = asString(message?.from);
        if (!messageId || !from) continue;
        const textBody = asString(message.text?.body);
        const type = asString(message.type) ?? "text";
        let text = textBody ?? "";
        if (!text && type !== "text") {
          const label = MEDIA_LABELS[type];
          text = label
            ? `[Customer sent ${label}]`
            : "[Customer sent a message this channel cannot read yet]";
        }
        if (!text) continue;
        const audioId = type === "audio" ? asString(message.audio?.id) : null;
        const audioMime = asString(message.audio?.mime_type) ?? "audio/ogg";
        messages.push({
          phoneNumberId,
          messageId,
          from,
          ...(names.has(from) ? { profileName: names.get(from) } : {}),
          text,
          ...(audioId ? { audio: { id: audioId, mimeType: audioMime } } : {}),
        });
      }
    }
  }
  return messages;
}
