import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { MessageCircle, Globe, Instagram } from "@/components/icons";
import { lineField } from "@/features/builder/controls";

type FbLoginResponse = { authResponse?: { code?: string } | null; status?: string };
type FbSdk = {
  init: (opts: Record<string, unknown>) => void;
  login: (callback: (response: FbLoginResponse) => void, opts: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    FB?: FbSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkAppId: string | null = null;

async function loadFacebookSdk(appId: string): Promise<void> {
  if (window.FB && sdkAppId === appId) return;
  if (!window.FB) {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("The WhatsApp signup did not load. Check your connection and try again.")),
        8000,
      );
      window.fbAsyncInit = () => {
        window.FB?.init({ appId, autoLogInit: true, version: "v21.0", xfbml: false });
        window.clearTimeout(timeout);
        resolve();
      };
      if (!document.getElementById("facebook-jssdk")) {
        const script = document.createElement("script");
        script.id = "facebook-jssdk";
        script.src = "https://connect.facebook.net/en_US/sdk.js";
        script.async = true;
        script.defer = true;
        script.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error("The WhatsApp signup did not load. Check your connection and try again."));
        };
        document.body.appendChild(script);
      }
    });
  } else if (sdkAppId !== appId) {
    window.FB.init({ appId, autoLogInit: true, version: "v21.0", xfbml: false });
  }
  sdkAppId = appId;
}

function requestFacebookCode(configId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const fb = window.FB;
    if (!fb) {
      reject(new Error("The Instagram login did not load. Check your connection and try again."));
      return;
    }
    fb.login(
      (response) => {
        const code = response?.authResponse?.code ?? "";
        if (!code) {
          reject(
            new Error("Instagram login was cancelled or blocked. Allow pop-ups for this site and try again."),
          );
          return;
        }
        resolve(code);
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        scope: "instagram_basic,instagram_manage_messages,pages_show_list,pages_manage_metadata",
        extras: { setup: {}, featureType: "", sessionInfoVersion: "3" },
      },
    );
  });
}

