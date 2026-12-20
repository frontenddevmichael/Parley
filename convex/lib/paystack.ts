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

/** Paystack signs webhook bodies with HMAC-SHA512 of the raw body, hex encoded. */
export async function verifyPaystackSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string | undefined,
): Promise<boolean> {
  if (!secret || !signatureHeader) return false;
  const provided = signatureHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(provided)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  return safeEqual(toHex(signed), provided);
}

type PaystackBody = {
  status?: boolean;
  message?: string;
  data?: {
    authorization_url?: string;
    access_code?: string;
    reference?: string;
  };
};

function parseBody(text: string): PaystackBody | null {
  try {
    return JSON.parse(text) as PaystackBody;
  } catch {
    return null;
  }
}

function keyErrorMessage(status: number, body: PaystackBody | null): string {
  const message = body?.message?.trim().slice(0, 200);
  if (status === 401 || status === 403 || /invalid key/i.test(message ?? "")) {
    return "Paystack rejected the key. Check that you copied the secret key.";
  }
  return message ? `Paystack rejected the key: ${message}` : `Paystack rejected the key (HTTP ${status}).`;
}

/** Test call that proves the pasted secret key works. Throws a readable error otherwise. */
export async function verifyPaystackKey(
  secretKey: string,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const doFetch = fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch("https://api.paystack.co/balance", {
      headers: { authorization: `Bearer ${secretKey}` },
    });
  } catch {
    throw new Error("Could not reach Paystack. Check your connection and try again.");
  }
  const bodyText = await response.text();
  const parsed = parseBody(bodyText);
  if (!response.ok) throw new Error(keyErrorMessage(response.status, parsed));
  if (parsed?.status === false) {
    throw new Error(keyErrorMessage(response.status, parsed));
  }
}

export async function initializePaystackSubscription(opts: {
  secretKey: string;
  email: string;
  amountKobo: number;
  planCode: string;
  reference: string;
  callbackUrl?: string;
  metadata: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<PaystackInitializeResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${opts.secretKey}`,
      },
      body: JSON.stringify({
        email: opts.email,
        amount: opts.amountKobo,
        plan: opts.planCode,
        reference: opts.reference,
        ...(opts.callbackUrl ? { callback_url: opts.callbackUrl } : {}),
        metadata: opts.metadata,
      }),
    });
  } catch {
    throw new Error("Could not reach Paystack. Check your connection and try again.");
  }
  const bodyText = await response.text();
  const parsed = parseBody(bodyText);
  if (!response.ok || parsed?.status === false) {
    const message = parsed?.message?.trim().slice(0, 200);
    if (response.status === 401 || /invalid key/i.test(message ?? "")) {
      throw new Error("Billing is not configured: the platform Paystack key was rejected.");
    }
    throw new Error(
      message
        ? `Paystack could not start checkout: ${message}`
        : `Paystack could not start checkout (HTTP ${response.status}).`,
    );
  }
  const url = parsed?.data?.authorization_url;
  if (!url) throw new Error("Paystack did not return a checkout URL. Try again.");
  return {
    authorizationUrl: url,
    accessCode: parsed?.data?.access_code ?? "",
    reference: parsed?.data?.reference ?? opts.reference,
  };
}

export type PaystackSubscriptionEvent = {
  event: "charge.success" | "subscription.create" | "invoice.payment_failed" | "subscription.disable";
  workspaceId: string | null;
  planKey: string | null;
  planCode: string | null;
  subscriptionCode: string | null;
  customerCode: string | null;
  renewsAt: number | null;
};

/** Normalize a platform Paystack webhook payload into a subscription event. */
export function parsePaystackSubscriptionEvent(payload: unknown): PaystackSubscriptionEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as {
    event?: unknown;
    data?: {
      metadata?: { workspaceId?: unknown; planKey?: unknown };
      plan?: { plan_code?: unknown } | string;
      subscription_code?: unknown;
      customer?: { customer_code?: unknown };
      next_payment_date?: unknown;
    };
  };
  const event = typeof root.event === "string" ? root.event : "";
  if (
    event !== "charge.success" &&
    event !== "subscription.create" &&
    event !== "invoice.payment_failed" &&
    event !== "subscription.disable"
  ) {
    return null;
  }
  const data = root.data ?? {};
  const planCode =
    typeof data.plan === "string"
      ? data.plan
      : typeof data.plan?.plan_code === "string"
        ? data.plan.plan_code
        : null;
  const workspaceId =
    typeof data.metadata?.workspaceId === "string" ? data.metadata.workspaceId : null;
  const planKey = typeof data.metadata?.planKey === "string" ? data.metadata.planKey : null;
  const subscriptionCode =
    typeof data.subscription_code === "string" ? data.subscription_code : null;
  const customerCode =
    typeof data.customer?.customer_code === "string" ? data.customer.customer_code : null;
  const nextPayment = typeof data.next_payment_date === "string" ? data.next_payment_date : null;
  const renewsAt = nextPayment ? Date.parse(nextPayment) || null : null;
  if (event === "charge.success" && !workspaceId && !subscriptionCode) return null;
  if (event !== "charge.success" && !subscriptionCode && !workspaceId) return null;
  return {
    event,
    workspaceId,
    planKey,
    planCode,
    subscriptionCode,
    customerCode,
    renewsAt,
  };
}

export type PaystackInitializeResult = {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
};

export async function initializePaystackTransaction(opts: {
  secretKey: string;
  email: string;
  amountKobo: number;
  reference: string;
  metadata: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<PaystackInitializeResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${opts.secretKey}`,
      },
      body: JSON.stringify({
        email: opts.email,
        amount: opts.amountKobo,
        reference: opts.reference,
        metadata: opts.metadata,
      }),
    });
  } catch {
    throw new Error("Could not reach Paystack. Check your connection and try again.");
  }
  const bodyText = await response.text();
  const parsed = parseBody(bodyText);
  if (!response.ok || parsed?.status === false) {
    const message = parsed?.message?.trim().slice(0, 200);
    if (response.status === 401 || /invalid key/i.test(message ?? "")) {
      throw new Error("Paystack rejected the key. Update it in Payments.");
    }
    throw new Error(
      message
        ? `Paystack could not create the link: ${message}`
        : `Paystack could not create the link (HTTP ${response.status}).`,
    );
  }
  const url = parsed?.data?.authorization_url;
  if (!url) throw new Error("Paystack did not return a payment page URL. Try again.");
  return {
    authorizationUrl: url,
    accessCode: parsed?.data?.access_code ?? "",
    reference: parsed?.data?.reference ?? opts.reference,
  };
}
