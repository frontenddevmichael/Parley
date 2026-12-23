import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { BlurFade } from "@/components/motion/Reveal";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import {
  IdentitySection,
  KnowledgeSection,
  LaunchSection,
  PersonalitySection,
  RulesSection,
  WidgetSection,
} from "./sections";
import { Preview } from "./Preview";
import {
  BUSINESS_TYPES,
  isValidHex,
  safeAccent,
  toDraft,
  type BuilderSection,
  type Draft,
} from "./draft";

const SECTIONS: Array<{ id: BuilderSection; label: string }> = [
  { id: "identity", label: "Identity" },
  { id: "personality", label: "Personality" },
  { id: "rules", label: "Rules" },
  { id: "knowledge", label: "Knowledge" },
  { id: "widget", label: "Widget" },
  { id: "launch", label: "Launch" },
];

function BuilderLoading() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-8 md:px-10">
      <div className="mx-auto max-w-[1360px]">
        <Skeleton className="h-8 w-48" />
        <div className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[168px_minmax(0,1fr)_minmax(300px,360px)]">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-[460px] w-full" />
          <Skeleton className="h-[420px] w-full" />
        </div>
      </div>
    </div>
  );
}

function StartGate({ onStarted }: { onStarted: (botId: string) => void }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const current = useQuery(api.workspaces.current);
  const createWorkspace = useMutation(api.workspaces.create);
  const createBot = useMutation(api.bots.create);
  const applyTemplate = useMutation(api.bots.applyTemplate);
  const [name, setName] = useState("");
  const [templateKey, setTemplateKey] = useState("other");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading || current === undefined) return <BuilderLoading />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!name.trim()) throw new Error("Give the bot a name.");
      let workspaceId = current?.workspace._id;
      if (!workspaceId) {
        workspaceId = await createWorkspace({ name: name.trim(), kind: "business" });
      }
      const botId = await createBot({ workspaceId, name: name.trim(), templateKey });
      await applyTemplate({ botId, templateKey });
      onStarted(botId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the builder.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--bg-canvas)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-22%] h-[520px] w-[760px] -translate-x-1/2 rounded-full opacity-[0.08] blur-3xl"
        style={{ background: "radial-gradient(closest-side, var(--ink), transparent)" }}
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[560px] flex-col justify-center px-5 py-12 md:px-8">
        <BlurFade>
          <div className="flex items-center gap-2 text-[13px] text-[var(--text-3)]">
            <Logo size={16} className="text-[var(--text-1)]" />
            <span>Parley</span>
            <span aria-hidden="true">/</span>
            <span>Bot builder</span>
          </div>
          <h1 className="mt-8 text-[30px] leading-[34px] font-semibold tracking-[-0.035em] text-[var(--text-1)] sm:text-[44px] sm:leading-[48px]">
            Give your bot a name
          </h1>

          <div className="mt-10">
            <label
              htmlFor="builder-start-name"
              className="block text-[12px] font-medium text-[var(--text-2)]"
            >
              Bot name
            </label>
            <input
              id="builder-start-name"
              className="line-field mt-2 w-full rounded-none border-0 border-b border-[var(--line)] bg-transparent pb-3 text-[26px] leading-8 font-medium tracking-[-0.02em] text-[var(--text-1)] placeholder:text-[var(--ink-3)] transition-colors focus:border-[var(--ink)] focus:outline-none focus:shadow-none"
              placeholder="Maison Ola"
              value={name}
              autoFocus
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && name.trim() && !busy) void start();
              }}
            />
          </div>

          <div className="mt-8">
            <p className="text-[12px] font-medium text-[var(--text-2)]" id="builder-start-type-label">
              Business type
            </p>
            <div
              role="group"
              aria-labelledby="builder-start-type-label"
              className="-mx-4 mt-2 flex flex-wrap gap-1"
            >
              {BUSINESS_TYPES.map((type) => (
                <button
                  key={type.key}
                  type="button"
                  onClick={() => setTemplateKey(type.key)}
                  aria-pressed={templateKey === type.key}
                  className={cn(
                    "min-h-[44px] cursor-pointer rounded-full border-0 px-4 text-[14px] transition-colors",
                    templateKey === type.key
                      ? "bg-[var(--ink)] font-medium text-[var(--ink-text)]"
                      : "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]",
                  )}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-[13px] font-medium text-[var(--danger)]">
              {error}
            </p>
          )}

          <div className="mt-10 flex items-center justify-between gap-3">
            <Link
              to="/app"
              className="rounded-[var(--r-sm)] py-1 text-[13px] text-[var(--text-2)] underline-offset-4 transition-colors hover:text-[var(--text-1)] hover:underline"
            >
              Back to app
            </Link>
            <Button
              type="button"
              size="lg"
              onClick={() => void start()}
              disabled={busy || !name.trim()}
            >
              {busy ? "Opening…" : "Start building"}
            </Button>
          </div>
        </BlurFade>
      </div>
    </div>
  );
}

