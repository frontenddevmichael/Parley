import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BotPageHeader } from "@/components/BotPageHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { Check, Copy, MessageSquare, Monitor, Smartphone, Upload, X } from "@/components/icons";
import {
  FieldLabel,
  Toggle,
  chipBase,
  chipOff,
  chipOn,
  lineField,
  textAction,
} from "@/features/builder/controls";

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

  const accentColor = safeColor(accent);

  return (
    <div className="flex flex-col gap-8">
      <BotPageHeader
        botId={botId}
        botName={data.bot.name}
        title="Widget"
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-2)]">
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isLive ? "bg-[var(--ok)]" : data.bot.status === "paused" ? "bg-[var(--warn)]" : "bg-[var(--text-3)]",
                )}
              />
              {isLive ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft"}
            </span>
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
          </>
        }
      />

      {!isLive && (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5">
          <p className="text-[12px] font-medium text-[var(--text-2)]">Before you go live</p>
          {missing.length === 0 ? (
            <p className="flex items-center gap-2.5 text-[13px] text-[var(--text-2)]">
              <span
                aria-hidden="true"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--ink-text)]"
              >
                <Check size={11} strokeWidth={2.5} />
              </span>
              Everything is ready. Publish when you are.
            </p>
          ) : (
            missing.map((item) => (
              <p key={item} className="flex items-center gap-2.5 text-[13px] text-[var(--text-2)]">
                <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full bg-[var(--bg-surface-2)]" />
                {item}
              </p>
            ))
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] xl:gap-x-14">
        <div className="flex min-w-0 flex-col gap-9">
          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]">Accent colour</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-3">
              {PALETTE.map((color) => {
                const selected = accent.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Use colour ${color}`}
                    aria-pressed={selected}
                    disabled={!canEdit}
                    onClick={() => {
                      setAccent(color);
                      setSaved(false);
                    }}
                    className={cn(
                      "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 transition-shadow disabled:cursor-not-allowed disabled:opacity-40",
                      selected && "shadow-[0_0_0_2px_var(--bg-canvas),0_0_0_4px_var(--ink)]",
                    )}
                    style={{ background: color }}
                  >
                    {selected && <Check size={13} strokeWidth={2.5} className="text-white" aria-hidden="true" />}
                  </button>
                );
              })}
              <div className="w-24">
                <input
                  aria-label="Hex colour"
                  value={accent}
                  disabled={!canEdit}
                  onChange={(e) => {
                    setAccent(e.target.value);
                    setSaved(false);
                  }}
                  className={cn(lineField, "tabular h-9 text-[13px] disabled:opacity-50")}
                />
              </div>
            </div>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]" id="widget-position-label">
              Position
            </p>
            <div
              role="radiogroup"
              aria-label="Launcher position"
              aria-labelledby="widget-position-label"
              className="-mx-4 mt-1 inline-flex items-center gap-1"
            >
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
                    chipBase,
                    position === side ? chipOn : chipOff,
                    "capitalize disabled:cursor-not-allowed disabled:opacity-40",
                  )}
                >
                  {side}
                </button>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="widget-greeting">Greeting</FieldLabel>
            <input
              id="widget-greeting"
              value={greeting}
              disabled={!canEdit}
              onChange={(e) => {
                setGreeting(e.target.value);
                setSaved(false);
              }}
              placeholder="Hi! How can I help?"
              className={cn(lineField, "mt-2 h-10 text-[15px] disabled:cursor-not-allowed disabled:opacity-50")}
            />
            <p className="mt-2 text-[12px] text-[var(--text-3)]">The first message a customer sees.</p>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[12px] font-medium text-[var(--text-2)]">Show sources in answers</p>
              <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
                Customers see a short list of the facts used.
              </p>
            </div>
            <Toggle
              checked={showSources}
              disabled={!canEdit}
              onChange={(next) => {
                setShowSources(next);
                setSaved(false);
              }}
              label="Show sources in answers"
            />
          </div>

          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]">Logo</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              {data.logoUrl ? (
                <img src={data.logoUrl} alt="Widget logo" className="h-11 w-11 rounded-full object-cover" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[11px] text-[var(--text-3)]">
                  None
                </span>
              )}
              {canEdit && (
                <>
                  <label className={textAction}>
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
                    <button
                      type="button"
                      onClick={() => void updateWidget({ botId: botId as never, removeLogo: true })}
                      className="min-h-[40px] cursor-pointer border-0 bg-transparent px-1 text-[13px] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                    >
                      Remove
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[var(--text-2)]">Allowed domains</p>
            <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
              The widget only starts on these domains. Required before going live.
            </p>
            {domains.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {domains.map((domain) => (
                  <span
                    key={domain}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-2)] py-1 pl-3 pr-1.5 text-[12px] text-[var(--text-1)]"
                  >
                    {domain}
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Remove ${domain}`}
                        onClick={() => {
                          setDomains((list) => list.filter((d) => d !== domain));
                          setSaved(false);
                        }}
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-[var(--text-3)] transition-colors hover:text-[var(--text-1)]"
                      >
                        <X size={11} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {canEdit && (
              <div className="flex items-center gap-3">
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
                  className={cn(lineField, "h-10 min-w-0 flex-1 text-[15px]")}
                />
                <button type="button" disabled={!domainDraft.trim()} onClick={addDomain} className={textAction}>
                  Add
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!canEdit || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            {saved && <span className="text-[13px] text-[var(--ok)]">Saved</span>}
            {!canEdit && <span className="text-[13px] text-[var(--text-3)]">Viewers can read only.</span>}
            {error && (
              <span role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                {error}
              </span>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <section className="relative lg:sticky lg:top-24">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-4 top-2 rounded-full blur-3xl"
              style={{
                background: `radial-gradient(58% 52% at 62% 36%, color-mix(in srgb, ${accentColor} 45%, transparent), transparent 72%)`,
              }}
            />
            <div className="relative">
              <div className="mb-3 flex items-center justify-between gap-3 px-1">
                <h2 className="text-[12px] font-medium text-[var(--text-2)]">Preview</h2>
                <div className="flex items-center gap-1" role="group" aria-label="Preview size">
                  <button
                    type="button"
                    aria-label="Desktop preview"
                    aria-pressed={device === "desktop"}
                    onClick={() => setDevice("desktop")}
                    className={cn(
                      "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 transition-colors",
                      device === "desktop"
                        ? "bg-[var(--ink)] text-[var(--ink-text)]"
                        : "bg-transparent text-[var(--text-3)] hover:text-[var(--text-1)]",
                    )}
                  >
                    <Monitor size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Phone preview"
                    aria-pressed={device === "phone"}
                    onClick={() => setDevice("phone")}
                    className={cn(
                      "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 transition-colors",
                      device === "phone"
                        ? "bg-[var(--ink)] text-[var(--ink-text)]"
                        : "bg-transparent text-[var(--text-3)] hover:text-[var(--text-1)]",
                    )}
                  >
                    <Smartphone size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex justify-center overflow-hidden rounded-[26px] bg-[var(--bg-surface)] shadow-[var(--sh-stage)] ring-1 ring-[var(--line)]">
                <div
                  className={cn(
                    "relative overflow-hidden bg-[var(--bg-canvas)]",
                    device === "desktop" ? "h-[340px] w-full" : "h-[380px] w-[200px]",
                  )}
                >
                  <div className="absolute inset-x-4 top-4 flex flex-col gap-2">
                    <div className="h-2.5 w-24 rounded-full bg-[var(--bg-surface-2)]" />
                    <div className="h-2 w-32 rounded-full bg-[var(--bg-surface-2)]" />
                  </div>
                  <div
                    className={cn(
                      "absolute bottom-14 max-w-[230px] flex-col overflow-hidden rounded-[18px] bg-[var(--bg-surface)] shadow-[var(--sh-dock)]",
                      previewOpen ? "flex" : "hidden",
                      position === "right" ? "right-3 items-end" : "left-3 items-start",
                    )}
                  >
                    <div className="flex w-full items-center gap-2 px-3 py-2.5 text-white" style={{ background: accentColor }}>
                      {data.logoUrl ? (
                        <img src={data.logoUrl} alt="" className="h-5 w-5 rounded-full object-cover" />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[9px] font-medium"
                        >
                          {data.bot.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="text-[12px] font-medium">{data.bot.name}</span>
                    </div>
                    <div className="flex w-full flex-col gap-2 p-3">
                      <p className="max-w-[170px] self-start rounded-[14px] rounded-bl-[4px] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-[12px] leading-4 text-[var(--text-1)]">
                        {greeting || "Hi! How can I help?"}
                      </p>
                      <p
                        className="max-w-[170px] self-end rounded-[14px] rounded-br-[4px] px-2.5 py-1.5 text-[12px] leading-4 text-white"
                        style={{ background: accentColor }}
                      >
                        Ask me about delivery or prices.
                      </p>
                    </div>
                    <div className="flex w-full items-center gap-1.5 p-2">
                      <span className="h-7 flex-1 rounded-full bg-[var(--bg-surface-2)]" />
                      <span className="h-7 w-7 rounded-full" style={{ background: accentColor }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen((value) => !value)}
                    aria-label={previewOpen ? "Close widget preview" : "Open widget preview"}
                    aria-pressed={previewOpen}
                    className="absolute bottom-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 text-white shadow-[var(--sh-dock)]"
                    style={{ background: accentColor, [position]: 12 }}
                  >
                    {previewOpen ? <X size={14} aria-hidden="true" /> : <MessageSquare size={15} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <p className="mt-2 px-1 text-[11px] text-[var(--text-3)]">
                Tap the bubble to open or close the preview.
              </p>
            </div>
          </section>

          <section className="flex flex-col gap-3 border-t border-[var(--line)] pt-6">
            <h2 className="text-[12px] font-medium text-[var(--text-2)]">Install</h2>
            <p className="text-[13px] text-[var(--text-2)]">
              Paste this before the closing body tag on your site.
            </p>
            <code className="block overflow-x-auto whitespace-pre rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3 text-[12px] leading-5 text-[var(--text-1)]">
              {snippet}
            </code>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
              <button type="button" onClick={() => setCheckedAt(Date.now())} className={textAction}>
                Check installation
              </button>
            </div>
            <p className="text-[13px] leading-5 text-[var(--text-2)]">
              {data.bot.widget.lastSeenAt ? (
                <>
                  Seen on {data.bot.widget.lastSeenDomain ?? "your site"}{" "}
                  {formatRelative(data.bot.widget.lastSeenAt)}
                </>
              ) : (
                "Not detected yet. Install the snippet, then open your site."
              )}
            </p>
            {checkedAt && (
              <p className="text-[12px] leading-5 text-[var(--text-3)]">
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