function requestEmbeddedSignup(
  configId: string,
): Promise<{ code: string; phoneNumberId: string; wabaId: string }> {
  return new Promise((resolve, reject) => {
    const fb = window.FB;
    if (!fb) {
      reject(new Error("The WhatsApp signup did not load. Check your connection and try again."));
      return;
    }
    let phoneNumberId = "";
    let wabaId = "";
    let finished = false;
    let finishEvent = "";
    let finishKeys = "";
    const readId = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
    const asRecord = (value: unknown): Record<string, unknown> | null =>
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== "https://facebook.com" &&
        event.origin !== "https://www.facebook.com" &&
        !event.origin.endsWith(".facebook.com")
      ) {
        return;
      }
      const raw: unknown = event.data;
      type SignupMessage = { type?: unknown; event?: unknown; data?: unknown };
      let message: SignupMessage | null = null;
      if (typeof raw === "string") {
        try {
          message = JSON.parse(raw) as SignupMessage;
        } catch {
          return;
        }
      } else if (raw && typeof raw === "object") {
        message = raw as SignupMessage;
      }
      if (!message || message.type !== "WA_EMBEDDED_SIGNUP") return;
      const eventName = readId(message.event);
      // Some Meta flows send the asset payload as a nested JSON string or wrap it in `data`.
      let payload: unknown = message.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload) as unknown;
        } catch {
          payload = null;
        }
      }
      const record = asRecord(payload);
      const nested = asRecord(record?.data) ?? record;
      const phone = readId(nested?.phone_number_id) || readId(nested?.phoneNumberId) || readId(record?.phone_number_id) || readId(record?.phoneNumberId);
      const waba = readId(nested?.waba_id) || readId(nested?.wabaId) || readId(record?.waba_id) || readId(record?.wabaId);
      if (eventName === "FINISH" || eventName === "FINISH_ONLY_WABA") {
        finishEvent = eventName;
        finishKeys = nested ? Object.keys(nested).join(", ") : "";
        if (phone) phoneNumberId = phone;
        if (waba) wabaId = waba;
      }
      if (eventName === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
        finishEvent = eventName;
        finishKeys = nested ? Object.keys(nested).join(", ") : "";
        if (waba) wabaId = waba;
      }
      if (eventName === "CANCEL" || eventName === "ERROR") {
        finished = true;
        window.removeEventListener("message", onMessage);
        reject(new Error(eventName === "CANCEL" ? "WhatsApp signup was cancelled." : "WhatsApp signup failed. Try again."));
      }
    };
    window.addEventListener("message", onMessage);

    const waitForResult = async () => {
      for (let i = 0; i < 80 && !phoneNumberId && !wabaId && finishEvent !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"; i++) {
        await new Promise((done) => window.setTimeout(done, 100));
      }
      // Give the phone number a moment when the WABA arrives first.
      for (let i = 0; i < 15 && wabaId && !phoneNumberId && finishEvent !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"; i++) {
        await new Promise((done) => window.setTimeout(done, 100));
      }
      return { phoneNumberId, wabaId };
    };

    fb.login(
      (response) => {
        if (finished) return;
        const code = response?.authResponse?.code ?? "";
        if (!code) {
          window.removeEventListener("message", onMessage);
          reject(
            new Error("WhatsApp signup was cancelled or blocked. Allow pop-ups for this site and try again."),
          );
          return;
        }
        void waitForResult().then((result) => {
          window.removeEventListener("message", onMessage);
          if (finishEvent === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
            reject(
              new Error(
                "WhatsApp connected your WhatsApp Business app number, which Parley does not support. In the signup window, add a new Cloud API phone number instead and try again.",
              ),
            );
            return;
          }
          if (!result.phoneNumberId && !result.wabaId) {
            const detail = import.meta.env.DEV
              ? ` (${finishEvent}${finishKeys ? `; shared: ${finishKeys}` : "; empty asset data"})`
              : "";
            reject(
              new Error(
                finishEvent
                  ? `Meta finished the signup without sharing a WhatsApp Business Account or phone number${detail}. Make sure your Meta business portfolio has a WhatsApp Business Account with a verified phone number, then try again.`
                  : "Meta did not send the signup result. Keep the signup window open until it closes on its own, then try again.",
              ),
            );
            return;
          }
          resolve({ code, phoneNumberId: result.phoneNumberId, wabaId: result.wabaId });
        });
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "", sessionInfoVersion: "3" },
      },
    );
  });
}

const STATUS_DOT: Record<string, string> = {
  ok: "bg-[var(--ok)]",
  warn: "bg-[var(--warn)]",
  danger: "bg-[var(--danger)]",
  muted: "bg-[var(--text-3)]",
};

function StatusLine({ tone, children }: { tone: "ok" | "warn" | "danger" | "muted"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px]",
        tone === "danger" ? "text-[var(--danger)]" : "text-[var(--text-2)]",
      )}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[tone])} />
      {children}
    </span>
  );
}

