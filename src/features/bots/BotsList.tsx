import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Bot,
  Browser,
  ChevronRight,
  Flask,
  LayoutGrid,
  ListChecks,
  Microphone,
  Plus,
  Plugs,
  SealCheck,
  Smiley,
} from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";

const STATUS_LABEL: Record<string, string> = {
  live: "Live",
  paused: "Paused",
  draft: "Draft",
};

const STEPS: Array<{ label: string; segment: string; icon: typeof BookOpen }> = [
  { label: "Knowledge", segment: "knowledge", icon: BookOpen },
  { label: "Interview", segment: "interview", icon: Microphone },
  { label: "Sandbox", segment: "sandbox", icon: Flask },
  { label: "Review", segment: "review", icon: SealCheck },
  { label: "Personality", segment: "personality", icon: Smiley },
  { label: "Rules", segment: "rules", icon: ListChecks },
  { label: "Catalog", segment: "catalog", icon: LayoutGrid },
  { label: "Widget", segment: "widget", icon: Browser },
  { label: "Channels", segment: "channels", icon: Plugs },
];

type BotSummary = {
  factsCount: number;
  pendingCount: number;
  conflictsCount: number;
  widgetSeen: boolean;
  channels: Array<{ kind: string; status: string }>;
};

function Meta({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] leading-4 text-[var(--text-2)]">
      {children}
    </span>
  );
}

