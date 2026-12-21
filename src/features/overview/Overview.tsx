import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChatsCircle,
  CurrencyNgn,
  Flask,
  Hourglass,
  Info,
  Lightning,
  Plus,
  Rocket,
  SealCheck,
  Sparkles,
  Users,
} from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Donut, TrendBars } from "@/components/charts/ChartKit";
import { KpiCard } from "@/components/ui/KpiCard";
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

function shortDay(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${d}/${m}`;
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
  const fresh = (overview.conversations ?? 0) === 0;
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

  const barData = overview.series.map((point) => ({
    label: shortDay(point.day),
    conversations: point.conversations,
    resolved: point.resolved,
  }));
  const topQuestions = overview.topQuestions.slice(0, 5);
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
          <Card className="p-[18px] md:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Set up {current.workspace.name}</h2>
              <span className="text-[12px] text-[var(--text-3)]">
                {doneCount} of {steps.length} done
              </span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden="true">
              {steps.map((s) => (
                <span key={s.label} className={cn("h-1.5 rounded-full", s.done ? "bg-[var(--ink)]" : "hatch")} />
              ))}
            </div>
            <ol className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.label}>
                    <Link
                      to={step.to}
                      className="group flex h-full items-start gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3 no-underline transition-all duration-200 hover:bg-[var(--bg-surface)] hover:shadow-[var(--sh-1)]"
                    >
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-xs)]",
                          step.done ? "bg-[var(--ok-soft)] text-[var(--ok)]" : "bg-[var(--bg-surface)] text-[var(--text-1)] shadow-[var(--sh-btn)]",
                        )}
                        aria-hidden="true"
                      >
                        {step.done ? <Check size={16} weight="bold" /> : <Icon size={17} weight="duotone" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[14px] leading-5 font-medium text-[var(--text-1)]">{step.label}</span>
                        <span className="mt-0.5 block text-[12px] leading-4 text-[var(--text-3)]">{step.hint}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </Card>
        </Reveal>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Reveal>
          <KpiCard
            label="Conversations"
            icon={ChatsCircle}
            value={overview.conversations}
            caption={`last ${range} days`}
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label="Resolved by Parley"
            icon={Lightning}
            tone="ok"
            value={rate === null ? "—" : Math.round(rate * 100)}
            suffix={rate === null ? undefined : "%"}
            caption="without a handoff"
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label="Waiting on you"
            icon={Hourglass}
            tone={waiting > 0 ? "warn" : "neutral"}
            value={waiting}
            caption={waiting > 0 ? "waiting for a reply now" : "all clear"}
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label={
              <>
                Revenue recovered
                <EstimateInfo text="Estimated from resolved chats marked price check or ready to buy. We multiply those chats by 15% and your average order value. Set your average order value in Insights." />
              </>
            }
            icon={CurrencyNgn}
            tone="info"
            value={overview.avgOrderValueKobo === null ? "—" : formatNairaCompact(overview.estRecoveredKobo)}
            caption={overview.avgOrderValueKobo === null ? "Set average order value in Insights" : "estimated"}
          />
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle to="/app/inbox" action="Open inbox" note={waiting > 0 ? `${waiting} waiting` : undefined}>
              Needs you
            </CardTitle>
            {waiting === 0 ? (
              <div className="mt-3 flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ok-soft)] text-[var(--ok)]" aria-hidden="true">
                  <Check size={16} weight="bold" />
                </span>
                <p className="text-[13px] leading-5 text-[var(--text-2)]">Nothing is waiting. Parley will ask you when a customer needs help.</p>
              </div>
            ) : (
              <ul className="m-0 mt-2 flex list-none flex-col gap-0.5 p-0">
                {(handoffs?.page ?? []).map((conv) => (
                  <li key={conv._id}>
                    <Link
                      to={`/app/inbox/${conv._id}`}
                      className="flex items-center gap-3 rounded-[var(--r-sm)] px-2 py-2 no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[12px] font-medium text-[var(--text-2)]" aria-hidden="true">
                        {conv.visitor.label.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-[var(--text-1)]">{conv.visitor.label}</span>
                        <span className="block truncate text-[13px] text-[var(--text-2)]">{conv.lastMessagePreview}</span>
                      </span>
                      <span className="shrink-0 text-[12px] text-[var(--text-3)]">{formatRelative(conv.lastMessageAt)}</span>
                    </Link>
                  </li>
                ))}
                {unresolved.slice(0, 3).map((q) => (
                  <li key={q._id}>
                    <Link
                      to="/app/unanswered"
                      className="flex items-center gap-3 rounded-[var(--r-sm)] px-2 py-2 no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--warn-soft)] text-[var(--warn)]" aria-hidden="true">
                        <Hourglass size={15} weight="duotone" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-[var(--text-1)]">{q.question}</span>
                        <span className="block text-[13px] text-[var(--text-2)]">
                          {q.botName} · asked {q.count} {q.count === 1 ? "time" : "times"}
                        </span>
                      </span>
                      <ArrowRight size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Reveal>

        <Reveal className="lg:col-span-5">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle note={`last ${range} days`}>Summary</CardTitle>
            <dl className="m-0 mt-2 flex flex-col p-0">
              {summaryRows.map((row, index) => (
                <div
                  key={row.label}
                  className={cn(
                    "flex items-baseline justify-between gap-3 py-2.5",
                    index > 0 && "border-t border-[var(--hairline)]",
                  )}
                >
                  <dt className="text-[14px] text-[var(--text-2)]">{row.label}</dt>
                  <dd className="tabular m-0 text-[15px] font-medium text-[var(--text-1)]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <Card className="flex h-full flex-col p-[18px] md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Conversations over time</h2>
              <span className="flex items-center gap-3 text-[12px] text-[var(--text-3)]">
                <span className="flex items-center gap-1.5">
                  <span className="hatch h-2.5 w-2.5 rounded-[3px]" aria-hidden="true" />
                  Conversations
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--ink)]" aria-hidden="true" />
                  Resolved by Parley
                </span>
              </span>
            </div>
            {fresh ? (
              <div className="mt-4 flex min-h-[260px] flex-1 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)]">
                <p className="px-4 text-center text-[14px] text-[var(--text-3)]">
                  Conversations will appear here once your widget or WhatsApp is live.
                </p>
              </div>
            ) : (
              <div className="mt-3 min-h-[260px] flex-1">
                <TrendBars data={barData} />
              </div>
            )}
          </Card>
        </Reveal>

        <Reveal className="lg:col-span-5">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle to="/app/activity" action="Open ledger">
              Recent activity
            </CardTitle>
            {(activity ?? []).length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">What Parley learns and changes will show up here.</p>
            ) : (
              <ul className="m-0 mt-2 flex list-none flex-col gap-0.5 p-0">
                {(activity ?? []).slice(0, 6).map((row) => {
                  const Icon = row.actor === "parley" ? Sparkles : row.actor === "owner" ? Users : Info;
                  return (
                    <li key={row._id} className="flex items-start gap-3 rounded-[var(--r-sm)] px-2 py-2">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[var(--text-2)]" aria-hidden="true">
                        <Icon size={14} weight="duotone" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-5 text-[var(--text-1)]">{row.summary}</span>
                        <span className="block text-[12px] text-[var(--text-3)]">
                          {row.actor === "parley" ? "Parley" : row.actor === "owner" ? "You" : "System"} · {formatRelative(row._creationTime)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle to="/app/insights" action="Open insights">
              Top questions
            </CardTitle>
            {topQuestions.length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">
                Questions appear once customers start chatting on your widget or WhatsApp.
              </p>
            ) : (
              <ul className="m-0 mt-2 flex list-none flex-col gap-0.5 p-0">
                {topQuestions.map((q) => (
                  <li key={q.question}>
                    <Link
                      to={q.unanswered > 0 ? "/app/unanswered" : "/app/insights"}
                      className="flex items-center gap-3 rounded-[var(--r-sm)] px-2 py-2 no-underline transition-colors hover:bg-[var(--bg-surface-2)]"
                    >
                      <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--text-1)]">{q.question}</span>
                      <span className="tabular shrink-0 rounded-full bg-[var(--bg-surface-2)] px-2 py-0.5 text-[12px] text-[var(--text-2)]">
                        {q.count} {q.count === 1 ? "time" : "times"}
                      </span>
                      <ArrowRight size={14} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Reveal>

        <Reveal className="lg:col-span-5">
          <Card className="h-full p-[18px] md:p-6">
            <CardTitle to="/app/insights" action="Open insights">
              Channels
            </CardTitle>
            {overview.channelSplit.length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">Channels appear when conversations arrive.</p>
            ) : (
              <div className="mt-3 flex items-center gap-4">
                <Donut size={132} segments={overview.channelSplit.map((c, i) => ({
                  name: channelLabel(c.channel),
                  value: c.count,
                  fill: CHANNEL_FILLS[i % CHANNEL_FILLS.length],
                }))}>
                  <span className="tabular text-[26px] leading-7 font-light tracking-[-0.03em]">{totalChannels}</span>
                </Donut>
                <ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-2 p-0">
                  {overview.channelSplit.map((c, i) => {
                    const fill = CHANNEL_FILLS[i % CHANNEL_FILLS.length];
                    return (
                      <li key={c.channel} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="flex min-w-0 items-center gap-2 text-[var(--text-2)]">
                          <span
                            className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", fill === "hatch" && "hatch")}
                            style={fill === "hatch" ? undefined : { background: fill }}
                            aria-hidden="true"
                          />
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
    </Stagger>
  );
}