function SectionRail({
  section,
  onSelect,
}: {
  section: BuilderSection;
  onSelect: (id: BuilderSection) => void;
}) {
  const activeIndex = SECTIONS.findIndex((item) => item.id === section);
  return (
    <nav aria-label="Builder sections" className="w-full">
      <ol className="m-0 flex list-none gap-5 overflow-x-auto p-0 lg:flex-col lg:gap-0 lg:overflow-visible">
        {SECTIONS.map((item, index) => {
          const active = section === item.id;
          return (
            <li key={item.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 border-0 bg-transparent px-0 text-left text-[14px] transition-colors lg:py-3",
                  active
                    ? "font-medium text-[var(--text-1)]"
                    : "text-[var(--text-3)] hover:text-[var(--text-1)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300",
                    index === activeIndex
                      ? "bg-[var(--ink)]"
                      : index < activeIndex
                        ? "bg-[var(--text-3)]"
                        : "bg-[var(--line)]",
                  )}
                />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function BuilderWorkspace({
  botId,
  section,
  setSection,
}: {
  botId: string;
  section: BuilderSection;
  setSection: (section: BuilderSection) => void;
}) {
  const data = useQuery(api.bots.get, { botId: botId as never });
  const updateName = useMutation(api.bots.updateName);
  const updatePersonality = useMutation(api.bots.updatePersonality);
  const updateProactivity = useMutation(api.bots.updateProactivity);
  const updateRules = useMutation(api.bots.updateRules);
  const updateWidget = useMutation(api.bots.updateWidget);
  const applyTemplate = useMutation(api.bots.applyTemplate);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const pending = useRef(0);
  const timers = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (data && !draft) setDraft(toDraft(data.bot, data.logoUrl));
  }, [data, draft]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer);
    };
  }, []);

  if (data === undefined || !draft) return <BuilderLoading />;

  const begin = () => {
    pending.current += 1;
    setSaveState("saving");
    setSaveError(null);
  };
  const end = () => {
    pending.current = Math.max(0, pending.current - 1);
    if (pending.current === 0) setSaveState("saved");
  };
  const fail = (err: unknown) => {
    pending.current = Math.max(0, pending.current - 1);
    setSaveState("error");
    setSaveError(err instanceof Error ? err.message : "Could not save. Try again.");
  };
  const runNow = (fn: () => Promise<unknown>) => {
    begin();
    void fn().then(end).catch(fail);
  };
  const runSoon = (key: string, fn: () => Promise<unknown>) => {
    const existing = timers.current.get(key);
    if (existing) window.clearTimeout(existing);
    setSaveState("saving");
    setSaveError(null);
    const timer = window.setTimeout(() => {
      timers.current.delete(key);
      begin();
      void fn().then(end).catch(fail);
    }, 450);
    timers.current.set(key, timer);
  };

  const update = (patch: Partial<Draft>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    const id = botId as never;

    if (patch.name !== undefined) {
      const value = patch.name;
      runSoon("name", async () => {
        const name = value.trim();
        if (!name) throw new Error("Give the bot a name.");
        await updateName({ botId: id, name });
      });
    }
    if (patch.templateKey !== undefined) {
      const templateKey = patch.templateKey;
      runNow(() => applyTemplate({ botId: id, templateKey }));
    }
    if (patch.tone !== undefined) {
      const tone = patch.tone;
      runNow(() => updatePersonality({ botId: id, tone }));
    }
    if (patch.languages !== undefined) {
      const languages = patch.languages;
      runNow(() => updatePersonality({ botId: id, languages }));
    }
    if (patch.greeting !== undefined) {
      const greeting = patch.greeting;
      runSoon("greeting", () => updatePersonality({ botId: id, greeting }));
    }
    if (patch.signoff !== undefined) {
      const signoff = patch.signoff;
      runSoon("signoff", () => updatePersonality({ botId: id, signoff }));
    }
    if (patch.proactivity !== undefined) {
      const proactivity = patch.proactivity;
      runNow(() => updateProactivity({ botId: id, proactivity }));
    }
    if (patch.avoidTopics !== undefined) {
      const avoidTopics = patch.avoidTopics;
      runNow(() => updateRules({ botId: id, avoidTopics }));
    }
    if (patch.escalateOn !== undefined) {
      const escalateOn = patch.escalateOn;
      runNow(() => updateRules({ botId: id, escalateOn }));
    }
    if (patch.businessHours !== undefined) {
      const businessHours = patch.businessHours;
      runNow(() => updateRules({ botId: id, businessHours }));
    }
    if (patch.afterHoursMessage !== undefined) {
      const afterHoursMessage = patch.afterHoursMessage;
      runSoon("afterHours", () => updateRules({ botId: id, afterHoursMessage }));
    }
    if (patch.accent !== undefined) {
      const accent = patch.accent;
      if (isValidHex(accent)) runSoon("accent", () => updateWidget({ botId: id, accent }));
    }
    if (patch.position !== undefined) {
      const position = patch.position;
      runNow(() => updateWidget({ botId: id, position }));
    }
    if (patch.showSources !== undefined) {
      const showSources = patch.showSources;
      runNow(() => updateWidget({ botId: id, showSources }));
    }
    if (patch.allowedDomains !== undefined) {
      const allowedDomains = patch.allowedDomains;
      runNow(() => updateWidget({ botId: id, allowedDomains }));
    }
  };

  const statusLabel = data.bot.status === "live" ? "Live" : data.bot.status === "paused" ? "Paused" : "Draft";
  const accent = safeAccent(draft.accent);
  const initial = (draft.name.trim() || "B").slice(0, 1).toUpperCase();
  const sectionLabel = SECTIONS.find((item) => item.id === section)?.label ?? section;

  const renderSection = () => {
    switch (section) {
      case "identity":
        return <IdentitySection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
      case "personality":
        return <PersonalitySection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
      case "rules":
        return <RulesSection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
      case "knowledge":
        return <KnowledgeSection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
      case "widget":
        return <WidgetSection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
      case "launch":
        return <LaunchSection botId={botId} draft={draft} update={update} data={data} goTo={setSection} />;
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-30 bg-[var(--bg-canvas)]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-[1360px] items-center gap-2.5 px-5 md:gap-3 md:px-10">
          <Link
            to="/app"
            aria-label="Back to Parley"
            className="flex shrink-0 items-center gap-2 rounded-[var(--r-sm)] no-underline"
          >
            <Logo size={18} className="shrink-0 text-[var(--text-1)]" />
            <span className="hidden text-[13px] text-[var(--text-2)] sm:inline">Builder</span>
          </Link>
          <span className="text-[var(--text-3)]" aria-hidden="true">
            /
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium text-white"
              style={{ background: accent }}
            >
              {initial}
            </span>
            <span className="min-w-0 truncate text-[14px] font-medium text-[var(--text-1)]">
              {draft.name.trim() || "Untitled bot"}
            </span>
          </span>
          <span className="shrink-0 text-[11px] text-[var(--text-3)]">{statusLabel}</span>
          <span
            role="status"
            aria-live="polite"
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--text-3)]"
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                saveState === "error"
                  ? "bg-[var(--danger)]"
                  : saveState === "saving"
                    ? "bg-[var(--warn)]"
                    : "bg-[var(--ok)]",
              )}
            />
            {saveState === "error" ? "Not saved" : saveState === "saving" ? "Saving…" : "Saved"}
          </span>
          <Link
            to={`/app/bots/${botId}/knowledge`}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[var(--r-sm)] px-2 text-[13px] font-medium text-[var(--text-1)] no-underline transition-opacity hover:opacity-70"
          >
            Open bot <span aria-hidden="true">↗</span>
          </Link>
        </div>
        {saveState === "error" && saveError && (
          <div className="mx-auto w-full max-w-[1360px] px-5 pb-2 md:px-10">
            <p
              role="alert"
              className="rounded-[var(--r-sm)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
            >
              {saveError}
            </p>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1360px] px-5 pb-24 pt-2 md:px-10">
        <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[168px_minmax(0,1fr)_minmax(300px,360px)] lg:gap-x-8 xl:gap-x-14">
          <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <SectionRail section={section} onSelect={setSection} />
          </div>

          <section aria-label={`${sectionLabel} settings`} className="min-w-0">
            <BlurFade key={section}>{renderSection()}</BlurFade>
          </section>

          <BlurFade delay={0.08} className="relative min-w-0 lg:sticky lg:top-24 lg:self-start">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-4 top-2 rounded-full blur-3xl"
              style={{
                background: `radial-gradient(58% 52% at 62% 36%, color-mix(in srgb, ${accent} 45%, transparent), transparent 72%)`,
              }}
            />
            <div className="relative">
              <Preview botId={botId} draft={draft} confirmedFacts={data.counts.confirmed} />
            </div>
          </BlurFade>
        </div>
      </main>
    </div>
  );
}

export function Builder() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [params] = useSearchParams();
  const [botId, setBotId] = useState<string | null>(() => params.get("bot"));
  const [section, setSection] = useState<BuilderSection>("identity");

  if (isLoading) return <BuilderLoading />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!botId) return <StartGate onStarted={setBotId} />;
  return <BuilderWorkspace botId={botId} section={section} setSection={setSection} />;
}
