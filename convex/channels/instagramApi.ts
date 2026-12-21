import { instagramErrorMessage } from "../lib/instagram";

const DEFAULT_GRAPH_VERSION = "v21.0";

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

export type InstagramTextPayload = {
  recipient: { id: string };
  message: { text: string };
};

export function buildInstagramTextPayload(to: string, text: string): InstagramTextPayload {
  return {
    recipient: { id: to },
    message: { text },
  };
}

/** Exchange the Facebook Login code for an access token that can read Instagram messaging. */
export async function exchangeInstagramCode(opts: {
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
    throw new Error(`Instagram could not connect: ${metaDetail(response.status, bodyText)}`);
  }
  let token = "";
  try {
    const data = JSON.parse(bodyText) as { access_token?: string };
    token = data.access_token ?? "";
  } catch {
    token = "";
  }
  if (!token) throw new Error("Instagram did not return an access token. Try again.");
  return token;
}

export type InstagramAccount = { accountId: string; username: string };

type AccountsResponse = {
  data?: Array<{
    instagram_business_account?: { id?: string; username?: string };
  }>;
};

/** Find the Instagram professional account linked to the user's Facebook Page. */
export async function fetchInstagramAccount(opts: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<InstagramAccount> {
  const params = new URLSearchParams({
    fields: "instagram_business_account{id,username}",
    access_token: opts.accessToken,
  });
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(`${graphBase()}/me/accounts?${params.toString()}`);
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(
      `Instagram could not read the Instagram account: ${metaDetail(response.status, bodyText)}`,
    );
  }
  let data: AccountsResponse = {};
  try {
    data = JSON.parse(bodyText) as AccountsResponse;
  } catch {
    data = {};
  }
  for (const page of data.data ?? []) {
    const account = page.instagram_business_account;
    if (account?.id) {
      return {
        accountId: account.id,
        username: account.username?.trim() ?? "",
      };
    }
  }
  throw new Error(
    "No Instagram professional account is linked to a Facebook Page for this login. Link one in Meta Business Suite and try again.",
  );
}

export type SendInstagramResult = { messageId: string };

/** POST one text message through the Instagram Messaging API. */
export async function sendInstagramMessage(opts: {
  accountId: string;
  accessToken: string;
  to: string;
  text: string;
  fetchImpl?: typeof fetch;
}): Promise<SendInstagramResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const response = await doFetch(
    `${graphBase()}/${encodeURIComponent(opts.accountId)}/messages`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${opts.accessToken}`,
      },
      body: JSON.stringify(buildInstagramTextPayload(opts.to, opts.text)),
    },
  );
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(instagramErrorMessage(response.status, bodyText));
  }
  let messageId = "";
  try {
    const data = JSON.parse(bodyText) as { message_id?: string };
    messageId = data.message_id ?? "";
  } catch {
    messageId = "";
  }
  if (!messageId) {
    throw new Error("Instagram accepted the request but returned no message id.");
  }
  return { messageId };
}
