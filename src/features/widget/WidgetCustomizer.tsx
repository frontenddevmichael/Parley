import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { ArrowLeft, Check, Copy, MessageSquare, Monitor, Smartphone, Upload, X } from "@/components/icons";

const PALETTE = ["#0E8F63", "#1A1C1E", "#B4532A", "#2F5D8A", "#7A4E9E", "#A23B3B"];

export function WidgetCustomizer() {
  const { botId } = useParams();
  const data = useQuery(api.bots.get, { botId: botId as never });
  const updateWidget = useMutation(api.bots.updateWidget);
  const updatePersonality = useMutation(api.bots.updatePersonality);
  const generateUploadUrl = useMutation(api.bots.generateLogoUploadUrl);
  const setStatus = useMutation(api.bots.setStatus);

  const [accent, setAccent] = useState("#0E8F63");
  const [position, setPosition] = useState<"right" | "left">("right");
  const [showSources, setShowSources] = useState(true);
  const [greeting, setGreeting] = useState("");
  const [domains, setDomains] = useState<string[]>([]);
  const [domainDraft, setDomainDraft] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [previewOpen, setPreviewOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (data && !loaded) {
      setAccent(data.bot.widget.accent);
      setPosition(data.bot.widget.position);
      setShowSources(data.bot.widget.showSources !== false);
      setGreeting(data.bot.personality.greeting ?? "");
      setDomains(data.bot.widget.allowedDomains ?? []);
      setLoaded(true);
    }
  }, [data, loaded]);

  if (data === undefined) return <Skeleton className="h-[520px] w-full" />;
  const canEdit = data.role !== "viewer";
  const isLive = data.bot.status === "live";
  const snippet = `<script src="${window.location.origin}/widget.js" data-bot="${data.bot.publicKey}" defer></script>`;
  const missing: string[] = [];
  if (data.counts.confirmed < 1) missing.push("Confirm at least one fact in Knowledge.");
  if (domains.length < 1) missing.push("Add at least one allowed domain.");

  const addDomain = () => {
    const parts = domainDraft
      .split(",")
      .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, ""))
      .filter(Boolean);
    if (parts.length === 0) return;
    setDomains((list) => Array.from(new Set([...list, ...parts])));
    setDomainDraft("");
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateWidget({
        botId: botId as never,
        accent,
        position,
        showSources,
        allowedDomains: domains,
      });
      await updatePersonality({ botId: botId as never, greeting });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the widget settings.");
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const uploadUrl = await generateUploadUrl({ botId: botId as never });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Could not upload the logo.");
      const { storageId } = (await response.json()) as { storageId: string };
      await updateWidget({ botId: botId as never, logoStorageId: storageId as never });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the logo.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Widget</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Chip tone={isLive ? "accent" : "neutral"}>{isLive ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft"}</Chip>
          {canEdit && !isLive && (
            <Button
              size="sm"
              disabled={missing.length > 0}
              title={missing.length > 0 ? missing.join(" ") : undefined}
              onClick={async () => {
                try {
                  await setStatus({ botId: botId as never, status: "live" });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not go live.");
                }
              }}
            >
              Go live
            </Button>
          )}
          {canEdit && isLive && (
            <Button size="sm" variant="secondary" onClick={() => void setStatus({ botId: botId as never, status: "paused" })}>
              Pause
            </Button>
          )}
        </div>
      </div>

      {!isLive && (
        <div className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3.5 text-[13px] text-[var(--text-2)]">
          <p className="font-medium text-[var(--text-1)]">Before you go live</p>
          {missing.length === 0 ? (
            <p className="flex items-center gap-2 text-[var(--text-2)]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]" aria-hidden="true">
                <Check size={12} strokeWidth={2.5} />
              </span>
              Everything is ready. Publish when you are.
            </p>
          ) : (
            missing.map((item) => (
              <p key={item} className="flex items-center gap-2">
                <span className="h-5 w-5 shrink-0 rounded-full bg-[var(--bg-surface)]" aria-hidden="true" />
                {item}
              </p>
            ))
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
        <section className="flex flex-col gap-5 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-1)]">
          <div>
            <p className="text-[14px] font-medium">Accent colour</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Use colour ${color}`}
                  aria-pressed={accent.toLowerCase() === color.toLowerCase()}
                  disabled={!canEdit}
                  onClick={() => {
                    setAccent(color);
                    setSaved(false);
                  }}
                  className={cn(
                    "h-8 w-8 cursor-pointer rounded-full border-0 shadow-[var(--sh-1)] disabled:cursor-not-allowed",
                    accent.toLowerCase() === color.toLowerCase() && "shadow-[0_0_0_2px_var(--accent)]",
                  )}
                  style={{ background: color }}
                />
              ))}
              <input
                aria-label="Hex colour"
                value={accent}
                disabled={!canEdit}
                onChange={(e) => {
                  setAccent(e.target.value);
                  setSaved(false);
                }}
                className="h-9 w-28 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[13px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[14px] font-medium">Position</p>
              <div className="mt-2 flex rounded-full bg-[var(--bg-surface-2)] p-0.5" role="radiogroup" aria-label="Launcher position">
                {(["left", "right"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    role="radio"
                    aria-checked={position === side}
                    disabled={!canEdit}
                    onClick={() => {
                      setPosition(side);
                      setSaved(false);
                    }}
                    className={cn(
                      "min-h-[34px] flex-1 cursor-pointer rounded-full border-0 px-3 text-[13px] capitalize disabled:cursor-not-allowed",
                      position === side ? "bg-[var(--bg-surface)] font-medium shadow-[var(--sh-1)]" : "bg-transparent text-[var(--text-2)]",
                    )}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">
              Greeting
              <input
                value={greeting}
                disabled={!canEdit}
                onChange={(e) => {
                  setGreeting(e.target.value);
                  setSaved(false);
                }}
                className="h-10 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px] font-normal"
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-[14px]">
            <input
              type="checkbox"
              checked={showSources}
              disabled={!canEdit}
              onChange={(e) => {
                setShowSources(e.target.checked);
                setSaved(false);
              }}
            />
            <span>
              Show sources in answers
              <span className="block text-[12px] text-[var(--text-3)]">Customers see a short list of the facts used.</span>
            </span>
          </label>

          <div>
            <p className="text-[14px] font-medium">Logo</p>
            <div className="mt-2 flex items-center gap-3">
              {data.logoUrl ? (
                <img src={data.logoUrl} alt="Widget logo" className="h-10 w-10 rounded-[var(--r-sm)] object-cover shadow-[var(--sh-1)]" />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[12px] text-[var(--text-3)]">
                  None
                </span>
              )}
              {canEdit && (
                <>
                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-3 text-[13px] font-medium">
                    <Upload size={14} aria-hidden="true" />
                    {uploading ? "Uploading…" : "Upload logo"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadLogo(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {data.logoUrl && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void updateWidget({ botId: botId as never, removeLogo: true })}
                    >
                      Remove
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          <div>
            <p className="text-[14px] font-medium">Allowed domains</p>
            <p className="text-[13px] text-[var(--text-3)]">The widget only starts on these domains. Required before going live.</p>
            {domains.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {domains.map((domain) => (
                  <span key={domain} className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[13px]">
                    {domain}
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Remove ${domain}`}
                        onClick={() => {
                          setDomains((list) => list.filter((d) => d !== domain));
                          setSaved(false);
                        }}
                        className="cursor-pointer border-0 bg-transparent p-0 text-[var(--text-3)]"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {canEdit && (
              <div className="mt-2 flex gap-2">
                <input
                  aria-label="Allowed domain"
                  value={domainDraft}
                  onChange={(e) => setDomainDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addDomain();
                    }
                  }}
                  placeholder="yourshop.ng"
                  className="h-10 flex-1 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[14px]"
                />
                <Button size="sm" variant="secondary" disabled={!domainDraft.trim()} onClick={addDomain}>
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!canEdit || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            {saved && <span className="text-[13px] text-[var(--accent)]">Saved</span>}
            {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
            {error && (
              <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                {error}
              </span>
            )}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Preview</h2>
              <div className="flex rounded-full bg-[var(--bg-surface-2)] p-0.5">
                <button
                  type="button"
                  aria-label="Desktop preview"
                  aria-pressed={device === "desktop"}
                  onClick={() => setDevice("desktop")}
                  className={cn("flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0", device === "desktop" ? "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-1)]" : "bg-transparent text-[var(--text-3)]")}
                >
                  <Monitor size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Phone preview"
                  aria-pressed={device === "phone"}
                  onClick={() => setDevice("phone")}
                  className={cn("flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0", device === "phone" ? "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-1)]" : "bg-transparent text-[var(--text-3)]")}
                >
                  <Smartphone size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="mt-3 flex justify-center rounded-[var(--r-md)] bg-[var(--bg-sunken)] p-3">
              <div
                className={cn(
                  "relative overflow-hidden rounded-[var(--r-md)] bg-[var(--bg-canvas)] shadow-[var(--sh-1)]",
                  device === "desktop" ? "h-[340px] w-full" : "h-[360px] w-[190px]",
                )}
              >
                <div className="absolute inset-x-4 top-4 flex flex-col gap-2">
                  <div className="h-2.5 w-24 rounded-full bg-[var(--bg-surface-2)]" />
                  <div className="h-2 w-32 rounded-full bg-[var(--bg-surface-2)]" />
                </div>
                <div className={cn("absolute bottom-14 max-w-[230px] flex-col overflow-hidden rounded-[var(--r-lg)] bg-[var(--bg-surface)] shadow-[var(--sh-2)]", previewOpen ? "flex" : "hidden", position === "right" ? "right-3 items-end" : "left-3 items-start")}>
                  <div className="flex w-full items-center gap-2 px-3 py-2.5 text-white" style={{ background: safeColor(accent) }}>
                    {data.logoUrl && <img src={data.logoUrl} alt="" className="h-5 w-5 rounded-[var(--r-xs)] object-cover" />}
                    <span className="text-[12px] font-semibold">{data.bot.name}</span>
                  </div>
                  <div className="flex flex-col gap-2 bg-[var(--bg-surface-2)] p-3">
                    <p className="max-w-[170px] rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] leading-4">
                      {greeting || "Hi! How can I help?"}
                    </p>
                    <p className="max-w-[170px] rounded-[var(--r-sm)] px-2.5 py-1.5 text-[12px] leading-4 text-white" style={{ background: safeColor(accent) }}>
                      Ask me about delivery or prices.
                    </p>
                  </div>
                  <div className="flex w-full items-center gap-1.5 p-2">
                    <span className="h-7 flex-1 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)]" />
                    <span className="h-7 w-7 rounded-[var(--r-sm)]" style={{ background: safeColor(accent) }} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen((value) => !value)}
                  aria-label={previewOpen ? "Close widget preview" : "Open widget preview"}
                  aria-pressed={previewOpen}
                  className="absolute bottom-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 text-white shadow-[var(--sh-2)]"
                  style={{ background: safeColor(accent), [position]: 12 }}
                >
                  {previewOpen ? <X size={14} aria-hidden="true" /> : <MessageSquare size={15} aria-hidden="true" />}
                </button>
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] text-[var(--text-3)]">Tap the bubble to open or close the preview.</p>
          </section>

          <section className="flex flex-col gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 shadow-[var(--sh-1)]">
            <h2 className="text-[15px] font-semibold">Install</h2>
            <p className="text-[13px] text-[var(--text-2)]">Paste this before the closing body tag on your site.</p>
            <code className="block break-all rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] p-3 text-[12px] leading-5">{snippet}</code>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(snippet);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setError("Could not copy the snippet. Select it and copy by hand.");
                  }
                }}
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setCheckedAt(Date.now())}>
                Check installation
              </Button>
            </div>
            <p className="text-[13px] text-[var(--text-2)]">
              {data.bot.widget.lastSeenAt ? (
                <>
                  Seen on {data.bot.widget.lastSeenDomain ?? "your site"} {formatRelative(data.bot.widget.lastSeenAt)}
                </>
              ) : (
                "Not detected yet. Install the snippet, then open your site."
              )}
            </p>
            {checkedAt && (
              <p className="text-[12px] text-[var(--text-3)]">
                {data.bot.widget.lastSeenAt
                  ? "The widget has sent a signal from your site."
                  : "No signal yet. Load a page with the snippet and reload this check."}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function safeColor(value: string): string {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim()) ? value.trim() : "#0E8F63";
}
