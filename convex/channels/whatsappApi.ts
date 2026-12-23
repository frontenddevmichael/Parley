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

export type WhatsAppAudioPayload = {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "audio";
  audio: { id: string };
};

export function buildAudioPayload(to: string, mediaId: string): WhatsAppAudioPayload {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "audio",
    audio: { id: mediaId },
  };
}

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

export type WhatsAppWabaPhoneNumber = {
  id: string;
  displayPhoneNumber: string;
  verifiedName: string;
};

/** List the business phone numbers attached to a WhatsApp Business Account. */
export async function fetchWabaPhoneNumbers(opts: {
  wabaId: string;
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppWabaPhoneNumber[]> {
  const params = new URLSearchParams({
    fields: "id,display_phone_number,verified_name",
    access_token: opts.accessToken,
  });
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(
    `${graphBase()}/${encodeURIComponent(opts.wabaId)}/phone_numbers?${params.toString()}`,
  );
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(`WhatsApp could not read the phone numbers: ${metaDetail(response.status, bodyText)}`);
  }
  let data: {
    data?: Array<{ id?: string; display_phone_number?: string; verified_name?: string }>;
  } = {};
  try {
    data = JSON.parse(bodyText) as typeof data;
  } catch {
    data = {};
  }
  return (data.data ?? [])
    .filter((row): row is { id: string; display_phone_number?: string; verified_name?: string } =>
      typeof row.id === "string" && row.id.length > 0,
    )
    .map((row) => ({
      id: row.id,
      displayPhoneNumber: row.display_phone_number?.trim() ?? "",
      verifiedName: row.verified_name?.trim() ?? "",
    }));
}

export type SendWhatsAppResult = { messageId: string };

/**
 * POST one message to the Meta WhatsApp Cloud API. Throws an Error with a
 * human-readable message when Meta rejects the request.
 */
export async function sendWhatsAppPayload(opts: {
  phoneNumberId: string;
  accessToken: string;
  payload: WhatsAppTextPayload | WhatsAppTemplatePayload | WhatsAppAudioPayload;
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

/** Download inbound media from Meta: resolve the media id, then fetch the bytes. */
export async function downloadWhatsAppMedia(opts: {
  mediaId: string;
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ blob: Blob; mimeType: string }> {
  const doFetch = opts.fetchImpl ?? fetch;
  const metaResponse = await doFetch(`${graphBase()}/${encodeURIComponent(opts.mediaId)}`, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  const metaText = await metaResponse.text();
  if (!metaResponse.ok) {
    throw new Error(`WhatsApp could not load the media: ${metaDetail(metaResponse.status, metaText)}`);
  }
  let mediaUrl = "";
  let mimeType = "";
  try {
    const data = JSON.parse(metaText) as { url?: string; mime_type?: string };
    mediaUrl = data.url ?? "";
    mimeType = data.mime_type ?? "";
  } catch {
    mediaUrl = "";
  }
  if (!mediaUrl) throw new Error("WhatsApp did not return a download address for the media.");
  const fileResponse = await doFetch(mediaUrl, {
    headers: { authorization: `Bearer ${opts.accessToken}` },
  });
  if (!fileResponse.ok) {
    throw new Error(`WhatsApp media download failed (HTTP ${fileResponse.status}).`);
  }
  const rawType = fileResponse.headers.get("content-type")?.trim();
  const blob = await fileResponse.blob();
  const finalBlob = rawType && !blob.type ? new Blob([blob], { type: rawType }) : blob;
  return { blob: finalBlob, mimeType: rawType || mimeType || finalBlob.type || "audio/ogg" };
}

/** Upload one audio file to Meta and return its media id. */
export async function uploadWhatsAppMedia(opts: {
  phoneNumberId: string;
  accessToken: string;
  audio: Blob;
  filename: string;
  mimeType: string;
  fetchImpl?: typeof fetch;
}): Promise<{ mediaId: string }> {
  const version = process.env.META_GRAPH_VERSION ?? DEFAULT_GRAPH_VERSION;
  const url = `https://graph.facebook.com/${version}/${encodeURIComponent(opts.phoneNumberId)}/media`;
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "audio");
  form.append("file", new Blob([opts.audio], { type: opts.mimeType }), opts.filename);
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${opts.accessToken}` },
    body: form,
  });
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(whatsAppErrorMessage(response.status, bodyText));
  }
  let mediaId = "";
  try {
    const data = JSON.parse(bodyText) as { id?: string };
    mediaId = data.id ?? "";
  } catch {
    mediaId = "";
  }
  if (!mediaId) throw new Error("WhatsApp accepted the upload but returned no media id.");
  return { mediaId };
}
