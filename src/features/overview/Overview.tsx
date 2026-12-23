import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Coins,
  Flask,
  Hourglass,
  Info,
  Plus,
  Rocket,
  SealCheck,
  Sparkles,
  Users,
} from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Donut } from "@/components/charts/ChartKit";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { Reveal, Stagger } from "@/components/motion/Reveal";
import { cn } from "@/lib/cn";
import { CHANNEL_FILLS, channelLabel } from "@/lib/channels";
import { formatDuration, formatNairaCompact, formatRelative } from "@/lib/format";

type ShellContext = { firstName: string | null };
type RangeDays = 7 | 30 | 90;

const RANGES = [
  { value: 7 as RangeDays, label: "7d" },
  { value: 30 as RangeDays, label: "30d" },
  { value: 90 as RangeDays, label: "90d" },
];

function greetingWord(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function EstimateInfo({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="How this estimate is calculated"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center rounded-full border-0 bg-transparent p-0.5 text-[var(--text-3)] hover:text-[var(--text-1)]"
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute right-0 top-6 z-20 w-64 rounded-[var(--r-sm)] bg-[var(--bg-surface)] p-3 text-[12px] leading-5 whitespace-normal text-[var(--text-2)] shadow-[var(--sh-2)]"
        >
          {text}
        </span>
      )}
    </span>
  );
}

