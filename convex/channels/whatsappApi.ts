import { whatsAppErrorMessage } from "../lib/whatsapp";

const DEFAULT_GRAPH_VERSION = "v21.0";

export type WhatsAppTextPayload = {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "text";
  text: { preview_url: false; body: string };
};

export type WhatsAppTemplatePayload = {
  messaging_product: "whatsapp";
  to: string;
  type: "template";
  template: {
    name: string;
    language: { code: string };
    components?: Array<{
      type: "body";
      parameters: Array<{ type: "text"; text: string }>;
    }>;
  };
};

export function buildTextPayload(to: string, text: string): WhatsAppTextPayload {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: false, body: text },
  };
}

export function buildTemplatePayload(
  to: string,
  name: string,
  languageCode: string,
  bodyParams?: string[],
): WhatsAppTemplatePayload {
  const params = (bodyParams ?? []).map((value) => String(value));
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name,
      language: { code: languageCode },
      ...(params.length > 0
        ? {
            components: [
              {
                type: "body" as const,
                parameters: params.map((text) => ({ type: "text" as const, text })),
              },
            ],
          }
        : {}),
    },
  };
}

export type SendWhatsAppResult = { messageId: string };

/**
 * POST one message to the Meta WhatsApp Cloud API. Throws an Error with a
 * human-readable message when Meta rejects the request.
 */
export async function sendWhatsAppPayload(opts: {
  phoneNumberId: string;
  accessToken: string;
  payload: WhatsAppTextPayload | WhatsAppTemplatePayload;
  fetchImpl?: typeof fetch;
}): Promise<SendWhatsAppResult> {
  const version = process.env.META_GRAPH_VERSION ?? DEFAULT_GRAPH_VERSION;
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(opts.phoneNumberId)}/messages`;
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${opts.accessToken}`,
    },
    body: JSON.stringify(opts.payload),
  });
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(whatsAppErrorMessage(response.status, bodyText));
  }
  let messageId = "";
  try {
    const data = JSON.parse(bodyText) as { messages?: Array<{ id?: string }> };
    messageId = data.messages?.[0]?.id ?? "";
  } catch {
    messageId = "";
  }
  if (!messageId) {
    throw new Error("WhatsApp accepted the request but returned no message id.");
  }
  return { messageId };
}
