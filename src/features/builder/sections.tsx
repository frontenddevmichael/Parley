import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import {
  BookOpen,
  Check,
  FileUp,
  Globe,
  MessageCircleQuestion,
  Upload,
} from "@/components/icons";
import {
  FieldLabel,
  SectionHeading,
  TagInput,
  Toggle,
  chipBase,
  chipOff,
  chipOn,
  lineField,
} from "./controls";
import {
  BUSINESS_TYPES,
  DAYS,
  LANGUAGES,
  PALETTE,
  PROACTIVITY,
  SUGGESTED_ESCALATE,
  TONES,
  isValidHex,
  type BotData,
  type BuilderSection,
  type Draft,
} from "./draft";

type SectionProps = {
  botId: string;
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  data: BotData;
  goTo: (section: BuilderSection) => void;
};

/** Small inline text action used for quiet secondary controls. */
const textAction =
  "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent px-1 text-[13px] font-medium text-[var(--text-1)] transition-opacity hover:opacity-70 disabled:cursor-not-allowed disabled:opacity-40";

export function IdentitySection({ draft, update }: SectionProps) {
  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Identity"
        description="The name customers see in chat, and the kind of business it answers for."
      />
      <div>
        <FieldLabel htmlFor="builder-name">Bot name</FieldLabel>
        <input
          id="builder-name"
          className={cn(
            lineField,
            "mt-2 max-w-lg pb-1.5 text-[26px] leading-9 font-medium tracking-[-0.02em]",
          )}
          placeholder="Maison Ola"
          maxLength={80}
          value={draft.name}
          onChange={(event) => update({ name: event.target.value })}
        />
        {draft.name.trim() ? (
          <p className="mt-2 text-[12px] text-[var(--text-3)]">
            Shown in the chat header and in your workspace.
          </p>
        ) : (
          <p className="mt-2 text-[12px] font-medium text-[var(--danger)]">Give the bot a name.</p>
        )}
      </div>
      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-type-label">
          Business type
        </p>
        <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          Sets the starter questions Parley suggests for this kind of business.
        </p>
        <div
          role="group"
          aria-labelledby="builder-type-label"
          className="-mx-4 mt-2 flex flex-wrap gap-1"
        >
          {BUSINESS_TYPES.map((type) => (
            <button
              key={type.key}
              type="button"
              onClick={() => update({ templateKey: type.key })}
              aria-pressed={draft.templateKey === type.key}
              className={cn(
                chipBase,
                "text-[14px]",
                draft.templateKey === type.key ? chipOn : chipOff,
              )}
            >
              {type.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PersonalitySection({ draft, update }: SectionProps) {
  const toggleLanguage = (code: string) => {
    if (draft.languages.includes(code)) {
      if (draft.languages.length === 1) return;
      update({ languages: draft.languages.filter((item) => item !== code) });
    } else {
      update({ languages: [...draft.languages, code] });
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Personality"
        description="How the bot sounds in every reply. The live preview updates as you change each setting."
      />

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-tone-label">
          Tone
        </p>
        <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          How replies sound to customers.
        </p>
        <div
          role="group"
          aria-labelledby="builder-tone-label"
          className="-mx-4 mt-2 flex flex-wrap gap-1"
        >
          {TONES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => update({ tone: item.value })}
              aria-pressed={draft.tone === item.value}
              className={cn(chipBase, draft.tone === item.value ? chipOn : chipOff)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-lang-label">
          Languages
        </p>
        <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          Replies use the language the customer writes in. Keep at least one.
        </p>
        <div
          role="group"
          aria-labelledby="builder-lang-label"
          className="-mx-4 mt-2 flex flex-wrap gap-1"
        >
          {LANGUAGES.map((lang) => {
            const on = draft.languages.includes(lang.code);
            return (
              <button
                key={lang.code}
                type="button"
                aria-pressed={on}
                onClick={() => toggleLanguage(lang.code)}
                className={cn(chipBase, on ? chipOn : chipOff)}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="builder-greeting">Greeting</FieldLabel>
          <textarea
            id="builder-greeting"
            rows={2}
            value={draft.greeting}
            onChange={(event) => update({ greeting: event.target.value })}
            placeholder="Hello! How can I help?"
            className={cn(lineField, "mt-2 resize-none pb-1.5 text-[15px] leading-6")}
          />
          <p className="mt-2 text-[12px] text-[var(--text-3)]">The first message a customer sees.</p>
        </div>
        <div>
          <FieldLabel htmlFor="builder-signoff">Sign-off</FieldLabel>
          <input
            id="builder-signoff"
            value={draft.signoff}
            onChange={(event) => update({ signoff: event.target.value })}
            placeholder="Thanks for asking!"
            className={cn(lineField, "mt-2 h-10 text-[15px]")}
          />
          <p className="mt-2 text-[12px] text-[var(--text-3)]">Optional closing line on replies.</p>
        </div>
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-proactivity-label">
          Proactivity
        </p>
        <div
          role="radiogroup"
          aria-labelledby="builder-proactivity-label"
          className="mt-2 flex flex-col divide-y divide-[var(--line)]"
        >
          {PROACTIVITY.map((item) => {
            const on = draft.proactivity === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => update({ proactivity: item.value })}
                className="flex min-h-[44px] w-full cursor-pointer items-start gap-3 border-0 bg-transparent py-4 text-left"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors",
                    on ? "bg-[var(--ink)] text-[var(--ink-text)]" : "bg-[var(--bg-surface-2)] text-transparent",
                  )}
                >
                  <Check size={11} strokeWidth={2.5} />
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block text-[14px] leading-5 text-[var(--text-1)]",
                      on && "font-medium",
                    )}
                  >
                    {item.label}
                  </span>
                  <span className="block text-[12px] leading-5 text-[var(--text-2)]">
                    {item.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function RulesSection({ draft, update }: SectionProps) {
  const toggleDay = (day: number) => {
    const existing = draft.businessHours.find((entry) => entry.day === day);
    if (existing) {
      update({ businessHours: draft.businessHours.filter((entry) => entry.day !== day) });
    } else {
      update({
        businessHours: [...draft.businessHours, { day, open: "09:00", close: "18:00" }].sort(
          (a, b) => a.day - b.day,
        ),
      });
    }
  };

  const setDayTime = (day: number, field: "open" | "close", value: string) => {
    update({
      businessHours: draft.businessHours.map((entry) =>
        entry.day === day ? { ...entry, [field]: value } : entry,
      ),
    });
  };

  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Rules"
        description="When the bot should step aside for a person, and what it says outside business hours."
      />

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">Topics to avoid</p>
        <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          The bot never answers these. It hands the chat to you instead.
        </p>
        <TagInput
          label="Topic to avoid"
          tags={draft.avoidTopics}
          onChange={(next) => update({ avoidTopics: next })}
          placeholder="e.g. medical advice"
        />
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">
          Hand off to a person when the message mentions
        </p>
        <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          Any message with these words goes straight to your inbox.
        </p>
        <TagInput
          label="Escalate phrase"
          tags={draft.escalateOn}
          onChange={(next) => update({ escalateOn: next })}
          placeholder="e.g. refund"
          suggestions={SUGGESTED_ESCALATE}
        />
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">Business hours</p>
        <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          Used to tell customers when the team is around.
        </p>
        <div className="flex flex-col divide-y divide-[var(--line)]">
          {DAYS.map((label, index) => {
            const day = index + 1;
            const entry = draft.businessHours.find((item) => item.day === day);
            return (
              <div
                key={label}
                className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5"
              >
                <label className="flex min-h-[28px] min-w-[112px] cursor-pointer items-center gap-2.5 text-[14px] text-[var(--text-1)]">
                  <input
                    type="checkbox"
                    checked={Boolean(entry)}
                    onChange={() => toggleDay(day)}
                    style={{ accentColor: "var(--ink)" }}
                    className="h-4 w-4"
                  />
                  {label}
                </label>
                {entry ? (
                  <div className="flex items-center gap-2 text-[13px]">
                    <input
                      type="time"
                      aria-label={`${label} opening time`}
                      value={entry.open}
                      onChange={(event) => setDayTime(day, "open", event.target.value)}
                      className="h-8 rounded-full border-0 bg-[var(--bg-surface-2)] px-2.5 text-[var(--text-1)]"
                    />
                    <span className="text-[var(--text-3)]">to</span>
                    <input
                      type="time"
                      aria-label={`${label} closing time`}
                      value={entry.close}
                      onChange={(event) => setDayTime(day, "close", event.target.value)}
                      className="h-8 rounded-full border-0 bg-[var(--bg-surface-2)] px-2.5 text-[var(--text-1)]"
                    />
                  </div>
                ) : (
                  <span className="text-[12px] text-[var(--text-3)]">Closed</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="builder-after-hours">After-hours message</FieldLabel>
        <textarea
          id="builder-after-hours"
          rows={2}
          value={draft.afterHoursMessage}
          onChange={(event) => update({ afterHoursMessage: event.target.value })}
          placeholder="We are closed right now. Leave your question and we will reply when we open."
          className={cn(lineField, "mt-2 resize-y pb-1.5 text-[15px] leading-6")}
        />
      </div>
    </div>
  );
}

function sourceState(source: {
  status: string;
  progress?: { done: number; total: number } | null;
  factCount?: number | null;
  pageCount?: number | null;
  error?: string | null;
}): { label: string; detail: string; tone: string } {
  if (source.status === "ready") {
    const parts: string[] = [];
    if (source.pageCount) parts.push(`${source.pageCount} pages`);
    parts.push(`${source.factCount ?? 0} facts`);
    return { label: "Ready", detail: parts.join(" · "), tone: "bg-[var(--ok-soft)] text-[var(--ok)]" };
  }
  if (source.status === "failed") {
    return {
      label: "Failed",
      detail: source.error ?? "Could not read this source.",
      tone: "bg-[var(--danger-soft)] text-[var(--danger)]",
    };
  }
  if (source.status === "processing") {
    return {
      label: "Processing",
      detail: source.progress ? `${source.progress.done} of ${source.progress.total}` : "Reading…",
      tone: "bg-[var(--bg-surface-2)] text-[var(--text-2)]",
    };
  }
  return {
    label: "Queued",
    detail: "Waiting to start",
    tone: "bg-[var(--bg-surface-2)] text-[var(--text-2)]",
  };
}

export function KnowledgeSection({ botId, data }: SectionProps) {
  const sources = useQuery(api.sources.listByBot, { botId: botId as never });
  const createUrl = useMutation(api.sources.createUrl);
  const createText = useMutation(api.sources.createText);
  const createFile = useMutation(api.sources.createFile);
  const generateUploadUrl = useMutation(api.sources.generateUploadUrl);

  const [url, setUrl] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");
  const [textBusy, setTextBusy] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const submitUrl = async () => {
    setUrlError(null);
    setUrlBusy(true);
    try {
      if (!url.trim()) throw new Error("Enter a website address.");
      await createUrl({ botId: botId as never, url });
      setUrl("");
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : "Could not add this website.");
    } finally {
      setUrlBusy(false);
    }
  };

  const submitText = async () => {
    setTextError(null);
    setTextBusy(true);
    try {
      await createText({ botId: botId as never, title: textTitle, text: textBody });
      setTextTitle("");
      setTextBody("");
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Could not add this text.");
    } finally {
      setTextBusy(false);
    }
  };

  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setFileError(null);
    if (files.length > 10) {
      setFileError("Upload 10 files at a time or fewer.");
      return;
    }
    try {
      for (const file of files) {
        if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name} is larger than 15 MB.`);
        setUploading(file.name);
        const postUrl = await generateUploadUrl({ botId: botId as never });
        const response = await fetch(postUrl, {
          method: "POST",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!response.ok) throw new Error(`Upload failed for ${file.name}.`);
        const { storageId } = (await response.json()) as { storageId: string };
        await createFile({
          botId: botId as never,
          title: file.name,
          storageId: storageId as never,
          mime: file.type || "application/octet-stream",
          kind: file.type.startsWith("image/") ? "image" : "file",
        });
      }
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Knowledge"
        description="Teach the bot where it should learn from. Sources are read into facts; only confirmed facts are used in answers."
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-1)]">
            <Globe size={15} aria-hidden="true" /> Website
          </p>
          <p className="text-[12px] leading-4 text-[var(--text-3)]">Parley reads your public pages.</p>
          <div className="mt-1 flex items-center gap-3">
            <input
              aria-label="Website address"
              placeholder="yourshop.ng"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (!urlBusy && url.trim()) void submitUrl();
                }
              }}
              className={cn(lineField, "h-10 min-w-0 flex-1 text-[14px]")}
            />
            <button
              type="button"
              disabled={urlBusy || !url.trim()}
              onClick={() => void submitUrl()}
              className={textAction}
            >
              {urlBusy ? "Adding…" : "Add"}
            </button>
          </div>
          {urlError && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {urlError}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-1)]">
            <FileUp size={15} aria-hidden="true" /> Files
          </p>
          <p className="text-[12px] leading-4 text-[var(--text-3)]">
            PDF, DOCX, or photos of price lists. Up to 15 MB each.
          </p>
          <div className="mt-1">
            <label className={textAction}>
              <Upload size={14} aria-hidden="true" />
              {uploading ? `Uploading ${uploading}…` : "Choose files"}
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.doc,.txt,.md,.csv,image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={uploading !== null}
                onChange={(event) => void onFiles(event)}
              />
            </label>
          </div>
          {fileError && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {fileError}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-1)]">
            <BookOpen size={15} aria-hidden="true" /> Paste text
          </p>
          <input
            aria-label="Text source title"
            placeholder="Title, e.g. Delivery prices"
            value={textTitle}
            onChange={(event) => setTextTitle(event.target.value)}
            className={cn(lineField, "mt-1 h-9 text-[13px]")}
          />
          <textarea
            aria-label="Text source content"
            rows={3}
            placeholder="Paste your price list, FAQs, or policies."
            value={textBody}
            onChange={(event) => setTextBody(event.target.value)}
            className={cn(lineField, "resize-y py-2 text-[13px] leading-5")}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={textBusy || !textTitle.trim() || textBody.trim().length < 20}
              onClick={() => void submitText()}
              className={textAction}
            >
              {textBusy ? "Adding…" : "Add text"}
            </button>
          </div>
          {textError && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {textError}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-1)]">
            <MessageCircleQuestion size={15} aria-hidden="true" /> Interview
          </p>
          <p className="text-[12px] leading-4 text-[var(--text-3)]">
            Parley asks you one question at a time and turns answers into facts.
          </p>
          <div className="mt-1">
            <Link
              to={`/app/bots/${botId}/interview`}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-medium text-[var(--text-1)] no-underline transition-opacity hover:opacity-70"
            >
              Start interview <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--line)] pt-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-medium text-[var(--text-2)]">Sources</h3>
          <Link
            to={`/app/bots/${botId}/knowledge`}
            className="text-[12px] font-medium text-[var(--text-1)] no-underline transition-opacity hover:opacity-70"
          >
            Open knowledge ↗
          </Link>
        </div>
        {sources === undefined ? (
          <Skeleton className="mt-3 h-12 w-full" />
        ) : sources.length === 0 ? (
          <p className="mt-2 text-[13px] leading-5 text-[var(--text-3)]">
            No sources yet. Add a website, upload files, paste text, or start the interview.
          </p>
        ) : (
          <ul className="m-0 mt-1 flex list-none flex-col divide-y divide-[var(--line)] p-0">
            {sources.map((source) => {
              const state = sourceState(source);
              return (
                <li key={source._id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-[var(--text-1)]">
                      {source.title}
                    </span>
                    <span className="block truncate text-[12px] text-[var(--text-3)]">
                      {state.detail}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      state.tone,
                    )}
                  >
                    {state.label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-[var(--text-3)]">
          Confirmed facts: {data.counts.confirmed} · Waiting for review: {data.counts.reviewQueue}
        </p>
      </div>
    </div>
  );
}

export function WidgetSection({ botId, draft, update }: SectionProps) {
  const generateLogoUploadUrl = useMutation(api.bots.generateLogoUploadUrl);
  const updateWidget = useMutation(api.bots.updateWidget);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const onLogo = async (file: File) => {
    setLogoError(null);
    setUploading(true);
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        throw new Error("Use a PNG, JPEG, or WebP image.");
      }
      const uploadUrl = await generateLogoUploadUrl({ botId: botId as never });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Could not upload the logo.");
      const { storageId } = (await response.json()) as { storageId: string };
      await updateWidget({ botId: botId as never, logoStorageId: storageId as never });
      update({ logoUrl: URL.createObjectURL(file) });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Could not upload the logo.");
    } finally {
      setUploading(false);
    }
  };

  const removeLogo = async () => {
    setLogoError(null);
    setUploading(true);
    try {
      await updateWidget({ botId: botId as never, removeLogo: true });
      update({ logoUrl: null });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Could not remove the logo.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Widget"
        description="How the website widget looks and where it appears. The live preview shows the colour, logo and position."
      />

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">Accent colour</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-3">
          {PALETTE.map((color) => {
            const selected = draft.accent.toLowerCase() === color.toLowerCase();
            return (
              <button
                key={color}
                type="button"
                aria-label={`Accent ${color}`}
                aria-pressed={selected}
                onClick={() => update({ accent: color })}
                className={cn(
                  "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 transition-shadow",
                  selected &&
                    "shadow-[0_0_0_2px_var(--bg-canvas),0_0_0_4px_var(--ink)]",
                )}
                style={{ background: color }}
              >
                {selected && (
                  <Check size={13} strokeWidth={2.5} className="text-white" aria-hidden="true" />
                )}
              </button>
            );
          })}
          <div className="w-24">
            <input
              aria-label="Accent hex colour"
              value={draft.accent}
              maxLength={7}
              onChange={(event) => update({ accent: event.target.value })}
              className={cn(lineField, "tabular h-9 text-[13px]")}
            />
          </div>
        </div>
        {!isValidHex(draft.accent) && (
          <p className="mt-2 text-[12px] font-medium text-[var(--danger)]">
            Use a hex colour like #0E8F63. It is not saved until the colour is valid.
          </p>
        )}
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-position-label">
          Launcher position
        </p>
        <div
          role="radiogroup"
          aria-labelledby="builder-position-label"
          className="-mx-4 mt-1 inline-flex items-center gap-1"
        >
          {(["right", "left"] as const).map((side) => (
            <button
              key={side}
              type="button"
              role="radio"
              aria-checked={draft.position === side}
              onClick={() => update({ position: side })}
              className={cn(chipBase, draft.position === side ? chipOn : chipOff)}
            >
              {side === "right" ? "Right" : "Left"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-[var(--text-2)]">Show sources in answers</p>
          <p className="mt-1 text-[12px] leading-4 text-[var(--text-3)]">
            Customers see a short list of the facts used.
          </p>
        </div>
        <Toggle
          checked={draft.showSources}
          onChange={(next) => update({ showSources: next })}
          label="Show sources in answers"
        />
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">Allowed domains</p>
        <p className="mb-2 mt-1 text-[12px] leading-4 text-[var(--text-3)]">
          The widget only answers on these domains. Add at least one before going live.
        </p>
        <TagInput
          label="Allowed domain"
          tags={draft.allowedDomains}
          onChange={(next) => update({ allowedDomains: next })}
          placeholder="yourshop.ng"
        />
      </div>

      <div>
        <p className="text-[12px] font-medium text-[var(--text-2)]">Logo</p>
        <div className="mt-2.5 flex items-center gap-4">
          {draft.logoUrl ? (
            <img
              src={draft.logoUrl}
              alt="Widget logo"
              className="h-11 w-11 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[11px] text-[var(--text-3)]">
              None
            </span>
          )}
          <label className={textAction}>
            <Upload size={14} aria-hidden="true" />
            {uploading ? "Uploading…" : draft.logoUrl ? "Replace logo" : "Upload logo"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onLogo(file);
                event.target.value = "";
              }}
            />
          </label>
          {draft.logoUrl && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => void removeLogo()}
              className="min-h-[40px] cursor-pointer border-0 bg-transparent px-1 text-[13px] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Remove
            </button>
          )}
        </div>
        {logoError && (
          <p role="alert" className="mt-2 text-[12px] font-medium text-[var(--danger)]">
            {logoError}
          </p>
        )}
      </div>
    </div>
  );
}

export function LaunchSection({ botId, draft, data, goTo }: SectionProps) {
  const thread = useQuery(api.sandbox.thread, { botId: botId as never });
  const setStatus = useMutation(api.bots.setStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = data.bot.status;
  const statusLabel = status === "live" ? "Live" : status === "paused" ? "Paused" : "Draft";

  const checks: Array<{
    label: string;
    done: boolean;
    note: string;
    action?: { label: string; to?: string; section?: BuilderSection };
  }> = [
    {
      label: "Add and confirm at least one fact",
      done: data.counts.confirmed > 0,
      note: `${data.counts.confirmed} confirmed`,
      action:
        data.counts.confirmed === 0
          ? { label: "Open knowledge", to: `/app/bots/${botId}/knowledge` }
          : undefined,
    },
    {
      label: "Clear the review queue",
      done: data.counts.reviewQueue === 0,
      note: data.counts.reviewQueue > 0 ? `${data.counts.reviewQueue} waiting` : "Clear",
      action:
        data.counts.reviewQueue > 0
          ? { label: "Open review", to: `/app/bots/${botId}/review` }
          : undefined,
    },
    {
      label: "Add an allowed domain for the widget",
      done: draft.allowedDomains.length > 0,
      note: draft.allowedDomains.length > 0 ? draft.allowedDomains.join(", ") : "None yet",
      action: draft.allowedDomains.length === 0 ? { label: "Open widget", section: "widget" } : undefined,
    },
    {
      label: "Ask the preview a test question",
      done: Boolean(thread?.conversation),
      note: thread?.conversation ? "Tested" : "Not tested yet",
    },
  ];

  const changeStatus = async (next: "live" | "paused") => {
    setBusy(true);
    setError(null);
    try {
      await setStatus({ botId: botId as never, status: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the bot status.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <SectionHeading
        title="Launch"
        description="The last checks, then publish or pause the bot. These checks read this bot's real data."
      />

      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {checks.map((check) => {
          const action = check.action;
          return (
            <li key={check.label} className="flex items-center gap-3 py-4">
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                  check.done
                    ? "bg-[var(--ink)] text-[var(--ink-text)]"
                    : "bg-[var(--bg-surface-2)] text-transparent",
                )}
              >
                <Check size={11} strokeWidth={2.5} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-[var(--text-1)]">
                  {check.label}
                </span>
                <span className="block truncate text-[12px] text-[var(--text-3)]">{check.note}</span>
              </span>
              {action?.to ? (
                <Link
                  to={action.to}
                  className="shrink-0 text-[12px] font-medium text-[var(--text-2)] underline underline-offset-2 transition-colors hover:text-[var(--text-1)]"
                >
                  {action.label}
                </Link>
              ) : action?.section ? (
                <button
                  type="button"
                  onClick={() => goTo(action.section as BuilderSection)}
                  className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-[var(--text-2)] underline underline-offset-2 transition-colors hover:text-[var(--text-1)]"
                >
                  {action.label}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-4 border-t border-[var(--line)] pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-[var(--text-3)]">Status</p>
            <p className="text-[16px] font-medium">{statusLabel}</p>
          </div>
          {status !== "live" ? (
            <Button type="button" disabled={busy} onClick={() => void changeStatus("live")}>
              {busy ? "Saving…" : "Go live"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              className="bg-[var(--bg-surface)]"
              onClick={() => void changeStatus("paused")}
            >
              {busy ? "Saving…" : "Pause bot"}
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
            {error}
          </p>
        )}
        <p className="text-[12px] leading-5 text-[var(--text-3)]">
          Going live needs a confirmed fact and one allowed domain. The widget and channels are set on
          their own pages.
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            className="font-medium text-[var(--text-1)] underline underline-offset-2"
          >
            Open bot
          </Link>
          <Link
            to={`/app/bots/${botId}/sandbox`}
            className="font-medium text-[var(--text-1)] underline underline-offset-2"
          >
            Sandbox
          </Link>
          <Link
            to={`/app/bots/${botId}/widget`}
            className="font-medium text-[var(--text-1)] underline underline-offset-2"
          >
            Widget install
          </Link>
          <Link
            to={`/app/bots/${botId}/channels`}
            className="font-medium text-[var(--text-1)] underline underline-offset-2"
          >
            Channels
          </Link>
        </div>
      </div>
    </div>
  );
}
