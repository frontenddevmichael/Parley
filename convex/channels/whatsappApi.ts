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

function graphBase(): string {
  return `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? DEFAULT_GRAPH_VERSION}`;
}

function metaDetail(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
    const detail = parsed.error?.message?.trim();
    if (detail) return detail.slice(0, 200);
  } catch {
    // Fall through to the HTTP status.
  }
  return `HTTP ${status}`;
}

/** Exchange the Embedded Signup code for a long-lived WhatsApp access token. */
export async function exchangeSignupCode(opts: {
  appId: string;
  appSecret: string;
  code: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const params = new URLSearchParams({
    client_id: opts.appId,
    client_secret: opts.appSecret,
    code: opts.code,
  });
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(`${graphBase()}/oauth/access_token?${params.toString()}`);
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(`WhatsApp could not connect: ${metaDetail(response.status, bodyText)}`);
  }
  let token = "";
  try {
    const data = JSON.parse(bodyText) as { access_token?: string };
    token = data.access_token ?? "";
  } catch {
    token = "";
  }
  if (!token) throw new Error("WhatsApp did not return an access token. Try again.");
  return token;
}

export type WhatsAppPhoneProfile = { displayPhoneNumber: string; verifiedName: string };

/** Read the phone number label Meta shows for the connected number. */
export async function fetchPhoneNumberProfile(opts: {
  phoneNumberId: string;
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppPhoneProfile> {
  const params = new URLSearchParams({
    fields: "display_phone_number,verified_name",
    access_token: opts.accessToken,
  });
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(
    `${graphBase()}/${encodeURIComponent(opts.phoneNumberId)}?${params.toString()}`,
  );
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(`WhatsApp could not read the phone number: ${metaDetail(response.status, bodyText)}`);
  }
  try {
    const data = JSON.parse(bodyText) as { display_phone_number?: string; verified_name?: string };
    return {
      displayPhoneNumber: data.display_phone_number?.trim() ?? "",
      verifiedName: data.verified_name?.trim() ?? "",
    };
  } catch {
    return { displayPhoneNumber: "", verifiedName: "" };
  }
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
