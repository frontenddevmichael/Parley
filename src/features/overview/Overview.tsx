import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { Link, useOutletContext } from "react-router-dom";
import NumberFlow from "@number-flow/react";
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
  Rocket,
  SealCheck,
  Sparkles,
  Users,
} from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { KpiCard } from "@/components/ui/KpiCard";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { ShimmerBorder } from "@/components/decor/ShimmerBorder";
import { Donut } from "@/components/charts/ChartKit";
import { NivoTrendChart } from "@/components/charts/NivoTrend";
import { Reveal, Stagger } from "@/components/motion/Reveal";
import { cn } from "@/lib/cn";
import { formatNairaCompact, formatRelative } from "@/lib/format";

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

function CardTitle({ children, to, action }: { children: string; to?: string; action?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">{children}</h2>
      {to && action && (
        <Link
          to={to}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-2)] px-2.5 py-1 text-[12px] text-[var(--text-2)] no-underline transition-colors hover:text-[var(--text-1)]"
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
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const [range, setRange] = useState<RangeDays>(7);
  const overview = useQuery(api.insights.overview, workspaceId ? { workspaceId, rangeDays: range } : "skip");
  const series = useQuery(api.insights.chartSeries, workspaceId ? { workspaceId, rangeDays: range } : "skip");
  const activity = useQuery(api.activity.list, workspaceId ? { workspaceId, limit: 8 } : "skip");
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const paginationOpts = useMemo(() => ({ numItems: 5, cursor: null }), []);
  const handoffs = useQuery(
    api.conversations.list,
    workspaceId ? { workspaceId, filter: "needs" as const, paginationOpts } : "skip",
  );
  const unanswered = useQuery(api.unanswered.listByWorkspace, workspaceId ? { workspaceId } : "skip");

  if (current === undefined || !overview) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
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
  const waiting = (handoffs?.page.length ?? 0) + unresolved.length;
  const fresh = (overview.conversations ?? 0) === 0;
  const chartData = (series ?? []).map((point) => ({ ...point, label: shortDay(point.day) }));
  const rate = overview.resolutionRate;
  const resolvedCount = rate === null ? 0 : Math.round(overview.conversations * rate);
  const openCount = Math.max(0, overview.conversations - resolvedCount);

  return (
    <Stagger className="flex flex-col gap-5" gap={0.05}>
      <Reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[32px] leading-[38px] font-light tracking-[-0.03em]">
            {greetingWord(hour)}, {name}
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-3)]">Here is how {current.workspace.name} is doing.</p>
        </div>
        <Segmented options={RANGES} value={range} onChange={setRange} label="Date range" />
      </Reveal>

      {!setupDone && (
        <Reveal>
          <Card className="p-4">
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
            spark={fresh ? undefined : { data: chartData, dataKey: "conversations" }}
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
            spark={fresh ? undefined : { data: chartData, dataKey: "resolved" }}
          />
        </Reveal>
        <Reveal>
          <ShimmerBorder>
            <KpiCard
              label="Waiting on you"
              icon={Hourglass}
              tone={waiting > 0 ? "warn" : "neutral"}
              value={waiting}
              caption={waiting > 0 ? "handoffs and open questions" : "all clear"}
            />
          </ShimmerBorder>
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="h-full p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Conversations over time</h2>
              <span className="flex items-center gap-3 text-[12px] text-[var(--text-3)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--ink)]" aria-hidden="true" />
                  Conversations
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--ok)]" aria-hidden="true" />
                  Resolved by Parley
                </span>
              </span>
            </div>
            {fresh ? (
              <div className="mt-4 flex h-48 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)]">
                <p className="px-4 text-center text-[14px] text-[var(--text-3)]">
                  Conversations will appear here once your widget or WhatsApp is live.
                </p>
              </div>
            ) : (
              <div className="mt-3">
                <NivoTrendChart data={chartData} height={216} />
              </div>
            )}
          </Card>
        </Reveal>

        <Reveal>
          <Card className="flex h-full flex-col p-4">
            <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Resolution</h2>
            {fresh || rate === null ? (
              <div className="mt-4 flex flex-1 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-4">
                <p className="text-center text-[13px] text-[var(--text-3)]">Your resolution rate shows up after the first chats.</p>
              </div>
            ) : (
              <>
                <div className="mt-3 flex flex-1 items-center">
                  <Donut
                    size={168}
                    segments={[
                      { name: "Resolved by Parley", value: resolvedCount, fill: "var(--ink)" },
                      { name: "Handed off or open", value: openCount, fill: "hatch" },
                    ]}
                  >
                    <span className="tabular text-[30px] leading-8 font-light tracking-[-0.03em]">
                      <NumberFlow value={Math.round(rate * 100)} suffix="%" />
                    </span>
                  </Donut>
                </div>
                <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0 text-[12px] text-[var(--text-2)]">
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--ink)]" aria-hidden="true" />
                      Resolved by Parley
                    </span>
                    <span className="tabular text-[var(--text-1)]">{resolvedCount}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="hatch h-2.5 w-2.5 rounded-[3px]" aria-hidden="true" />
                      Handed off or open
                    </span>
                    <span className="tabular text-[var(--text-1)]">{openCount}</span>
                  </li>
                </ul>
              </>
            )}
          </Card>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Reveal>
          <Card className="h-full p-4">
            <CardTitle to="/app/inbox" action="Open inbox">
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

        <Reveal>
          <Card className="h-full p-4">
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
    </Stagger>
  );
}