function CardTitle({ children, to, action, note }: { children: string; to?: string; action?: string; note?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[15px] leading-6 font-medium tracking-[-0.01em]">
        {children}
        {note && <span className="truncate text-[12px] font-normal text-[var(--text-3)]">· {note}</span>}
      </h2>
      {to && action && (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[12px] text-[var(--text-2)] no-underline transition-colors hover:text-[var(--text-1)]"
        >
          {action}
          <ArrowUpRight size={12} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function Overview() {
  const { firstName } = useOutletContext<ShellContext>();
  const navigate = useNavigate();
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const [range, setRange] = useState<RangeDays>(7);
  const overview = useQuery(api.insights.overview, workspaceId ? { workspaceId, rangeDays: range } : "skip");
  const activity = useQuery(api.activity.list, workspaceId ? { workspaceId, limit: 8 } : "skip");
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const needsCount = useQuery(api.conversations.needsCount, workspaceId ? { workspaceId } : "skip");
  const openQuestions = useQuery(api.unanswered.workspaceOpenCount, workspaceId ? { workspaceId } : "skip");
  const paginationOpts = useMemo(() => ({ numItems: 5, cursor: null }), []);
  const handoffs = useQuery(
    api.conversations.list,
    workspaceId ? { workspaceId, filter: "needs" as const, paginationOpts } : "skip",
  );
  const unanswered = useQuery(api.unanswered.listByWorkspace, workspaceId ? { workspaceId } : "skip");

  if (current === undefined || !overview) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-11 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-64 w-full lg:col-span-7" />
          <Skeleton className="h-64 w-full lg:col-span-5" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-72 w-full lg:col-span-7" />
          <Skeleton className="h-72 w-full lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (current === null) {
    return (
      <Card>
        <h1 className="text-[24px] leading-[30px] font-light tracking-[-0.02em]">No workspace yet</h1>
        <p className="mt-2 text-[15px] text-[var(--text-2)]">Sign out and sign in again to create your first workspace.</p>
      </Card>
    );
  }

  const setup = current.workspace.setup;
  const setupDone = setup.sourcesAdded && setup.reviewed && setup.tested && setup.installed;
  const hour = new Date().getHours();
  const name = firstName ?? "there";
  const firstBotId = bots?.[0]?._id;
  const steps = [
    {
      label: "Add knowledge",
      done: setup.sourcesAdded,
      hint: "Add a website, files, or paste text.",
      icon: BookOpen,
      to: firstBotId ? `/app/bots/${firstBotId}/sources/new` : "/app/bots",
    },
    {
      label: "Review facts",
      done: setup.reviewed,
      hint: "Confirm what Parley should use.",
      icon: SealCheck,
      to: firstBotId ? `/app/bots/${firstBotId}/review` : "/app/bots",
    },
    {
      label: "Test in sandbox",
      done: setup.tested,
      hint: "Ask a question like a customer.",
      icon: Flask,
      to: firstBotId ? `/app/bots/${firstBotId}/sandbox` : "/app/bots",
    },
    {
      label: "Go live",
      done: setup.installed,
      hint: "Install the widget or connect WhatsApp.",
      icon: Rocket,
      to: firstBotId ? `/app/bots/${firstBotId}/widget` : "/app/bots",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const unresolved = unanswered ?? [];
  const waiting = (needsCount ?? 0) + (openQuestions ?? 0);
  const rate = overview.resolutionRate;
  const nextStep = steps.find((step) => !step.done);
  const cta = !setupDone && nextStep
    ? { label: "Continue setup", to: nextStep.to, add: false }
    : waiting > 0
      ? { label: "Open inbox", to: "/app/inbox", add: false }
      : firstBotId
        ? { label: "Add source", to: `/app/bots/${firstBotId}/sources/new`, add: true }
        : { label: "Create a bot", to: "/app/bots", add: true };

  const summaryRows = [
    { label: "Resolved by Parley", value: `${overview.resolvedByBot} of ${overview.conversations}` },
    { label: "Handed to you", value: String(overview.handoffs) },
    { label: "Unanswered", value: String(overview.unanswered) },
    { label: "Average first response", value: formatDuration(overview.avgFirstResponseMs) },
    {
      label: "Estimated missed",
      value: overview.avgOrderValueKobo === null ? "—" : formatNairaCompact(overview.estMissedKobo),
    },
  ];

  const totalChannels = overview.channelSplit.reduce((sum, c) => sum + c.count, 0);

  return (
    <Stagger className="flex flex-col gap-5" gap={0.05}>
      <Reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[32px] leading-[38px] font-semibold tracking-[-0.03em] md:text-[34px] md:leading-[40px]">
            {greetingWord(hour)}, {name}
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-3)]">Here is how {current.workspace.name} is doing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented options={RANGES} value={range} onChange={setRange} label="Date range" />
          <Button size="md" onClick={() => navigate(cta.to)}>
            {cta.add && <Plus size={16} aria-hidden="true" />}
            {cta.label}
          </Button>
        </div>
      </Reveal>

      {!setupDone && (
        <Reveal>
          <Link
            to="/app/bots"
            className="flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface)] px-4 py-3 no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]"
              aria-hidden="true"
            >
              {nextStep ? (() => { const Icon = nextStep.icon; return <Icon size={14} weight="duotone" />; })() : <Check size={14} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[13px] font-medium text-[var(--text-1)]">
                  Finish setting up {current.workspace.name}
                </span>
                <span className="tabular shrink-0 text-[11px] text-[var(--text-3)]">
                  {doneCount}/{steps.length}
                </span>
              </span>
              <span className="mt-1.5 flex gap-1" aria-hidden="true">
                {steps.map((s) => (
                  <span key={s.label} className={cn("h-1 flex-1 rounded-full", s.done ? "bg-[var(--ink)]" : "bg-[var(--bg-surface-2)]")} />
                ))}
              </span>
            </span>
            <ChevronRight size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
          </Link>
        </Reveal>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <div className="flex h-full flex-col rounded-[var(--r-lg)] bg-[var(--bg-surface)]">
            <div className="grid grid-cols-1 divide-y divide-[var(--bg-surface-2)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="flex min-w-0 flex-col gap-1.5 p-4">
                <span className="flex min-w-0 items-center gap-2 text-[12px] leading-4 text-[var(--text-2)]">
                  <SealCheck size={14} className="shrink-0 text-[var(--ok)]" aria-hidden="true" />
                  <span className="truncate">Resolved by Parley</span>
                </span>
                <span className="tabular text-[24px] font-semibold leading-7 tracking-[-0.02em] text-[var(--text-1)]">
                  {rate === null ? "—" : `${Math.round(rate * 100)}%`}
                </span>
                <span className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-2)]">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ok)]" aria-hidden="true" />
                    <span className="truncate">Resolved chats</span>
                  </span>
                  <span className="tabular shrink-0 font-medium text-[var(--ok)]">{overview.resolvedByBot}</span>
                </span>
              </div>

              <div className="group/wait relative flex min-w-0 flex-col gap-1.5 p-4">
                <span className="flex min-w-0 items-center gap-2 text-[12px] leading-4 text-[var(--text-2)]">
                  <Hourglass size={14} className="shrink-0 text-[var(--warn)]" aria-hidden="true" />
                  <span className="truncate">Waiting on you</span>
                </span>
                <span className="tabular text-[24px] font-semibold leading-7 tracking-[-0.02em] text-[var(--text-1)]">
                  {waiting}
                </span>
                <span className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-2)]">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--warn)]" aria-hidden="true" />
                    <span className="truncate">Unanswered</span>
                  </span>
                  <span className="tabular shrink-0 font-medium text-[var(--warn)]">{openQuestions ?? 0}</span>
                </span>
                <div
                  role="tooltip"
                  className="pointer-events-none invisible absolute left-4 top-full z-30 mt-1 w-[260px] rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3 text-[12px] leading-5 opacity-0 shadow-[var(--sh-dock)] transition-opacity duration-150 group-hover/wait:visible group-hover/wait:opacity-100 group-focus-within/wait:visible group-focus-within/wait:opacity-100"
                >
                  <span className="flex flex-col gap-1.5">
                    {(handoffs?.page ?? []).slice(0, 2).map((conv) => (
                      <span key={conv._id} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warn)]" aria-hidden="true" />
                        <span className="truncate text-[var(--text-1)]">{conv.visitor.label}</span>
                        <span className="ml-auto shrink-0 text-[var(--text-3)]">
                          {formatRelative(conv.lastMessageAt)}
                        </span>
                      </span>
                    ))}
                    {unresolved.slice(0, 2).map((q) => (
                      <span key={q._id} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-3)]" aria-hidden="true" />
                        <span className="truncate text-[var(--text-1)]">{q.question}</span>
                        <span className="ml-auto shrink-0 text-[var(--text-3)]">{q.count}×</span>
                      </span>
                    ))}
                    {waiting === 0 && <span className="text-[var(--text-3)]">Nothing waiting right now.</span>}
                    <span className="mt-0.5 text-[11px] text-[var(--text-3)]">Open the inbox for the full list.</span>
                  </span>
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5 p-4">
                <span className="flex min-w-0 items-center gap-2 text-[12px] leading-4 text-[var(--text-2)]">
                  <Coins size={14} className="shrink-0 text-[var(--info)]" aria-hidden="true" />
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">Revenue recovered</span>
                    <EstimateInfo text="Estimated from resolved chats marked price check or ready to buy. We multiply those chats by 15% and your average order value. Set your average order value in Insights." />
                  </span>
                </span>
                <span className="tabular text-[24px] font-semibold leading-7 tracking-[-0.02em] text-[var(--text-1)]">
                  {overview.avgOrderValueKobo === null ? "—" : formatNairaCompact(overview.estRecoveredKobo)}
                </span>
                <span className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-2)]">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--info)]" aria-hidden="true" />
                    <span className="truncate">Estimated missed</span>
                  </span>
                  <span className="tabular shrink-0 font-medium text-[var(--info)]">
                    {overview.avgOrderValueKobo === null ? "—" : formatNairaCompact(overview.estMissedKobo)}
                  </span>
                </span>
              </div>
            </div>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bg-surface-2)] px-4 py-2 text-[12px] text-[var(--text-2)]">
              <span>Last {range} days</span>
              <span className="flex items-center gap-3">
                <Link to="/app/inbox" className="no-underline hover:text-[var(--text-1)]">
                  Open inbox
                </Link>
                <Link
                  to="/app/insights"
                  className="flex items-center gap-1.5 no-underline hover:text-[var(--text-1)]"
                >
                  See details <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </span>
            </div>
          </div>
        </Reveal>

        <Reveal className="lg:col-span-5">
          <Card className="flex h-full flex-col p-[18px] md:p-6">
            <CardTitle to="/app/insights" action="Open insights">
              Channels
            </CardTitle>
            {overview.channelSplit.length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">Channels appear when conversations arrive.</p>
            ) : (
              <div className="mt-3 flex flex-1 items-center gap-4">
                <Donut
                  size={132}
                  segments={overview.channelSplit.map((c, i) => ({
                    name: channelLabel(c.channel),
                    value: c.count,
                    fill: CHANNEL_FILLS[i % CHANNEL_FILLS.length],
                  }))}
                >
                  <span className="tabular text-[26px] leading-7 font-light tracking-[-0.03em]">{totalChannels}</span>
                </Donut>
                <ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-2.5 p-0">
                  {overview.channelSplit.map((c, i) => {
                    const fill = CHANNEL_FILLS[i % CHANNEL_FILLS.length];
                    return (
                      <li key={c.channel} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex min-w-0 items-center gap-2 text-[var(--text-2)]">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: fill }} aria-hidden="true" />
                          <span className="truncate">{channelLabel(c.channel)}</span>
                        </span>
                        <span className="tabular shrink-0 text-[var(--text-1)]">
                          {c.count} · {Math.round(c.share * 100)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Card>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-5">
          <Card className="flex h-full flex-col p-[18px] md:p-6">
            <CardTitle note={`last ${range} days`}>Summary</CardTitle>

            <div className="mt-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="tabular text-[26px] leading-7 font-light tracking-[-0.03em]">
                  {rate === null ? "—" : `${Math.round(rate * 100)}%`}
                </span>
                <span className="tabular text-[12px] text-[var(--text-3)]">
                  {overview.resolvedByBot} of {overview.conversations}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface-2)]" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-[var(--ink)] transition-[width] duration-300"
                  style={{ width: `${Math.round((rate ?? 0) * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[12px] text-[var(--text-3)]">resolved by Parley, no handoff</p>
            </div>

            <dl className="m-0 mt-4 grid grid-cols-2 gap-x-4 gap-y-3 p-0">
              {summaryRows.slice(1).map((row) => (
                <div key={row.label}>
                  <dd className="tabular m-0 text-[15px] leading-5 font-medium text-[var(--text-1)]">{row.value}</dd>
                  <dt className="text-[11px] leading-4 text-[var(--text-3)]">{row.label}</dt>
                </div>
              ))}
            </dl>
          </Card>
        </Reveal>

        <Reveal className="lg:col-span-7">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle to="/app/activity" action="Open ledger">
              Recent activity
            </CardTitle>
            {(activity ?? []).length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">What Parley learns and changes will show up here.</p>
            ) : (
              <div className="relative ml-3 mt-3 flex flex-col gap-1 pl-4">
                <span
                  aria-hidden="true"
                  className="absolute bottom-6 left-[7px] top-6 w-px bg-[var(--bg-surface-2)]"
                />
                {(activity ?? []).slice(0, 6).map((row) => {
                  const Icon = row.actor === "parley" ? Sparkles : row.actor === "owner" ? Users : Info;
                  return (
                    <div key={row._id} className="relative flex items-start gap-3 rounded-[var(--r-sm)] px-2 py-2">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[12px] top-[22px] h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[var(--text-3)]/40"
                      />
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]">
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-5 text-[var(--text-1)]">{row.summary}</span>
                        <span className="block text-[12px] text-[var(--text-3)]">
                          {row.actor === "parley" ? "Parley" : row.actor === "owner" ? "You" : "System"} · {formatRelative(row._creationTime)}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </Reveal>
      </div>


    </Stagger>
  );
}
