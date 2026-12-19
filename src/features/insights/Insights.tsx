import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import NumberFlow from "@number-flow/react";
import { ChatsCircle, Clock, CurrencyNgn, Globe, Hourglass, Info, Instagram, Lightning, MessageCircle, Sparkles, Warning } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { KpiCard } from "@/components/ui/KpiCard";
import { Segmented } from "@/components/ui/Segmented";
import { Donut, HoursBars, TrendChart } from "@/components/charts/ChartKit";
import { Reveal, Stagger } from "@/components/motion/Reveal";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatNaira, formatNairaCompact } from "@/lib/format";

type RangeDays = 7 | 30 | 90;
const RANGE_OPTIONS = [
  { value: 7 as RangeDays, label: "7 days" },
  { value: 30 as RangeDays, label: "30 days" },
  { value: 90 as RangeDays, label: "90 days" },
];

function shortDay(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${d}/${m}`;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  return `${mins}m ${Math.round((ms % 60_000) / 1000)}s`;
}

function Method({ text }: { text: string }) {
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
          className="absolute right-0 top-6 z-20 w-72 rounded-[var(--r-sm)] bg-[var(--bg-surface)] p-3 text-[12px] leading-5 text-[var(--text-2)] shadow-[var(--sh-2)]"
        >
          {text}
        </span>
      )}
    </span>
  );
}

function channelLabel(channel: string): string {
  if (channel === "widget") return "Website widget";
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "instagram") return "Instagram";
  return channel;
}

export function Insights() {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const [range, setRange] = useState<RangeDays>(7);
  const [showPrevious, setShowPrevious] = useState(false);
  const [aovInput, setAovInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [aovError, setAovError] = useState<string | null>(null);
  const updateWorkspace = useMutation(api.workspaces.update);

  const data = useQuery(api.insights.overview, workspaceId ? { workspaceId, rangeDays: range } : "skip");
  const digest = useQuery(api.digest.latest, workspaceId ? { workspaceId, limit: 6 } : "skip");

  const chartData = useMemo(
    () => (data?.series ?? []).map((point) => ({ ...point, label: shortDay(point.day) })),
    [data],
  );

  if (current === undefined || !data) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (current === null) {
    return (
      <Card>
        <p className="text-[15px] text-[var(--text-2)]">Sign in again to load this workspace.</p>
      </Card>
    );
  }

  const isViewer = current.role === "viewer";
  const totalChannels = Math.max(1, data.channelSplit.reduce((sum, c) => sum + c.count, 0));
  const fresh = data.conversations === 0;
  const latest = digest?.latest ?? null;

  const saveAov = async () => {
    const cleaned = aovInput.replace(/[^0-9.]/g, "");
    const naira = Number(cleaned);
    if (!Number.isFinite(naira) || naira <= 0) {
      setAovError("Enter an amount above zero.");
      return;
    }
    setSaving(true);
    setAovError(null);
    try {
      await updateWorkspace({ workspaceId: current.workspace._id, avgOrderValueKobo: Math.round(naira * 100) });
      setAovInput("");
    } catch (error) {
      setAovError(error instanceof Error ? error.message : "Could not save the average order value.");
    } finally {
      setSaving(false);
    }
  };

  const rate = data.resolutionRate;
  const channelFills = ["var(--ink)", "var(--info)", "hatch", "var(--text-3)"];
  const channelIcon = (channel: string) => (channel === "whatsapp" ? MessageCircle : channel === "instagram" ? Instagram : Globe);

  return (
    <Stagger className="flex flex-col gap-5" gap={0.05}>
      <Reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[30px] leading-[36px] font-light tracking-[-0.03em]">Insights</h1>
          <p className="mt-1 text-[14px] text-[var(--text-3)]">What customers ask, and how Parley handles it.</p>
        </div>
        <Segmented options={RANGE_OPTIONS} value={range} onChange={setRange} label="Date range" />
      </Reveal>

      <Reveal>
        <Card className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-xs)] bg-[var(--bg-surface-2)]" aria-hidden="true">
                <Sparkles size={17} weight="duotone" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Weekly digest</h2>
                {latest ? (
                  <>
                    <p className="text-[12px] text-[var(--text-3)]">Week of {latest.weekStart}</p>
                    <p className="mt-2 max-w-2xl text-[14px] leading-6 text-[var(--text-1)]">{latest.summary}</p>
                  </>
                ) : (
                  <p className="mt-1 text-[14px] text-[var(--text-3)]">
                    Your first digest will be generated on Monday morning. It is built from your weekly numbers.
                  </p>
                )}
              </div>
            </div>
            {(digest?.previous.length ?? 0) > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowPrevious((v) => !v)}>
                {showPrevious ? "Hide previous digests" : "View previous digests"}
              </Button>
            )}
          </div>
          {showPrevious && (digest?.previous ?? []).length > 0 && (
            <ul className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0">
              {(digest?.previous ?? []).map((item) => (
                <li key={item._id} className="rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3">
                  <p className="text-[12px] text-[var(--text-3)]">Week of {item.weekStart}</p>
                  <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">{item.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Reveal>

      {data.avgOrderValueKobo === null && (
        <Reveal>
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-xs)] bg-[var(--info-soft)] text-[var(--info)]" aria-hidden="true">
                <CurrencyNgn size={17} weight="duotone" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] leading-6 font-medium">Set your average order value</h2>
                <p className="mt-0.5 text-[13px] leading-5 text-[var(--text-2)]">
                  Revenue cards show counts instead of money until you add an average order value. We use it to estimate recovered and missed revenue.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="aov" className="sr-only">Average order value in Naira</label>
                  <span className="text-[14px] text-[var(--text-2)]">₦</span>
                  <Input
                    id="aov"
                    inputMode="decimal"
                    value={aovInput}
                    onChange={(event) => setAovInput(event.target.value)}
                    placeholder="12,500"
                    disabled={isViewer || saving}
                    title={isViewer ? "Ask an admin" : undefined}
                    className="w-40 disabled:opacity-50"
                  />
                  <Button size="sm" onClick={() => void saveAov()} disabled={isViewer || saving || !aovInput.trim()}>
                    {saving ? "Saving…" : "Save"}
                  </Button>
                  {aovError && <span className="text-[12px] text-[var(--danger)]">{aovError}</span>}
                </div>
              </div>
            </div>
          </Card>
        </Reveal>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Reveal>
          <KpiCard
            label="Conversations"
            icon={ChatsCircle}
            value={data.conversations}
            caption="Live customer chats, not sandbox tests"
            spark={fresh ? undefined : { data: chartData, dataKey: "conversations" }}
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label="Resolution rate"
            icon={Lightning}
            tone="ok"
            value={rate === null ? "—" : Math.round(rate * 100)}
            suffix={rate === null ? undefined : "%"}
            caption="Resolved by Parley without handoff"
            spark={fresh ? undefined : { data: chartData, dataKey: "resolved" }}
          />
        </Reveal>
        <Reveal>
          <KpiCard label="Handoffs" icon={Hourglass} value={data.handoffs} caption="Chats that asked for you" />
        </Reveal>
        <Reveal>
          <KpiCard
            label="Average first response"
            icon={Clock}
            value={formatDuration(data.avgFirstResponseMs)}
            caption="From customer message to first bot reply"
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label={
              <>
                Estimated recovered
                <Method text="Estimated from resolved chats marked price check or ready to buy. We multiply those chats by 15% and your average order value. This is an estimate, not tracked revenue." />
              </>
            }
            icon={CurrencyNgn}
            tone="ok"
            value={data.avgOrderValueKobo === null ? `${data.recoveredCount} chats` : formatNairaCompact(data.estRecoveredKobo)}
            caption={
              data.avgOrderValueKobo === null
                ? "Set average order value to see Naira"
                : `estimated · ${data.recoveredCount} chats × 15% × ${formatNaira(data.avgOrderValueKobo)}`
            }
          />
        </Reveal>
        <Reveal>
          <KpiCard
            label={
              <>
                Estimated missed
                <Method text="Estimated from handoff chats marked price check or ready to buy that were still unresolved after 24 hours. We multiply those chats by 15% and your average order value. This is an estimate." />
              </>
            }
            icon={Warning}
            tone="warn"
            value={data.avgOrderValueKobo === null ? `${data.missedCount} chats` : formatNairaCompact(data.estMissedKobo)}
            caption={
              data.avgOrderValueKobo === null
                ? "Set average order value to see Naira"
                : `estimated · ${data.missedCount} chats older than 24h`
            }
          />
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="h-full p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Conversations and resolutions</h2>
              <span className="flex items-center gap-3 text-[12px] text-[var(--text-3)]">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ink)]" aria-hidden="true" />Conversations</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ok)]" aria-hidden="true" />Resolved by Parley</span>
              </span>
            </div>
            {fresh ? (
              <p className="mt-4 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-8 text-center text-[14px] text-[var(--text-3)]">
                Conversations will appear here once your widget or WhatsApp is live.
              </p>
            ) : (
              <div className="mt-3">
                <TrendChart data={chartData} height={240} />
              </div>
            )}
          </Card>
        </Reveal>

        <Reveal>
          <Card className="flex h-full flex-col p-4">
            <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Channel split</h2>
            {data.channelSplit.length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">Channels appear when conversations arrive.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-1 items-center">
                  <Donut
                    size={150}
                    segments={data.channelSplit.map((c, i) => ({
                      name: channelLabel(c.channel),
                      value: c.count,
                      fill: channelFills[i % channelFills.length],
                    }))}
                  >
                    <span className="tabular text-[26px] leading-7 font-light tracking-[-0.03em]">
                      <NumberFlow value={totalChannels} />
                    </span>
                  </Donut>
                </div>
                <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
                  {data.channelSplit.map((c, i) => {
                    const Icon = channelIcon(c.channel);
                    const fill = channelFills[i % channelFills.length];
                    return (
                      <li key={c.channel} className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="flex items-center gap-2 text-[var(--text-2)]">
                          <span
                            className={fill === "hatch" ? "hatch h-2.5 w-2.5 rounded-[3px]" : "h-2.5 w-2.5 rounded-[3px]"}
                            style={fill === "hatch" ? undefined : { background: fill }}
                            aria-hidden="true"
                          />
                          <Icon size={13} aria-hidden="true" />
                          {channelLabel(c.channel)}
                        </span>
                        <span className="tabular text-[var(--text-1)]">
                          {c.count} · {Math.round((c.count / totalChannels) * 100)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Card>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Reveal>
          <Card className="h-full p-4">
            <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Top questions</h2>
            {data.topQuestions.length === 0 ? (
              <p className="mt-3 text-[14px] text-[var(--text-3)]">Questions will appear here after customers start chatting.</p>
            ) : (
              <>
                <ul className="m-0 mt-3 flex list-none flex-col gap-3.5 p-0">
                  {data.topQuestions.map((q) => {
                    const answeredWidth = q.count > 0 ? (q.answered / q.count) * 100 : 0;
                    return (
                      <li key={q.question}>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-[13px] text-[var(--text-1)]">{q.question}</span>
                          <span className="tabular shrink-0 text-[12px] text-[var(--text-3)]">
                            {q.count} · {q.answered} answered
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
                          <span className="h-full rounded-full bg-[var(--ink)]" style={{ width: `${answeredWidth}%` }} />
                          <span className="hatch h-full flex-1 rounded-full" />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 flex items-center gap-3 text-[12px] text-[var(--text-3)]">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-[var(--ink)]" aria-hidden="true" />Answered</span>
                  <span className="flex items-center gap-1.5"><span className="hatch h-2 w-2 rounded-[2px]" aria-hidden="true" />Unanswered</span>
                </p>
              </>
            )}
          </Card>
        </Reveal>

        <Reveal>
          <Card className="h-full p-4">
            <h2 className="text-[15px] leading-6 font-medium tracking-[-0.01em]">Busiest hours</h2>
            <div className="mt-4">
              <HoursBars data={data.busiestHours} />
            </div>
            <p className="mt-2 text-[12px] text-[var(--text-3)]">The solid bar is the hour with the most customer messages.</p>
          </Card>
        </Reveal>
      </div>
    </Stagger>
  );
}
