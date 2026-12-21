import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatRelative } from "@/lib/format";
import { ArrowLeft, MessageCircle, Globe, Instagram } from "@/components/icons";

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

function requestEmbeddedSignup(configId: string): Promise<{ code: string; phoneNumberId: string }> {
  return new Promise((resolve, reject) => {
    const fb = window.FB;
    if (!fb) {
      reject(new Error("The WhatsApp signup did not load. Check your connection and try again."));
      return;
    }
    let phoneNumberId = "";
    let finished = false;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin !== "string" || !event.origin.endsWith("facebook.com")) return;
      const data = event.data as
        | { type?: string; event?: string; data?: { phone_number_id?: string } }
        | null;
      if (!data || data.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event === "FINISH" || data.event === "FINISH_ONLY_WABA") {
        if (data.data?.phone_number_id) phoneNumberId = data.data.phone_number_id;
      }
      if (data.event === "CANCEL" || data.event === "ERROR") {
        finished = true;
        window.removeEventListener("message", onMessage);
        reject(new Error(data.event === "CANCEL" ? "WhatsApp signup was cancelled." : "WhatsApp signup failed. Try again."));
      }
    };
    window.addEventListener("message", onMessage);

    const waitForPhone = async () => {
      for (let i = 0; i < 30 && !phoneNumberId; i++) {
        await new Promise((done) => window.setTimeout(done, 100));
      }
      return phoneNumberId;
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
        void waitForPhone().then((phone) => {
          window.removeEventListener("message", onMessage);
          if (!phone) {
            reject(
              new Error("WhatsApp did not share a phone number. Choose a number in the signup window and try again."),
            );
            return;
          }
          resolve({ code, phoneNumberId: phone });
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
      const { code, phoneNumberId } = await requestEmbeddedSignup(whatsapp.configId);
      await connectWhatsApp({ botId: botId as never, code, phoneNumberId });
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
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/app/bots/${botId}/knowledge`}
          aria-label="Back to knowledge"
          className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div>
          <p className="text-[13px] text-[var(--text-3)]">{data.bot.name}</p>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Channels</h1>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Globe size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">Website widget</h2>
              <Chip tone={widgetLive ? "accent" : "neutral"}>
                {widgetLive ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft"}
              </Chip>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-2)]">
              {seen
                ? `Seen on ${data.bot.widget.lastSeenDomain ?? "your site"} ${formatRelative(seen)}`
                : "Not detected yet. Install the snippet on your website."}
            </p>
            {data.bot.widget.allowedDomains.length === 0 && (
              <p className="mt-1 text-[13px] text-[var(--warn)]">Add an allowed domain before going live.</p>
            )}
            {data.bot.widget.allowedDomains.length > 0 && (
              <p className="mt-1 text-[12px] text-[var(--text-3)]">
                Allowed on {data.bot.widget.allowedDomains.join(", ")}
              </p>
            )}
          </div>
          <Link to={`/app/bots/${botId}/widget`}>
            <Button size="sm" variant="secondary">
              Widget settings
            </Button>
          </Link>
        </section>

        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <MessageCircle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">WhatsApp</h2>
              {whatsapp === undefined ? (
                <Skeleton className="h-5 w-24" />
              ) : waStatus === "connected" ? (
                <Chip tone="success">Connected</Chip>
              ) : waStatus === "pending" ? (
                <Chip tone="warn">Pending approval</Chip>
              ) : waStatus === "error" ? (
                <Chip tone="danger">Error</Chip>
              ) : whatsapp.configured ? (
                <Chip>Not connected</Chip>
              ) : (
                <Chip>Not configured</Chip>
              )}
            </div>
            {whatsapp === undefined ? (
              <Skeleton className="mt-2 h-4 w-64" />
            ) : (
              <>
                {waStatus === "connected" && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    {channel?.displayName ?? channel?.phoneNumberId ?? "WhatsApp number"}
                  </p>
                )}
                {waStatus === "pending" && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    Finish the signup steps in WhatsApp Manager. Meta approval can take a few minutes.
                  </p>
                )}
                {waStatus === "error" && (
                  <p className="mt-1 text-[13px] text-[var(--danger)]">
                    {channel?.error ?? "Connection failed. Try again."}
                  </p>
                )}
                {(waStatus === null || waStatus === "disconnected") && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    Answer WhatsApp messages with Parley.
                  </p>
                )}
                <p className="mt-1 text-[12px] text-[var(--text-3)]">
                  {waStatus === "connected" && channel?.displayName
                    ? `${lastActivity} · ${channel.displayName}`
                    : lastActivity}
                </p>
                {!whatsapp.configured && waStatus !== "connected" && (
                  <p className="mt-1 text-[13px] text-[var(--warn)]">
                    Not configured. Ask an admin to set {whatsapp.missing.join(", ")} in the Convex environment.
                  </p>
                )}
                {waError && (
                  <p role="alert" className="mt-1 text-[13px] font-medium text-[var(--danger)]">
                    {waError}
                  </p>
                )}
              </>
            )}
          </div>
          {whatsapp !== undefined && (
            <div className="flex flex-wrap items-center gap-2">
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
                      variant="secondary"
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

        <section className="flex flex-wrap items-start gap-4 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
            <Instagram size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold">Instagram</h2>
              {instagram === undefined ? (
                <Skeleton className="h-5 w-24" />
              ) : igStatus === "connected" ? (
                <Chip tone="success">Connected</Chip>
              ) : igStatus === "pending" ? (
                <Chip tone="warn">Pending approval</Chip>
              ) : igStatus === "error" ? (
                <Chip tone="danger">Error</Chip>
              ) : instagram.configured ? (
                <Chip>Not connected</Chip>
              ) : (
                <Chip>Not configured</Chip>
              )}
            </div>
            {instagram === undefined ? (
              <Skeleton className="mt-2 h-4 w-64" />
            ) : (
              <>
                {igStatus === "connected" && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    {igChannel?.displayName ?? igChannel?.accountId ?? "Instagram account"}
                  </p>
                )}
                {igStatus === "pending" && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    Finish the login steps in Meta Business Suite. Meta approval can take a few minutes.
                  </p>
                )}
                {igStatus === "error" && (
                  <p className="mt-1 text-[13px] text-[var(--danger)]">
                    {igChannel?.error ?? "Connection failed. Try again."}
                  </p>
                )}
                {(igStatus === null || igStatus === "disconnected") && (
                  <p className="mt-1 text-[13px] text-[var(--text-2)]">
                    Answer Instagram DMs with Parley.
                  </p>
                )}
                <p className="mt-1 text-[12px] text-[var(--text-3)]">{igLastActivity}</p>
                {!instagram.configured && igStatus !== "connected" && (
                  <p className="mt-1 text-[13px] text-[var(--warn)]">
                    Not configured. Ask an admin to set {instagram.missing.join(", ")} in the Convex environment.
                  </p>
                )}
                {igError && (
                  <p role="alert" className="mt-1 text-[13px] font-medium text-[var(--danger)]">
                    {igError}
                  </p>
                )}
              </>
            )}
          </div>
          {instagram !== undefined && (
            <div className="flex flex-wrap items-center gap-2">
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
                      variant="secondary"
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

      <section className="flex flex-col gap-3 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
        <div>
          <h2 className="text-[16px] font-semibold">Your owner alerts</h2>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Get a WhatsApp message when Parley hands a chat to you. Meta must approve the message template; until then Parley sends email and in-app alerts.
          </p>
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void saveAlerts();
          }}
        >
          <label className="flex flex-col gap-1.5 text-[13px] text-[var(--text-2)]" htmlFor="alert-phone">
            Phone number for alerts
            <Input
              id="alert-phone"
              type="tel"
              value={alertPhone ?? ""}
              onChange={(e) => {
                setAlertPhone(e.target.value);
                setAlertSaved(false);
              }}
              placeholder="+234 801 234 5678"
              className="h-10 max-w-[320px] text-[14px]"
            />
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[var(--text-2)]">
            <input
              type="checkbox"
              checked={alertWhatsApp}
              onChange={(e) => {
                setAlertWhatsApp(e.target.checked);
                setAlertSaved(false);
              }}
            />
            Send handoff alerts on WhatsApp (owners and admins)
          </label>
          {alertError && (
            <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
              {alertError}
            </p>
          )}
          {alertSaved && <p className="text-[13px] text-[var(--text-2)]">Alerts saved.</p>}
          <div>
            <Button type="submit" size="sm" variant="secondary" disabled={alertBusy || !me}>
              {alertBusy ? "Saving…" : "Save alerts"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
