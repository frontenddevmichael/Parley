import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Folder,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "@/components/icons";
import { api } from "../../../convex/_generated/api";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";

type Group = "website" | "documents" | "interview" | "learned" | "conflicts";

const GROUP_META: Record<Group, { label: string; tint: string }> = {
  website: { label: "Website", tint: "var(--tint-website)" },
  documents: { label: "Documents", tint: "var(--tint-documents)" },
  interview: { label: "Interview", tint: "var(--tint-interview)" },
  learned: { label: "Learned", tint: "var(--tint-learned)" },
  conflicts: { label: "Conflicts", tint: "var(--tint-conflicts)" },
};

const GROUPS: Group[] = ["website", "documents", "interview", "learned", "conflicts"];

function FolderIllustration({ tint, variant }: { tint: string; variant: Group }) {
  return (
    <svg width="96" height="72" viewBox="0 0 96 72" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`fold-${variant}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tint} stopOpacity="0.28" />
          <stop offset="100%" stopColor={tint} stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <rect x="8" y="18" width="80" height="48" rx="12" fill={`url(#fold-${variant})`} />
      <rect x="8" y="18" width="80" height="30" rx="12" fill={tint} fillOpacity="0.16" />
      {variant === "website" && (
        <>
          <rect x="20" y="10" width="56" height="34" rx="7" fill="var(--bg-surface)" stroke={tint} strokeOpacity="0.4" />
          <line x1="20" y1="19" x2="76" y2="19" stroke={tint} strokeOpacity="0.45" />
          <line x1="28" y1="27" x2="56" y2="27" stroke={tint} strokeOpacity="0.35" />
          <line x1="28" y1="33" x2="48" y2="33" stroke={tint} strokeOpacity="0.35" />
        </>
      )}
      {variant === "documents" && (
        <>
          <rect x="28" y="8" width="40" height="34" rx="6" fill="var(--bg-surface)" stroke={tint} strokeOpacity="0.4" />
          <line x1="36" y1="18" x2="60" y2="18" stroke={tint} strokeOpacity="0.4" />
          <line x1="36" y1="24" x2="60" y2="24" stroke={tint} strokeOpacity="0.4" />
          <line x1="36" y1="30" x2="52" y2="30" stroke={tint} strokeOpacity="0.4" />
        </>
      )}
      {variant === "interview" && (
        <>
          <rect x="24" y="8" width="48" height="28" rx="10" fill="var(--bg-surface)" stroke={tint} strokeOpacity="0.4" />
          <path d="M36 36 L36 44 L46 36 Z" fill={tint} fillOpacity="0.4" />
          <circle cx="38" cy="22" r="2" fill={tint} fillOpacity="0.6" />
          <circle cx="48" cy="22" r="2" fill={tint} fillOpacity="0.6" />
          <circle cx="58" cy="22" r="2" fill={tint} fillOpacity="0.6" />
        </>
      )}
      {variant === "learned" && (
        <>
          <path d="M48 8 L51 18 L61 21 L51 24 L48 34 L45 24 L35 21 L45 18 Z" fill={tint} fillOpacity="0.45" />
        </>
      )}
      {variant === "conflicts" && (
        <>
          <rect x="26" y="8" width="44" height="30" rx="8" fill="var(--bg-surface)" stroke={tint} strokeOpacity="0.5" />
          <path d="M40 18 L48 26 L56 18" stroke={tint} strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
          <circle cx="48" cy="30" r="2" fill={tint} fillOpacity="0.6" />
        </>
      )}
    </svg>
  );
}

export function Knowledge() {
  const { botId, group, factId } = useParams();
  const navigate = useNavigate();
  const overview = useQuery(api.knowledge.overview, { botId: botId as never });
  const sources = useQuery(api.sources.listByBot, { botId: botId as never });

  if (overview === undefined || sources === undefined) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-5 lg:grid-cols-5">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  const activeGroup = (group as Group | undefined) ?? null;

  return (
    <div className="flex gap-8">
      <aside className="hidden w-[180px] shrink-0 lg:block">
        <p className="px-2 text-[12px] font-medium text-[var(--text-3)]">Knowledge base</p>
        <nav aria-label="Knowledge groups" className="mt-2 flex flex-col gap-0.5">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            className={cn(
              "flex items-center gap-2 rounded-[var(--r-sm)] px-2 py-2 text-[14px]",
              !activeGroup ? "bg-[var(--bg-surface)] font-medium shadow-[var(--sh-1)]" : "text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]",
            )}
          >
            <Folder size={16} strokeWidth={1.5} aria-hidden="true" /> All folders
          </Link>
          {GROUPS.map((g) => {
            const count = g === "conflicts" ? overview.counts.conflicts : overview.counts[g];
            return (
              <Link
                key={g}
                to={`/app/bots/${botId}/knowledge/g/${g}`}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-[var(--r-sm)] px-2 py-2 text-[14px]",
                  activeGroup === g
                    ? "bg-[var(--bg-surface)] font-medium shadow-[var(--sh-1)]"
                    : "text-[var(--text-2)] hover:bg-[var(--bg-surface-2)]",
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: GROUP_META[g].tint }}
                    aria-hidden="true"
                  />
                  {GROUP_META[g].label}
                </span>
                <span className="tabular text-[12px] text-[var(--text-3)]">{count}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        {factId ? (
          <FactSheet botId={botId!} factId={factId} onClose={() => navigate(`/app/bots/${botId}/knowledge${activeGroup ? `/g/${activeGroup}` : ""}`)} />
        ) : activeGroup ? (
          <GroupView botId={botId!} group={activeGroup} sources={sources} decisionRole={overview.role} />
        ) : (
          <KnowledgeHome botId={botId!} overview={overview} />
        )}
      </div>
    </div>
  );
}

function KnowledgeHome({
  botId,
  overview,
}: {
  botId: string;
  overview: NonNullable<ReturnType<typeof useQuery<typeof api.knowledge.overview>>>;
}) {
  const statusChip = (group: Group) => {
    if (group === "conflicts") return overview.counts.conflicts > 0 ? `${overview.counts.conflicts} open` : "None open";
    if (group === "website" && overview.failedSources > 0) return `${overview.failedSources} failed`;
    if (overview.counts[group] === 0) return "Empty";
    if (group === "website" && overview.lastSyncedAt) return `Synced ${formatRelative(overview.lastSyncedAt)}`;
    return overview.counts[group] > 0 ? `${overview.counts[group]} facts` : "Empty";
  };
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-[var(--text-3)]">Knowledge base › {overview.botName}</p>
          <h1 className="mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Folders</h1>
        </div>
        <div className="flex gap-2">
          <Link to={`/app/bots/${botId}/sources/new`}>
            <Button size="sm">Add source</Button>
          </Link>
          {overview.counts.reviewQueue > 0 && (
            <Link to={`/app/bots/${botId}/review`}>
              <Button size="sm" variant="secondary">
                Review {overview.counts.reviewQueue}
              </Button>
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {GROUPS.map((g) => {
          const count = g === "conflicts" ? overview.counts.conflicts : overview.counts[g];
          return (
            <Link
              key={g}
              to={`/app/bots/${botId}/knowledge/g/${g}`}
              className="group flex flex-col items-center gap-2 rounded-[var(--r-lg)] bg-[var(--bg-surface)] p-4 text-center shadow-[var(--sh-1)] transition-transform hover:-translate-y-0.5 hover:shadow-[var(--sh-2)]"
            >
              <FolderIllustration tint={GROUP_META[g].tint} variant={g} />
              <span className="text-[15px] font-semibold">{GROUP_META[g].label}</span>
              <span className="text-[12px] text-[var(--text-2)]">
                {g === "conflicts" ? `${count} open` : `${count} facts · ${overview.sourceCounts[g]} sources`}
              </span>
              <Chip tone={g === "conflicts" && count > 0 ? "warn" : "neutral"}>{statusChip(g)}</Chip>
            </Link>
          );
        })}
      </div>

      <Card>
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Recent activity</h2>
        {overview.activity.length === 0 ? (
          <p className="mt-3 text-[14px] text-[var(--text-3)]">
            Activity appears here when Parley learns facts or you change them.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {overview.activity.map((item) => (
              <li key={item._id} className="flex items-start gap-3 text-[14px]">
                <span
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                    item.actor === "parley"
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "bg-[var(--bg-surface-2)] text-[var(--text-2)]",
                  )}
                >
                  {item.actor === "parley" ? "P" : "You"}
                </span>
                <span className="flex-1">
                  <span className="text-[var(--text-1)]">{item.summary}</span>
                  <span className="ml-2 text-[12px] text-[var(--text-3)]">{formatRelative(item._creationTime)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function GroupView({
  botId,
  group,
  sources,
  decisionRole,
}: {
  botId: string;
  group: Group;
  sources: Array<{
    _id: string;
    kind: string;
    group: string;
    title: string;
    url?: string;
    status: string;
    error?: string;
    progress?: { done: number; total: number };
    factCount?: number;
    lastSyncedAt?: number;
  }>;
  decisionRole: string;
}) {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const canEdit = decisionRole !== "viewer";
  const factsPage = useQuery(api.facts.list, {
    botId: botId as never,
    status: (statusFilter || undefined) as never,
    category: (categoryFilter || undefined) as never,
    paginationOpts: { numItems: 100, cursor: null },
  });
  const conflicts = useQuery(api.conflicts.listOpen, { botId: botId as never });
  const refreshSource = useMutation(api.sources.refresh);
  const removeSource = useMutation(api.sources.remove);
  const rejectFact = useMutation(api.facts.reject);
  const restoreFact = useMutation(api.facts.restore);
  const editFact = useMutation(api.facts.edit);
  const resolveConflict = useMutation(api.conflicts.resolve);

  const groupSources = useMemo(() => sources.filter((s) => s.group === group), [sources, group]);
  const sourceIds = useMemo(() => new Set(groupSources.map((s) => s._id)), [groupSources]);

  if (factsPage === undefined || conflicts === undefined) return <Skeleton className="h-64 w-full" />;

  const groupFacts = factsPage.items.filter((f) => {
    if (group === "conflicts") return f.status === "conflict" && (!statusFilter || f.status === statusFilter);
    if (f.status === "conflict" && group !== "website") return false;
    if (group === "interview") return f.origin === "interview";
    if (group === "learned") return f.origin === "learned";
    if (group === "website" || group === "documents") {
      if (f.sourceId && sourceIds.has(f.sourceId)) return true;
      if (!f.sourceId) return f.origin === "manual" && group === "documents";
      return false;
    }
    return false;
  });
  const searched = search.trim()
    ? groupFacts.filter((f) => f.statement.toLowerCase().includes(search.trim().toLowerCase()))
    : groupFacts;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/bots/${botId}/knowledge`}
            aria-label="Back to folders"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--r-sm)] bg-[var(--bg-surface-2)] text-[var(--text-2)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">{GROUP_META[group].label}</h1>
        </div>
        <Link to={`/app/bots/${botId}/sources/new`}>
          <Button size="sm">Add source</Button>
        </Link>
      </div>

      {group === "conflicts" ? (
        conflicts.length === 0 ? (
          <Card>
            <p className="text-[14px] text-[var(--text-3)]">No open conflicts. Parley asks you when two facts disagree.</p>
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            {conflicts.map((conflict) => (
              <Card key={conflict._id}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[conflict.factA, conflict.factB].map((fact, index) => (
                    <div key={fact._id} className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-4">
                      <Chip>{fact.category}</Chip>
                      <p className="text-[15px] font-medium leading-6">{fact.statement}</p>
                      {fact.evidence && <p className="text-[13px] text-[var(--text-2)]">“{fact.evidence}”</p>}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!canEdit}
                        onClick={() =>
                          void resolveConflict({
                            conflictId: conflict._id as never,
                            choice: index === 0 ? "a" : "b",
                          })
                        }
                      >
                        Use this one
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!canEdit}
                    onClick={() => setEditingId(`conflict-${conflict._id}`)}
                  >
                    Both are right (edit)
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!canEdit}
                    onClick={() =>
                      void resolveConflict({ conflictId: conflict._id as never, choice: "neither" })
                    }
                  >
                    Neither
                  </Button>
                </div>
                {editingId === `conflict-${conflict._id}` && (
                  <ConflictEditor
                    initial={conflict.factA.statement}
                    busy={!canEdit}
                    onCancel={() => setEditingId(null)}
                    onSave={async (statement) => {
                      await resolveConflict({
                        conflictId: conflict._id as never,
                        choice: "a",
                        statement,
                        category: conflict.factA.category as never,
                      });
                      setEditingId(null);
                    }}
                  />
                )}
              </Card>
            ))}
          </div>
        )
      ) : (
        <>
          {groupSources.length > 0 && (
            <div className="flex flex-col gap-2">
              {groupSources.map((source) => (
                <div
                  key={source._id}
                  className="flex flex-wrap items-center gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--sh-1)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{source.title}</p>
                    {source.url && <p className="truncate text-[12px] text-[var(--text-3)]">{source.url}</p>}
                    {source.status === "failed" && source.error && (
                      <p className="mt-1 text-[13px] text-[var(--danger)]">{source.error}</p>
                    )}
                    {source.status === "processing" && source.progress && (
                      <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
                        <div
                          className="h-full bg-[var(--accent)]"
                          style={{ width: `${(source.progress.done / Math.max(1, source.progress.total)) * 100}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <Chip tone={source.status === "ready" ? "accent" : source.status === "failed" ? "danger" : "neutral"}>
                    {source.status === "ready"
                      ? source.lastSyncedAt
                        ? `Synced ${formatRelative(source.lastSyncedAt)}`
                        : "Ready"
                      : source.status === "processing"
                        ? "Processing"
                        : source.status === "queued"
                          ? "Queued"
                          : "Failed"}
                  </Chip>
                  {source.status === "failed" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canEdit}
                      onClick={() => void refreshSource({ sourceId: source._id as never })}
                    >
                      <RefreshCw size={14} aria-hidden="true" /> Try again
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Refresh ${source.title}`}
                    disabled={!canEdit}
                    onClick={() => void refreshSource({ sourceId: source._id as never })}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${source.title}`}
                    disabled={!canEdit}
                    onClick={() => void removeSource({ sourceId: source._id as never })}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]"
                aria-hidden="true"
              />
              <Input
                aria-label="Search facts"
                className="pl-9"
                placeholder="Search facts"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-3 text-[14px] shadow-[var(--sh-1)]"
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="rejected">Rejected</option>
              <option value="conflict">Conflict</option>
              <option value="stale">Stale</option>
            </select>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-11 rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-3 text-[14px] shadow-[var(--sh-1)]"
            >
              <option value="">All categories</option>
              {["pricing", "products", "delivery", "payments", "returns", "hours", "location", "contact", "policies", "other"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ),
              )}
            </select>
          </div>

          {selected.length > 0 && (
            <div className="flex items-center gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-3 py-2 text-[13px]">
              <span>{selected.length} selected</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={!canEdit}
                onClick={async () => {
                  for (const id of selected) await rejectFact({ factId: id as never });
                  setSelected([]);
                }}
              >
                Reject
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!canEdit}
                onClick={async () => {
                  for (const id of selected) await restoreFact({ factId: id as never, status: "confirmed" });
                  setSelected([]);
                }}
              >
                Restore
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                Clear
              </Button>
            </div>
          )}

          {searched.length === 0 ? (
            <Card>
              <p className="text-[14px] text-[var(--text-3)]">
                {groupFacts.length === 0
                  ? "No facts here yet. Add a source and Parley will learn from it."
                  : "No facts match these filters."}
              </p>
            </Card>
          ) : (
            <ul className="flex flex-col gap-2">
              {searched.map((fact) => (
                <li
                  key={fact._id}
                  className="flex items-start gap-3 rounded-[var(--r-md)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--sh-1)]"
                >
                  {canEdit && (
                    <input
                      type="checkbox"
                      aria-label={`Select fact: ${fact.statement}`}
                      className="mt-1.5"
                      checked={selected.includes(fact._id)}
                      onChange={(e) =>
                        setSelected((list) =>
                          e.target.checked ? [...list, fact._id] : list.filter((id) => id !== fact._id),
                        )
                      }
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    {editingId === fact._id ? (
                      <div className="flex flex-col gap-2">
                        <Input value={editText} onChange={(e) => setEditText(e.target.value)} aria-label="Edit fact" />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={async () => {
                              await editFact({ factId: fact._id as never, statement: editText });
                              setEditingId(null);
                            }}
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/app/bots/${botId}/knowledge/f/${fact._id}`)}
                        className="cursor-pointer border-0 bg-transparent p-0 text-left text-[15px] leading-6 text-[var(--text-1)] hover:underline"
                      >
                        {fact.statement}
                      </button>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Chip>{fact.category}</Chip>
                      <Chip
                        tone={
                          fact.status === "confirmed"
                            ? "accent"
                            : fact.status === "rejected" || fact.status === "stale"
                              ? "danger"
                              : "warn"
                        }
                      >
                        {fact.status}
                      </Chip>
                      {fact.origin !== "manual" && <span className="text-[12px] text-[var(--text-3)]">From {fact.origin}</span>}
                    </div>
                  </div>
                  {canEdit && editingId !== fact._id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingId(fact._id);
                        setEditText(fact.statement);
                      }}
                    >
                      Edit
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function ConflictEditor({
  initial,
  busy,
  onCancel,
  onSave,
}: {
  initial: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (statement: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  return (
    <div className="mt-4 flex flex-col gap-2">
      <Input aria-label="Edited fact" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !text.trim()} onClick={() => void onSave(text)}>
          Save and resolve
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function FactSheet({ botId, factId, onClose }: { botId: string; factId: string; onClose: () => void }) {
  const fact = useQuery(api.facts.get, { factId: factId as never });
  const editFact = useMutation(api.facts.edit);
  const confirmFact = useMutation(api.facts.confirm);
  const rejectFact = useMutation(api.facts.reject);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  if (fact === undefined) return <Skeleton className="h-64 w-full" />;
  if (fact === null) {
    return (
      <Card>
        <p className="text-[14px] text-[var(--text-2)]">This fact no longer exists.</p>
        <Button className="mt-3" size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </Card>
    );
  }
  const canEdit = fact.role !== "viewer";
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] text-[var(--text-3)]">Fact</p>
          {!editing && <h2 className="mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">{fact.fact.statement}</h2>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close fact"
          className="cursor-pointer rounded-[var(--r-sm)] border-0 bg-transparent p-2 text-[var(--text-2)]"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input aria-label="Edit fact statement" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button
              disabled={!canEdit || !text.trim()}
              onClick={async () => {
                const newId = await editFact({ factId: fact.fact._id as never, statement: text });
                setEditing(false);
                void botId;
                void newId;
              }}
            >
              Save fact
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Chip>{fact.fact.category}</Chip>
          <Chip tone={fact.fact.status === "confirmed" ? "accent" : "warn"}>{fact.fact.status}</Chip>
          <Chip>{fact.fact.origin}</Chip>
          {canEdit && fact.fact.status !== "confirmed" && (
            <Button size="sm" onClick={() => void confirmFact({ factId: fact.fact._id as never })}>
              <Check size={14} aria-hidden="true" /> Confirm
            </Button>
          )}
          {canEdit && fact.fact.status !== "rejected" && (
            <Button size="sm" variant="secondary" onClick={() => void rejectFact({ factId: fact.fact._id as never })}>
              Reject
            </Button>
          )}
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setText(fact.fact.statement);
                setEditing(true);
              }}
            >
              Edit
            </Button>
          )}
        </div>
      )}
      {fact.fact.evidence && (
        <blockquote className="rounded-[var(--r-md)] bg-[var(--bg-surface-2)] p-3.5 text-[14px] leading-6 text-[var(--text-2)]">
          “{fact.fact.evidence}”
        </blockquote>
      )}
      {fact.source && (
        <div className="text-[13px] text-[var(--text-2)]">
          From{" "}
          {fact.source.url ? (
            <a href={fact.source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--accent)]">
              {fact.source.title} <ExternalLink size={12} aria-hidden="true" />
            </a>
          ) : (
            <span className="font-medium text-[var(--text-1)]">{fact.source.title}</span>
          )}
        </div>
      )}
    </Card>
  );
}
