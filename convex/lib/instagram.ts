type MetaErrorBody = { error?: { message?: string; code?: number; error_subcode?: number } };

export const INSTAGRAM_WINDOW_CLOSED_MESSAGE =
  "The 24-hour window is closed. Instagram only allows a reply within 24 hours of the customer's last message.";

/** Turn a Meta Graph API error response into a short, actionable message. */
export function instagramErrorMessage(status: number, bodyText: string): string {
  let parsed: MetaErrorBody | null = null;
  try {
    parsed = JSON.parse(bodyText) as MetaErrorBody;
  } catch {
    parsed = null;
  }
  const code = parsed?.error?.code;
  const subcode = parsed?.error?.error_subcode;
  const detail = parsed?.error?.message?.trim().slice(0, 200);
  if (subcode === 2534022 || (code === 10 && detail && /window/i.test(detail))) {
    return INSTAGRAM_WINDOW_CLOSED_MESSAGE;
  }
  if (status === 401 || code === 190 || code === 102) {
    return "Instagram rejected the access token. Reconnect Instagram on the Channels screen.";
  }
  if (code === 551) {
    return "Instagram could not deliver the message because the customer is not available.";
  }
  if (detail) return `Instagram could not send the message: ${detail}`;
  return `Instagram could not send the message (HTTP ${status}).`;
}

export type InboundInstagramMessage = {
  accountId: string;
  messageId: string;
  from: string;
  profileName?: string;
  text: string;
};

type InstagramEvent = {
  sender?: { id?: unknown; name?: unknown };
  recipient?: { id?: unknown };
  message?: {
    mid?: unknown;
    text?: unknown;
    is_echo?: unknown;
    attachments?: unknown;
  };
};

type WebhookPayload = {
  entry?: Array<{
    id?: unknown;
    messaging?: InstagramEvent[];
    changes?: Array<{ field?: unknown; value?: InstagramEvent }>;
  }>;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Parse Meta Instagram messaging webhooks. Supports both the `messaging` array
 * and `changes` (field "messages") formats, skips echoes, and maps attachments
 * to plain text.
 */
export function parseInboundInstagramMessages(payload: unknown): InboundInstagramMessage[] {
  const messages: InboundInstagramMessage[] = [];
  const data = payload as WebhookPayload;
  if (!data || !Array.isArray(data.entry)) return messages;

  const seen = new Set<string>();
  for (const entry of data.entry) {
    if (!entry) continue;
    const entryId = asString(entry.id);
    const events: InstagramEvent[] = [];
    if (Array.isArray(entry.messaging)) events.push(...entry.messaging);
    if (Array.isArray(entry.changes)) {
      for (const change of entry.changes) {
        if (!change?.value) continue;
        if (change.field && change.field !== "messages") continue;
        events.push(change.value);
      }
    }
    for (const event of events) {
      if (!event || !event.message) continue;
      if (event.message.is_echo === true) continue;
      const messageId = asString(event.message.mid);
      const from = asString(event.sender?.id);
      if (!messageId || !from) continue;
      const accountId = entryId ?? asString(event.recipient?.id);
      if (!accountId) continue;
      if (seen.has(messageId)) continue;
      let text = asString(event.message.text) ?? "";
      if (!text) {
        const attachments = event.message.attachments;
        if (Array.isArray(attachments) && attachments.length > 0) {
          text = "[Customer sent an attachment]";
        }
      }
      if (!text) continue;
      seen.add(messageId);
      const profileName = asString(event.sender?.name);
      messages.push({
        accountId,
        messageId,
        from,
        ...(profileName ? { profileName } : {}),
        text,
      });
    }
  }
  return messages;
}