export function Channels() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  const whatsapp = useQuery(api.channels.whatsapp.overview, { botId: botId as never });
  const connectWhatsApp = useAction(api.channels.whatsapp.connect);
  const disconnectWhatsApp = useMutation(api.channels.whatsapp.disconnect);
  const instagram = useQuery(api.channels.instagram.overview, { botId: botId as never });
  const connectInstagram = useAction(api.channels.instagram.connect);
  const disconnectInstagram = useMutation(api.channels.instagram.disconnect);
  const [busy, setBusy] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [igBusy, setIgBusy] = useState(false);
  const [igError, setIgError] = useState<string | null>(null);
  const me = useQuery(api.users.me);
  const updateNotify = useMutation(api.users.updateNotify);
  const [alertPhone, setAlertPhone] = useState<string | null>(null);
  const [alertWhatsApp, setAlertWhatsApp] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSaved, setAlertSaved] = useState(false);
  useEffect(() => {
    if (!me) return;
    setAlertPhone((current) => current ?? me.whatsappNumber ?? "");
    setAlertWhatsApp(me.notify.whatsapp);
  }, [me]);

  const appId = whatsapp?.appId ?? null;
  const configured = whatsapp?.configured ?? false;
  const igAppId = instagram?.appId ?? null;
  const igConfigured = instagram?.configured ?? false;
  useEffect(() => {
    if (configured && appId) {
      void loadFacebookSdk(appId).catch(() => {
        // The Connect click retries and shows the error.
      });
    }
  }, [configured, appId]);
  useEffect(() => {
    if (igConfigured && igAppId) {
      void loadFacebookSdk(igAppId).catch(() => {
        // The Connect click retries and shows the error.
      });
    }
  }, [igConfigured, igAppId]);

  if (data === undefined) return <Skeleton className="h-[420px] w-full" />;
  const widgetLive = data.bot.status === "live";
  const seen = data.bot.widget.lastSeenAt;

  const channel = whatsapp?.channel ?? null;
  const waStatus = channel?.status ?? null;
  const canEdit = whatsapp ? whatsapp.role !== "viewer" : false;
  const lastActivity = whatsapp?.lastActivityAt
    ? `Last activity ${formatRelative(whatsapp.lastActivityAt)}`
    : "No activity yet.";
  const igChannel = instagram?.channel ?? null;
  const igStatus = igChannel?.status ?? null;
  const canEditIg = instagram ? instagram.role !== "viewer" : false;
  const igLastActivity = instagram?.lastActivityAt
    ? `Last activity ${formatRelative(instagram.lastActivityAt)}`
    : "No activity yet.";

  const startConnect = async () => {
    if (!whatsapp?.appId || !whatsapp.configId) return;
    setWaError(null);
    setBusy(true);
    try {
      await loadFacebookSdk(whatsapp.appId);
      const { code, phoneNumberId, wabaId } = await requestEmbeddedSignup(whatsapp.configId);
      await connectWhatsApp({
        botId: botId as never,
        code,
        ...(phoneNumberId ? { phoneNumberId } : {}),
        ...(wabaId ? { wabaId } : {}),
      });
    } catch (err) {
      setWaError(err instanceof Error ? err.message : "WhatsApp could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setWaError(null);
    setBusy(true);
    try {
      await disconnectWhatsApp({ botId: botId as never });
    } catch (err) {
      setWaError(err instanceof Error ? err.message : "WhatsApp could not disconnect. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const startInstagram = async () => {
    if (!instagram?.appId || !instagram.configId) return;
    setIgError(null);
    setIgBusy(true);
    try {
      await loadFacebookSdk(instagram.appId);
      const code = await requestFacebookCode(instagram.configId);
      await connectInstagram({ botId: botId as never, code });
    } catch (err) {
      setIgError(err instanceof Error ? err.message : "Instagram could not connect. Try again.");
    } finally {
      setIgBusy(false);
    }
  };

  const disconnectIg = async () => {
    setIgError(null);
    setIgBusy(true);
    try {
      await disconnectInstagram({ botId: botId as never });
    } catch (err) {
      setIgError(err instanceof Error ? err.message : "Instagram could not disconnect. Try again.");
    } finally {
      setIgBusy(false);
    }
  };

  const saveAlerts = async () => {
    setAlertError(null);
    setAlertSaved(false);
    setAlertBusy(true);
    try {
      await updateNotify({
        whatsappNumber: alertPhone ?? "",
        whatsapp: alertWhatsApp,
      });
      setAlertSaved(true);
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : "Alerts could not be saved. Try again.");
    } finally {
      setAlertBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader botId={botId} botName={data.bot.name} title="Channels" />

      <div className="flex flex-col divide-y divide-[var(--line)] border-y border-[var(--line)]">
        <section className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:gap-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Globe size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-[17px] font-medium tracking-[-0.01em]">Website widget</h2>
              <StatusLine tone={widgetLive ? "ok" : data.bot.status === "paused" ? "warn" : "muted"}>
                {widgetLive ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft"}
              </StatusLine>
            </div>
            <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
              {seen
                ? `Seen on ${data.bot.widget.lastSeenDomain ?? "your site"} ${formatRelative(seen)}`
                : "Not detected yet. Install the snippet on your website."}
            </p>
            {data.bot.widget.allowedDomains.length === 0 && (
              <p className="mt-1 text-[13px] leading-5 text-[var(--warn)]">
                Add an allowed domain before going live.
              </p>
            )}
            {data.bot.widget.allowedDomains.length > 0 && (
              <p className="mt-1 text-[12px] text-[var(--text-3)]">
                Allowed on {data.bot.widget.allowedDomains.join(", ")}
              </p>
            )}
          </div>
          <Link
            to={`/app/bots/${botId}/widget`}
            className="inline-flex min-h-[40px] w-fit shrink-0 items-center gap-1 rounded-full px-2 text-[13px] font-medium text-[var(--text-1)] no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
          >
            Widget settings <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:gap-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <MessageCircle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-[17px] font-medium tracking-[-0.01em]">WhatsApp</h2>
              {whatsapp === undefined ? (
                <Skeleton className="h-5 w-24" />
              ) : waStatus === "connected" ? (
                <StatusLine tone="ok">Connected</StatusLine>
              ) : waStatus === "pending" ? (
                <StatusLine tone="warn">Pending approval</StatusLine>
              ) : waStatus === "error" ? (
                <StatusLine tone="danger">Error</StatusLine>
              ) : whatsapp.configured ? (
                <StatusLine tone="muted">Not connected</StatusLine>
              ) : (
                <StatusLine tone="muted">Not configured</StatusLine>
              )}
            </div>
            {whatsapp === undefined ? (
              <Skeleton className="mt-3 h-4 w-64" />
            ) : (
              <>
                {waStatus === "connected" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    {channel?.displayName ?? channel?.phoneNumberId ?? "WhatsApp number"}
                  </p>
                )}
                {waStatus === "pending" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    Finish the signup steps in WhatsApp Manager. Meta approval can take a few minutes.
                  </p>
                )}
                {waStatus === "error" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--danger)]">
                    {channel?.error ?? "Connection failed. Try again."}
                  </p>
                )}
                {(waStatus === null || waStatus === "disconnected") && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    Answer WhatsApp messages with Parley.
                  </p>
                )}
                <p className="mt-1 text-[12px] text-[var(--text-3)]">
                  {waStatus === "connected" && channel?.displayName
                    ? `${lastActivity} · ${channel.displayName}`
                    : lastActivity}
                </p>
                {!whatsapp.configured && waStatus !== "connected" && (
                  <p className="mt-1 text-[13px] leading-5 text-[var(--warn)]">
                    Setup needed by an admin before WhatsApp can connect.
                  </p>
                )}
                {whatsapp.configured &&
                  (waStatus === null || waStatus === "disconnected" || waStatus === "error") && (
                    <p className="mt-1.5 max-w-xl text-[12px] leading-5 text-[var(--text-3)]">
                      Connecting needs a Meta business portfolio with a WhatsApp Business Account and a verified
                      phone number.{" "}
                      <a
                        href="https://business.facebook.com/wa/manage/phone-numbers/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-[var(--accent)] hover:underline"
                      >
                        Open WhatsApp Manager
                      </a>
                    </p>
                  )}
                {waError && (
                  <p role="alert" className="mt-1.5 text-[13px] font-medium text-[var(--danger)]">
                    {waError}
                  </p>
                )}
              </>
            )}
          </div>
          {whatsapp !== undefined && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
              {canEdit ? (
                <>
                  {(waStatus === "connected" || waStatus === "pending" || waStatus === "error") && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
                      Disconnect
                    </Button>
                  )}
                  {waStatus !== "connected" && waStatus !== "pending" && (
                    <Button
                      size="sm"
                      disabled={busy || !whatsapp.configured}
                      title={!whatsapp.configured ? "WhatsApp is not configured" : undefined}
                      onClick={() => void startConnect()}
                    >
                      {busy ? "Connecting…" : waStatus === "error" ? "Reconnect" : "Connect"}
                    </Button>
                  )}
                </>
              ) : (
                <span className="text-[12px] text-[var(--text-3)]">Ask an admin to connect WhatsApp.</span>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:gap-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Instagram size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-[17px] font-medium tracking-[-0.01em]">Instagram</h2>
              {instagram === undefined ? (
                <Skeleton className="h-5 w-24" />
              ) : igStatus === "connected" ? (
                <StatusLine tone="ok">Connected</StatusLine>
              ) : igStatus === "pending" ? (
                <StatusLine tone="warn">Pending approval</StatusLine>
              ) : igStatus === "error" ? (
                <StatusLine tone="danger">Error</StatusLine>
              ) : instagram.configured ? (
                <StatusLine tone="muted">Not connected</StatusLine>
              ) : (
                <StatusLine tone="muted">Not configured</StatusLine>
              )}
            </div>
            {instagram === undefined ? (
              <Skeleton className="mt-3 h-4 w-64" />
            ) : (
              <>
                {igStatus === "connected" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    {igChannel?.displayName ?? igChannel?.accountId ?? "Instagram account"}
                  </p>
                )}
                {igStatus === "pending" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    Finish the login steps in Meta Business Suite. Meta approval can take a few minutes.
                  </p>
                )}
                {igStatus === "error" && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--danger)]">
                    {igChannel?.error ?? "Connection failed. Try again."}
                  </p>
                )}
                {(igStatus === null || igStatus === "disconnected") && (
                  <p className="mt-1.5 text-[13px] leading-5 text-[var(--text-2)]">
                    Answer Instagram DMs with Parley.
                  </p>
                )}
                <p className="mt-1 text-[12px] text-[var(--text-3)]">{igLastActivity}</p>
                {instagram.configured &&
                  (igStatus === null || igStatus === "disconnected" || igStatus === "error") && (
                    <p className="mt-1.5 max-w-xl text-[12px] leading-5 text-[var(--text-3)]">
                      Connecting needs an Instagram professional account linked to a Facebook Page you manage.
                    </p>
                  )}
                {!instagram.configured && igStatus !== "connected" && (
                  <p className="mt-1 text-[13px] leading-5 text-[var(--warn)]">
                    Setup needed by an admin before Instagram can connect.
                  </p>
                )}
                {igError && (
                  <p role="alert" className="mt-1.5 text-[13px] font-medium text-[var(--danger)]">
                    {igError}
                  </p>
                )}
              </>
            )}
          </div>
          {instagram !== undefined && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
              {canEditIg ? (
                <>
                  {(igStatus === "connected" || igStatus === "pending" || igStatus === "error") && (
                    <Button size="sm" variant="ghost" disabled={igBusy} onClick={() => void disconnectIg()}>
                      Disconnect
                    </Button>
                  )}
                  {igStatus !== "connected" && igStatus !== "pending" && (
                    <Button
                      size="sm"
                      disabled={igBusy || !instagram.configured}
                      title={!instagram.configured ? "Instagram is not configured" : undefined}
                      onClick={() => void startInstagram()}
                    >
                      {igBusy ? "Connecting…" : igStatus === "error" ? "Reconnect" : "Connect"}
                    </Button>
                  )}
                </>
              ) : (
                <span className="text-[12px] text-[var(--text-3)]">Ask an admin to connect Instagram.</span>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-[17px] font-medium tracking-[-0.01em]">Your owner alerts</h2>
          <p className="mt-1.5 max-w-xl text-[13px] leading-5 text-[var(--text-2)]">
            Get a WhatsApp message when Parley hands a chat to you. Meta must approve the message template; until then Parley sends email and in-app alerts.
          </p>
        </div>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveAlerts();
          }}
        >
          <label className="flex flex-col gap-1 text-[12px] font-medium text-[var(--text-2)]" htmlFor="alert-phone">
            Phone number for alerts
            <input
              id="alert-phone"
              type="tel"
              value={alertPhone ?? ""}
              onChange={(e) => {
                setAlertPhone(e.target.value);
                setAlertSaved(false);
              }}
              placeholder="+234 801 234 5678"
              className={cn(lineField, "h-10 max-w-[320px] text-[15px]")}
            />
          </label>
          <label className="flex items-start gap-2.5 text-[13px] leading-5 text-[var(--text-2)]">
            <input
              type="checkbox"
              checked={alertWhatsApp}
              onChange={(e) => {
                setAlertWhatsApp(e.target.checked);
                setAlertSaved(false);
              }}
              style={{ accentColor: "var(--ink)" }}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            Send handoff alerts on WhatsApp (owners and admins)
          </label>
          {alertError && (
            <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
              {alertError}
            </p>
          )}
          {alertSaved && <p className="text-[13px] text-[var(--ok)]">Alerts saved.</p>}
          <div>
            <Button type="submit" size="sm" disabled={alertBusy || !me}>
              {alertBusy ? "Saving…" : "Save alerts"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