export function BotsList({ workspaceId }: { workspaceId: string }) {
  const bots = useQuery(api.bots.list, { workspaceId: workspaceId as never });
  const setStatus = useMutation(api.bots.setStatus);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busyBot, setBusyBot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (bots === undefined) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-11 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  const visible = bots.filter((bot) => {
    if (statusFilter && bot.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !bot.name.toLowerCase().includes(q)) return false;
    return true;
  });

  const changeStatus = async (botId: string, status: "draft" | "live" | "paused") => {
    setError(null);
    setBusyBot(botId);
    try {
      await setStatus({ botId: botId as never, status });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the bot status.");
    } finally {
      setBusyBot(null);
    }
  };

  const stepMeta = (segment: string, bot: BotSummary): string => {
    if (segment === "knowledge") return `${bot.factsCount} facts`;
    if (segment === "review") {
      const queue = bot.pendingCount + bot.conflictsCount;
      return queue > 0 ? `${queue} to review` : "clear";
    }
    if (segment === "widget") return bot.widgetSeen ? "installed" : "not installed";
    if (segment === "channels") {
      const connected = bot.channels.filter((channel) => channel.status === "connected").length;
      return bot.channels.length > 0 ? `${connected}/${bot.channels.length} connected` : "none";
    }
    return "";
  };

  /** The setup checks the bot list can actually prove from its summary data. */
  const setupChecks = (bot: BotSummary): Array<{ label: string; segment: string; done: boolean }> => [
    { label: "Knowledge", segment: "knowledge", done: bot.factsCount > 0 },
    { label: "Review", segment: "review", done: bot.factsCount > 0 && bot.pendingCount + bot.conflictsCount === 0 },
    { label: "Widget", segment: "widget", done: bot.widgetSeen },
    { label: "Channels", segment: "channels", done: bot.channels.some((channel) => channel.status === "connected") },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Bots</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            Every assistant in this workspace. Expand one to walk its setup timeline.
          </p>
        </div>
        <Link to="/onboarding">
          <Button size="sm">
            <Plus size={16} aria-hidden="true" /> New bot
          </Button>
        </Link>
      </div>

      {bots.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Search bots"
            placeholder="Search bots"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full max-w-xs text-[13px]"
          />
          <select
            aria-label="Filter bots by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] px-2 text-[12px]"
          >
            <option value="">All statuses</option>
            <option value="live">Live</option>
            <option value="draft">Draft</option>
            <option value="paused">Paused</option>
          </select>
          <span className="tabular ml-auto text-[12px] text-[var(--text-3)]">
            {visible.length} of {bots.length}
          </span>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-[var(--r-md)] bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {bots.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-3)]">
            <Bot size={24} aria-hidden="true" />
          </span>
          <h2 className="text-[17px] font-semibold">No bots yet</h2>
          <p className="max-w-sm text-[14px] text-[var(--text-2)]">
            A bot learns your business and answers customers. Set up your first one in three steps.
          </p>
          <Link to="/onboarding">
            <Button>Set up a bot</Button>
          </Link>
        </Card>
      ) : visible.length === 0 ? (
        <p className="text-[13px] text-[var(--text-3)]">No bots match these filters.</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((bot) => {
            const open = expandedId === bot._id;
            const panelId = `bot-steps-${bot._id}`;
            const connected = bot.channels.filter((channel) => channel.status === "connected").length;
            const statusAction =
              bot.status === "live"
                ? ({ label: "Pause bot", status: "paused" } as const)
                : bot.status === "paused"
                  ? ({ label: "Resume bot", status: "live" } as const)
                  : ({ label: "Go live", status: "live" } as const);
            const setup = setupChecks(bot);
            const setupDone = setup.filter((check) => check.done).length;
            const nextSetup = setup.find((check) => !check.done);
            return (
              <article
                key={bot._id}
                className="flex flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => setExpandedId(open ? null : bot._id)}
                  className="flex w-full cursor-pointer items-start gap-3 border-0 bg-transparent p-0 text-left"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]">
                    <Bot size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-semibold leading-5">{bot.name}</span>
                      <Chip
                        tone={bot.status === "live" ? "success" : bot.status === "paused" ? "warn" : undefined}
                      >
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                        {STATUS_LABEL[bot.status] ?? bot.status}
                      </Chip>
                    </span>
                  </span>
                  <ChevronRight
                    size={15}
                    aria-hidden="true"
                    className={cn(
                      "mt-1 shrink-0 text-[var(--text-3)] transition-transform duration-200",
                      open && "rotate-90",
                    )}
                  />
                </button>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Meta>{bot.factsCount} facts</Meta>
                  <Meta>
                    {connected}/{bot.channels.length} channels
                  </Meta>
                  {bot.waitingCount > 0 && (
                    <Meta>
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--warn)]" aria-hidden="true" />
                      {bot.waitingCount} waiting
                    </Meta>
                  )}
                  <Meta>{setupDone}/{setup.length} set up</Meta>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <span className="flex flex-1 gap-1" aria-hidden="true">
                    {setup.map((check) => (
                      <span
                        key={check.label}
                        className={cn("h-1 flex-1 rounded-full", check.done ? "bg-[var(--ink)]" : "bg-[var(--bg-surface-2)]")}
                      />
                    ))}
                  </span>
                  {nextSetup ? (
                    <Link
                      to={`/app/bots/${bot._id}/${nextSetup.segment}`}
                      className="shrink-0 text-[11px] font-medium text-[var(--text-2)] no-underline hover:text-[var(--text-1)]"
                    >
                      Finish setup: {nextSetup.label}
                    </Link>
                  ) : (
                    <span className="shrink-0 text-[11px] text-[var(--text-3)]">Ready to talk</span>
                  )}
                </div>

                {open && (
                  <div id={panelId} className="mt-3">
                    <div className="relative ml-2 flex flex-col gap-0.5 pl-4">
                      <span
                        aria-hidden="true"
                        className="absolute bottom-3 left-[7px] top-3 w-px bg-[var(--bg-surface-2)]"
                      />
                      {STEPS.map((step) => {
                        const Icon = step.icon;
                        const meta = stepMeta(step.segment, bot);
                        return (
                          <Link
                            key={step.segment}
                            to={`/app/bots/${bot._id}/${step.segment}`}
                            className="relative flex items-center gap-2 rounded-[var(--r-xs)] px-2 py-1.5 text-[13px] text-[var(--text-2)] no-underline transition-colors hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]"
                          >
                            <span
                              aria-hidden="true"
                              className="absolute -left-[12px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[var(--text-3)]/40"
                            />
                            <Icon size={14} aria-hidden="true" />
                            <span className="flex-1 truncate">{step.label}</span>
                            {meta && (
                              <span className="tabular shrink-0 text-[11px] text-[var(--text-3)]">{meta}</span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyBot !== null}
                        onClick={() => void changeStatus(bot._id, statusAction.status)}
                      >
                        {busyBot === bot._id ? "Saving…" : statusAction.label}
                      </Button>
                      <Link to={`/app/bots/${bot._id}/knowledge`}>
                        <Button variant="secondary" size="sm" className="bg-[var(--bg-surface-2)]">
                          Open bot
                        </Button>
                      </Link>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
