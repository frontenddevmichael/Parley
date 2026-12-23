import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Link } from "react-router-dom";
import { Clock, RotateCcw } from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { formatRelative } from "@/lib/format";

const ACTIONS = [
  { value: "", label: "All actions" },
  { value: "fact.created", label: "Fact added" },
  { value: "fact.confirmed", label: "Fact confirmed" },
  { value: "fact.edited", label: "Fact edited" },
  { value: "fact.learned", label: "Fact learned" },
  { value: "fact.stale", label: "Fact stale" },
  { value: "fact.rollback", label: "Rollback" },
  { value: "source.created", label: "Source added" },
  { value: "source.crawled", label: "Source crawled" },
  { value: "digest.created", label: "Digest" },
  { value: "bot.personality", label: "Personality changed" },
  { value: "bot.hours", label: "Hours changed" },
];

function groupLabel(ts: number): string {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  if (ts >= startToday) return "Today";
  if (ts >= startToday - day) return "Yesterday";
  if (ts >= startToday - 7 * day) return "This week";
  return "Earlier";
}

export function Ledger({ embedded = false }: { embedded?: boolean } = {}) {
  const current = useQuery(api.workspaces.current);
  const workspaceId = current?.workspace._id;
  const bots = useQuery(api.bots.list, workspaceId ? { workspaceId } : "skip");
  const [botId, setBotId] = useState("");
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const entries = useQuery(
    api.activity.list,
    workspaceId
      ? {
          workspaceId,
          limit: 150,
          ...(botId ? { botId: botId as never } : {}),
          ...(actor ? { actor: actor as "owner" | "parley" | "system" } : {}),
          ...(action ? { action } : {}),
        }
      : "skip",
  );
  const rollback = useMutation(api.activity.rollback);
  const { toast } = useToast();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const order = ["Today", "Yesterday", "This week", "Earlier"];
    const map = new Map<string, NonNullable<typeof entries>>();
    for (const group of order) map.set(group, []);
    for (const entry of entries ?? []) {
      const key = groupLabel(entry._creationTime);
      map.get(key)?.push(entry);
    }
    return order.map((label) => ({ label, rows: map.get(label) ?? [] })).filter((g) => g.rows.length > 0);
  }, [entries]);

  if (current === undefined || entries === undefined) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (current === null) {
    return (
      <Card>
        <p className="text-[15px] text-[var(--text-2)]">Sign in again to load the ledger.</p>
      </Card>
    );
  }

  const confirmEntry = (entries ?? []).find((e) => e._id === confirmId) ?? null;
  const isViewer = current.role === "viewer";

  const handleRollback = async () => {
    if (!confirmEntry) return;
    setBusy(true);
    setError(null);
    try {
      await rollback({ activityId: confirmEntry._id });
      toast("Rolled back. The earlier fact is active again.");
      setConfirmId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^Uncaught Error:\s*/i, "") : "Could not roll back this change.");
    } finally {
      setBusy(false);
    }
  };

  const targetLink = (entry: { targetType: string; targetId: string; botId?: string }) => {
    if (!entry.botId) return null;
    if (entry.targetType === "fact") return `/app/bots/${entry.botId}/knowledge/f/${entry.targetId}`;
    if (entry.targetType === "source") return `/app/bots/${entry.botId}/knowledge/g/website`;
    if (entry.targetType === "bot") return `/app/bots/${entry.botId}/personality`;
    return null;
  };

  return (
    <div className="flex flex-col gap-5">
      {!embedded && (
        <div>
          <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em]">Ledger</h1>
          <p className="mt-1 text-[14px] text-[var(--text-2)]">Every change Parley or your team makes to knowledge and settings.</p>
        </div>
      )}

      <Card className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-[var(--text-2)]">
          Bot
          <select
            value={botId}
            onChange={(event) => setBotId(event.target.value)}
            className="h-10 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[13px] text-[var(--text-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          >
            <option value="">All bots</option>
            {(bots ?? []).map((bot) => (
              <option key={bot._id} value={bot._id}>
                {bot.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-[var(--text-2)]">
          Actor
          <select
            value={actor}
            onChange={(event) => setActor(event.target.value)}
            className="h-10 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[13px] text-[var(--text-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          >
            <option value="">Everyone</option>
            <option value="owner">You and your team</option>
            <option value="parley">Parley</option>
            <option value="system">System</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-[var(--text-2)]">
          Action
          <select
            value={action}
            onChange={(event) => setAction(event.target.value)}
            className="h-10 rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface-2)] px-3 text-[13px] text-[var(--text-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          >
            {ACTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {(botId || actor || action) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setBotId("");
              setActor("");
              setAction("");
            }}
          >
            Clear filters
          </Button>
        )}
      </Card>

      {grouped.length === 0 ? (
        <EmptyState icon={Clock} title="No activity yet" help="No activity matches these filters yet." />
      ) : (
        <div className="flex flex-col gap-6">
          {grouped.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 className="text-[13px] font-semibold text-[var(--text-2)]">{group.label}</h2>
              <Card className="mt-2 p-0">
                <ul className="flex flex-col">
                  {group.rows.map((entry) => {
                    const link = targetLink(entry);
                    return (
                      <li key={entry._id} className="flex items-start gap-3 px-4 py-3">
                        <span
                          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-2)] text-[11px] font-semibold text-[var(--text-2)]"
                          aria-hidden="true"
                        >
                          {entry.actor === "parley" ? "P" : entry.actor === "system" ? "S" : "Y"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] leading-5 text-[var(--text-1)]">
                            {link ? (
                              <Link to={link} className="text-[var(--text-1)] underline decoration-[var(--hairline)] underline-offset-2 hover:decoration-[var(--text-2)]">
                                {entry.summary}
                              </Link>
                            ) : (
                              entry.summary
                            )}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
                            {entry.actor === "parley" ? "Parley" : entry.actor === "system" ? "System" : "You and your team"} ·{" "}
                            {entry.action} · {formatRelative(entry._creationTime)}
                          </p>
                        </div>
                        {entry.hasRollback && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isViewer}
                            title={isViewer ? "Ask an admin" : undefined}
                            onClick={() => {
                              setError(null);
                              setConfirmId(entry._id);
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            Roll back
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}

      {confirmEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm rollback"
          onClick={() => !busy && setConfirmId(null)}
        >
          <div
            className="w-full max-w-md rounded-[var(--r-xl)] bg-[var(--bg-surface)] p-5 shadow-[var(--sh-2)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-[17px] font-semibold">Roll back this fact edit?</h2>
            <p className="mt-2 text-[14px] leading-6 text-[var(--text-2)]">
              {confirmEntry.summary}. The earlier version of this fact becomes confirmed again, and the newer version is rejected. Nothing is deleted.
            </p>
            {error && <p role="alert" className="mt-2 text-[13px] text-[var(--text-1)]">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmId(null)} disabled={busy}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void handleRollback()} disabled={busy}>
                {busy ? "Rolling back…" : "Roll back"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
